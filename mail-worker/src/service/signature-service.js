import orm from '../entity/orm';
import signature from '../entity/signature';
import account from '../entity/account';
import { and, asc, count, eq } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { sanitizeSignatureHtml } from '../utils/sanitize-html';
import { t } from '../i18n/i18n';

export const MAX_SIGNATURES_PER_USER = 20;
export const MAX_SIGNATURE_NAME_LENGTH = 50;
export const MAX_SIGNATURE_CONTENT_BYTES = 200 * 1024; // 200 KB

const encoder = new TextEncoder();

function utcNowSql() {
	return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function utf8ByteLength(str) {
	return encoder.encode(String(str || '')).byteLength;
}

function validateNameAndContent(params) {
	const name = String(params?.name || '').trim();
	if (!name) {
		throw new BizError(t('emptySignatureName'));
	}
	if (name.length > MAX_SIGNATURE_NAME_LENGTH) {
		throw new BizError(t('signatureNameTooLong'));
	}

	const rawContent = String(params?.content ?? '');
	if (utf8ByteLength(rawContent) > MAX_SIGNATURE_CONTENT_BYTES) {
		throw new BizError(t('signatureContentTooLarge'));
	}

	const content = sanitizeSignatureHtml(rawContent);
	if (utf8ByteLength(content) > MAX_SIGNATURE_CONTENT_BYTES) {
		throw new BizError(t('signatureContentTooLarge'));
	}

	return { name, content };
}

const signatureService = {

	async list(c, userId) {
		return orm(c)
			.select()
			.from(signature)
			.where(eq(signature.userId, userId))
			.orderBy(asc(signature.sort), asc(signature.signatureId))
			.all();
	},

	async selectByIdForUser(c, signatureId, userId) {
		const id = Number(signatureId);
		if (!Number.isInteger(id) || id <= 0) {
			return null;
		}
		return orm(c)
			.select()
			.from(signature)
			.where(and(eq(signature.signatureId, id), eq(signature.userId, userId)))
			.get();
	},

	async add(c, params, userId) {
		const { name, content } = validateNameAndContent(params);

		const countRow = await orm(c)
			.select({ total: count() })
			.from(signature)
			.where(eq(signature.userId, userId))
			.get();

		const existingCount = Number(countRow?.total || 0);
		if (existingCount >= MAX_SIGNATURES_PER_USER) {
			throw new BizError(t('signatureLimit'));
		}

		const now = utcNowSql();
		return orm(c)
			.insert(signature)
			.values({
				userId,
				name,
				content,
				sort: existingCount,
				createTime: now,
				updateTime: now
			})
			.returning()
			.get();
	},

	async set(c, params, userId) {
		const id = Number(params?.signatureId);
		const existing = await this.selectByIdForUser(c, id, userId);
		if (!existing) {
			throw new BizError(t('signatureNotFound'));
		}

		const { name, content } = validateNameAndContent(params);
		const now = utcNowSql();

		return orm(c)
			.update(signature)
			.set({
				name,
				content,
				updateTime: now
			})
			.where(and(eq(signature.signatureId, id), eq(signature.userId, userId)))
			.returning()
			.get();
	},

	async remove(c, params, userId) {
		const id = Number(params?.signatureId);
		const existing = await this.selectByIdForUser(c, id, userId);
		if (!existing) {
			throw new BizError(t('signatureNotFound'));
		}

		await orm(c)
			.delete(signature)
			.where(and(eq(signature.signatureId, id), eq(signature.userId, userId)))
			.run();

		// Reset any accounts of this user that pointed to the deleted signature
		await orm(c)
			.update(account)
			.set({ sigNewId: 0 })
			.where(and(eq(account.userId, userId), eq(account.sigNewId, id)))
			.run();

		await orm(c)
			.update(account)
			.set({ sigReplyId: 0 })
			.where(and(eq(account.userId, userId), eq(account.sigReplyId, id)))
			.run();

		return { deleted: 1 };
	}
};

export default signatureService;
