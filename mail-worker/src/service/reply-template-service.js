import { and, asc, eq, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import replyTemplate from '../entity/reply-template';
import BizError from '../error/biz-error';
import { sanitizeSignatureHtml } from '../utils/sanitize-html';
import { t } from '../i18n/i18n';

export const MAX_TEMPLATES_PER_USER = 50;
export const MAX_TEMPLATE_NAME_LEN = 60;
export const MAX_TEMPLATE_CONTENT_BYTES = 100 * 1024;
const textEncoder = new TextEncoder();

const replyTemplateService = {
	async list(c, userId) {
		return await orm(c)
			.select()
			.from(replyTemplate)
			.where(eq(replyTemplate.userId, userId))
			.orderBy(asc(replyTemplate.sort), asc(replyTemplate.templateId))
			.all();
	},

	async add(c, params, userId) {
		const name = String(params?.name || '').trim();
		if (!name) {
			throw new BizError(t('emptyTemplateName'));
		}
		if (name.length > MAX_TEMPLATE_NAME_LEN) {
			throw new BizError(t('templateNameTooLong'));
		}

		const rawContent = String(params?.content || '');
		if (textEncoder.encode(rawContent).byteLength > MAX_TEMPLATE_CONTENT_BYTES) {
			throw new BizError(t('templateContentTooLarge'));
		}
		const content = sanitizeSignatureHtml(rawContent);
		if (textEncoder.encode(content).byteLength > MAX_TEMPLATE_CONTENT_BYTES) {
			throw new BizError(t('templateContentTooLarge'));
		}

		const countRow = await c.env.db
			.prepare(`SELECT COUNT(*) AS cnt FROM reply_template WHERE user_id = ?1`)
			.bind(userId)
			.first();
		if (Number(countRow?.cnt || 0) >= MAX_TEMPLATES_PER_USER) {
			throw new BizError(t('templateLimit'));
		}

		const maxSortRow = await c.env.db
			.prepare(`SELECT COALESCE(MAX(sort), 0) AS max_sort FROM reply_template WHERE user_id = ?1`)
			.bind(userId)
			.first();
		const nextSort = Number(maxSortRow?.max_sort || 0) + 1;
		const nowSql = new Date().toISOString().replace('T', ' ').slice(0, 19);

		return await orm(c)
			.insert(replyTemplate)
			.values({
				userId,
				name,
				content,
				sort: nextSort,
				createTime: nowSql,
				updateTime: nowSql
			})
			.returning()
			.get();
	},

	async set(c, params, userId) {
		const templateId = Number(params?.templateId);
		if (!Number.isInteger(templateId) || templateId <= 0) {
			throw new BizError(t('templateNotFound'), 404);
		}
		const existing = await orm(c)
			.select()
			.from(replyTemplate)
			.where(and(eq(replyTemplate.templateId, templateId), eq(replyTemplate.userId, userId)))
			.get();
		if (!existing) {
			throw new BizError(t('templateNotFound'), 404);
		}

		const name = String(params?.name ?? existing.name).trim();
		if (!name) {
			throw new BizError(t('emptyTemplateName'));
		}
		if (name.length > MAX_TEMPLATE_NAME_LEN) {
			throw new BizError(t('templateNameTooLong'));
		}

		const rawContent = String(params?.content ?? existing.content);
		if (textEncoder.encode(rawContent).byteLength > MAX_TEMPLATE_CONTENT_BYTES) {
			throw new BizError(t('templateContentTooLarge'));
		}
		const content = sanitizeSignatureHtml(rawContent);
		if (textEncoder.encode(content).byteLength > MAX_TEMPLATE_CONTENT_BYTES) {
			throw new BizError(t('templateContentTooLarge'));
		}

		const nowSql = new Date().toISOString().replace('T', ' ').slice(0, 19);
		return await orm(c)
			.update(replyTemplate)
			.set({ name, content, updateTime: nowSql })
			.where(and(eq(replyTemplate.templateId, templateId), eq(replyTemplate.userId, userId)))
			.returning()
			.get();
	},

	async reorder(c, params, userId) {
		const ids = Array.isArray(params?.templateIds)
			? params.templateIds.map(Number).filter(n => Number.isInteger(n) && n > 0)
			: [];
		for (let i = 0; i < ids.length; i++) {
			await orm(c)
				.update(replyTemplate)
				.set({ sort: i })
				.where(and(eq(replyTemplate.templateId, ids[i]), eq(replyTemplate.userId, userId)))
				.run();
		}
		return await this.list(c, userId);
	},

	async delete(c, templateId, userId) {
		const id = Number(templateId);
		if (!Number.isInteger(id) || id <= 0) {
			throw new BizError(t('templateNotFound'), 404);
		}
		const existing = await orm(c)
			.select({ templateId: replyTemplate.templateId })
			.from(replyTemplate)
			.where(and(eq(replyTemplate.templateId, id), eq(replyTemplate.userId, userId)))
			.get();
		if (!existing) {
			throw new BizError(t('templateNotFound'), 404);
		}
		await orm(c)
			.delete(replyTemplate)
			.where(and(eq(replyTemplate.templateId, id), eq(replyTemplate.userId, userId)))
			.run();
		return { deleted: 1 };
	}
};

export default replyTemplateService;
