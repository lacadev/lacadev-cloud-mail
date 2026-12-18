import { eq, desc, and, gte, lte, inArray, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import auditLog from '../entity/audit-log';
import user from '../entity/user';
import KvConst from '../const/kv-const';
import { getRequestCountry, getRequestIp, parseUaSimple } from '../utils/session-utils';
import pushService from './push-service';
import { t } from '../i18n/i18n';

const KNOWN_DEVICE_TTL_SECONDS = 90 * 24 * 60 * 60;
const KNOWN_DEVICE_MAX_MS = 90 * 24 * 60 * 60 * 1000;
const LOGIN_ALERT_TTL_SECONDS = 30 * 24 * 60 * 60;

const SENSITIVE_KEYS = new Set([
	'password', 'currentpassword', 'newpassword', 'confirmpassword',
	'code', 'totp', 'totpcode', 'secret', 'totpsecret', 'token', 'jwt',
	'recoverycode', 'recoverycodes', 'content', 'html', 'text', 'body', 'salt'
]);

export const USER_SECURITY_ACTIONS = [
	'login_success',
	'login_failed',
	'2fa_enable',
	'2fa_disable',
	'2fa_recovery_used',
	'2fa_recovery_regen',
	'password_change',
	'session_revoke',
	'session_revoke_others',
	'admin_user_reset_pwd',
	'admin_user_disable_2fa'
];

function sanitizeDetail(detail) {
	if (!detail || typeof detail !== 'object') {
		return '{}';
	}
	const out = {};
	for (const [k, v] of Object.entries(detail)) {
		if (SENSITIVE_KEYS.has(k.toLowerCase())) continue;
		if (v === undefined || v === null) continue;
		if (typeof v === 'string') {
			out[k] = v.slice(0, 200);
		} else if (typeof v === 'number' || typeof v === 'boolean') {
			out[k] = v;
		} else if (Array.isArray(v)) {
			out[k] = v.slice(0, 20).map(item => (typeof item === 'object' ? String(item) : item));
		}
	}
	const str = JSON.stringify(out);
	return str.length > 1000 ? str.slice(0, 1000) : str;
}

const auditService = {
	async record(c, { userId = 0, actorId = 0, action, target = '', detail = {} }) {
		if (!action || !c?.env?.db) return;
		try {
			const ip = getRequestIp(c).slice(0, 100);
			const ua = String(c?.req?.header?.('user-agent') || '').slice(0, 300);
			const safeDetail = sanitizeDetail(detail);
			await orm(c).insert(auditLog).values({
				userId: Number(userId || 0),
				actorId: Number(actorId || userId || 0),
				action: String(action).slice(0, 64),
				target: String(target || '').slice(0, 200),
				detail: safeDetail,
				ip,
				ua
			}).run();
		} catch (err) {
			console.warn('[audit] record failed:', err?.message || err);
		}
	},

	async checkAndAlertNewLogin(c, userRow) {
		if (!userRow?.userId || !c?.env?.kv) return { unusual: false };
		try {
			const ua = String(c?.req?.header?.('user-agent') || '');
			const parsed = parseUaSimple(ua);
			const country = getRequestCountry(c) || 'Unknown';
			const ip = getRequestIp(c);
			const deviceKey = `${parsed.browser}|${parsed.os}|${country}`;
			const nowMs = Date.now();

			const kvKey = KvConst.KNOWN_DEVICES + userRow.userId;
			const rawList = await c.env.kv.get(kvKey, { type: 'json' });
			const existing = Array.isArray(rawList)
				? rawList.filter(item => item && item.key && (nowMs - Number(item.lastSeen || 0)) <= KNOWN_DEVICE_MAX_MS)
				: [];

			const knownIdx = existing.findIndex(item => item.key === deviceKey);
			const isUnusual = existing.length > 0 && knownIdx === -1;

			if (knownIdx > -1) {
				existing[knownIdx].lastSeen = nowMs;
			} else {
				existing.push({ key: deviceKey, lastSeen: nowMs });
			}
			while (existing.length > 50) {
				existing.shift();
			}

			await c.env.kv.put(kvKey, JSON.stringify(existing), { expirationTtl: KNOWN_DEVICE_TTL_SECONDS });

			if (isUnusual) {
				const alertItem = {
					id: `${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
					device: parsed.label,
					browser: parsed.browser,
					os: parsed.os,
					country,
					ip,
					createTime: new Date(nowMs).toISOString()
				};

				const alertKey = KvConst.LOGIN_ALERT + userRow.userId;
				const prevAlerts = await c.env.kv.get(alertKey, { type: 'json' });
				const alerts = Array.isArray(prevAlerts) ? prevAlerts : [];
				alerts.unshift(alertItem);
				while (alerts.length > 10) alerts.pop();
				await c.env.kv.put(alertKey, JSON.stringify(alerts), { expirationTtl: LOGIN_ALERT_TTL_SECONDS });

				const pushTask = pushService.sendSecurityAlert(c, userRow.userId, {
					title: t('newLoginAlertTitle'),
					body: t('newLoginAlertBody', { device: parsed.label, country }),
					device: parsed.label,
					country
				}).catch(e => console.warn('[audit] push security alert failed:', e?.message || e));

				if (c?.executionCtx?.waitUntil) {
					c.executionCtx.waitUntil(pushTask);
				} else {
					await pushTask;
				}
				return { unusual: true, alert: alertItem };
			}
			return { unusual: false };
		} catch (err) {
			console.warn('[audit] checkAndAlertNewLogin failed:', err?.message || err);
			return { unusual: false };
		}
	},

	async getLoginAlerts(c, userId) {
		if (!c?.env?.kv) return [];
		const alerts = await c.env.kv.get(KvConst.LOGIN_ALERT + userId, { type: 'json' });
		return Array.isArray(alerts) ? alerts : [];
	},

	async dismissLoginAlerts(c, userId, alertId = null) {
		if (!c?.env?.kv) return { remaining: 0 };
		const alertKey = KvConst.LOGIN_ALERT + userId;
		if (!alertId) {
			await c.env.kv.delete(alertKey);
			return { remaining: 0 };
		}
		const prev = await c.env.kv.get(alertKey, { type: 'json' });
		const next = (Array.isArray(prev) ? prev : []).filter(a => a.id !== alertId);
		if (next.length === 0) {
			await c.env.kv.delete(alertKey);
		} else {
			await c.env.kv.put(alertKey, JSON.stringify(next), { expirationTtl: LOGIN_ALERT_TTL_SECONDS });
		}
		return { remaining: next.length };
	},

	async listAdmin(c, params = {}) {
		let num = Math.max(1, Number(params.num) || 1);
		let size = Math.min(50, Math.max(1, Number(params.size) || 20));
		const offset = (num - 1) * size;

		const conditions = [];
		const emailFilter = String(params.email || '').trim();
		if (emailFilter) {
			const matchedUsers = await orm(c)
				.select({ userId: user.userId })
				.from(user)
				.where(sql`${user.email} COLLATE NOCASE LIKE ${'%' + emailFilter + '%'}`)
				.all();
			const ids = matchedUsers.map(u => u.userId);
			if (ids.length === 0) {
				return { list: [], total: 0 };
			}
			conditions.push(sql`(${auditLog.userId} IN (${sql.join(ids.map(id => sql`${id}`), sql`,`)}) OR ${auditLog.actorId} IN (${sql.join(ids.map(id => sql`${id}`), sql`,`)})`);
		}

		if (params.userId) {
			const uid = Number(params.userId);
			if (uid > 0) {
				conditions.push(eq(auditLog.userId, uid));
			}
		}

		const actionFilter = String(params.action || '').trim();
		if (actionFilter) {
			conditions.push(eq(auditLog.action, actionFilter));
		}

		const startDate = String(params.startDate || '').trim();
		if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
			conditions.push(gte(auditLog.createTime, `${startDate} 00:00:00`));
		}
		const endDate = String(params.endDate || '').trim();
		if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
			conditions.push(lte(auditLog.createTime, `${endDate} 23:59:59`));
		}

		const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

		const rows = await orm(c)
			.select()
			.from(auditLog)
			.where(whereClause)
			.orderBy(desc(auditLog.logId))
			.limit(size)
			.offset(offset)
			.all();

		const countRow = await orm(c)
			.select({ total: sql`COUNT(*)` })
			.from(auditLog)
			.where(whereClause)
			.get();

		const userIds = new Set();
		for (const r of rows) {
			if (r.userId) userIds.add(r.userId);
			if (r.actorId) userIds.add(r.actorId);
		}
		const emailMap = {};
		if (userIds.size > 0) {
			const uRows = await orm(c)
				.select({ userId: user.userId, email: user.email })
				.from(user)
				.where(inArray(user.userId, Array.from(userIds)))
				.all();
			for (const u of uRows) {
				emailMap[u.userId] = u.email;
			}
		}

		const list = rows.map(r => ({
			...r,
			userEmail: emailMap[r.userId] || '',
			actorEmail: emailMap[r.actorId] || ''
		}));

		return { list, total: Number(countRow?.total || 0) };
	},

	async listMySecurity(c, userId, params = {}) {
		let num = Math.max(1, Number(params.num) || 1);
		let size = Math.min(50, Math.max(1, Number(params.size) || 20));
		const offset = (num - 1) * size;

		const whereClause = and(
			eq(auditLog.userId, userId),
			inArray(auditLog.action, USER_SECURITY_ACTIONS)
		);

		const rows = await orm(c)
			.select()
			.from(auditLog)
			.where(whereClause)
			.orderBy(desc(auditLog.logId))
			.limit(size)
			.offset(offset)
			.all();

		const countRow = await orm(c)
			.select({ total: sql`COUNT(*)` })
			.from(auditLog)
			.where(whereClause)
			.get();

		const sanitizedList = rows.map(r => {
			if (r.actorId && r.actorId !== userId) {
				return { ...r, ip: '', ua: '' };
			}
			return r;
		});

		return { list: sanitizedList, total: Number(countRow?.total || 0) };
	},

	async purgeOldLogs(c, days = 90) {
		if (!c?.env?.db) return 0;
		const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
			.toISOString()
			.replace('T', ' ')
			.slice(0, 19);
		let totalDeleted = 0;
		try {
			for (let round = 0; round < 20; round++) {
				const res = await c.env.db
					.prepare(`DELETE FROM audit_log WHERE log_id IN (SELECT log_id FROM audit_log WHERE create_time < ?1 LIMIT 500)`)
					.bind(cutoff)
					.run();
				const changes = Number(res?.meta?.changes || 0);
				totalDeleted += changes;
				if (changes < 500) break;
			}
		} catch (err) {
			console.warn('[audit] purgeOldLogs failed:', err?.message || err);
		}
		return totalDeleted;
	}
};

export default auditService;
