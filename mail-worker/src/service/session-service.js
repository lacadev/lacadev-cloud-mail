import KvConst from '../const/kv-const';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import userContext from '../security/user-context';
import auditService from './audit-service';
import {
	getEntryToken,
	normalizeSessionEntry,
	parseUaSimple,
	hashSessionId
} from '../utils/session-utils';
import { t } from '../i18n/i18n';

const sessionService = {
	async list(c, userId) {
		const currentToken = await userContext.getToken(c);
		const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
		const rawTokens = Array.isArray(authInfo?.tokens) ? authInfo.tokens : [];

		const sessions = [];
		for (const raw of rawTokens) {
			const entry = normalizeSessionEntry(raw);
			if (!entry || !entry.token) continue;
			const id = await hashSessionId(entry.token);
			const activeOverride = await c.env.kv.get(KvConst.SESSION_ACTIVE + id).catch(() => null);
			const lastActive = activeOverride || entry.lastActive;
			const parsed = entry.ua ? parseUaSimple(entry.ua) : { browser: '', os: '', label: '' };
			sessions.push({
				id,
				current: entry.token === currentToken,
				createTime: entry.createTime,
				lastActive,
				ua: entry.ua,
				ip: entry.ip,
				country: entry.country,
				browser: parsed.browser,
				os: parsed.os,
				legacy: entry.legacy
			});
		}

		// Current session first, then most recently active
		sessions.sort((a, b) => {
			if (a.current && !b.current) return -1;
			if (!a.current && b.current) return 1;
			const ta = a.lastActive ? Date.parse(a.lastActive) || 0 : 0;
			const tb = b.lastActive ? Date.parse(b.lastActive) || 0 : 0;
			return tb - ta;
		});

		return sessions;
	},

	async revokeById(c, userId, sessionId) {
		const targetId = String(sessionId || '').trim();
		if (!targetId) {
			throw new BizError(t('sessionNotFound'), 404);
		}
		const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo || !Array.isArray(authInfo.tokens)) {
			throw new BizError(t('sessionNotFound'), 404);
		}

		let removedIndex = -1;
		for (let i = 0; i < authInfo.tokens.length; i++) {
			const tok = getEntryToken(authInfo.tokens[i]);
			if (!tok) continue;
			const id = await hashSessionId(tok);
			if (id === targetId) {
				removedIndex = i;
				break;
			}
		}

		if (removedIndex === -1) {
			throw new BizError(t('sessionNotFound'), 404);
		}

		const currentToken = await userContext.getToken(c);
		const removedToken = getEntryToken(authInfo.tokens[removedIndex]);
		const wasCurrent = removedToken === currentToken;

		authInfo.tokens.splice(removedIndex, 1);
		await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), {
			expirationTtl: constant.TOKEN_EXPIRE
		});
		await c.env.kv.delete(KvConst.SESSION_ACTIVE + targetId).catch(() => {});

		await auditService.record(c, {
			userId,
			actorId: userId,
			action: 'session_revoke',
			target: targetId
		});

		return { revoked: true, wasCurrent };
	},

	async revokeOthers(c, userId, keepToken = null) {
		const currentToken = keepToken || (await userContext.getToken(c));
		const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo || !Array.isArray(authInfo.tokens)) {
			return { revokedCount: 0 };
		}

		const beforeCount = authInfo.tokens.length;
		const kept = authInfo.tokens.filter(item => getEntryToken(item) === currentToken);
		const revokedCount = Math.max(0, beforeCount - kept.length);
		authInfo.tokens = kept;

		await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), {
			expirationTtl: constant.TOKEN_EXPIRE
		});

		if (revokedCount > 0) {
			await auditService.record(c, {
				userId,
				actorId: userId,
				action: 'session_revoke_others',
				detail: { revokedCount }
			});
		}

		return { revokedCount };
	}
};

export default sessionService;
