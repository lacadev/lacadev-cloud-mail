import BizError from '../error/biz-error';
import constant from '../const/constant';
import jwtUtils from '../utils/jwt-utils';
import KvConst from '../const/kv-const';
import dayjs from 'dayjs';
import userService from '../service/user-service';
import permService from '../service/perm-service';
import { t } from '../i18n/i18n'
import app from '../hono/hono';
import {
	getEntryToken,
	hashSessionId,
	SESSION_LAST_ACTIVE_THROTTLE_MS
} from '../utils/session-utils';

// In-memory per-isolate throttle for writing per-session lastActive to its own KV key
const sessionActiveWriteCache = new Map();

const exclude = [
	'/login',
	'/register',
	'/oss',
	'/setting/websiteConfig',
	'/webhooks',
	'/init',
	'/public/genToken',
	'/telegram',
	'/test',
	'/oauth'
];

const requirePerms = [
	'/email/send',
	'/email/delete',
	'/email/permanent',
	'/account/list',
	'/account/delete',
	'/account/add',
	'/my/delete',
	'/analysis/echarts',
	'/role/add',
	'/role/list',
	'/role/delete',
	'/role/tree',
	'/role/set',
	'/role/setDefault',
	'/allEmail/list',
	'/allEmail/delete',
	'/allEmail/batchDelete',
	'/allEmail/latest',
	'/setting/setBackground',
	'/setting/deleteBackground',
	'/setting/set',
	'/setting/query',
	'/setting/setBlacklist',
	'/user/delete',
	'/user/setPwd',
	'/user/disable2fa',
	'/user/setStatus',
	'/user/setType',
	'/user/list',
	'/user/restore',
	'/user/resetSendCount',
	'/user/add',
	'/user/deleteAccount',
	'/user/allAccount',
	'/regKey/add',
	'/regKey/list',
	'/regKey/delete',
	'/regKey/clearNotUse',
	'/regKey/history',
	'/audit/list'
];

const premKey = {
	'email:delete': ['/email/delete', '/email/permanent'],
	'email:send': ['/email/send'],
	'account:add': ['/account/add'],
	'account:query': ['/account/list'],
	'account:delete': ['/account/delete'],
	'my:delete': ['/my/delete'],
	'role:add': ['/role/add'],
	'role:set': ['/role/set','/role/setDefault'],
	'role:query': ['/role/list', '/role/tree'],
	'role:delete': ['/role/delete'],
	'user:query': ['/user/list','/user/allAccount'],
	'user:add': ['/user/add'],
	'user:reset-send': ['/user/resetSendCount'],
	'user:set-pwd': ['/user/setPwd', '/user/disable2fa'],
	'user:set-status': ['/user/setStatus', '/user/restore'],
	'user:set-type': ['/user/setType'],
	'user:delete': ['/user/delete','/user/deleteAccount'],
	'all-email:query': ['/allEmail/list','/allEmail/latest'],
	'all-email:delete': ['/allEmail/delete','/allEmail/batchDelete'],
	'setting:query': ['/setting/query'],
	'setting:set': ['/setting/set', '/setting/setBackground','/setting/deleteBackground','/setting/setBlacklist'],
	'analysis:query': ['/analysis/echarts'],
	'reg-key:add': ['/regKey/add'],
	'reg-key:query': ['/regKey/list','/regKey/history'],
	'reg-key:delete': ['/regKey/delete','/regKey/clearNotUse'],
	'audit:view': ['/audit/list']
};

app.use('*', async (c, next) => {

	const path = c.req.path;

	const index = exclude.findIndex(item => {
		return path.startsWith(item);
	});

	if (index > -1) {
		return await next();
	}

	if (path.startsWith('/public')) {

		const userPublicToken = await c.env.kv.get(KvConst.PUBLIC_KEY);
		const publicToken = c.req.header(constant.TOKEN_HEADER);
		if (publicToken !== userPublicToken) {
			throw new BizError(t('publicTokenFail'), 401);
		}
		return await next();
	}


	const jwt = c.req.header(constant.TOKEN_HEADER);

	const result = await jwtUtils.verifyToken(c, jwt);

	if (!result || result.purpose !== undefined) {
		throw new BizError(t('authExpired'), 401);
	}

	const { userId, token } = result;
	const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });

	if (!authInfo || !Array.isArray(authInfo.tokens)) {
		throw new BizError(t('authExpired'), 401);
	}

	const matchedIndex = authInfo.tokens.findIndex(item => getEntryToken(item) === token);
	if (matchedIndex === -1) {
		throw new BizError(t('authExpired'), 401);
	}

	const permIndex = requirePerms.findIndex(item => {
		return path.startsWith(item);
	});

	if (permIndex > -1) {

		const permKeys = await permService.userPermKeys(c, authInfo.user.userId);

		const userPaths = permKeyToPaths(permKeys);

		const userPermIndex = userPaths.findIndex(item => {
			return path.startsWith(item);
		});

		if (userPermIndex === -1 && authInfo.user.email !== c.env.admin) {
			throw new BizError(t('unauthorized'), 403);
		}

	}

	const refreshTime = dayjs(authInfo.refreshTime).startOf('day');
	const nowTime = dayjs().startOf('day');

	if (!nowTime.isSame(refreshTime)) {
		await userService.updateUserInfo(c, authInfo.user.userId);
		// Re-read fresh authInfo right before updating refreshTime so concurrent session revocations are never overwritten
		const freshAuth = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (freshAuth && Array.isArray(freshAuth.tokens)) {
			freshAuth.refreshTime = dayjs().toISOString();
			await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(freshAuth), { expirationTtl: constant.TOKEN_EXPIRE });
		}
	}

	// Store per-session lastActive in its own KV key (never overwrites auth-uid:<userId> token list)
	const matchedEntry = authInfo.tokens[matchedIndex];
	if (matchedEntry) {
		const nowMs = Date.now();
		const sessionId = await hashSessionId(token);
		const lastWrittenMs = sessionActiveWriteCache.get(sessionId) || 0;
		const entryPrevMs = (typeof matchedEntry === 'object' && matchedEntry.lastActive)
			? (Date.parse(matchedEntry.lastActive) || 0)
			: 0;
		if (nowMs - Math.max(lastWrittenMs, entryPrevMs) >= SESSION_LAST_ACTIVE_THROTTLE_MS) {
			sessionActiveWriteCache.set(sessionId, nowMs);
			if (sessionActiveWriteCache.size > 1000) {
				sessionActiveWriteCache.clear();
			}
			await c.env.kv.put(KvConst.SESSION_ACTIVE + sessionId, new Date(nowMs).toISOString(), {
				expirationTtl: constant.TOKEN_EXPIRE
			}).catch(() => {});
		}
	}

	c.set('user',authInfo.user)

	return await next();
});

function permKeyToPaths(permKeys) {

	const paths = [];

	for (const key of permKeys) {
		const routeList = premKey[key];
		if (routeList && Array.isArray(routeList)) {
			paths.push(...routeList);
		}
	}
	return paths;
}
