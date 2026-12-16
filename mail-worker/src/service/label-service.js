import orm from '../entity/orm';
import label from '../entity/label';
import emailLabel from '../entity/email-label';
import email from '../entity/email';
import { and, eq, inArray, ne, count, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { emailConst, isDel } from '../const/entity-const';
import { t } from '../i18n/i18n';

export const MAX_LABELS_PER_USER = 50;
export const MAX_LABEL_NAME_LENGTH = 40;
export const VALID_LABEL_COLORS = Object.freeze([
	'gray',
	'red',
	'orange',
	'yellow',
	'green',
	'teal',
	'blue',
	'purple'
]);
const VALID_COLOR_SET = new Set(VALID_LABEL_COLORS);

function normalizeIdList(raw) {
	if (!raw) return [];
	const arr = Array.isArray(raw) ? raw : String(raw).split(',');
	const set = new Set();
	for (const item of arr) {
		const n = Number(item);
		if (Number.isInteger(n) && n > 0) {
			set.add(n);
		}
	}
	return [...set];
}

function validateLabelFields(params) {
	const name = String(params?.name || '').trim();
	if (!name) {
		throw new BizError(t('emptyLabelName'));
	}
	if (name.length > MAX_LABEL_NAME_LENGTH) {
		throw new BizError(t('labelNameTooLong'));
	}
	const color = params?.color === undefined || params?.color === '' ? 'gray' : String(params.color).trim().toLowerCase();
	if (!VALID_COLOR_SET.has(color)) {
		throw new BizError(t('invalidLabelColor'));
	}
	return { name, color };
}

const labelService = {

	async list(c, userId) {
		const sqlText = `
			SELECT
				l.label_id,
				l.user_id,
				l.name,
				l.color,
				l.sort,
				l.create_time,
				(
					SELECT COUNT(DISTINCT el.email_id)
					FROM email_label el
					JOIN email e ON e.email_id = el.email_id
					WHERE el.user_id = l.user_id
						AND el.label_id = l.label_id
						AND e.user_id = l.user_id
						AND e.is_del = 0
						AND e.folder != 'spam'
						AND e.status NOT IN (?, ?)
						AND e.unread = 0
				) AS unread_count
			FROM label l
			WHERE l.user_id = ?
			ORDER BY l.sort ASC, l.label_id ASC
		`;
		const res = await c.env.db
			.prepare(sqlText)
			.bind(emailConst.status.SAVING, emailConst.status.SCHEDULED, userId)
			.all();

		return (res.results || []).map(row => ({
			labelId: row.label_id,
			userId: row.user_id,
			name: row.name,
			color: row.color,
			sort: row.sort,
			createTime: row.create_time,
			unreadCount: Number(row.unread_count || 0)
		}));
	},

	async selectByIdForUser(c, labelId, userId) {
		const id = Number(labelId);
		if (!Number.isInteger(id) || id <= 0) {
			return null;
		}
		return orm(c)
			.select()
			.from(label)
			.where(and(eq(label.labelId, id), eq(label.userId, userId)))
			.get();
	},

	async assertOwnedLabelIds(c, labelIds, userId) {
		const ids = normalizeIdList(labelIds);
		if (ids.length === 0) return [];
		const rows = await orm(c)
			.select({ labelId: label.labelId })
			.from(label)
			.where(and(eq(label.userId, userId), inArray(label.labelId, ids)))
			.all();
		if (rows.length !== ids.length) {
			throw new BizError(t('labelNotFound'));
		}
		return ids;
	},

	async add(c, params, userId) {
		const { name, color } = validateLabelFields(params);

		const countRow = await orm(c)
			.select({ total: count() })
			.from(label)
			.where(eq(label.userId, userId))
			.get();

		const existingCount = Number(countRow?.total || 0);
		if (existingCount >= MAX_LABELS_PER_USER) {
			throw new BizError(t('labelLimit'));
		}

		const dup = await orm(c)
			.select({ labelId: label.labelId })
			.from(label)
			.where(and(eq(label.userId, userId), eq(label.name, name)))
			.get();

		if (dup) {
			throw new BizError(t('labelNameExists'));
		}

		const inserted = await orm(c)
			.insert(label)
			.values({
				userId,
				name,
				color,
				sort: existingCount
			})
			.returning()
			.get();

		return {
			...inserted,
			unreadCount: 0
		};
	},

	async set(c, params, userId) {
		const id = Number(params?.labelId);
		const existing = await this.selectByIdForUser(c, id, userId);
		if (!existing) {
			throw new BizError(t('labelNotFound'));
		}

		const { name, color } = validateLabelFields(params);

		const dup = await orm(c)
			.select({ labelId: label.labelId })
			.from(label)
			.where(and(eq(label.userId, userId), eq(label.name, name), ne(label.labelId, id)))
			.get();

		if (dup) {
			throw new BizError(t('labelNameExists'));
		}

		return orm(c)
			.update(label)
			.set({ name, color })
			.where(and(eq(label.labelId, id), eq(label.userId, userId)))
			.returning()
			.get();
	},

	async remove(c, params, userId) {
		const id = Number(params?.labelId);
		const existing = await this.selectByIdForUser(c, id, userId);
		if (!existing) {
			throw new BizError(t('labelNotFound'));
		}

		await orm(c)
			.delete(emailLabel)
			.where(and(eq(emailLabel.userId, userId), eq(emailLabel.labelId, id)))
			.run();

		await orm(c)
			.delete(label)
			.where(and(eq(label.labelId, id), eq(label.userId, userId)))
			.run();

		return { deleted: 1 };
	},

	async assign(c, params, userId) {
		const rawEmailIds = normalizeIdList(params?.emailIds);
		if (rawEmailIds.length === 0) {
			return { affected: 0 };
		}

		let addLabelIds = normalizeIdList(params?.addLabelIds);
		let removeLabelIds = normalizeIdList(params?.removeLabelIds);

		// Convenience form: { emailIds, labelIds, action: 'add' | 'remove' }
		if (params?.labelIds !== undefined) {
			const ids = normalizeIdList(params.labelIds);
			if (params.action === 'remove') {
				removeLabelIds = [...new Set([...removeLabelIds, ...ids])];
			} else {
				addLabelIds = [...new Set([...addLabelIds, ...ids])];
			}
		}

		const allLabelIds = [...new Set([...addLabelIds, ...removeLabelIds])];
		if (allLabelIds.length === 0) {
			return { affected: 0 };
		}

		// Verify ownership of ALL requested labels
		await this.assertOwnedLabelIds(c, allLabelIds, userId);

		// Verify ownership of ALL requested emails
		const ownedRows = await orm(c)
			.select({
				emailId: email.emailId,
				threadId: email.threadId,
				isDel: email.isDel
			})
			.from(email)
			.where(and(eq(email.userId, userId), inArray(email.emailId, rawEmailIds)))
			.all();

		if (ownedRows.length !== rawEmailIds.length) {
			throw new BizError(t('emailNotExist'));
		}

		let targetEmailIds = ownedRows.map(r => r.emailId);

		const expandThread = Boolean(params?.expandThread);
		if (expandThread) {
			const threadIds = [...new Set(ownedRows.filter(r => r.isDel === isDel.NORMAL).map(r => r.threadId || r.emailId))];
			if (threadIds.length > 0) {
				const expandedRows = await orm(c)
					.select({ emailId: email.emailId })
					.from(email)
					.where(
						and(
							eq(email.userId, userId),
							eq(email.isDel, isDel.NORMAL),
							inArray(sql`COALESCE(${email.threadId}, ${email.emailId})`, threadIds)
						)
					)
					.all();
				targetEmailIds = [...new Set([...targetEmailIds, ...expandedRows.map(r => r.emailId)])];
			}
		}

		if (addLabelIds.length > 0) {
			const stmts = [];
			for (const eid of targetEmailIds) {
				for (const lid of addLabelIds) {
					stmts.push(
						c.env.db
							.prepare(`INSERT OR IGNORE INTO email_label (email_id, label_id, user_id) VALUES (?, ?, ?)`)
							.bind(eid, lid, userId)
					);
				}
			}
			// Batch in chunks of 50 statements to stay well within D1 limits
			for (let i = 0; i < stmts.length; i += 50) {
				await c.env.db.batch(stmts.slice(i, i + 50));
			}
		}

		if (removeLabelIds.length > 0) {
			await orm(c)
				.delete(emailLabel)
				.where(
					and(
						eq(emailLabel.userId, userId),
						inArray(emailLabel.emailId, targetEmailIds),
						inArray(emailLabel.labelId, removeLabelIds)
					)
				)
				.run();
		}

		return { affected: targetEmailIds.length };
	},

	async attachLabelsToEmails(c, list, userId = null) {
		if (!Array.isArray(list) || list.length === 0) {
			return list;
		}
		for (const item of list) {
			item.labels = [];
		}

		const emailIds = [...new Set(list.map(item => Number(item.emailId)).filter(id => Number.isInteger(id) && id > 0))];
		if (emailIds.length === 0) {
			return list;
		}

		const placeholders = emailIds.map(() => '?').join(', ');
		const userSql = userId ? 'AND el.user_id = ?' : '';
		const bindings = userId ? [...emailIds, userId] : [...emailIds];

		const sqlText = `
			SELECT el.email_id, l.label_id, l.name, l.color
			FROM email_label el
			JOIN label l ON l.label_id = el.label_id AND l.user_id = el.user_id
			WHERE el.email_id IN (${placeholders})
				${userSql}
			ORDER BY l.sort ASC, l.label_id ASC
		`;

		const res = await c.env.db.prepare(sqlText).bind(...bindings).all();
		const byEmail = new Map();
		for (const row of res.results || []) {
			if (!byEmail.has(row.email_id)) {
				byEmail.set(row.email_id, []);
			}
			byEmail.get(row.email_id).push({
				labelId: row.label_id,
				name: row.name,
				color: row.color
			});
		}

		for (const item of list) {
			item.labels = byEmail.get(item.emailId) || [];
		}

		return list;
	},

	async removeByEmailIds(c, emailIds) {
		const ids = normalizeIdList(emailIds);
		if (ids.length === 0) return;
		await orm(c).delete(emailLabel).where(inArray(emailLabel.emailId, ids)).run();
	},

	async removeByUserIds(c, userIds) {
		const ids = normalizeIdList(userIds);
		if (ids.length === 0) return;
		await orm(c).delete(emailLabel).where(inArray(emailLabel.userId, ids)).run();
		await orm(c).delete(label).where(inArray(label.userId, ids)).run();
	}
};

export default labelService;
