import orm from '../entity/orm';
import email from '../entity/email';
import { attConst, emailConst, isDel, settingConst } from '../const/entity-const';
import { and, desc, eq, gt, inArray, lt, count, asc, sql, ne, or, like, lte, gte } from 'drizzle-orm';
import { star } from '../entity/star';
import settingService from './setting-service';
import accountService from './account-service';
import BizError from '../error/biz-error';
import emailUtils from '../utils/email-utils';
import fileUtils from '../utils/file-utils';
import { Resend } from 'resend';
import attService from './att-service';
import { parseHTML } from 'linkedom';
import userService from './user-service';
import roleService from './role-service';
import user from '../entity/user';
import starService from './star-service';
import dayjs from 'dayjs';
import kvConst from '../const/kv-const';
import { t } from '../i18n/i18n'
import domainUtils from '../utils/domain-uitls';
import account from "../entity/account";
import { att } from '../entity/att';
import telegramService from './telegram-service';
import verifyUtils from '../utils/verify-utils';
import r2Service from './r2-service';
import rateLimit from '../utils/rate-limit';
import permService from './perm-service';
import userBlockService from './user-block-service';
import ftsUtils from '../utils/fts-utils';
import autoReplyService from './auto-reply-service';
import labelService from './label-service';
import filterRuleService from './filter-rule-service';
import storageService, { calcEmailBytes } from './storage-service';
import pushService from './push-service';
import auditService from './audit-service';
import contactService from './contact-service';
import draftService from './draft-service';
import { v4 as uuidv4 } from 'uuid';

function toUtcSqlTimestamp(ms = Date.now()) {
	return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

function parseSendAtMs(raw) {
	if (raw === undefined || raw === null || raw === '') {
		return null;
	}
	if (typeof raw === 'number') {
		return Number.isFinite(raw) ? raw : NaN;
	}
	const str = String(raw).trim();
	if (!str) return null;
	if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
		return Date.parse(str.replace(' ', 'T') + 'Z');
	}
	return Date.parse(str);
}

function parseStoredAddresses(json) {
	try {
		const arr = typeof json === 'string' ? JSON.parse(json || '[]') : (json || []);
		return arr.map(item => item?.address).filter(Boolean);
	} catch (_) {
		return [];
	}
}

function normalizeEmailIds(raw) {
	let items = [];
	if (Array.isArray(raw)) {
		items = raw;
	} else if (typeof raw === 'string') {
		items = raw.split(',');
	} else if (typeof raw === 'number') {
		items = [raw];
	}
	const seen = new Set();
	const ids = [];
	for (const item of items) {
		const num = Number(item);
		if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
			seen.add(num);
			ids.push(num);
		}
	}
	return ids;
}

function extractMessageIds(inReplyTo, relation) {
	const parts = [];
	if (inReplyTo) {
		parts.push(String(inReplyTo));
	}
	if (Array.isArray(relation)) {
		parts.push(relation.join(' '));
	} else if (relation) {
		parts.push(String(relation));
	}
	const seen = new Set();
	const result = [];
	for (const token of parts.join(' ').trim().split(/\s+/)) {
		const cleaned = token.trim();
		if (cleaned && !seen.has(cleaned)) {
			seen.add(cleaned);
			result.push(cleaned);
		}
	}
	return result;
}

function mapRawEmailRow(row) {
	return {
		emailId: row.email_id,
		sendEmail: row.send_email,
		name: row.name,
		accountId: row.account_id,
		userId: row.user_id,
		subject: row.subject,
		code: row.code,
		text: row.text,
		content: row.content,
		cc: row.cc,
		bcc: row.bcc,
		recipient: row.recipient,
		toEmail: row.to_email,
		toName: row.to_name,
		inReplyTo: row.in_reply_to,
		relation: row.relation,
		messageId: row.message_id,
		type: row.type,
		status: row.status,
		resendEmailId: row.resend_email_id,
		message: row.message,
		unread: row.thread_unread != null ? Number(row.thread_unread) : row.unread,
		createTime: row.create_time,
		isDel: row.is_del,
		delTime: row.del_time ?? null,
		folder: row.folder || emailConst.folder.INBOX,
		threadId: row.thread_id ?? row.email_id,
		sendAt: row.send_at ?? null,
		isUndoSend: Number(row.is_undo_send || 0),
		snoozeUntil: row.snooze_until != null ? Number(row.snooze_until) : null,
		snoozeReturnedAt: row.snooze_returned_at != null ? Number(row.snooze_returned_at) : null,
		starId: row.star_id ?? null,
		isStar: row.star_id != null ? 1 : 0,
		threadCount: row.thread_count != null ? Number(row.thread_count) : 1
	};
}

function shouldExpandThread(params) {
	if (params?.expandThread !== undefined) {
		return params.expandThread === true || Number(params.expandThread) === 1;
	}
	if (params?.threadMode !== undefined) {
		return params.threadMode === true || Number(params.threadMode) === 1;
	}
	return false;
}

//规范化收件地址列表：去空格、转小写去重、排除已出现在 exclude 中的地址
export function normalizeAddressList(list, exclude = []) {
	if (!Array.isArray(list)) {
		list = list ? [list] : [];
	}
	const seen = new Set(exclude.map(item => item.toLowerCase()));
	const result = [];
	for (let item of list) {
		item = String(item || '').trim();
		if (!item) continue;
		if (!verifyUtils.isEmail(item)) {
			throw new BizError(t('notEmail') + `: ${item}`);
		}
		const key = item.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(item);
	}
	return result;
}

function toAddressJson(list) {
	return JSON.stringify(list.map(address => ({ address, name: '' })));
}

const emailService = {

	async list(c, params, userId) {

		let { emailId, type, accountId, size, timeSort, allReceive, threadMode, labelId } = params;

		size = Number(size) || 20;
		emailId = Number(emailId);
		timeSort = Number(timeSort);
		accountId = Number(accountId);
		allReceive = Number(allReceive);
		const hasExplicitType = type !== undefined && type !== null && type !== '';
		type = Number(type);
		labelId = Number(labelId) || 0;

		if (size > 50) {
			size = 50;
		}

		if (!emailId) {

			if (timeSort) {
				emailId = 0;
			} else {
				emailId = 9999999999;
			}

		}

		// Label-filtered view (non-deleted, non-spam emails carrying the user's label)
		if (labelId > 0) {
			const ownedLabel = await labelService.selectByIdForUser(c, labelId, userId);
			if (!ownedLabel) {
				return {
					list: [],
					total: 0,
					latestEmail: { emailId: 0, accountId: accountId || 0, userId }
				};
			}

			let useLabelThreadMode = false;
			if (threadMode !== undefined && threadMode !== '') {
				useLabelThreadMode = Boolean(Number(threadMode));
			} else {
				const userRow = await userService.selectById(c, userId);
				useLabelThreadMode = (userRow?.threadMode ?? 1) !== 0;
			}

			const cursorOp = timeSort ? '>' : '<';
			const orderDir = timeSort ? 'ASC' : 'DESC';
			const typeSql = hasExplicitType && (type === emailConst.type.RECEIVE || type === emailConst.type.SEND)
				? 'AND e.type = ?'
				: '';
			const typeBindings = typeSql ? [type] : [];

			if (useLabelThreadMode) {
				const listSql = `
					WITH labeled_threads AS (
						SELECT
							COALESCE(e.thread_id, e.email_id) AS tid,
							MAX(e.email_id) AS latest_email_id
						FROM email e
						JOIN email_label el ON el.email_id = e.email_id AND el.user_id = ? AND el.label_id = ?
						WHERE e.user_id = ?
							AND e.is_del = 0
							AND e.folder != 'spam'
							AND e.status NOT IN (?, ?)
							${typeSql}
						GROUP BY COALESCE(e.thread_id, e.email_id)
					)
					SELECT
						e.*,
						s.star_id,
						(
							SELECT COUNT(*)
							FROM email te
							WHERE te.user_id = ?
								AND te.is_del = 0
								AND te.status NOT IN (?, ?)
								AND te.folder != 'spam'
								AND COALESCE(te.thread_id, te.email_id) = lt.tid
						) AS thread_count,
						(
							SELECT MIN(te.unread)
							FROM email te
							WHERE te.user_id = ?
								AND te.is_del = 0
								AND te.folder != 'spam'
								AND te.status NOT IN (?, ?)
								AND COALESCE(te.thread_id, te.email_id) = lt.tid
						) AS thread_unread
					FROM labeled_threads lt
					JOIN email e ON e.email_id = lt.latest_email_id
					LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?
					WHERE e.email_id ${cursorOp} ?
					ORDER BY e.email_id ${orderDir}
					LIMIT ?
				`;

				const totalSql = `
					SELECT COUNT(*) AS total FROM (
						SELECT COALESCE(e.thread_id, e.email_id) AS tid
						FROM email e
						JOIN email_label el ON el.email_id = e.email_id AND el.user_id = ? AND el.label_id = ?
						WHERE e.user_id = ?
							AND e.is_del = 0
							AND e.folder != 'spam'
							AND e.status NOT IN (?, ?)
							${typeSql}
						GROUP BY COALESCE(e.thread_id, e.email_id)
					)
				`;

				const [listRes, totalRow] = await Promise.all([
					c.env.db.prepare(listSql).bind(
						userId, labelId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...typeBindings,
						userId, emailConst.status.SAVING, emailConst.status.SCHEDULED,
						userId, emailConst.status.SAVING, emailConst.status.SCHEDULED,
						userId, emailId, size
					).all(),
					c.env.db.prepare(totalSql).bind(
						userId, labelId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...typeBindings
					).first()
				]);

				const list = (listRes.results || []).map(mapRawEmailRow);
				await this.emailAddAtt(c, list);
				return {
					list,
					total: Number(totalRow?.total || 0),
					latestEmail: list[0] || { emailId: 0, accountId: accountId || 0, userId }
				};
			}

			const listSql = `
				SELECT e.*, s.star_id
				FROM email e
				JOIN email_label el ON el.email_id = e.email_id AND el.user_id = ? AND el.label_id = ?
				LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?
				WHERE e.user_id = ?
					AND e.is_del = 0
					AND e.folder != 'spam'
					AND e.status NOT IN (?, ?)
					${typeSql}
					AND e.email_id ${cursorOp} ?
				ORDER BY e.email_id ${orderDir}
				LIMIT ?
			`;
			const totalSql = `
				SELECT COUNT(*) AS total
				FROM email e
				JOIN email_label el ON el.email_id = e.email_id AND el.user_id = ? AND el.label_id = ?
				WHERE e.user_id = ?
					AND e.is_del = 0
					AND e.folder != 'spam'
					AND e.status NOT IN (?, ?)
					${typeSql}
			`;

			const [listRes, totalRow] = await Promise.all([
				c.env.db.prepare(listSql).bind(
					userId, labelId, userId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...typeBindings, emailId, size
				).all(),
				c.env.db.prepare(totalSql).bind(
					userId, labelId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...typeBindings
				).first()
			]);

			const list = (listRes.results || []).map(mapRawEmailRow);
			await this.emailAddAtt(c, list);
			return {
				list,
				total: Number(totalRow?.total || 0),
				latestEmail: list[0] || { emailId: 0, accountId: accountId || 0, userId }
			};
		}

		if (isNaN(allReceive)) {
			let accountRow = await accountService.selectById(c, accountId);
			allReceive = accountRow?.allReceive ?? 0;
		}

		const isReceive = type === emailConst.type.RECEIVE;

		let useThreadMode = false;
		if (isReceive) {
			if (threadMode !== undefined && threadMode !== '') {
				useThreadMode = Boolean(Number(threadMode));
			} else {
				const userRow = await userService.selectById(c, userId);
				useThreadMode = (userRow?.threadMode ?? 1) !== 0;
			}
		}

		const latestEmailConditions = [
			allReceive ? eq(1, 1) : eq(email.accountId, accountId),
			eq(email.userId, userId),
			eq(email.type, type),
			eq(email.isDel, isDel.NORMAL)
		];
		if (isReceive) {
			latestEmailConditions.push(eq(email.folder, emailConst.folder.INBOX));
		} else {
			latestEmailConditions.push(ne(email.status, emailConst.status.SCHEDULED));
		}

		const latestEmailQuery = orm(c).select().from(email).where(and(...latestEmailConditions))
			.orderBy(desc(email.emailId)).limit(1).get();

		const nowMs = Date.now();
		const isFirstPage = !Number(params.emailId);
		const reminderCutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000;

		const fetchReminders = async () => {
			if (!isReceive || !isFirstPage) return [];
			const accSql = allReceive ? '' : 'AND e.account_id = ?';
			const accBinds = allReceive ? [] : [accountId];
			const rRes = await c.env.db.prepare(`
				SELECT e.*, s.star_id
				FROM email e
				LEFT JOIN account a ON a.account_id = e.account_id
				LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?
				WHERE e.user_id = ?
					AND e.type = ?
					AND e.is_del = 0
					AND e.folder = 'inbox'
					AND a.is_del = 0
					AND (e.snooze_until IS NULL OR e.snooze_until <= ?)
					AND e.snooze_returned_at IS NOT NULL
					AND e.snooze_returned_at >= ?
					${accSql}
				ORDER BY e.snooze_returned_at DESC, e.email_id DESC
				LIMIT 50
			`).bind(userId, userId, emailConst.type.RECEIVE, nowMs, reminderCutoffMs, ...accBinds).all();
			const remRows = (rRes.results || []).map(mapRawEmailRow);
			if (remRows.length > 0) {
				await this.emailAddAtt(c, remRows);
			}
			return remRows;
		};

		const fetchUnreadCount = async () => {
			if (!isReceive) return 0;
			const row = await c.env.db.prepare(`
				SELECT COUNT(*) AS cnt
				FROM email e
				LEFT JOIN account a ON a.account_id = e.account_id
				WHERE e.user_id = ?
					AND e.type = ?
					AND e.is_del = 0
					AND e.folder = 'inbox'
					AND a.is_del = 0
					AND e.unread = 0
					AND (e.snooze_until IS NULL OR e.snooze_until <= ?)
			`).bind(userId, emailConst.type.RECEIVE, nowMs).first();
			return Number(row?.cnt || 0);
		};

		if (useThreadMode) {
			const accountFilterSql = allReceive ? '' : 'AND e.account_id = ?';
			const accountFilterBindings = allReceive ? [] : [accountId];
			const cursorOp = timeSort ? '>' : '<';
			const orderDir = timeSort ? 'ASC' : 'DESC';

			const listSql = `
				WITH inbox_threads AS (
					SELECT
						COALESCE(e.thread_id, e.email_id) AS tid,
						MAX(e.email_id) AS latest_email_id
					FROM email e
					LEFT JOIN account a ON a.account_id = e.account_id
					WHERE e.user_id = ?
						AND e.type = ?
						AND e.is_del = 0
						AND e.folder = 'inbox'
						AND a.is_del = 0
						AND (e.snooze_until IS NULL OR e.snooze_until <= ?)
						${accountFilterSql}
					GROUP BY COALESCE(e.thread_id, e.email_id)
					HAVING MAX(CASE WHEN e.snooze_returned_at IS NOT NULL AND e.snooze_returned_at >= ? THEN 1 ELSE 0 END) = 0
				)
				SELECT
					e.*,
					s.star_id,
					(
						SELECT COUNT(*)
						FROM email te
						WHERE te.user_id = ?
							AND te.is_del = 0
							AND te.status != ?
							AND te.folder != 'spam'
							AND COALESCE(te.thread_id, te.email_id) = it.tid
					) AS thread_count,
					(
						SELECT MIN(te.unread)
						FROM email te
						WHERE te.user_id = ?
							AND te.type = ?
							AND te.is_del = 0
							AND te.folder = 'inbox'
							AND (te.snooze_until IS NULL OR te.snooze_until <= ?)
							AND COALESCE(te.thread_id, te.email_id) = it.tid
					) AS thread_unread
				FROM inbox_threads it
				JOIN email e ON e.email_id = it.latest_email_id
				LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?
				WHERE e.email_id ${cursorOp} ?
				ORDER BY e.email_id ${orderDir}
				LIMIT ?
			`;

			const totalSql = `
				SELECT COUNT(*) AS total FROM (
					SELECT COALESCE(e.thread_id, e.email_id) AS tid
					FROM email e
					LEFT JOIN account a ON a.account_id = e.account_id
					WHERE e.user_id = ?
						AND e.type = ?
						AND e.is_del = 0
						AND e.folder = 'inbox'
						AND a.is_del = 0
						AND (e.snooze_until IS NULL OR e.snooze_until <= ?)
						${accountFilterSql}
					GROUP BY COALESCE(e.thread_id, e.email_id)
				)
			`;

			const [listRes, totalRow, latestEmailRaw, reminders, unreadCount] = await Promise.all([
				c.env.db.prepare(listSql).bind(
					userId,
					emailConst.type.RECEIVE,
					nowMs,
					...accountFilterBindings,
					reminderCutoffMs,
					userId,
					emailConst.status.SAVING,
					userId,
					emailConst.type.RECEIVE,
					nowMs,
					userId,
					emailId,
					size
				).all(),
				c.env.db.prepare(totalSql).bind(
					userId,
					emailConst.type.RECEIVE,
					nowMs,
					...accountFilterBindings
				).first(),
				latestEmailQuery,
				fetchReminders(),
				fetchUnreadCount()
			]);

			const list = (listRes.results || []).map(mapRawEmailRow);
			await this.emailAddAtt(c, list);

			const latestEmail = latestEmailRaw || {
				emailId: 0,
				accountId: accountId,
				userId: userId,
			};

			return { list, reminders, unreadCount, total: Number(totalRow?.total || 0), latestEmail };
		}

		const baseConditions = [
			allReceive ? eq(1, 1) : eq(email.accountId, accountId),
			eq(email.userId, userId),
			eq(email.type, type),
			eq(email.isDel, isDel.NORMAL),
			eq(account.isDel, isDel.NORMAL)
		];
		const listConditions = [...baseConditions];
		if (isReceive) {
			baseConditions.push(eq(email.folder, emailConst.folder.INBOX));
			baseConditions.push(sql`(${email.snoozeUntil} IS NULL OR ${email.snoozeUntil} <= ${nowMs})`);
			listConditions.push(eq(email.folder, emailConst.folder.INBOX));
			listConditions.push(sql`(${email.snoozeUntil} IS NULL OR ${email.snoozeUntil} <= ${nowMs})`);
			listConditions.push(sql`(${email.snoozeReturnedAt} IS NULL OR ${email.snoozeReturnedAt} < ${reminderCutoffMs})`);
		} else {
			baseConditions.push(ne(email.status, emailConst.status.SCHEDULED));
			listConditions.push(ne(email.status, emailConst.status.SCHEDULED));
		}

		const query = orm(c)
			.select({
				...email,
				starId: star.starId
			})
			.from(email)
			.leftJoin(
				star,
				and(
					eq(star.emailId, email.emailId),
					eq(star.userId, userId)
				)
			).leftJoin(
				account,
				eq(account.accountId, email.accountId)
			)
			.where(
				and(
					...listConditions,
					timeSort ? gt(email.emailId, emailId) : lt(email.emailId, emailId)
				)
			);

		if (timeSort) {
			query.orderBy(asc(email.emailId));
		} else {
			query.orderBy(desc(email.emailId));
		}

		const listQuery = query.limit(size).all();

		const totalQuery = orm(c).select({ total: count() }).from(email)
			.leftJoin(
				account,
				eq(account.accountId, email.accountId)
			)
			.where(and(...baseConditions))
			.get();

		let [list, totalRow, latestEmail, reminders, unreadCount] = await Promise.all([
			listQuery,
			totalQuery,
			latestEmailQuery,
			fetchReminders(),
			fetchUnreadCount()
		]);

		list = list.map(item => ({
			...item,
			isStar: item.starId != null ? 1 : 0,
			threadCount: 1
		}));

		await this.emailAddAtt(c, list);

		if (!latestEmail) {
			latestEmail = {
				emailId: 0,
				accountId: accountId,
				userId: userId,
			}
		}

		return { list, reminders, unreadCount, total: totalRow.total, latestEmail };
	},

	async resolveOwnedRows(c, userId, ids, { expandThread = false, folder = null, isDelFilter = isDel.NORMAL } = {}) {
		if (!ids || ids.length === 0) {
			return [];
		}

		const ownedRows = await orm(c)
			.select({
				emailId: email.emailId,
				threadId: email.threadId,
				sendEmail: email.sendEmail,
				type: email.type,
				folder: email.folder
			})
			.from(email)
			.where(and(eq(email.userId, userId), inArray(email.emailId, ids)))
			.all();

		if (ownedRows.length === 0 || !expandThread) {
			return ownedRows;
		}

		const threadIds = [...new Set(ownedRows.map(r => r.threadId || r.emailId))];
		const conditions = [
			eq(email.userId, userId),
			ne(email.status, emailConst.status.SAVING),
			inArray(sql`COALESCE(${email.threadId}, ${email.emailId})`, threadIds)
		];

		if (isDelFilter !== null) {
			conditions.push(eq(email.isDel, isDelFilter));
		}

		if (folder !== null) {
			conditions.push(eq(email.folder, folder));
		}

		const expandedRows = await orm(c)
			.select({
				emailId: email.emailId,
				threadId: email.threadId,
				sendEmail: email.sendEmail,
				type: email.type,
				folder: email.folder
			})
			.from(email)
			.where(and(...conditions))
			.all();

		return expandedRows.length > 0 ? expandedRows : ownedRows;
	},

	async delete(c, params, userId) {
		const emailIdList = normalizeEmailIds(params?.emailIds);
		if (emailIdList.length === 0) return;
		const expand = shouldExpandThread(params);
		const targetRows = await this.resolveOwnedRows(c, userId, emailIdList, {
			expandThread: expand,
			folder: expand ? emailConst.folder.INBOX : null,
			isDelFilter: isDel.NORMAL
		});
		const targetIds = targetRows.map(r => r.emailId);
		if (targetIds.length === 0) return;
		await orm(c).update(email).set({
			isDel: isDel.DELETE,
			delTime: toUtcSqlTimestamp(),
			snoozeReturnedAt: null,
			snoozeUntil: null
		}).where(
			and(
				eq(email.userId, userId),
				inArray(email.emailId, targetIds)))
			.run();
	},

	async resolveThreadId(c, userId, inReplyTo, relation) {
		if (!userId) return null;
		const candidateIds = extractMessageIds(inReplyTo, relation);
		if (candidateIds.length === 0) return null;

		const matched = await orm(c)
			.select({ emailId: email.emailId, threadId: email.threadId })
			.from(email)
			.where(
				and(
					eq(email.userId, userId),
					inArray(email.messageId, candidateIds)
				)
			)
			.orderBy(asc(email.emailId))
			.limit(1)
			.get();

		return matched ? (matched.threadId || matched.emailId) : null;
	},

	async receive(c, params, cidAttList, r2domain) {
		params.content = this.imgReplace(params.content, cidAttList, r2domain);
		if (Array.isArray(params.relation)) {
			params.relation = params.relation.join(' ');
		}
		if (!params.folder) {
			params.folder = emailConst.folder.INBOX;
		}
		if (params.userId) {
			const resolved = await this.resolveThreadId(c, params.userId, params.inReplyTo, params.relation);
			if (resolved) {
				params.threadId = resolved;
			}
		}
		const emailRow = await orm(c).insert(email).values({ ...params }).returning().get();
		if (!emailRow.threadId) {
			await orm(c).update(email).set({ threadId: emailRow.emailId }).where(eq(email.emailId, emailRow.emailId)).run();
			emailRow.threadId = emailRow.emailId;
		}
		return emailRow;
	},

	//邮件发送
	async send(c, params, userId, options = {}) {

		const isAutoReply = Boolean(options?.isAutoReply);
		const isFilterForward = Boolean(options?.isFilterForward);

		if (!isAutoReply) {
			await rateLimit.assertSendAllowed(c, userId);
		}

		let {
			accountId, //发送账号id
			name, //发件人名字
			sendType, //发件类型
			emailId, //邮件id，如果是回复邮件会带
			receiveEmail, //收件人邮箱
			cc = [], //抄送
			bcc = [], //密送
			forwardAttIds = [], //转发时附带的原邮件附件id
			text, //邮件纯文本
			content, //邮件内容
			subject, //邮件标题
			attachments = [], //附件
			sendAt = null, //定时发送时间
			undoSend = false,
			undoSeconds = null,
			draftId = 0
		} = params;

		let sendAtMs = isAutoReply ? null : parseSendAtMs(sendAt);
		if (sendAt !== null && sendAt !== undefined && sendAt !== '') {
			if (Number.isNaN(sendAtMs) || sendAtMs <= Date.now()) {
				throw new BizError(t('invalidScheduleTime'));
			}
		}
		let isScheduled = Boolean(sendAtMs);
		let isUndoSendFlag = 0;
		let effectiveUndoSeconds = 0;

		//规范化 To / Cc / Bcc，同一地址只保留在优先级最高的一栏
		receiveEmail = normalizeAddressList(receiveEmail);
		cc = normalizeAddressList(cc, receiveEmail);
		bcc = normalizeAddressList(bcc, [...receiveEmail, ...cc]);

		if (receiveEmail.length === 0) {
			throw new BizError(t('emptyEmail'));
		}

		//全部收件人（用于权限、计数、站内投递判断）
		const allRecipients = [...receiveEmail, ...cc, ...bcc];

		const { resendTokens, r2Domain, send, domainList } = await settingService.query(c);

		let { imageDataList, html } = await attService.toImageUrlHtml(c, content);

		//判断是否关闭发件功能（自动回复同样受系统开关限制）
		if (send === settingConst.send.CLOSE) {
			throw new BizError(t('disabledSend'), 403);
		}

		const userRow = await userService.selectById(c, userId);
		const roleRow = await roleService.selectById(c, userRow.type);

		if (!isAutoReply && !isScheduled && (undoSend || (undoSeconds !== null && Number(undoSeconds) > 0))) {
			const configuredSec = undoSeconds !== null && undoSeconds !== undefined
				? Number(undoSeconds)
				: Number(userRow?.undoSendSeconds ?? 10);
			if (Number.isFinite(configuredSec) && configuredSec > 0) {
				effectiveUndoSeconds = Math.min(30, Math.max(1, Math.floor(configuredSec)));
				sendAtMs = Date.now() + effectiveUndoSeconds * 1000;
				isScheduled = true;
				isUndoSendFlag = 1;
			}
		}

		//判断接收方是不是全部为站内邮箱
		const allInternal = allRecipients.every(email => {
			const domain = '@' + emailUtils.getDomain(email);
			return domainList.includes(domain);
		});

		if (c.env.admin !== userRow.email) {

			if (isAutoReply || isFilterForward) {
				const permKeys = await permService.userPermKeys(c, userId);
				if (!permKeys.includes('email:send')) {
					throw new BizError(t('unauthorized'), 403);
				}
			}

			//发件被禁用
			if (roleRow.sendType === 'ban') {
				throw new BizError(t('bannedSend'), 403);
			}

			//仅允许站内发件
			if (roleRow.sendType === 'internal' && !allInternal) {
				throw new BizError(t('onlyInternalSend'), 403);
			}

		}

		//如果不是管理员，权限设置了发送次数（自动回复也计入角色限额）
		if (c.env.admin !== userRow.email && roleRow.sendCount) {

			if (Number(userRow.sendCount) >= roleRow.sendCount) {
				if (roleRow.sendType === 'day') throw new BizError(t('daySendLimit'), 403);
				if (roleRow.sendType === 'count') throw new BizError(t('totalSendLimit'), 403);
			}

			if (Number(userRow.sendCount) + allRecipients.length > roleRow.sendCount) {
				if (roleRow.sendType === 'day') throw new BizError(t('daySendLack'), 403);
				if (roleRow.sendType === 'count') throw new BizError(t('totalSendLack'), 403);
			}

		}

		// 检查发件人存储配额（超限时阻止发送）
		const pendingSendBytes = calcEmailBytes(
			{ content: html, text },
			[
				...(imageDataList || []).map(img => ({ size: img.content?.byteLength ?? img.content?.length ?? 0 })),
				...(attachments || []).map(a => ({ size: a.size ?? (a.content ? Math.ceil(String(a.content).length * 0.75) : 0) }))
			]
		);
		await storageService.assertWithinQuota(c, userId, { userRow, roleRow, incomingBytes: pendingSendBytes });

		const accountRow = await accountService.selectById(c, accountId);

		if (!accountRow) {
			throw new BizError(t('senderAccountNotExist'));
		}

		if (accountRow.userId !== userId) {
			throw new BizError(t('sendEmailNotCurUser'));
		}

		if (c.env.admin !== userRow.email) {
			//用户没有这个域名的使用权限
			if(!roleService.hasAvailDomainPerm(roleRow.availDomain, accountRow.email)) {
				throw new BizError(t('noDomainPermSend'),403)
			}

		}

		const domain = emailUtils.getDomain(accountRow.email);
		const resendToken = resendTokens[domain];
		const useCloudflareEmail = !!c.env.email;

		//如果接收方存在站外邮箱，又没有发信服务
		if (!useCloudflareEmail && !resendToken && !allInternal) {
			throw new BizError(t('noSendProvider'));
		}

		//没有发件人名字自动截取
		if (!name) {
			name = emailUtils.getName(accountRow.email);
		}

		let emailRow = {
			messageId: null
		};

		//如果是回复或转发邮件，原邮件必须存在且属于当前用户
		if (sendType === 'reply' || (sendType === 'forward' && emailId)) {

			emailRow = await this.selectById(c, emailId);

			if (!emailRow || emailRow.userId !== userId) {
				throw new BizError(t('notExistEmailReply'));
			}

		}

		//转发时附带原邮件的附件（从存储中读取，前端无需重新上传）
		if (sendType === 'forward' && emailId && Array.isArray(forwardAttIds) && forwardAttIds.length > 0) {
			const ids = forwardAttIds.map(Number);
			const srcAttList = (await attService.selectByEmailIds(c, [emailRow.emailId]))
				.filter(attRow => ids.includes(attRow.attId));

			for (const attRow of srcAttList) {
				const obj = await r2Service.getObj(c, attRow.key);
				if (!obj) continue;
				const buff = obj instanceof ArrayBuffer ? obj : await obj.arrayBuffer();
				attachments.push({
					filename: attRow.filename,
					contentType: attRow.mimeType,
					type: attRow.mimeType,
					size: attRow.size,
					content: await this.toAttachmentBase64({ content: buff })
				});
			}
		}

		//先校验附件数量，避免邮件已发出后才报错
		if (attachments.length > 10) {
			throw new BizError(t('attLimit'));
		}

		if (imageDataList.length > 10) {
			throw new BizError(t('imageAttLimit'));
		}

		let sendResult = {};

		//回复时串联 References，保持会话线程
		const references = [emailRow.relation, emailRow.messageId].filter(Boolean).join(' ').trim();

		const extraHeaders = isAutoReply ? {
			'Auto-Submitted': 'auto-replied',
			'Precedence': 'auto_reply'
		} : null;

		const providerParams = {
			name,
			accountEmail: accountRow.email,
			receiveEmail,
			cc,
			bcc,
			subject,
			text,
			html,
			attachments: [...imageDataList, ...attachments],
			sendType,
			messageId: emailRow.messageId,
			references,
			extraHeaders
		};

		//存在站外邮箱时（非定时发送），立即通过发信服务发送
		if (!isScheduled && !allInternal) {

			if (useCloudflareEmail) {
				sendResult = await this.sendByCloudflareEmail(c, providerParams);
			} else {
				sendResult = await this.sendByResend(resendToken, providerParams);
			}

		}

		const { data, error } = sendResult;


		if (error) {
			throw new BizError(error.message);
		}

		imageDataList = imageDataList.map(item => ({...item, contentId: `<${item.contentId}>`}))

		//把图片标签cid标签切换会通用url
		html = this.imgReplace(html, imageDataList, r2Domain);

		//封装数据保存到数据库
		const emailData = {};
		emailData.sendEmail = accountRow.email;
		emailData.name = name;
		emailData.subject = subject;
		emailData.content = html;
		emailData.text = text;
		emailData.accountId = accountId;
		emailData.status = isScheduled
			? emailConst.status.SCHEDULED
			: (useCloudflareEmail ? emailConst.status.DELIVERED : emailConst.status.SENT);
		emailData.type = emailConst.type.SEND;
		emailData.userId = userId;
		emailData.resendEmailId = data?.id;
		emailData.messageId = `<${uuidv4()}@${domain}>`;
		emailData.folder = emailConst.folder.INBOX;
		if (isScheduled) {
			emailData.sendAt = toUtcSqlTimestamp(sendAtMs);
			emailData.isUndoSend = isUndoSendFlag;
		}

		const recipient = [];

		receiveEmail.forEach(item => {
			recipient.push({ address: item, name: '' });
		});

		emailData.recipient = JSON.stringify(recipient);
		emailData.cc = toAddressJson(cc);
		emailData.bcc = toAddressJson(bcc);

		if (sendType === 'reply') {
			emailData.inReplyTo = emailRow.messageId || '';
			emailData.relation = references;
			let senderThreadId = await this.resolveThreadId(c, userId, emailData.inReplyTo, emailData.relation);
			if (!senderThreadId && emailRow?.emailId) {
				senderThreadId = emailRow.threadId || emailRow.emailId;
			}
			if (senderThreadId) {
				emailData.threadId = senderThreadId;
			}
		}

		//如果权限有发送次数增加用户发送次数（定时发送推迟到真正发出时扣减；自动回复同样计入）
		if (!isScheduled && roleRow.sendCount && roleRow.sendType !== 'internal') {
			await userService.incrUserSendCount(c, allRecipients.length, userId);
		}

		//保存到数据库并返回结果
		const emailResult = await orm(c).insert(email).values(emailData).returning().get();
		if (!emailResult.threadId) {
			await orm(c).update(email).set({ threadId: emailResult.emailId }).where(eq(email.emailId, emailResult.emailId)).run();
			emailResult.threadId = emailResult.emailId;
		}

		//保存内嵌附件
		if (imageDataList.length > 0) {
			await attService.saveArticleAtt(c, imageDataList, userId, accountId, emailResult.emailId);
		}

		//保存普通附件（数量已在发送前校验）
		if (attachments?.length > 0) {
			await attService.saveSendAtt(c, attachments, userId, accountId, emailResult.emailId);
		}

		const attList = await attService.selectByEmailIds(c, [emailResult.emailId]);
		emailResult.attList = attList;

		// 更新发件人已用存储空间
		const allSenderAttsForQuota = await orm(c).select().from(att).where(eq(att.emailId, emailResult.emailId)).all();
		const senderSavedBytes = calcEmailBytes({ content: emailResult.content, text: emailResult.text }, allSenderAttsForQuota);
		await storageService.adjustUserStorage(c, userId, senderSavedBytes);

		if (draftId && Number(draftId) > 0) {
			await draftService.deleteByIds(c, [Number(draftId)], userId).catch(() => {});
		}

		if (isScheduled) {
			if (isUndoSendFlag === 1 && effectiveUndoSeconds > 0) {
				emailResult.undoSeconds = effectiveUndoSeconds;
				emailResult.isUndoSend = 1;
				// Only schedule waitUntil for short undo windows (<= 15s) to stay safely under
				// Cloudflare Workers' ~30s post-response waitUntil wall; longer windows (20-30s)
				// are safely dispatched by the 5-minute cron.
				if (effectiveUndoSeconds <= 15 && c?.executionCtx?.waitUntil) {
					const envRef = c.env;
					const scheduledId = emailResult.emailId;
					const delayMs = effectiveUndoSeconds * 1000;
					const dispatchTask = (async () => {
						await new Promise(resolve => setTimeout(resolve, delayMs));
						await emailService.claimAndDispatchScheduledEmail({ env: envRef }, scheduledId);
					})().catch(err => console.warn('[undo-send] delayed dispatch failed:', err?.message || err));
					c.executionCtx.waitUntil(dispatchTask);
				}
			}
			return [ emailResult ];
		}

		// Auto-add recipients to contacts if enabled
		if (!isAutoReply && Number(userRow?.autoAddContacts ?? 1) === 1) {
			await contactService.recordRecipients(c, userId, allRecipients);
		}

		//如果全是站内接收方，直接写入数据库（同时复制 EMBED 行以保护内嵌Logo引用计数）
		if (allInternal) {
			await this.HandleOnSiteEmail(c, allRecipients, emailResult, allSenderAttsForQuota, { isAutoReply, isFilterForward });
		}

		const dateStr = dayjs().format('YYYY-MM-DD');
		let daySendTotal = await c.env.kv.get(kvConst.SEND_DAY_COUNT + dateStr);

		//记录每天发件次数统计
		if (!daySendTotal) {
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(allRecipients.length), { expirationTtl: 60 * 60 * 24 });
		} else  {
			daySendTotal = Number(daySendTotal) + allRecipients.length
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(daySendTotal), { expirationTtl: 60 * 60 * 24 });
		}

		return [ emailResult ];
	},

	async sendByCloudflareEmail(c, params) {
		const sendForm = {
			from: { email: params.accountEmail, name: params.name },
			to: [...params.receiveEmail],
			subject: params.subject
		};

		if (params.text) {
			sendForm.text = params.text;
		}

		if (params.html) {
			sendForm.html = params.html;
		}

		if (params.cc?.length > 0) {
			sendForm.cc = [...params.cc];
		}

		if (params.bcc?.length > 0) {
			sendForm.bcc = [...params.bcc];
		}

		const attachments = await this.toCloudflareAttachments(params.attachments);
		if (attachments.length > 0) {
			sendForm.attachments = attachments;
		}

		const headers = {};
		if (params.sendType === 'reply' && params.messageId) {
			headers['in-reply-to'] = params.messageId;
			headers['references'] = params.references || params.messageId;
		}
		if (params.extraHeaders) {
			Object.assign(headers, params.extraHeaders);
		}
		if (Object.keys(headers).length > 0) {
			sendForm.headers = headers;
		}

		const result = await c.env.email.send(sendForm);

		return {
			data: {
				id: result.messageId
			}
		};
	},

	async sendByResend(resendToken, params) {
		const resend = new Resend(resendToken);

		const sendForm = {
			from: `${params.name} <${params.accountEmail}>`,
			to: [...params.receiveEmail],
			subject: params.subject,
			text: params.text,
			html: params.html,
			attachments: await this.toResendAttachments(params.attachments)
		};

		if (params.cc?.length > 0) {
			sendForm.cc = [...params.cc];
		}

		if (params.bcc?.length > 0) {
			sendForm.bcc = [...params.bcc];
		}

		const headers = {};
		if (params.sendType === 'reply' && params.messageId) {
			headers['in-reply-to'] = params.messageId;
			headers['references'] = params.references || params.messageId;
		}
		if (params.extraHeaders) {
			Object.assign(headers, params.extraHeaders);
		}
		if (Object.keys(headers).length > 0) {
			sendForm.headers = headers;
		}

		return await resend.emails.send(sendForm);
	},

	async toCloudflareAttachments(attachments) {
		const arrayBufferAttachments = await this.toArrayBufferAttachments(attachments);

		return arrayBufferAttachments.map(attachment => {
			const item = {
				content: attachment.content,
				filename: attachment.filename,
				type: attachment.mimeType || attachment.contentType || attachment.type || 'application/octet-stream',
				disposition: attachment.contentId ? 'inline' : 'attachment'
			};

			if (attachment.contentId) {
				item.contentId = attachment.contentId.replace(/^<|>$/g, '');
			}

			return item;
		});
	},

	async toResendAttachments(attachments = []) {
		const result = [];

		for (const attachment of attachments) {
			const content = await this.toAttachmentBase64(attachment);
			if (!content) {
				continue;
			}

			result.push({
				...attachment,
				content,
				contentType: attachment.contentType || attachment.mimeType || attachment.type || 'application/octet-stream'
			});
		}

		return result;
	},

	async toArrayBufferAttachments(attachments = []) {
		const result = [];

		for (const attachment of attachments) {
			const content = await this.toAttachmentArrayBuffer(attachment);
			if (!content) {
				continue;
			}

			result.push({ ...attachment, content });
		}

		return result;
	},

	async toAttachmentBase64(attachment) {
		let content = attachment.content;

		if (!content) {
			return null;
		}

		if (typeof content === 'string') {
			if (content.startsWith('data:')) {
				content = content.split(',')[1] || content;
			}
			return content.replace(/\s+/g, '');
		}

		const arrayBuffer = await this.toAttachmentArrayBuffer(attachment);
		if (!arrayBuffer) {
			return null;
		}

		const bytes = new Uint8Array(arrayBuffer);
		let binary = '';

		for (let i = 0; i < bytes.length; i += 0x8000) {
			binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		}

		return btoa(binary);
	},

	async toAttachmentArrayBuffer(attachment) {
		let content = attachment.content;

		if (!content) {
			return null;
		}

		if (content instanceof ArrayBuffer) {
			return content;
		}

		if (content instanceof Uint8Array) {
			return content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength);
		}

		if (typeof content === 'string') {
			if (content.startsWith('data:')) {
				content = content.split(',')[1] || content;
			}
			return fileUtils.base64ToUint8Array(content.replace(/\s+/g, '')).buffer;
		}

		return content;
	},

	//处理站内邮件发送
	async HandleOnSiteEmail(c, receiveEmail, sendEmailData, attList, options = {}) {

		const { noRecipient, blockAction } = await settingService.query(c);
		const isAutoReply = Boolean(options?.isAutoReply);
		const isFilterForward = Boolean(options?.isFilterForward);

		//查询所有收件人账号信息
		let accountList = await orm(c).select().from(account).where(inArray(account.email, receiveEmail)).all();

		//查询所有收件人权限身份
		const userIds = accountList.map(accountRow => accountRow.userId);
		let roleList = await roleService.selectByUserIds(c, userIds);

		//封装数据库准备保存到数据库
		const emailDataList = [];

		for (const emailAddr of receiveEmail) {

			//把发件人邮件改成收件
			const emailValues = {...sendEmailData}
			delete emailValues.attList;
			emailValues.status = emailConst.status.RECEIVE;
			emailValues.type = emailConst.type.RECEIVE;
			emailValues.toEmail = emailAddr;
			emailValues.toName = emailUtils.getName(emailAddr);
			emailValues.emailId = null;
			emailValues.threadId = null;
			emailValues.delTime = null;
			emailValues.unread = emailConst.unread.UNREAD;
			emailValues.folder = emailConst.folder.INBOX;
			//密送名单只保留在发件人的副本中，收件人看不到
			emailValues.bcc = '[]';

			const accountRow = accountList.find(accountRow => accountRow.email === emailAddr);

			//如果收件人存在就把邮件信息改成收件人的
			if (accountRow) {

				//设置给收件人保存
				emailValues.userId = accountRow.userId;
				emailValues.accountId = accountRow.accountId;
				emailValues.type = emailConst.type.RECEIVE;
				emailValues.status = emailConst.status.RECEIVE;

				const roleRow = roleList.find(roleRow => roleRow.userId === accountRow.userId);

				let { banEmail, availDomain } = roleRow || {};

				//如果收件人没有这个域名的使用权限和有邮件拦截，就把邮件改为拒收或垃圾箱状态
				if (emailAddr !== c.env.admin) {

					if (!roleService.hasAvailDomainPerm(availDomain, emailAddr)) {
						emailValues.status = emailConst.status.BOUNCED;
						emailValues.message = `The recipient <${emailAddr}> is not authorized to use this domain.`;
					} else if (roleService.isBanEmail(banEmail, sendEmailData.sendEmail)) {
						if (blockAction === settingConst.blockAction.SPAM) {
							emailValues.folder = emailConst.folder.SPAM;
						} else {
							emailValues.status = emailConst.status.BOUNCED;
							emailValues.message = `The recipient <${emailAddr}> is disabled from receiving emails.`;
						}
					}

				}

				if (emailValues.status === emailConst.status.RECEIVE) {
					const recvBytes = calcEmailBytes({ content: emailValues.content, text: emailValues.text }, attList);
					const overRecipientQuota = await storageService.isOverQuota(c, accountRow.userId, { roleRow, incomingBytes: recvBytes });
					if (overRecipientQuota) {
						emailValues.status = emailConst.status.BOUNCED;
						emailValues.message = t('storageQuotaExceeded');
					}
				}

				if (emailValues.status === emailConst.status.RECEIVE && emailValues.folder !== emailConst.folder.SPAM) {
					const isUserBlocked = await userBlockService.isBlocked(c, accountRow.userId, sendEmailData.sendEmail);
					if (isUserBlocked) {
						emailValues.folder = emailConst.folder.SPAM;
					}
				}

				emailDataList.push(emailValues);

			} else {

				//设置无收件人邮件信息
				emailValues.userId = 0;
				emailValues.accountId = 0;
				emailValues.type = emailConst.type.RECEIVE;
				emailValues.status = emailConst.status.NOONE;

				//如果无人收件关闭改为拒收
				if (noRecipient === settingConst.noRecipient.CLOSE) {
					emailValues.status = emailConst.status.BOUNCED;
					emailValues.message = `Recipient not found: <${emailAddr}>`;
				}

				emailDataList.push(emailValues);

			}

		}

		//保存邮件
		const receiveEmailList = emailDataList.filter(emailRow => emailRow.status === emailConst.status.RECEIVE || emailRow.status === emailConst.status.NOONE);

		for (const emailData of receiveEmailList) {

			if (emailData.userId) {
				const resolved = await this.resolveThreadId(c, emailData.userId, emailData.inReplyTo, emailData.relation);
				if (resolved) {
					emailData.threadId = resolved;
				}
			}

			const emailRow = await orm(c).insert(email).values(emailData).returning().get();
			if (!emailRow.threadId) {
				await orm(c).update(email).set({ threadId: emailRow.emailId }).where(eq(email.emailId, emailRow.emailId)).run();
				emailRow.threadId = emailRow.emailId;
			}

			//设置附件保存
			for (const attRow of attList) {
				const attValues = {...attRow};
				attValues.emailId = emailRow.emailId;
				attValues.accountId = emailRow.accountId;
				attValues.userId = emailRow.userId;
				attValues.attId = null;
				await orm(c).insert(att).values(attValues).run();
			}

			if (emailRow.userId > 0) {
				const recvSavedBytes = calcEmailBytes({ content: emailRow.content, text: emailRow.text }, attList);
				await storageService.adjustUserStorage(c, emailRow.userId, recvSavedBytes);
			}

			// Run user filter rules & auto-reply for normal internal incoming emails
			if (emailRow.userId > 0 && emailRow.status === emailConst.status.RECEIVE && emailRow.folder === emailConst.folder.INBOX) {
				const recipientAccount = accountList.find(a => a.accountId === emailRow.accountId);
				if (recipientAccount && recipientAccount.isDel === isDel.NORMAL) {
					const recipientUser = await userService.selectById(c, emailRow.userId);
					if (recipientUser) {
						try {
							const hasRealAtt = attList.some(a => a.type === attConst.type.ATT);
							await filterRuleService.applyRulesToIncomingEmail(c, {
								userRow: recipientUser,
								accountRow: recipientAccount,
								emailRow,
								headers: [],
								hasAttachment: hasRealAtt,
								isSpam: false,
								isAutoReply,
								isFilterForward
							});
						} catch (filterErr) {
							console.error('On-site filter rule failed:', filterErr);
						}

						if (!isAutoReply && emailRow.folder === emailConst.folder.INBOX && emailRow.isDel === isDel.NORMAL) {
							try {
								await autoReplyService.maybeSendAutoReply(c, {
									userRow: recipientUser,
									accountRow: recipientAccount,
									incomingEmail: emailRow,
									headers: [],
									isSpam: false,
									isInternal: true
								});
							} catch (autoReplyErr) {
								console.error('On-site auto-reply failed:', autoReplyErr);
							}
						}

						if (
							emailRow.folder === emailConst.folder.INBOX &&
							emailRow.isDel === isDel.NORMAL &&
							Number(emailRow.unread) === emailConst.unread.UNREAD
						) {
							const pushPromise = pushService.notifyNewEmail(c, recipientUser, emailRow).catch(pushErr => {
								console.error('On-site Web Push notification failed:', pushErr);
							});
							let scheduled = false;
							try {
								if (c?.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
									c.executionCtx.waitUntil(pushPromise);
									scheduled = true;
								}
							} catch (_) {}
							if (!scheduled) {
								await pushPromise;
							}
						}
					}
				}
			}

		}

		const bouncedEmail = emailDataList.find(emailRow => emailRow.status === emailConst.status.BOUNCED);


		let status = emailConst.status.DELIVERED;
		let message = ''
		//如果有拒收邮件，就把发件人的邮件改成拒收
		if (bouncedEmail) {
			const messageJson = { message: bouncedEmail.message };
			message = JSON.stringify(messageJson);
			status = emailConst.status.BOUNCED;
		}

		await orm(c).update(email).set({ status, message: message }).where(eq(email.emailId, sendEmailData.emailId)).run();

	},

	imgReplace(content, cidAttList, r2domain) {

		if (!content) {
			return ''
		}

		const { document } = parseHTML(content);

		const images = Array.from(document.querySelectorAll('img'));

		const useAtts = []

		for (const img of images) {

			const src = img.getAttribute('src');
			if (src && src.startsWith('cid:') && cidAttList) {

				const cid = src.replace(/^cid:/, '');
				const attCidIndex = cidAttList.findIndex(cidAtt => cidAtt.contentId.replace(/^<|>$/g, '') === cid);

				if (attCidIndex > -1) {
					const cidAtt = cidAttList[attCidIndex];
					img.setAttribute('src', '{{domain}}' + cidAtt.key);
					useAtts.push(cidAtt)
				}

			}

			r2domain = domainUtils.toOssDomain(r2domain)

			if (src && src.startsWith(r2domain + '/')) {
				img.setAttribute('src', src.replace(r2domain + '/', '{{domain}}'));
			}

		}

		useAtts.forEach(att => {
			att.type = attConst.type.EMBED
		})

		return document.toString();
	},

	selectById(c, emailId) {
		return orm(c).select().from(email).where(
			and(eq(email.emailId, emailId),
				eq(email.isDel, isDel.NORMAL)))
			.get();
	},

	async latest(c, params, userId) {
		let { emailId, accountId, allReceive } = params;
		allReceive = Number(allReceive);

		if (isNaN(allReceive)) {
			let accountRow = await accountService.selectById(c, accountId);
			allReceive = accountRow.allReceive;
		}

		let list = await orm(c).select({...email}).from(email)
			.leftJoin(
				account,
				eq(account.accountId, email.accountId)
			)
			.where(
				and(
					gt(email.emailId, emailId),
					eq(email.userId, userId),
					eq(email.isDel, isDel.NORMAL),
					eq(account.isDel, isDel.NORMAL),
					allReceive ? eq(1,1) : eq(email.accountId, accountId),
					eq(email.type, emailConst.type.RECEIVE),
					eq(email.folder, emailConst.folder.INBOX)
				))
			.orderBy(desc(email.emailId))
			.limit(20);

		await this.emailAddAtt(c, list);

		return list;
	},

	async physicsDelete(c, params) {
		let { emailIds } = params;
		emailIds = emailIds.split(',').map(Number);
		const bytesByUser = await storageService.measureEmailIdsBytesByUser(c, emailIds);
		await attService.removeByEmailIds(c, emailIds);
		await starService.removeByEmailIds(c, emailIds);
		await labelService.removeByEmailIds(c, emailIds);
		await orm(c).delete(email).where(inArray(email.emailId, emailIds)).run();
		await storageService.decrementMeasuredBytes(c, bytesByUser);
	},

	async physicsDeleteUserIds(c, userIds) {
		await attService.removeByUserIds(c, userIds);
		await labelService.removeByUserIds(c, userIds);
		await orm(c).delete(email).where(inArray(email.userId, userIds)).run();
	},

	updateEmailStatus(c, params) {
		const { status, resendEmailId, message } = params;
		return orm(c).update(email).set({
			status: status,
			message: message
		}).where(eq(email.resendEmailId, resendEmailId)).returning().get();
	},

	async selectUserEmailCountList(c, userIds, type, del = isDel.NORMAL) {
		const result = await orm(c)
			.select({
				userId: email.userId,
				count: count(email.emailId)
			})
			.from(email)
			.where(and(
				inArray(email.userId, userIds),
				eq(email.type, type),
				eq(email.isDel, del),
				ne(email.status, emailConst.status.SAVING),
			))
			.groupBy(email.userId);
		return result;
	},

	async allList(c, params) {

		let { emailId, size, name, subject, accountEmail, userEmail, type, timeSort } = params;

		size = Number(size);

		emailId = Number(emailId);
		timeSort = Number(timeSort);

		if (size > 50) {
			size = 50;
		}

		if (!emailId) {

			if (timeSort) {
				emailId = 0;
			} else {
				emailId = 9999999999;
			}

		}

		const conditions = [];

		if (type === 'send') {
			conditions.push(eq(email.type, emailConst.type.SEND));
		}

		if (type === 'receive') {
			conditions.push(eq(email.type, emailConst.type.RECEIVE));
		}

		if (type === 'delete') {
			conditions.push(eq(email.isDel, isDel.DELETE));
		}

		if (type === 'noone') {
			conditions.push(eq(email.status, emailConst.status.NOONE));
		}

		if (userEmail) {
			conditions.push(sql`${user.email} COLLATE NOCASE LIKE ${'%'+ userEmail + '%'}`);
		}

		if (accountEmail) {
			conditions.push(
				or(
					sql`${email.toEmail} COLLATE NOCASE LIKE ${'%'+ accountEmail + '%'}`,
					sql`${email.sendEmail} COLLATE NOCASE LIKE ${'%'+ accountEmail + '%'}`,
				)
			)
		}

		if (name) {
			conditions.push(sql`${email.name} COLLATE NOCASE LIKE ${'%'+ name + '%'}`);
		}

		if (subject) {
			conditions.push(sql`${email.subject} COLLATE NOCASE LIKE ${'%'+ subject + '%'}`);
		}

		conditions.push(ne(email.status, emailConst.status.SAVING));

		const countConditions = [...conditions];

		if (timeSort) {
			conditions.unshift(gt(email.emailId, emailId));
		} else {
			conditions.unshift(lt(email.emailId, emailId));
		}

		const query = orm(c).select({ ...email, userEmail: user.email })
			.from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(and(...conditions));

		const queryCount = orm(c).select({ total: count() })
			.from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(and(...countConditions));

		if (timeSort) {
			query.orderBy(asc(email.emailId));
		} else {
			query.orderBy(desc(email.emailId));
		}

		const listQuery = await query.limit(size).all();
		const totalQuery = await queryCount.get();
		const latestEmailQuery = await orm(c).select().from(email)
			.where(and(
				eq(email.type, emailConst.type.RECEIVE),
				ne(email.status, emailConst.status.SAVING)
			))
			.orderBy(desc(email.emailId)).limit(1).get();

		let [list, totalRow, latestEmail] = await Promise.all([listQuery, totalQuery, latestEmailQuery]);

		await this.emailAddAtt(c, list);

		if (!latestEmail) {
			latestEmail = {
				emailId: 0,
				accountId: 0,
				userId: 0,
			}
		}

		return { list: list, total: totalRow.total, latestEmail };
	},

	async allEmailLatest(c, params) {

		const { emailId } = params;

		let list = await orm(c).select({...email, userEmail: user.email}).from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(
				and(
					gt(email.emailId, emailId),
					eq(email.type, emailConst.type.RECEIVE),
					ne(email.status, emailConst.status.SAVING)
				))
			.orderBy(desc(email.emailId))
			.limit(20);

		await this.emailAddAtt(c, list);

		return list;
	},

	async emailAddAtt(c, list) {

		const emailIds = list.map(item => item.emailId);

		if (emailIds.length > 0) {

			const attList = await attService.selectByEmailIds(c, emailIds);

			list.forEach(emailRow => {
				const atts = attList.filter(attRow => attRow.emailId === emailRow.emailId);
				emailRow.attList = atts;
			});

			await labelService.attachLabelsToEmails(c, list);
		}
	},

	async restoreByUserId(c, userId) {
		await orm(c).update(email).set({ isDel: isDel.NORMAL }).where(eq(email.userId, userId)).run();
	},

	async completeReceive(c, status, emailId) {
		return await orm(c).update(email).set({
			isDel: isDel.NORMAL,
			status: status
		}).where(eq(email.emailId, emailId)).returning().get();
	},

	async completeReceiveAll(c) {
		await c.env.db.prepare(`UPDATE email as e SET status = ${emailConst.status.RECEIVE} WHERE status = ${emailConst.status.SAVING} AND EXISTS (SELECT 1 FROM account WHERE account_id = e.account_id)`).run();
		await c.env.db.prepare(`UPDATE email as e SET status = ${emailConst.status.NOONE} WHERE status = ${emailConst.status.SAVING} AND NOT EXISTS (SELECT 1 FROM account WHERE account_id = e.account_id)`).run();
	},

	async batchDelete(c, params) {
		let { sendName, sendEmail, toEmail, subject, startTime, endTime, type  } = params

		let right = type === 'left' || type === 'include'
		let left = type === 'include'

		const conditions = []

		if (sendName) {
			conditions.push(like(email.name,`${left ? '%' : ''}${sendName}${right ? '%' : ''}`))
		}

		if (subject) {
			conditions.push(like(email.subject,`${left ? '%' : ''}${subject}${right ? '%' : ''}`))
		}

		if (sendEmail) {
			conditions.push(like(email.sendEmail,`${left ? '%' : ''}${sendEmail}${right ? '%' : ''}`))
		}

		if (toEmail) {
			conditions.push(like(email.toEmail,`${left ? '%' : ''}${toEmail}${right ? '%' : ''}`))
		}

		if (startTime && endTime) {
			conditions.push(gte(email.createTime,`${startTime}`))
			conditions.push(lte(email.createTime,`${endTime}`))
		}

		if (conditions.length === 0) {
			return;
		}

		const emailIdsRow = await orm(c).select({emailId: email.emailId}).from(email).where(conditions.length > 1 ? and(...conditions) : conditions[0]).all();

		const emailIds = emailIdsRow.map(row => row.emailId);

		if (emailIds.length === 0){
			return;
		}

		await attService.removeByEmailIds(c, emailIds);

		await orm(c).delete(email).where(conditions.length > 1 ? and(...conditions) : conditions[0]).run();
	},

	async physicsDeleteByAccountId(c, accountId) {
		await attService.removeByAccountId(c, accountId);
		await orm(c).delete(email).where(eq(email.accountId, accountId)).run();
	},

	async read(c, params, userId) {
		const emailIds = normalizeEmailIds(params?.emailIds);
		if (emailIds.length === 0) return;
		const expand = shouldExpandThread(params);
		const targetRows = await this.resolveOwnedRows(c, userId, emailIds, {
			expandThread: expand,
			folder: expand ? emailConst.folder.INBOX : null,
			isDelFilter: isDel.NORMAL
		});
		const targetIds = targetRows.map(r => r.emailId);
		if (targetIds.length === 0) return;
		await orm(c).update(email).set({ unread: emailConst.unread.READ, snoozeReturnedAt: null }).where(and(eq(email.userId, userId), inArray(email.emailId, targetIds))).run();
	},

	async assertDeletePerm(c, userId) {
		let userEmail = c.get?.('user')?.email;
		if (!userEmail) {
			const userRow = await userService.selectById(c, userId);
			userEmail = userRow?.email;
		}
		if (userEmail === c.env.admin) {
			return;
		}
		const permKeys = await permService.userPermKeys(c, userId);
		if (!permKeys.includes('email:delete')) {
			throw new BizError(t('unauthorized'), 403);
		}
	},

	async batch(c, params, userId) {
		const action = params?.action;
		const allowedActions = ['read', 'unread', 'star', 'unstar', 'delete', 'archive', 'unarchive'];
		if (!allowedActions.includes(action)) {
			throw new BizError(t('invalidAction'));
		}

		if (action === 'delete') {
			await this.assertDeletePerm(c, userId);
		}

		const ids = normalizeEmailIds(params?.emailIds);
		if (ids.length === 0) {
			return { affected: 0 };
		}

		if (action === 'archive') {
			return this.archive(c, { ...params, emailIds: ids }, userId);
		}
		if (action === 'unarchive') {
			return this.unarchive(c, { ...params, emailIds: ids }, userId);
		}

		const expand = shouldExpandThread(params) && !['star', 'unstar'].includes(action);
		const targetRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: expand ? emailConst.folder.INBOX : null,
			isDelFilter: isDel.NORMAL
		});

		const ownedIds = targetRows.map(r => r.emailId);
		if (ownedIds.length === 0) {
			return { affected: 0 };
		}

		if (action === 'read') {
			await orm(c).update(email)
				.set({ unread: emailConst.unread.READ, snoozeReturnedAt: null })
				.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
				.run();
		} else if (action === 'unread') {
			await orm(c).update(email)
				.set({ unread: emailConst.unread.UNREAD })
				.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
				.run();
		} else if (action === 'star') {
			const existingStars = await orm(c)
				.select({ emailId: star.emailId })
				.from(star)
				.where(and(eq(star.userId, userId), inArray(star.emailId, ownedIds)))
				.all();
			const starredSet = new Set(existingStars.map(r => r.emailId));
			const toInsert = ownedIds
				.filter(id => !starredSet.has(id))
				.map(id => ({ userId, emailId: id }));
			if (toInsert.length > 0) {
				await orm(c).insert(star).values(toInsert).run();
			}
		} else if (action === 'unstar') {
			await orm(c).delete(star)
				.where(and(eq(star.userId, userId), inArray(star.emailId, ownedIds)))
				.run();
		} else if (action === 'delete') {
			await orm(c).update(email)
				.set({ isDel: isDel.DELETE, delTime: toUtcSqlTimestamp(), snoozeReturnedAt: null, snoozeUntil: null })
				.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
				.run();
		}

		return { affected: ownedIds.length };
	},

	async trashList(c, params, userId) {
		let { emailId, size, timeSort, labelId } = params;
		size = Number(size) || 20;
		emailId = Number(emailId);
		timeSort = Number(timeSort);
		labelId = Number(labelId) || 0;
		if (size > 50) size = 50;
		if (!emailId) {
			emailId = timeSort ? 0 : 9999999999;
		}

		const conds = [
			eq(email.userId, userId),
			eq(email.isDel, isDel.DELETE),
			ne(email.status, emailConst.status.SAVING)
		];
		if (labelId > 0) {
			const ownedLabel = await labelService.selectByIdForUser(c, labelId, userId);
			if (!ownedLabel) {
				return { list: [], total: 0 };
			}
			conds.push(sql`EXISTS (SELECT 1 FROM email_label el WHERE el.email_id = ${email.emailId} AND el.user_id = ${userId} AND el.label_id = ${labelId})`);
		}

		const baseCond = and(...conds);

		const listQuery = orm(c)
			.select({ ...email, starId: star.starId })
			.from(email)
			.leftJoin(star, and(eq(star.emailId, email.emailId), eq(star.userId, userId)))
			.where(and(baseCond, timeSort ? gt(email.emailId, emailId) : lt(email.emailId, emailId)))
			.orderBy(timeSort ? asc(email.emailId) : desc(email.emailId))
			.limit(size)
			.all();

		const totalQuery = orm(c)
			.select({ total: count() })
			.from(email)
			.where(baseCond)
			.get();

		let [list, totalRow] = await Promise.all([listQuery, totalQuery]);

		list = list.map(item => ({
			...item,
			isStar: item.starId != null ? 1 : 0,
			threadCount: 1
		}));

		await this.emailAddAtt(c, list);

		return { list, total: totalRow?.total || 0 };
	},

	async restore(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds);
		if (ids.length === 0) {
			return { restored: 0 };
		}

		const ownedRows = await orm(c)
			.select({ emailId: email.emailId })
			.from(email)
			.where(and(
				eq(email.userId, userId),
				eq(email.isDel, isDel.DELETE),
				inArray(email.emailId, ids)
			))
			.all();

		const ownedIds = ownedRows.map(r => r.emailId);
		if (ownedIds.length === 0) {
			return { restored: 0 };
		}

		await orm(c).update(email)
			.set({ isDel: isDel.NORMAL, delTime: null })
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();

		return { restored: ownedIds.length };
	},

	async permanentDelete(c, params, userId) {
		await this.assertDeletePerm(c, userId);

		const ids = normalizeEmailIds(params?.emailIds);
		if (ids.length === 0) {
			return { deleted: 0 };
		}

		const ownedRows = await orm(c)
			.select({ emailId: email.emailId })
			.from(email)
			.where(and(
				eq(email.userId, userId),
				eq(email.isDel, isDel.DELETE),
				inArray(email.emailId, ids)
			))
			.all();

		const ownedIds = ownedRows.map(r => r.emailId);
		if (ownedIds.length === 0) {
			return { deleted: 0 };
		}

		const bytesByUser = await storageService.measureEmailIdsBytesByUser(c, ownedIds);
		await attService.removeByEmailIds(c, ownedIds);
		await starService.removeByEmailIds(c, ownedIds);
		await labelService.removeByEmailIds(c, ownedIds);
		await orm(c).delete(email)
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();
		await storageService.decrementMeasuredBytes(c, bytesByUser);

		await auditService.record(c, {
			userId,
			actorId: userId,
			action: 'email_permanent_delete',
			target: `emails:${ownedIds.length}`,
			detail: { count: ownedIds.length }
		});

		return { deleted: ownedIds.length };
	},

	async purgeExpiredTrash(c, nowMs = Date.now()) {
		const cutoff = toUtcSqlTimestamp(nowMs - 30 * 24 * 60 * 60 * 1000);
		let totalDeleted = 0;

		while (true) {
			const res = await c.env.db
				.prepare(`SELECT email_id FROM email WHERE is_del = 1 AND del_time IS NOT NULL AND del_time < ? LIMIT 100`)
				.bind(cutoff)
				.all();

			const batchIds = (res.results || []).map(r => r.email_id);
			if (batchIds.length === 0) {
				break;
			}

			const bytesByUser = await storageService.measureEmailIdsBytesByUser(c, batchIds);
			await attService.removeByEmailIds(c, batchIds);
			await starService.removeByEmailIds(c, batchIds);
			await labelService.removeByEmailIds(c, batchIds);
			await orm(c).delete(email).where(inArray(email.emailId, batchIds)).run();
			await storageService.decrementMeasuredBytes(c, bytesByUser);
			totalDeleted += batchIds.length;
		}

		return totalDeleted;
	},

	async spamList(c, params, userId) {
		let { emailId, size, timeSort, labelId } = params;
		size = Number(size) || 20;
		emailId = Number(emailId);
		timeSort = Number(timeSort);
		labelId = Number(labelId) || 0;
		if (size > 50) size = 50;
		if (!emailId) {
			emailId = timeSort ? 0 : 9999999999;
		}

		const conds = [
			eq(email.userId, userId),
			eq(email.isDel, isDel.NORMAL),
			eq(email.folder, emailConst.folder.SPAM),
			ne(email.status, emailConst.status.SAVING)
		];
		if (labelId > 0) {
			const ownedLabel = await labelService.selectByIdForUser(c, labelId, userId);
			if (!ownedLabel) {
				return { list: [], total: 0 };
			}
			conds.push(sql`EXISTS (SELECT 1 FROM email_label el WHERE el.email_id = ${email.emailId} AND el.user_id = ${userId} AND el.label_id = ${labelId})`);
		}

		const baseCond = and(...conds);

		const listQuery = orm(c)
			.select({ ...email, starId: star.starId })
			.from(email)
			.leftJoin(star, and(eq(star.emailId, email.emailId), eq(star.userId, userId)))
			.where(and(baseCond, timeSort ? gt(email.emailId, emailId) : lt(email.emailId, emailId)))
			.orderBy(timeSort ? asc(email.emailId) : desc(email.emailId))
			.limit(size)
			.all();

		const totalQuery = orm(c)
			.select({ total: count() })
			.from(email)
			.where(baseCond)
			.get();

		let [list, totalRow] = await Promise.all([listQuery, totalQuery]);

		list = list.map(item => ({
			...item,
			isStar: item.starId != null ? 1 : 0,
			threadCount: 1
		}));

		await this.emailAddAtt(c, list);

		return { list, total: totalRow?.total || 0 };
	},

	async markSpam(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds);
		const blockSender = Boolean(params?.blockSender);
		if (ids.length === 0) {
			return { affected: 0 };
		}

		const expand = shouldExpandThread(params);
		const ownedRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: expand ? emailConst.folder.INBOX : null,
			isDelFilter: isDel.NORMAL
		});

		const receivedRows = ownedRows.filter(r => r.type === emailConst.type.RECEIVE);
		const receivedIds = receivedRows.map(r => r.emailId);
		if (receivedIds.length === 0) {
			return { affected: 0 };
		}

		await orm(c).update(email)
			.set({ folder: emailConst.folder.SPAM })
			.where(and(eq(email.userId, userId), inArray(email.emailId, receivedIds)))
			.run();

		if (blockSender) {
			const userAccounts = await orm(c)
				.select({ email: account.email })
				.from(account)
				.where(eq(account.userId, userId))
				.all();
			const ownEmails = new Set(
				userAccounts.map(a => String(a.email || '').trim().toLowerCase()).filter(Boolean)
			);
			const senders = [...new Set(receivedRows.map(r => r.sendEmail).filter(Boolean))];
			for (const sender of senders) {
				const normalized = userBlockService.normalizePattern(sender);
				if (normalized && !ownEmails.has(normalized)) {
					await userBlockService.add(c, { pattern: sender }, userId);
				}
			}
		}

		return { affected: receivedIds.length };
	},

	async markNotSpam(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds);
		const unblockSender = Boolean(params?.unblockSender);
		if (ids.length === 0) {
			return { affected: 0 };
		}

		const expand = shouldExpandThread(params);
		const ownedRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: expand ? emailConst.folder.SPAM : null,
			isDelFilter: isDel.NORMAL
		});

		const ownedIds = ownedRows.map(r => r.emailId);
		if (ownedIds.length === 0) {
			return { affected: 0 };
		}

		await orm(c).update(email)
			.set({ folder: emailConst.folder.INBOX })
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();

		if (unblockSender) {
			const receivedRows = ownedRows.filter(r => r.type === emailConst.type.RECEIVE);
			const senders = [...new Set(receivedRows.map(r => r.sendEmail).filter(Boolean))];
			if (senders.length > 0) {
				await userBlockService.removeByPatterns(c, senders, userId);
			}
		}

		return { affected: ownedIds.length };
	},

	async search(c, params, userId) {
		const rawQ = String(params?.q || '').trim();
		let size = Number(params?.size) || 20;
		if (size > 50) size = 50;
		const cursor = Number(params?.cursor) || 0;
		const accountId = Number(params?.accountId) || 0;
		const allReceive = Number(params?.allReceive);
		const labelId = Number(params?.labelId) || 0;
		const folder = String(params?.folder || '').trim().toLowerCase();
		const filterAccount = accountId > 0 && !allReceive && !labelId && folder !== 'trash' && folder !== 'spam';

		const ftsQuery = ftsUtils.buildFtsQuery(rawQ);
		if (!ftsQuery) {
			return { list: [], total: 0, nextCursor: null };
		}

		if (labelId > 0) {
			const ownedLabel = await labelService.selectByIdForUser(c, labelId, userId);
			if (!ownedLabel) {
				return { list: [], total: 0, nextCursor: null };
			}
		}

		const delSql = folder === 'trash' ? 'AND e.is_del = 1' : 'AND e.is_del = 0';
		const folderSql = folder === 'spam'
			? "AND e.folder = 'spam'"
			: (folder === 'inbox' ? "AND e.folder = 'inbox'" : (folder === 'archive' ? "AND e.folder = 'archive'" : ''));
		const labelSql = labelId > 0
			? 'AND EXISTS (SELECT 1 FROM email_label el WHERE el.email_id = e.email_id AND el.user_id = ? AND el.label_id = ?)'
			: '';
		const labelBindings = labelId > 0 ? [userId, labelId] : [];

		let list = [];
		let total = 0;

		try {
			const accountSql = filterAccount ? 'AND e.account_id = ?' : '';
			const cursorSql = cursor > 0 ? 'AND e.email_id < ?' : '';
			const extraBindings = [];
			if (filterAccount) extraBindings.push(accountId);

			const listSql = `
				SELECT e.*, s.star_id
				FROM email_fts f
				JOIN email e ON e.email_id = f.rowid
				LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?
				WHERE email_fts MATCH ?
					AND e.user_id = ?
					${delSql}
					${folderSql}
					AND e.status NOT IN (?, ?)
					${accountSql}
					${labelSql}
					${cursorSql}
				ORDER BY e.email_id DESC
				LIMIT ?
			`;

			const totalSql = `
				SELECT COUNT(*) AS total
				FROM email_fts f
				JOIN email e ON e.email_id = f.rowid
				WHERE email_fts MATCH ?
					AND e.user_id = ?
					${delSql}
					${folderSql}
					AND e.status NOT IN (?, ?)
					${accountSql}
					${labelSql}
			`;

			const listBindings = [userId, ftsQuery, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...extraBindings, ...labelBindings];
			if (cursor > 0) listBindings.push(cursor);
			listBindings.push(size);

			const totalBindings = [ftsQuery, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...extraBindings, ...labelBindings];

			const [listRes, totalRow] = await Promise.all([
				c.env.db.prepare(listSql).bind(...listBindings).all(),
				c.env.db.prepare(totalSql).bind(...totalBindings).first()
			]);

			list = (listRes.results || []).map(mapRawEmailRow);
			total = Number(totalRow?.total || 0);
		} catch (e) {
			console.warn(`FTS5 search fallback to LIKE: ${e.message}`);
			const tokens = rawQ.split(/\s+/).filter(Boolean);
			const likeClauses = [];
			const likeBindings = [];
			for (const tok of tokens) {
				const pattern = `%${ftsUtils.escapeLike(tok)}%`;
				likeClauses.push(`(e.subject COLLATE NOCASE LIKE ? ESCAPE '\\' OR e.text COLLATE NOCASE LIKE ? ESCAPE '\\' OR e.send_email COLLATE NOCASE LIKE ? ESCAPE '\\' OR e.name COLLATE NOCASE LIKE ? ESCAPE '\\')`);
				likeBindings.push(pattern, pattern, pattern, pattern);
			}
			const whereLike = likeClauses.join(' AND ');
			const accountSql = filterAccount ? 'AND e.account_id = ?' : '';
			const cursorSql = cursor > 0 ? 'AND e.email_id < ?' : '';
			const accountBindings = filterAccount ? [accountId] : [];

			const listSql = `
				SELECT e.*, s.star_id
				FROM email e
				LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?
				WHERE e.user_id = ?
					${delSql}
					${folderSql}
					AND e.status NOT IN (?, ?)
					${accountSql}
					${labelSql}
					AND ${whereLike}
					${cursorSql}
				ORDER BY e.email_id DESC
				LIMIT ?
			`;

			const totalSql = `
				SELECT COUNT(*) AS total
				FROM email e
				WHERE e.user_id = ?
					${delSql}
					${folderSql}
					AND e.status NOT IN (?, ?)
					${accountSql}
					${labelSql}
					AND ${whereLike}
			`;

			const listBindings = [userId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...accountBindings, ...labelBindings, ...likeBindings];
			if (cursor > 0) listBindings.push(cursor);
			listBindings.push(size);

			const totalBindings = [userId, emailConst.status.SAVING, emailConst.status.SCHEDULED, ...accountBindings, ...labelBindings, ...likeBindings];

			const [listRes, totalRow] = await Promise.all([
				c.env.db.prepare(listSql).bind(...listBindings).all(),
				c.env.db.prepare(totalSql).bind(...totalBindings).first()
			]);

			list = (listRes.results || []).map(mapRawEmailRow);
			total = Number(totalRow?.total || 0);
		}

		await this.emailAddAtt(c, list);

		const nextCursor = list.length === size ? list[list.length - 1].emailId : null;
		return { list, total, nextCursor };
	},

	async thread(c, threadId, userId) {
		const tid = Number(threadId);
		if (!Number.isInteger(tid) || tid <= 0) {
			return [];
		}

		let list = await orm(c)
			.select({ ...email, starId: star.starId })
			.from(email)
			.leftJoin(star, and(eq(star.emailId, email.emailId), eq(star.userId, userId)))
			.where(
				and(
					eq(email.userId, userId),
					eq(email.isDel, isDel.NORMAL),
					ne(email.status, emailConst.status.SAVING),
					ne(email.status, emailConst.status.SCHEDULED),
					ne(email.folder, emailConst.folder.SPAM),
					sql`COALESCE(${email.threadId}, ${email.emailId}) = ${tid}`
				)
			)
			.orderBy(asc(email.emailId))
			.all();

		list = list.map(item => ({
			...item,
			isStar: item.starId != null ? 1 : 0
		}));

		await this.emailAddAtt(c, list);
		return list;
	},

	async scheduledList(c, params, userId) {
		let { emailId, size } = params;
		size = Number(size) || 20;
		emailId = Number(emailId) || 0;
		if (size > 50) size = 50;

		const baseCond = and(
			eq(email.userId, userId),
			eq(email.type, emailConst.type.SEND),
			eq(email.status, emailConst.status.SCHEDULED),
			eq(email.isUndoSend, 0),
			eq(email.isDel, isDel.NORMAL)
		);

		const listQuery = orm(c)
			.select({ ...email })
			.from(email)
			.where(emailId > 0 ? and(baseCond, gt(email.emailId, emailId)) : baseCond)
			.orderBy(asc(email.sendAt), asc(email.emailId))
			.limit(size)
			.all();

		const totalQuery = orm(c)
			.select({ total: count() })
			.from(email)
			.where(baseCond)
			.get();

		let [list, totalRow] = await Promise.all([listQuery, totalQuery]);

		list = list.map(item => ({
			...item,
			isStar: 0,
			threadCount: 1
		}));

		await this.emailAddAtt(c, list);
		return { list, total: totalRow?.total || 0 };
	},

	async cancelScheduled(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds || params?.emailId);
		if (ids.length === 0) {
			return { cancelled: 0 };
		}

		// Atomically claim only rows still in SCHEDULED status (sentinel status = -1)
		// so concurrent waitUntil/cron dispatch cannot send an email whose attachments are being removed.
		const claimedIds = [];
		for (const id of ids) {
			const claimed = await c.env.db
				.prepare(`UPDATE email SET status = -1 WHERE email_id = ? AND user_id = ? AND status = ? AND is_del = 0 RETURNING email_id`)
				.bind(id, userId, emailConst.status.SCHEDULED)
				.first();
			if (claimed?.email_id) {
				claimedIds.push(claimed.email_id);
			}
		}

		if (claimedIds.length === 0) {
			return { cancelled: 0 };
		}

		const bytesByUser = await storageService.measureEmailIdsBytesByUser(c, claimedIds);
		await attService.removeByEmailIds(c, claimedIds);
		await starService.removeByEmailIds(c, claimedIds);
		await orm(c).delete(email)
			.where(and(eq(email.userId, userId), eq(email.status, -1), inArray(email.emailId, claimedIds)))
			.run();
		await storageService.decrementMeasuredBytes(c, bytesByUser);

		return { cancelled: claimedIds.length };
	},

	async claimAndDispatchScheduledEmail(c, id) {
		const claimed = await c.env.db
			.prepare(`UPDATE email SET status = ? WHERE email_id = ? AND status = ? AND is_del = 0 RETURNING *`)
			.bind(emailConst.status.SAVING, id, emailConst.status.SCHEDULED)
			.first();

		if (!claimed) {
			return { claimed: false, sent: false };
		}

		const emailRow = mapRawEmailRow(claimed);
		try {
			await this.dispatchScheduledEmail(c, emailRow);
			return { claimed: true, sent: true };
		} catch (err) {
			console.error(`Scheduled email ${id} dispatch failed:`, err);
			await orm(c).update(email)
				.set({
					status: emailConst.status.FAILED,
					message: JSON.stringify({ message: err?.message || 'Scheduled send failed' })
				})
				.where(eq(email.emailId, id))
				.run();
			return { claimed: true, sent: false, error: err };
		}
	},

	async processScheduledEmails(c, nowMs = Date.now()) {
		const nowSql = toUtcSqlTimestamp(nowMs);
		// Recover undo-send rows that may have been interrupted mid-waitUntil (stuck in SAVING > 3 min)
		const staleSavingSql = toUtcSqlTimestamp(nowMs - 3 * 60 * 1000);
		await c.env.db
			.prepare(`
				UPDATE email
				SET status = ?
				WHERE status = ?
					AND is_undo_send = 1
					AND is_del = 0
					AND (resend_email_id IS NULL OR resend_email_id = '')
					AND send_at IS NOT NULL
					AND send_at <= ?
			`)
			.bind(emailConst.status.SCHEDULED, emailConst.status.SAVING, staleSavingSql)
			.run()
			.catch(() => {});

		const dueRes = await c.env.db
			.prepare(`SELECT email_id FROM email WHERE status = ? AND is_del = 0 AND send_at IS NOT NULL AND send_at <= ? ORDER BY send_at ASC LIMIT 50`)
			.bind(emailConst.status.SCHEDULED, nowSql)
			.all();

		const dueIds = (dueRes.results || []).map(r => r.email_id);
		let sent = 0;
		let failed = 0;

		for (const id of dueIds) {
			const res = await this.claimAndDispatchScheduledEmail(c, id);
			if (!res.claimed) continue;
			if (res.sent) sent++;
			else failed++;
		}

		return { processed: sent + failed, sent, failed };
	},

	async dispatchScheduledEmail(c, emailRow) {
		const { resendTokens, r2Domain, send, domainList } = await settingService.query(c);
		if (send === settingConst.send.CLOSE) {
			throw new BizError(t('disabledSend'), 403);
		}

		const userRow = await userService.selectById(c, emailRow.userId);
		if (!userRow) {
			throw new BizError(t('notExistUser'));
		}
		const roleRow = await roleService.selectById(c, userRow.type);
		const accountRow = await accountService.selectById(c, emailRow.accountId);
		if (!accountRow || accountRow.userId !== emailRow.userId) {
			throw new BizError(t('senderAccountNotExist'));
		}

		const receiveEmail = parseStoredAddresses(emailRow.recipient);
		const cc = parseStoredAddresses(emailRow.cc);
		const bcc = parseStoredAddresses(emailRow.bcc);
		const allRecipients = [...receiveEmail, ...cc, ...bcc];

		if (receiveEmail.length === 0) {
			throw new BizError(t('emptyEmail'));
		}

		const allInternal = allRecipients.every(addr => {
			const domain = '@' + emailUtils.getDomain(addr);
			return domainList.includes(domain);
		});

		if (c.env.admin !== userRow.email) {
			if (roleRow.sendType === 'ban') {
				throw new BizError(t('bannedSend'), 403);
			}
			if (roleRow.sendType === 'internal' && !allInternal) {
				throw new BizError(t('onlyInternalSend'), 403);
			}
			if (roleRow.sendCount && Number(userRow.sendCount) + allRecipients.length > roleRow.sendCount) {
				throw new BizError(roleRow.sendType === 'day' ? t('daySendLimit') : t('totalSendLimit'), 403);
			}
		}

		const attList = await attService.selectByEmailIds(c, [emailRow.emailId]);

		if (allInternal) {
			await this.HandleOnSiteEmail(c, allRecipients, emailRow, attList);
		} else {
			const domain = emailUtils.getDomain(accountRow.email);
			const resendToken = resendTokens[domain];
			const useCloudflareEmail = !!c.env.email;

			if (!useCloudflareEmail && !resendToken) {
				throw new BizError(t('noSendProvider'));
			}

			const outboundAttachments = [];
			for (const attRow of attList) {
				const obj = await r2Service.getObj(c, attRow.key);
				if (!obj) continue;
				const buff = obj instanceof ArrayBuffer ? obj : await obj.arrayBuffer();
				outboundAttachments.push({
					filename: attRow.filename,
					contentType: attRow.mimeType,
					mimeType: attRow.mimeType,
					size: attRow.size,
					content: buff
				});
			}

			const html = (emailRow.content || '').replace(/{{domain}}/g, domainUtils.toOssDomain(r2Domain) + '/');
			const providerParams = {
				name: emailRow.name,
				accountEmail: accountRow.email,
				receiveEmail,
				cc,
				bcc,
				subject: emailRow.subject,
				text: emailRow.text,
				html,
				attachments: outboundAttachments,
				sendType: emailRow.inReplyTo ? 'reply' : '',
				messageId: emailRow.inReplyTo || null,
				references: emailRow.relation || ''
			};

			const sendResult = useCloudflareEmail
				? await this.sendByCloudflareEmail(c, providerParams)
				: await this.sendByResend(resendToken, providerParams);

			if (sendResult?.error) {
				throw new BizError(sendResult.error.message);
			}

			await orm(c).update(email)
				.set({
					status: useCloudflareEmail ? emailConst.status.DELIVERED : emailConst.status.SENT,
					resendEmailId: sendResult?.data?.id || null
				})
				.where(eq(email.emailId, emailRow.emailId))
				.run();
		}

		if (roleRow.sendCount && roleRow.sendType !== 'internal') {
			await userService.incrUserSendCount(c, allRecipients.length, emailRow.userId);
		}

		if (Number(userRow?.autoAddContacts ?? 1) === 1) {
			await contactService.recordRecipients(c, emailRow.userId, allRecipients);
		}

		const dateStr = dayjs().format('YYYY-MM-DD');
		let daySendTotal = await c.env.kv.get(kvConst.SEND_DAY_COUNT + dateStr);
		if (!daySendTotal) {
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(allRecipients.length), { expirationTtl: 60 * 60 * 24 });
		} else {
			daySendTotal = Number(daySendTotal) + allRecipients.length;
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(daySendTotal), { expirationTtl: 60 * 60 * 24 });
		}
	},

	async detail(c, params, userId) {
		const emailId = Number(params?.emailId || 0);
		if (!Number.isInteger(emailId) || emailId <= 0) {
			throw new BizError(t('emailNotExist'), 404);
		}
		const row = await orm(c)
			.select({
				...email,
				starId: star.starId
			})
			.from(email)
			.leftJoin(star, and(eq(star.emailId, email.emailId), eq(star.userId, userId)))
			.where(and(eq(email.emailId, emailId), eq(email.userId, userId)))
			.get();

		if (!row) {
			throw new BizError(t('emailNotExist'), 404);
		}
		row.isStar = row.starId ? 1 : 0;
		const list = [row];
		await this.emailAddAtt(c, list);
		return list[0];
	},

	async archive(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds || params?.emailId);
		if (ids.length === 0) return { affected: 0 };
		const expand = shouldExpandThread(params);
		const targetRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: expand ? emailConst.folder.INBOX : null,
			isDelFilter: isDel.NORMAL
		});
		const ownedIds = targetRows
			.filter(r => !expand || r.type === emailConst.type.RECEIVE)
			.map(r => r.emailId);
		if (ownedIds.length === 0) return { affected: 0 };

		await orm(c)
			.update(email)
			.set({ folder: emailConst.folder.ARCHIVE, snoozeReturnedAt: null, snoozeUntil: null })
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();
		return { affected: ownedIds.length };
	},

	async unarchive(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds || params?.emailId);
		if (ids.length === 0) return { affected: 0 };
		const expand = shouldExpandThread(params);
		const targetRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: expand ? emailConst.folder.ARCHIVE : null,
			isDelFilter: isDel.NORMAL
		});
		const ownedIds = targetRows.map(r => r.emailId);
		if (ownedIds.length === 0) return { affected: 0 };

		await orm(c)
			.update(email)
			.set({ folder: emailConst.folder.INBOX })
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();
		return { affected: ownedIds.length };
	},

	async archiveList(c, params, userId) {
		let { emailId, size, timeSort, labelId } = params || {};
		size = Number(size) || 20;
		emailId = Number(emailId);
		timeSort = Number(timeSort);
		labelId = Number(labelId) || 0;
		if (size > 50) size = 50;
		if (!emailId) emailId = timeSort ? 0 : 9999999999;

		const conds = [
			eq(email.userId, userId),
			eq(email.isDel, isDel.NORMAL),
			eq(email.folder, emailConst.folder.ARCHIVE),
			ne(email.status, emailConst.status.SAVING),
			ne(email.status, emailConst.status.SCHEDULED)
		];
		if (labelId > 0) {
			const ownedLabel = await labelService.selectByIdForUser(c, labelId, userId);
			if (!ownedLabel) return { list: [], total: 0 };
			conds.push(sql`EXISTS (SELECT 1 FROM email_label el WHERE el.email_id = ${email.emailId} AND el.user_id = ${userId} AND el.label_id = ${labelId})`);
		}

		const baseCond = and(...conds);
		const query = orm(c)
			.select({ ...email, starId: star.starId })
			.from(email)
			.leftJoin(star, and(eq(star.emailId, email.emailId), eq(star.userId, userId)))
			.where(and(baseCond, timeSort ? gt(email.emailId, emailId) : lt(email.emailId, emailId)));

		if (timeSort) query.orderBy(asc(email.emailId));
		else query.orderBy(desc(email.emailId));

		const [rows, totalRow] = await Promise.all([
			query.limit(size).all(),
			orm(c).select({ total: count() }).from(email).where(baseCond).get()
		]);

		const list = rows.map(item => ({
			...item,
			isStar: item.starId != null ? 1 : 0,
			threadCount: 1
		}));
		await this.emailAddAtt(c, list);
		return { list, total: Number(totalRow?.total || 0) };
	},

	async snooze(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds || params?.emailId);
		const snoozeUntil = Number(params?.snoozeUntil);
		if (!Number.isFinite(snoozeUntil) || snoozeUntil <= Date.now()) {
			throw new BizError(t('invalidSnoozeTime'));
		}
		if (ids.length === 0) return { affected: 0 };

		const expand = shouldExpandThread(params);
		const targetRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: emailConst.folder.INBOX,
			isDelFilter: isDel.NORMAL
		});
		// Only snooze received inbox emails (never drag Spam/Archive/Sent into Snoozed/Inbox)
		const ownedIds = targetRows
			.filter(r => r.type === emailConst.type.RECEIVE && (r.folder || emailConst.folder.INBOX) === emailConst.folder.INBOX)
			.map(r => r.emailId);
		if (ownedIds.length === 0) return { affected: 0 };

		await orm(c)
			.update(email)
			.set({ snoozeUntil: Math.floor(snoozeUntil), snoozeReturnedAt: null })
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();
		return { affected: ownedIds.length, snoozeUntil: Math.floor(snoozeUntil) };
	},

	async unsnooze(c, params, userId) {
		const ids = normalizeEmailIds(params?.emailIds || params?.emailId);
		if (ids.length === 0) return { affected: 0 };

		const expand = shouldExpandThread(params);
		const targetRows = await this.resolveOwnedRows(c, userId, ids, {
			expandThread: expand,
			folder: null,
			isDelFilter: isDel.NORMAL
		});
		const ownedIds = targetRows.map(r => r.emailId);
		if (ownedIds.length === 0) return { affected: 0 };

		await orm(c)
			.update(email)
			.set({ snoozeUntil: null })
			.where(and(eq(email.userId, userId), inArray(email.emailId, ownedIds)))
			.run();
		return { affected: ownedIds.length };
	},

	async snoozedList(c, params, userId) {
		let size = Number(params?.size) || 30;
		if (size > 50) size = 50;
		const nowMs = Date.now();

		const res = await c.env.db
			.prepare(`
				SELECT e.*, s.star_id
				FROM email e
				LEFT JOIN star s ON s.email_id = e.email_id AND s.user_id = ?1
				WHERE e.user_id = ?1
					AND e.is_del = 0
					AND e.snooze_until IS NOT NULL
					AND e.snooze_until > ?2
				ORDER BY e.snooze_until ASC, e.email_id DESC
				LIMIT ?3
			`)
			.bind(userId, nowMs, size)
			.all();

		const totalRow = await c.env.db
			.prepare(`SELECT COUNT(*) AS total FROM email WHERE user_id = ?1 AND is_del = 0 AND snooze_until IS NOT NULL AND snooze_until > ?2`)
			.bind(userId, nowMs)
			.first();

		const list = (res.results || []).map(mapRawEmailRow);
		await this.emailAddAtt(c, list);
		return { list, total: Number(totalRow?.total || 0) };
	},

	async processDueSnoozedEmails(c, nowMs = Date.now()) {
		if (!c?.env?.db) return { returned: 0 };
		let returned = 0;
		try {
			const dueRes = await c.env.db
				.prepare(`SELECT email_id FROM email WHERE is_del = 0 AND snooze_until IS NOT NULL AND snooze_until <= ?1 ORDER BY snooze_until ASC LIMIT 50`)
				.bind(nowMs)
				.all();
			const ids = (dueRes.results || []).map(r => r.email_id);
			for (const id of ids) {
				const claimed = await c.env.db
					.prepare(`
						UPDATE email
						SET snooze_until = NULL,
							snooze_returned_at = ?1,
							unread = 0,
							folder = 'inbox'
						WHERE email_id = ?2
							AND is_del = 0
							AND snooze_until IS NOT NULL
							AND snooze_until <= ?1
						RETURNING *
					`)
					.bind(nowMs, id)
					.first();
				if (!claimed) continue;
				returned++;
				const row = mapRawEmailRow(claimed);
				if (row.type === emailConst.type.RECEIVE) {
					try {
						const uRow = await userService.selectById(c, row.userId);
						if (uRow) {
							await pushService.notifySnoozeReturned(c, uRow, row);
						}
					} catch (err) {
						console.warn('[snooze] push notify failed:', err?.message || err);
					}
				}
			}
		} catch (err) {
			console.warn('[snooze] processDueSnoozedEmails failed:', err?.message || err);
		}
		return { returned };
	}
};

export default emailService;
