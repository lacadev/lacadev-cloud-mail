import { eq } from 'drizzle-orm';
import orm from '../entity/orm';
import user from '../entity/user';
import BizError from '../error/biz-error';
import KvConst from '../const/kv-const';
import cryptoUtils from '../utils/crypto-utils';
import totp from '../utils/totp';
import settingService from './setting-service';
import userService from './user-service';
import auditService from './audit-service';
import { t } from '../i18n/i18n';

const SETUP_TTL_SECONDS = 10 * 60;

function parseRecoveryHashes(raw) {
	try {
		const parsed = JSON.parse(raw || '[]');
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

const totpService = {
	async setup(c, userId) {
		const userRow = await userService.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}
		if (Number(userRow.totpEnabled) === 1) {
			throw new BizError(t('twoFaAlreadyEnabled'));
		}

		const setting = await settingService.query(c).catch(() => ({}));
		const issuer = setting?.title || 'Cloud Mail';
		const secret = totp.generateSecret(20);
		const otpauthUrl = totp.buildOtpAuthUrl({
			issuer,
			email: userRow.email,
			secret
		});

		await c.env.kv.put(
			KvConst.TOTP_SETUP + userId,
			JSON.stringify({ secret, createdAt: Date.now() }),
			{ expirationTtl: SETUP_TTL_SECONDS }
		);

		return { secret, otpauthUrl };
	},

	async verifyUserCode(c, userRow, code, { consumeRecovery = true, nowMs = Date.now() } = {}) {
		const input = String(code || '').trim();
		if (!input) {
			return { valid: false, method: null, step: 0 };
		}

		if (userRow.totpSecret) {
			let plainSecret = '';
			try {
				plainSecret = await totp.decryptSecret(userRow.totpSecret, c.env.jwt_secret);
			} catch {
				plainSecret = '';
			}
			if (plainSecret) {
				const res = await totp.verifyTOTP(plainSecret, input, {
					timeMs: nowMs,
					window: 1,
					lastStep: Number(userRow.totpLastStep || 0)
				});
				if (res.valid) {
					// Atomic replay guard: only one concurrent request may claim this TOTP step
					const upd = await c.env.db
						.prepare(`UPDATE user SET totp_last_step = ?1 WHERE user_id = ?2 AND totp_last_step < ?1`)
						.bind(res.step, userRow.userId)
						.run();
					if (Number(upd?.meta?.changes || 0) !== 1) {
						return { valid: false, method: 'totp', step: res.step, replayed: true };
					}
					return { valid: true, method: 'totp', step: res.step };
				}
				if (res.replayed) {
					return { valid: false, method: 'totp', step: res.step, replayed: true };
				}
			}
		}

		const oldRawRecovery = userRow.recoveryCodes || '[]';
		const hashes = parseRecoveryHashes(oldRawRecovery);
		if (hashes.length > 0) {
			const inputHash = await totp.hashRecoveryCode(input);
			const matchIndex = hashes.findIndex(h => cryptoUtils.timingSafeEqual(h, inputHash));
			if (matchIndex !== -1) {
				if (consumeRecovery) {
					const remaining = hashes.slice();
					remaining.splice(matchIndex, 1);
					// Atomic compare-and-swap on recovery_codes JSON so concurrent requests cannot reuse the same code
					const upd = await c.env.db
						.prepare(`UPDATE user SET recovery_codes = ?1 WHERE user_id = ?2 AND recovery_codes = ?3`)
						.bind(JSON.stringify(remaining), userRow.userId, oldRawRecovery)
						.run();
					if (Number(upd?.meta?.changes || 0) !== 1) {
						return { valid: false, method: 'recovery', step: 0, replayed: true };
					}
				}
				return { valid: true, method: 'recovery', step: 0 };
			}
		}

		return { valid: false, method: null, step: 0 };
	},

	async enable(c, params, userId) {
		const { code, password } = params || {};
		const userRow = await userService.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}
		if (Number(userRow.totpEnabled) === 1) {
			throw new BizError(t('twoFaAlreadyEnabled'));
		}
		if (!password || !(await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password))) {
			throw new BizError(t('IncorrectPwd'));
		}

		const pending = await c.env.kv.get(KvConst.TOTP_SETUP + userId, { type: 'json' });
		if (!pending || !pending.secret) {
			throw new BizError(t('twoFaSetupExpired'));
		}

		const verified = await totp.verifyTOTP(pending.secret, code, { window: 1, lastStep: 0 });
		if (!verified.valid) {
			throw new BizError(t('invalidTwoFaCode'));
		}

		const encryptedSecret = await totp.encryptSecret(pending.secret, c.env.jwt_secret);
		const recoveryCodes = totp.generateRecoveryCodes(10);
		const recoveryHashes = await totp.hashRecoveryCodes(recoveryCodes);

		await orm(c)
			.update(user)
			.set({
				totpSecret: encryptedSecret,
				totpEnabled: 1,
				totpLastStep: verified.step,
				recoveryCodes: JSON.stringify(recoveryHashes)
			})
			.where(eq(user.userId, userId))
			.run();

		await c.env.kv.delete(KvConst.TOTP_SETUP + userId);

		await auditService.record(c, {
			userId,
			actorId: userId,
			action: '2fa_enable',
			target: userRow.email
		});

		return { recoveryCodes };
	},

	async disable(c, params, userId) {
		const { password, code } = params || {};
		const userRow = await userService.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}
		if (Number(userRow.totpEnabled) !== 1) {
			throw new BizError(t('twoFaNotEnabled'));
		}
		if (!password || !(await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password))) {
			throw new BizError(t('IncorrectPwd'));
		}

		const check = await this.verifyUserCode(c, userRow, code, { consumeRecovery: true });
		if (!check.valid) {
			throw new BizError(t('invalidTwoFaCode'));
		}

		await orm(c)
			.update(user)
			.set({
				totpSecret: '',
				totpEnabled: 0,
				totpLastStep: 0,
				recoveryCodes: '[]'
			})
			.where(eq(user.userId, userId))
			.run();

		await auditService.record(c, {
			userId,
			actorId: userId,
			action: '2fa_disable',
			target: userRow.email,
			detail: { method: check.method }
		});

		return { disabled: true, method: check.method };
	},

	async regenerateRecoveryCodes(c, params, userId) {
		const { password, code } = params || {};
		const userRow = await userService.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}
		if (Number(userRow.totpEnabled) !== 1) {
			throw new BizError(t('twoFaNotEnabled'));
		}
		if (!password || !(await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password))) {
			throw new BizError(t('IncorrectPwd'));
		}

		const check = await this.verifyUserCode(c, userRow, code, { consumeRecovery: false });
		if (!check.valid) {
			throw new BizError(t('invalidTwoFaCode'));
		}

		const recoveryCodes = totp.generateRecoveryCodes(10);
		const recoveryHashes = await totp.hashRecoveryCodes(recoveryCodes);

		await orm(c)
			.update(user)
			.set({ recoveryCodes: JSON.stringify(recoveryHashes) })
			.where(eq(user.userId, userId))
			.run();

		await auditService.record(c, {
			userId,
			actorId: userId,
			action: '2fa_recovery_regen',
			target: userRow.email
		});

		return { recoveryCodes };
	},

	async adminDisable(c, params, actorUser) {
		const targetUserId = Number(params?.userId);
		if (!targetUserId) {
			throw new BizError(t('notExistUser'));
		}
		const targetRow = await userService.selectByIdIncludeDel(c, targetUserId);
		if (!targetRow) {
			throw new BizError(t('notExistUser'));
		}
		if (targetRow.email === c.env.admin && actorUser?.email !== c.env.admin) {
			throw new BizError(t('unauthorized'), 403);
		}

		await orm(c)
			.update(user)
			.set({
				totpSecret: '',
				totpEnabled: 0,
				totpLastStep: 0,
				recoveryCodes: '[]'
			})
			.where(eq(user.userId, targetUserId))
			.run();

		await auditService.record(c, {
			userId: targetUserId,
			actorId: actorUser?.userId || 0,
			action: 'admin_user_disable_2fa',
			target: targetRow.email
		});

		return { userId: targetUserId, email: targetRow.email };
	},

	getRecoveryCodesCount(userRow) {
		return parseRecoveryHashes(userRow?.recoveryCodes).length;
	}
};

export default totpService;
