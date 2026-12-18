import BizError from '../error/biz-error';
import userService from './user-service';
import emailUtils from '../utils/email-utils';
import { isDel, settingConst, userConst } from '../const/entity-const';
import JwtUtils from '../utils/jwt-utils';
import { v4 as uuidv4 } from 'uuid';
import KvConst from '../const/kv-const';
import constant from '../const/constant';
import userContext from '../security/user-context';
import verifyUtils from '../utils/verify-utils';
import accountService from './account-service';
import settingService from './setting-service';
import saltHashUtils from '../utils/crypto-utils';
import cryptoUtils from '../utils/crypto-utils';
import turnstileService from './turnstile-service';
import roleService from './role-service';
import regKeyService from './reg-key-service';
import dayjs from 'dayjs';
import { toUtc } from '../utils/date-uitil';
import { t } from '../i18n/i18n.js';
import verifyRecordService from './verify-record-service';
import rateLimit from '../utils/rate-limit';
import totpService from './totp-service';
import auditService from './audit-service';
import {
	getEntryToken,
	getRequestCountry,
	getRequestIp,
	MAX_SESSIONS
} from '../utils/session-utils';

const loginService = {

	async register(c, params, oauth = false) {

		if (!oauth) {
			await rateLimit.assertRegisterAllowed(c);
		}

		const { email, password, token, code } = params;

		let { regKey, register, registerVerify, regVerifyCount, minEmailPrefix, emailPrefixFilter } = await settingService.query(c)

		if (oauth) {
			registerVerify = settingConst.registerVerify.CLOSE;
			register = settingConst.register.OPEN;
		}

		if (register === settingConst.register.CLOSE) {
			throw new BizError(t('regDisabled'));
		}

		if (!verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		if (emailUtils.getName(email).length < minEmailPrefix) {
			throw new BizError(t('minEmailPrefix', { msg: minEmailPrefix } ));
		}

		if (emailPrefixFilter.some(content => emailUtils.getName(email).includes(content)))  {
			throw new BizError(t('banEmailPrefix'));
		}

		if (emailUtils.getName(email).length > 64) {
			throw new BizError(t('emailLengthLimit'));
		}

		if (password.length > 30) {
			throw new BizError(t('pwdLengthLimit'));
		}

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		let type = null;
		let regKeyId = 0

		if (regKey === settingConst.regKey.OPEN) {
			const result = await this.handleOpenRegKey(c, regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId
		}

		if (regKey === settingConst.regKey.OPTIONAL) {
			const result = await this.handleOpenOptional(c, regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId
		}

		const accountRow = await accountService.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		let defType = null

		if (!type) {
			const roleRow = await roleService.selectDefaultRole(c);
			defType = roleRow.roleId
		}


		const roleRow = await roleService.selectById(c, type || defType);

		if(!roleService.hasAvailDomainPerm(roleRow.availDomain, email)) {

			if (type) {
				throw new BizError(t('noDomainPermRegKey'),403)
			}

			if (defType) {
				throw new BizError(t('noDomainPermReg'),403)
			}

		}

		let regVerifyOpen = false

		if (registerVerify === settingConst.registerVerify.OPEN) {
			regVerifyOpen = true
			await turnstileService.verify(c,token)
		}

		if (registerVerify === settingConst.registerVerify.COUNT) {
			regVerifyOpen = await verifyRecordService.isOpenRegVerify(c, regVerifyCount);
			if (regVerifyOpen) {
				await turnstileService.verify(c,token)
			}
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		const userId = await userService.insert(c, { email, regKeyId,password: hash, salt, type: type || defType });

		await accountService.insert(c, { userId: userId, email, name: emailUtils.getName(email) });

		await userService.updateUserInfo(c, userId, true);

		if (regKey !== settingConst.regKey.CLOSE && type) {
			await regKeyService.reduceCount(c, code, 1);
		}

		if (registerVerify === settingConst.registerVerify.COUNT && !regVerifyOpen) {
			const row = await verifyRecordService.increaseRegCount(c);
			return {regVerifyOpen: row.count >= regVerifyCount}
		}

		return {regVerifyOpen}

	},

	async registerVerify() {

	},

	async handleOpenRegKey(c, regKey, code) {

		if (!code) {
			throw new BizError(t('emptyRegKey'));
		}

		const regKeyRow = await regKeyService.selectByCode(c, code);

		if (!regKeyRow) {
			throw new BizError(t('notExistRegKey'));
		}

		if (regKeyRow.count <= 0) {
			throw new BizError(t('noRegKeyCount'));
		}

		const today = toUtc().tz('Asia/Shanghai').startOf('day')
		const expireTime = toUtc(regKeyRow.expireTime).tz('Asia/Shanghai').startOf('day');

		if (expireTime.isBefore(today)) {
			throw new BizError(t('regKeyExpire'));
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	async handleOpenOptional(c, regKey, code) {

		if (!code) {
			return null
		}

		const regKeyRow = await regKeyService.selectByCode(c, code);

		if (!regKeyRow) {
			return null
		}

		const today = toUtc().tz('Asia/Shanghai').startOf('day')
		const expireTime = toUtc(regKeyRow.expireTime).tz('Asia/Shanghai').startOf('day');

		if (regKeyRow.count <= 0 || expireTime.isBefore(today)) {
			return null
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	async login(c, params, noVerifyPwd = false) {

		const { email, password } = params;

		if (!noVerifyPwd) {
			await rateLimit.assertLoginAllowed(c, email);
		}

		if ((!email || !password) && !noVerifyPwd) {
			throw new BizError(t('emailAndPwdEmpty'));
		}

		const userRow = await userService.selectByEmailIncludeDel(c, email);

		if (!userRow) {
			if (!noVerifyPwd) {
				await rateLimit.recordLoginFailure(c, email);
			}
			throw new BizError(t('notExistUser'));
		}

		if(userRow.isDel === isDel.DELETE) {
			if (!noVerifyPwd) {
				await rateLimit.recordLoginFailure(c, email);
			}
			throw new BizError(t('isDelUser'));
		}

		if(userRow.status === userConst.status.BAN) {
			if (!noVerifyPwd) {
				await rateLimit.recordLoginFailure(c, email);
			}
			throw new BizError(t('isBanUser'));
		}

		if (!await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password) && !noVerifyPwd) {
			await rateLimit.recordLoginFailure(c, email);
			await auditService.record(c, {
				userId: userRow.userId,
				actorId: userRow.userId,
				action: 'login_failed',
				target: userRow.email,
				detail: { reason: 'wrong_password' }
			});
			throw new BizError(t('IncorrectPwd'));
		}

		if (!noVerifyPwd) {
			await rateLimit.resetLoginEmailLimit(c, email);
		}

		if (Number(userRow.totpEnabled) === 1) {
			const ticket = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '');
			await c.env.kv.put(
				KvConst.LOGIN_2FA_TICKET + ticket,
				JSON.stringify({ userId: userRow.userId, email: userRow.email, createdAt: Date.now() }),
				{ expirationTtl: 300 }
			);
			return { require2fa: true, ticket };
		}

		return await this.issueSessionToken(c, userRow);
	},

	async login2fa(c, params) {
		const { ticket, code } = params || {};
		if (!ticket || !code) {
			throw new BizError(t('invalidTwoFaCode'));
		}

		// Atomic rate-limit consumption BEFORE verification (prevents parallel brute-force race)
		await rateLimit.consume2faTicketAttempt(c, ticket);

		const ticketData = await c.env.kv.get(KvConst.LOGIN_2FA_TICKET + ticket, { type: 'json' });
		if (!ticketData || !ticketData.userId) {
			throw new BizError(t('twoFaTicketExpired'));
		}

		await rateLimit.consume2faUserAttempt(c, ticketData.userId);

		const userRow = await userService.selectByIdIncludeDel(c, ticketData.userId);
		if (!userRow || userRow.isDel === isDel.DELETE || userRow.status === userConst.status.BAN) {
			await c.env.kv.delete(KvConst.LOGIN_2FA_TICKET + ticket);
			throw new BizError(t('authExpired'), 401);
		}

		const check = await totpService.verifyUserCode(c, userRow, code, { consumeRecovery: true });
		if (!check.valid) {
			await auditService.record(c, {
				userId: userRow.userId,
				actorId: userRow.userId,
				action: 'login_failed',
				target: userRow.email,
				detail: { reason: check.replayed ? 'replayed_2fa' : 'invalid_2fa' }
			});
			throw new BizError(t('invalidTwoFaCode'));
		}

		// Atomically claim single-use ticket in D1 before issuing JWT (prevents concurrent ticket reuse)
		const claimedTicket = await rateLimit.claim2faTicketOnce(c, ticket);
		if (!claimedTicket) {
			throw new BizError(t('twoFaTicketExpired'));
		}

		await c.env.kv.delete(KvConst.LOGIN_2FA_TICKET + ticket);
		await rateLimit.reset2faTicketLimit(c, ticket);
		await rateLimit.release2faUserAttemptOnSuccess(c, userRow.userId);

		if (check.method === 'recovery') {
			await auditService.record(c, {
				userId: userRow.userId,
				actorId: userRow.userId,
				action: '2fa_recovery_used',
				target: userRow.email
			});
		}

		const jwt = await this.issueSessionToken(c, userRow);
		return { token: jwt, method: check.method, userId: userRow.userId };
	},

	async issueSessionToken(c, userRow) {
		const uuid = uuidv4();
		const jwt = await JwtUtils.generateToken(c,{ userId: userRow.userId, token: uuid });
		const nowIso = new Date().toISOString();
		const sessionObj = {
			token: uuid,
			createTime: nowIso,
			lastActive: nowIso,
			ua: c?.req?.header?.('user-agent') || '',
			ip: getRequestIp(c),
			country: getRequestCountry(c)
		};

		let authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userRow.userId, { type: 'json' });

		if (authInfo && (authInfo.user.email === userRow.email) && Array.isArray(authInfo.tokens)) {
			while (authInfo.tokens.length >= MAX_SESSIONS) {
				authInfo.tokens.shift();
			}
			authInfo.tokens.push(sessionObj);
		} else {
			authInfo = {
				tokens: [sessionObj],
				user: userRow,
				refreshTime: dayjs().toISOString()
			};
		}

		await userService.updateUserInfo(c, userRow.userId);

		await c.env.kv.put(KvConst.AUTH_INFO + userRow.userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });

		await auditService.record(c, {
			userId: userRow.userId,
			actorId: userRow.userId,
			action: 'login_success',
			target: userRow.email,
			detail: { country: sessionObj.country || '' }
		});
		await auditService.checkAndAlertNewLogin(c, userRow);

		return jwt;
	},

	async logout(c, userId) {
		const token = await userContext.getToken(c);
		const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo || !Array.isArray(authInfo.tokens)) {
			return;
		}
		const index = authInfo.tokens.findIndex(item => getEntryToken(item) === token);
		if (index > -1) {
			authInfo.tokens.splice(index, 1);
			await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
		}
	}

};

export default loginService;
