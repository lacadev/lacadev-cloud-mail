import BizError from '../error/biz-error';
import accountService from './account-service';
import orm from '../entity/orm';
import user from '../entity/user';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { emailConst, isDel, roleConst, userConst } from '../const/entity-const';
import kvConst from '../const/kv-const';
import KvConst from '../const/kv-const';
import cryptoUtils from '../utils/crypto-utils';
import emailService from './email-service';
import dayjs from 'dayjs';
import permService from './perm-service';
import roleService from './role-service';
import emailUtils from '../utils/email-utils';
import saltHashUtils from '../utils/crypto-utils';
import constant from '../const/constant';
import { t } from '../i18n/i18n'
import reqUtils from '../utils/req-utils';
import {oauth} from "../entity/oauth";
import oauthService from "./oauth-service";
import role from "../entity/role";
import sessionService from "./session-service";
import auditService from "./audit-service";
import draftService from "./draft-service";
import contact from "../entity/contact";
import replyTemplate from "../entity/reply-template";
import userContext from "../security/user-context";

const userService = {

	async loginUserInfo(c, userId) {

		const userRow = await userService.selectById(c, userId);

		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}

		const [account, roleRow, permKeys] = await Promise.all([
			accountService.selectByEmailIncludeDel(c, userRow.email),
			roleService.selectById(c, userRow.type),
			userRow.email === c.env.admin ? Promise.resolve(['*']) : permService.userPermKeys(c, userId)
		]);

		const user = {};
		user.userId = userRow.userId;
		user.sendCount = userRow.sendCount;
		user.email = userRow.email;
		user.account = account;
		user.name = account.name;
		user.permKeys = permKeys;
		user.role = roleRow;
		user.type = userRow.type;
		user.threadMode = userRow.threadMode ?? 1;
		user.pushHideContent = userRow.pushHideContent ?? 0;
		user.totpEnabled = Number(userRow.totpEnabled || 0);
		user.undoSendSeconds = Number(userRow.undoSendSeconds ?? 10);
		user.autoAddContacts = Number(userRow.autoAddContacts ?? 1);
		user.keyboardShortcuts = Number(userRow.keyboardShortcuts ?? 1);
		try {
			const rc = JSON.parse(userRow.recoveryCodes || '[]');
			user.recoveryCodesCount = Array.isArray(rc) ? rc.length : 0;
		} catch {
			user.recoveryCodesCount = 0;
		}
		user.storageUsed = Number(userRow.storageUsed || 0);
		user.storageLimit = Number(roleRow?.storageLimit || 0);
		user.autoReply = {
			enabled: userRow.autoReplyEnabled ?? 0,
			subject: userRow.autoReplySubject || '',
			body: userRow.autoReplyBody || '',
			start: userRow.autoReplyStart || '',
			end: userRow.autoReplyEnd || ''
		};

		if (c.env.admin === userRow.email) {
			user.role = constant.ADMIN_ROLE
			user.type = 0;
			user.storageLimit = 0;
		}

		return user;
	},


	async resetPassword(c, params, userId) {

		const { password, currentPassword } = params || {};

		if (!currentPassword) {
			throw new BizError(t('currentPwdRequired'));
		}

		const userRow = await this.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}

		if (!(await cryptoUtils.verifyPassword(currentPassword, userRow.salt, userRow.password))) {
			throw new BizError(t('IncorrectPwd'));
		}

		if (!password || password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		await orm(c).update(user).set({ password: hash, salt: salt }).where(eq(user.userId, userId)).run();
		await sessionService.revokeOthers(c, userId);
		await auditService.record(c, {
			userId,
			actorId: userId,
			action: 'password_change',
			target: userRow.email
		});
	},

	async updatePreferences(c, params, userId) {
		const updateData = {};
		if (params?.threadMode !== undefined) {
			updateData.threadMode = Number(params.threadMode) ? 1 : 0;
		}
		if (params?.pushHideContent !== undefined) {
			updateData.pushHideContent = Number(params.pushHideContent) ? 1 : 0;
		}
		if (params?.undoSendSeconds !== undefined) {
			const allowed = [0, 5, 10, 20, 30];
			const val = Number(params.undoSendSeconds);
			updateData.undoSendSeconds = allowed.includes(val) ? val : 10;
		}
		if (params?.autoAddContacts !== undefined) {
			updateData.autoAddContacts = Number(params.autoAddContacts) ? 1 : 0;
		}
		if (params?.keyboardShortcuts !== undefined) {
			updateData.keyboardShortcuts = Number(params.keyboardShortcuts) ? 1 : 0;
		}
		if (Object.keys(updateData).length > 0) {
			await orm(c).update(user).set(updateData).where(eq(user.userId, userId)).run();
		}
		const row = await this.selectById(c, userId);
		return {
			threadMode: row?.threadMode ?? 1,
			pushHideContent: row?.pushHideContent ?? 0,
			undoSendSeconds: Number(row?.undoSendSeconds ?? 10),
			autoAddContacts: Number(row?.autoAddContacts ?? 1),
			keyboardShortcuts: Number(row?.keyboardShortcuts ?? 1)
		};
	},

	async getAutoReply(c, userId) {
		const row = await this.selectById(c, userId);
		return {
			enabled: row?.autoReplyEnabled ?? 0,
			subject: row?.autoReplySubject || '',
			body: row?.autoReplyBody || '',
			start: row?.autoReplyStart || '',
			end: row?.autoReplyEnd || ''
		};
	},

	async setAutoReply(c, params, userId) {
		const enabled = Number(params?.enabled) ? 1 : 0;
		const subject = String(params?.subject || '').trim().slice(0, 200);
		const body = String(params?.body || '').trim().slice(0, 4000);
		const start = String(params?.start || '').trim();
		const end = String(params?.end || '').trim();

		const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
		if ((start && !dateRegex.test(start)) || (end && !dateRegex.test(end))) {
			throw new BizError(t('invalidDateRange'));
		}
		if (start && end && start > end) {
			throw new BizError(t('invalidDateRange'));
		}
		if (enabled === 1 && !body) {
			throw new BizError(t('emptyAutoReplyBody'));
		}

		await orm(c).update(user).set({
			autoReplyEnabled: enabled,
			autoReplySubject: subject,
			autoReplyBody: body,
			autoReplyStart: start,
			autoReplyEnd: end
		}).where(eq(user.userId, userId)).run();

		return { enabled, subject, body, start, end };
	},

	selectByEmail(c, email) {
		return orm(c).select().from(user).where(
			and(
				eq(user.email, email),
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	async insert(c, params) {
		const { userId } = await orm(c).insert(user).values({ ...params }).returning().get();
		return userId;
	},

	selectByEmailIncludeDel(c, email) {
		return orm(c).select().from(user).where(sql`${user.email} COLLATE NOCASE = ${email}`).get();
	},

	selectByIdIncludeDel(c, userId) {
		return orm(c).select().from(user).where(eq(user.userId, userId)).get();
	},

	selectById(c, userId) {
		return orm(c).select().from(user).where(
			and(
				eq(user.userId, userId),
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	async delete(c, userId) {
		await orm(c).update(user).set({ isDel: isDel.DELETE }).where(eq(user.userId, userId)).run();
		await c.env.kv.delete(kvConst.AUTH_INFO + userId)
	},

	async physicsDelete(c, params) {
		let { userIds } = params;
		userIds = userIds.split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
		await accountService.physicsDeleteByUserIds(c, userIds);
		await oauthService.deleteByUserIds(c, userIds);
		await draftService.deleteAllByUserIds(c, userIds).catch(() => {});
		if (userIds.length > 0) {
			await orm(c).delete(contact).where(inArray(contact.userId, userIds)).run().catch(() => {});
			await orm(c).delete(replyTemplate).where(inArray(replyTemplate.userId, userIds)).run().catch(() => {});
		}
		await orm(c).delete(user).where(inArray(user.userId, userIds)).run();
		const actorId = c.get?.('user')?.userId || 0;
		await auditService.record(c, {
			userId: userIds[0] || 0,
			actorId,
			action: 'admin_user_delete',
			target: userIds.join(','),
			detail: { count: userIds.length }
		});
	},

	async list(c, params) {

		let { num, size, email, timeSort, status } = params;

		size = Number(size);
		num = Number(num);
		timeSort = Number(timeSort);
		params.isDel = Number(params.isDel);
		if (size > 50) {
			size = 50;
		}

		num = (num - 1) * size;

		const conditions = [];

		if (status > -1) {
			conditions.push(eq(user.status, status));
			conditions.push(eq(user.isDel, isDel.NORMAL));
		}


		if (email) {
			conditions.push(sql`${user.email} COLLATE NOCASE LIKE ${'%'+ email + '%'}`);
		}


		if (params.isDel) {
			conditions.push(eq(user.isDel, params.isDel));
		}


		const query = orm(c).select({
			...user,
			username: oauth.username,
			trustLevel: oauth.trustLevel,
			avatar: oauth.avatar,
			name: oauth.name
		}).from(user).leftJoin(oauth, eq(oauth.userId, user.userId))
			.where(and(...conditions));


		if (timeSort) {
			query.orderBy(asc(user.userId));
		} else {
			query.orderBy(desc(user.userId));
		}

		const list = await query.limit(size).offset(num);

		const { total } = await orm(c)
			.select({ total: count() })
			.from(user)
			.where(and(...conditions)).get();
		const userIds = list.map(user => user.userId);

		const types = [...new Set(list.map(user => user.type))];

		const [emailCounts, delEmailCounts, sendCounts, delSendCounts, accountCounts, delAccountCounts, roleList, roleQuotaRows] = await Promise.all([
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.RECEIVE),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.RECEIVE, isDel.DELETE),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.SEND),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.SEND, isDel.DELETE),
			accountService.selectUserAccountCountList(c, userIds),
			accountService.selectUserAccountCountList(c, userIds, isDel.DELETE),
			roleService.selectByIdsHasPermKey(c, types,'email:send'),
			types.length > 0 ? orm(c).select({ roleId: role.roleId, storageLimit: role.storageLimit }).from(role).where(inArray(role.roleId, types)).all() : Promise.resolve([])
		]);

		const storageLimitMap = Object.fromEntries((roleQuotaRows || []).map(r => [r.roleId, Number(r.storageLimit || 0)]));

		const receiveMap = Object.fromEntries(emailCounts.map(item => [item.userId, item.count]));
		const sendMap = Object.fromEntries(sendCounts.map(item => [item.userId, item.count]));
		const accountMap = Object.fromEntries(accountCounts.map(item => [item.userId, item.count]));

		const delReceiveMap = Object.fromEntries(delEmailCounts.map(item => [item.userId, item.count]));
		const delSendMap = Object.fromEntries(delSendCounts.map(item => [item.userId, item.count]));
		const delAccountMap = Object.fromEntries(delAccountCounts.map(item => [item.userId, item.count]));

		for (const user of list) {

			const userId = user.userId;

			user.receiveEmailCount = receiveMap[userId] || 0;
			user.sendEmailCount = sendMap[userId] || 0;
			user.accountCount = accountMap[userId] || 0;

			user.delReceiveEmailCount = delReceiveMap[userId] || 0;
			user.delSendEmailCount = delSendMap[userId] || 0;
			user.delAccountCount = delAccountMap[userId] || 0;

			const roleIndex = roleList.findIndex(roleRow => user.type === roleRow.roleId);
			let sendAction = {};

			if (roleIndex > -1) {
				sendAction.sendType = roleList[roleIndex].sendType;
				sendAction.sendCount = roleList[roleIndex].sendCount;
				sendAction.hasPerm = true;
			} else {
				sendAction.hasPerm = false;
			}

			if (user.email === c.env.admin) {
				sendAction.sendType = constant.ADMIN_ROLE.sendType;
				sendAction.sendCount = constant.ADMIN_ROLE.sendCount;
				sendAction.hasPerm = true;
				user.type = 0
			}

			user.storageUsed = Number(user.storageUsed || 0);
			user.storageLimit = user.email === c.env.admin ? 0 : (storageLimitMap[user.type] || 0);
			user.totpEnabled = Number(user.totpEnabled || 0);
			delete user.totpSecret;
			delete user.recoveryCodes;
			user.sendAction = sendAction;
		}

		return { list, total };
	},

	async updateUserInfo(c, userId, recordCreateIp = false) {



		const activeIp = reqUtils.getIp(c);

		const {os, browser, device} = reqUtils.getUserAgent(c);

		const params = {
			os,
			browser,
			device,
			activeIp,
			activeTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
		};

		if (recordCreateIp) {
			params.createIp = activeIp;
		}

		await orm(c)
			.update(user)
			.set(params)
			.where(eq(user.userId, userId))
			.run();
	},

	async setPwd(c, params) {

		const { password, userId } = params || {};
		if (!password || password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		await orm(c).update(user).set({ password: hash, salt: salt }).where(eq(user.userId, userId)).run();
		await c.env.kv.delete(KvConst.AUTH_INFO + userId);
		const actorId = c.get?.('user')?.userId || 0;
		await auditService.record(c, {
			userId,
			actorId,
			action: 'admin_user_reset_pwd',
			target: String(userId)
		});
	},

	async setStatus(c, params) {

		const { status, userId } = params;

		await orm(c)
			.update(user)
			.set({ status })
			.where(eq(user.userId, userId))
			.run();

		if (status === userConst.status.BAN) {
			await c.env.kv.delete(KvConst.AUTH_INFO + userId);
		}
		const actorId = c.get?.('user')?.userId || 0;
		await auditService.record(c, {
			userId,
			actorId,
			action: 'admin_user_update_status',
			target: String(userId),
			detail: { status }
		});
	},

	async setType(c, params) {

		const { type, userId } = params;

		const roleRow = await roleService.selectById(c, type);

		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.userId, userId))
			.run();

		const actorId = c.get?.('user')?.userId || 0;
		await auditService.record(c, {
			userId,
			actorId,
			action: 'admin_user_update_role',
			target: String(userId),
			detail: { roleId: type, roleName: roleRow.name }
		});
	},

	async incrUserSendCount(c, quantity, userId) {
		await orm(c).update(user).set({
			sendCount: sql`${user.sendCount}
	  +
	  ${quantity}`
		}).where(eq(user.userId, userId)).run();
	},

	async updateAllUserType(c, type, curType) {
		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.type, curType))
			.run();
	},

	async add(c, params) {

		const { email, type, password } = params;

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		const accountRow = await accountService.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		const role = roleService.selectById(c, type);

		if (!role) {
			throw new BizError(t('roleNotExist'));
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		const userId = await userService.insert(c, { email, password: hash, salt, type });

		await userService.updateUserInfo(c, userId, true);

		await accountService.insert(c, { userId: userId, email, type, name: emailUtils.getName(email) });
		const actorId = c.get?.('user')?.userId || 0;
		await auditService.record(c, {
			userId,
			actorId,
			action: 'admin_user_add',
			target: email,
			detail: { roleId: type }
		});
	},

	async resetDaySendCount(c) {
		const roleList = await roleService.selectByIdsAndSendType(c, 'email:send', roleConst.sendType.DAY);
		const roleIds = roleList.map(action => action.roleId);
		await orm(c).update(user).set({ sendCount: 0 }).where(inArray(user.type, roleIds)).run();
	},

	async resetSendCount(c, params) {
		await orm(c).update(user).set({ sendCount: 0 }).where(eq(user.userId, params.userId)).run();
	},

	async restore(c, params) {
		const { userId, type } = params
		await orm(c)
			.update(user)
			.set({ isDel: isDel.NORMAL })
			.where(eq(user.userId, userId))
			.run();
		const userRow = await this.selectById(c, userId);
		await accountService.restoreByEmail(c, userRow.email);

		if (type) {
			await emailService.restoreByUserId(c, userId);
			await accountService.restoreByUserId(c, userId);
		}
		const actorId = c.get?.('user')?.userId || 0;
		await auditService.record(c, {
			userId,
			actorId,
			action: 'admin_user_restore',
			target: userRow?.email || String(userId)
		});

	},

	listByRegKeyId(c, regKeyId) {
		return orm(c)
			.select({email: user.email,createTime: user.createTime})
			.from(user)
			.where(eq(user.regKeyId, regKeyId))
			.orderBy(desc(user.userId))
			.all();
	}
};

export default userService;
