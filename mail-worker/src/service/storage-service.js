import orm from '../entity/orm';
import user from '../entity/user';
import role from '../entity/role';
import { eq } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { emailConst } from '../const/entity-const';
import { t } from '../i18n/i18n';

export const BYTES_PER_MB = 1024 * 1024;
const textEncoder = new TextEncoder();

export function utf8ByteLength(str) {
	if (!str) return 0;
	return textEncoder.encode(String(str)).byteLength;
}

export function calcEmailBytes({ content = '', text = '' } = {}, attachments = []) {
	let total = utf8ByteLength(content) + utf8ByteLength(text);
	for (const att of attachments || []) {
		if (!att) continue;
		const sz = Number(att.size ?? att.content?.byteLength ?? att.content?.length ?? 0);
		if (Number.isFinite(sz) && sz > 0) {
			total += sz;
		}
	}
	return total;
}

export function getStorageLimitBytes(roleRow, userEmail, adminEmail) {
	if (adminEmail && userEmail && userEmail === adminEmail) {
		return 0;
	}
	const limitMb = Number(roleRow?.storageLimit ?? roleRow?.storage_limit ?? 0);
	if (!Number.isFinite(limitMb) || limitMb <= 0) {
		return 0;
	}
	return Math.floor(limitMb * BYTES_PER_MB);
}

const storageService = {

	async isOverQuota(c, userId, { userRow = null, roleRow = null, incomingBytes = 0 } = {}) {
		const uid = Number(userId);
		if (!Number.isInteger(uid) || uid <= 0) return false;

		let u = userRow;
		if (!u || u.storageUsed === undefined) {
			u = await orm(c).select().from(user).where(eq(user.userId, uid)).get();
		}
		if (!u) return false;

		let r = roleRow;
		if (!r || r.storageLimit === undefined) {
			r = await orm(c).select().from(role).where(eq(role.roleId, u.type)).get();
		}

		const limitBytes = getStorageLimitBytes(r, u.email, c.env?.admin);
		if (limitBytes <= 0) {
			return false;
		}

		const usedBytes = Number(u.storageUsed || 0);
		const delta = Math.max(0, Number(incomingBytes || 0));
		return delta > 0 ? (usedBytes + delta > limitBytes) : (usedBytes >= limitBytes);
	},

	async assertWithinQuota(c, userId, opts = {}) {
		const over = await this.isOverQuota(c, userId, opts);
		if (over) {
			throw new BizError(t('storageQuotaExceeded'), 403);
		}
	},

	async adjustUserStorage(c, userId, deltaBytes) {
		const uid = Number(userId);
		const delta = Math.trunc(Number(deltaBytes || 0));
		if (!Number.isInteger(uid) || uid <= 0 || delta === 0) return;

		await c.env.db
			.prepare(`UPDATE user SET storage_used = MAX(0, COALESCE(storage_used, 0) + ?) WHERE user_id = ?`)
			.bind(delta, uid)
			.run();
	},

	async measureEmailIdsBytesByUser(c, emailIds) {
		const ids = [...new Set((emailIds || []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
		const byUser = new Map();
		if (ids.length === 0) return byUser;

		for (let i = 0; i < ids.length; i += 50) {
			const chunk = ids.slice(i, i + 50);
			const ph = chunk.map(() => '?').join(', ');

			const [emailRes, attRes] = await Promise.all([
				c.env.db
					.prepare(
						`SELECT user_id,
							SUM(LENGTH(CAST(COALESCE(content, '') AS BLOB)) + LENGTH(CAST(COALESCE(text, '') AS BLOB))) AS bytes
						 FROM email
						 WHERE email_id IN (${ph}) AND status != ?
						 GROUP BY user_id`
					)
					.bind(...chunk, emailConst.status.SAVING)
					.all(),
				c.env.db
					.prepare(
						`SELECT user_id, SUM(COALESCE(size, 0)) AS bytes
						 FROM attachments
						 WHERE email_id IN (${ph})
						 GROUP BY user_id`
					)
					.bind(...chunk)
					.all()
			]);

			for (const row of emailRes.results || []) {
				const uid = Number(row.user_id);
				const b = Number(row.bytes || 0);
				if (uid > 0 && b > 0) {
					byUser.set(uid, (byUser.get(uid) || 0) + b);
				}
			}
			for (const row of attRes.results || []) {
				const uid = Number(row.user_id);
				const b = Number(row.bytes || 0);
				if (uid > 0 && b > 0) {
					byUser.set(uid, (byUser.get(uid) || 0) + b);
				}
			}
		}

		return byUser;
	},

	async decrementMeasuredBytes(c, bytesByUser) {
		if (!bytesByUser || bytesByUser.size === 0) return;
		const stmts = [];
		for (const [uid, bytes] of bytesByUser.entries()) {
			if (uid > 0 && bytes > 0) {
				stmts.push(
					c.env.db
						.prepare(`UPDATE user SET storage_used = MAX(0, COALESCE(storage_used, 0) - ?) WHERE user_id = ?`)
						.bind(bytes, uid)
				);
			}
		}
		for (let i = 0; i < stmts.length; i += 50) {
			await c.env.db.batch(stmts.slice(i, i + 50));
		}
	},

	async recalculateUserStorage(c, userId) {
		const uid = Number(userId);
		if (!Number.isInteger(uid) || uid <= 0) return 0;

		const row = await c.env.db
			.prepare(
				`SELECT
					COALESCE((SELECT SUM(LENGTH(CAST(COALESCE(content, '') AS BLOB)) + LENGTH(CAST(COALESCE(text, '') AS BLOB))) FROM email WHERE user_id = ? AND status != ?), 0)
					+ COALESCE((SELECT SUM(COALESCE(size, 0)) FROM attachments WHERE user_id = ?), 0)
					AS total_bytes`
			)
			.bind(uid, emailConst.status.SAVING, uid)
			.first();

		let draftBytes = 0;
		try {
			const dRows = await c.env.db
				.prepare(`SELECT content, attachments_json FROM draft WHERE user_id = ?`)
				.bind(uid)
				.all();
			for (const d of dRows.results || []) {
				draftBytes += utf8ByteLength(d.content || '');
				try {
					const atts = JSON.parse(d.attachments_json || '[]');
					if (Array.isArray(atts)) {
						for (const a of atts) {
							const sz = Number(a?.size || 0);
							if (Number.isFinite(sz) && sz > 0) draftBytes += sz;
						}
					}
				} catch (_) {}
			}
		} catch (_) {
			// draft table may not exist before v3_10DB
		}

		const total = Math.max(0, Number(row?.total_bytes || 0) + draftBytes);
		await c.env.db
			.prepare(`UPDATE user SET storage_used = ? WHERE user_id = ?`)
			.bind(total, uid)
			.run();
		return total;
	},

	async recalculateAllUsersStorage(c) {
		await c.env.db
			.prepare(
				`UPDATE user
				 SET storage_used = (
					COALESCE((SELECT SUM(LENGTH(CAST(COALESCE(e.content, '') AS BLOB)) + LENGTH(CAST(COALESCE(e.text, '') AS BLOB))) FROM email e WHERE e.user_id = user.user_id AND e.status != ?), 0)
					+ COALESCE((SELECT SUM(COALESCE(a.size, 0)) FROM attachments a WHERE a.user_id = user.user_id), 0)
				 )`
			)
			.bind(emailConst.status.SAVING)
			.run();

		try {
			const dRows = await c.env.db
				.prepare(`SELECT user_id, content, attachments_json FROM draft`)
				.all();
			const draftByUser = new Map();
			for (const d of dRows.results || []) {
				const uid = Number(d.user_id);
				let bytes = utf8ByteLength(d.content || '');
				try {
					const atts = JSON.parse(d.attachments_json || '[]');
					if (Array.isArray(atts)) {
						for (const a of atts) {
							const sz = Number(a?.size || 0);
							if (Number.isFinite(sz) && sz > 0) bytes += sz;
						}
					}
				} catch (_) {}
				if (uid > 0 && bytes > 0) {
					draftByUser.set(uid, (draftByUser.get(uid) || 0) + bytes);
				}
			}
			for (const [uid, bytes] of draftByUser.entries()) {
				await this.adjustUserStorage(c, uid, bytes);
			}
		} catch (_) {
			// draft table may not exist before v3_10DB
		}
	}
};

export default storageService;
