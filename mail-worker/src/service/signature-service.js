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
export const MAX_TEMPLATE_JSON_BYTES = 20 * 1024; // 20 KB

const VALID_LAYOUTS = new Set(['A', 'B', 'C']);
const VALID_FONT_SIZES = new Set(['small', 'medium']);
const VALID_SOCIAL_KEYS = new Set(['facebook', 'instagram', 'youtube', 'linkedin', 'x', 'tiktok', 'github']);
const ALLOWED_TEMPLATE_KEYS = new Set([
	'layout',
	'fullName',
	'jobTitle',
	'company',
	'phone',
	'website',
	'email',
	'address',
	'avatar',
	'accentColor',
	'fontSize',
	'socials',
	'manualEdited'
]);
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i;
const DANGEROUS_URL_REGEX = /^(javascript|vbscript|data):/i;

const STRING_FIELD_LIMITS = {
	fullName: 100,
	jobTitle: 100,
	company: 100,
	phone: 50,
	website: 300,
	email: 150,
	address: 250
};

const encoder = new TextEncoder();

function utcNowSql() {
	return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function utf8ByteLength(str) {
	return encoder.encode(String(str || '')).byteLength;
}

function isPlainObject(val) {
	return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function normalizeUrlField(val, maxLen) {
	if (typeof val !== 'string') {
		throw new BizError(t('invalidSignatureTemplate'));
	}
	const trimmed = val.trim();
	if (trimmed.length > maxLen) {
		throw new BizError(t('invalidSignatureTemplate'));
	}
	const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '');
	if (normalized && DANGEROUS_URL_REGEX.test(normalized)) {
		throw new BizError(t('invalidSignatureTemplate'));
	}
	return trimmed;
}

export function validateTemplateJson(rawTemplate) {
	if (rawTemplate === undefined) {
		return undefined;
	}
	if (rawTemplate === null || rawTemplate === '') {
		return null;
	}

	let parsed;
	if (typeof rawTemplate === 'string') {
		if (utf8ByteLength(rawTemplate) > MAX_TEMPLATE_JSON_BYTES) {
			throw new BizError(t('signatureTemplateTooLarge'));
		}
		try {
			parsed = JSON.parse(rawTemplate);
		} catch (_) {
			throw new BizError(t('invalidSignatureTemplate'));
		}
	} else if (isPlainObject(rawTemplate)) {
		parsed = rawTemplate;
	} else {
		throw new BizError(t('invalidSignatureTemplate'));
	}

	if (!isPlainObject(parsed)) {
		throw new BizError(t('invalidSignatureTemplate'));
	}

	for (const key of Object.keys(parsed)) {
		if (!ALLOWED_TEMPLATE_KEYS.has(key)) {
			throw new BizError(t('invalidSignatureTemplate'));
		}
	}

	if (!VALID_LAYOUTS.has(parsed.layout)) {
		throw new BizError(t('invalidSignatureTemplate'));
	}

	const result = {
		layout: parsed.layout
	};

	for (const [field, maxLen] of Object.entries(STRING_FIELD_LIMITS)) {
		if (parsed[field] === undefined) {
			result[field] = '';
			continue;
		}
		if (field === 'website') {
			result[field] = normalizeUrlField(parsed[field], maxLen);
		} else {
			if (typeof parsed[field] !== 'string') {
				throw new BizError(t('invalidSignatureTemplate'));
			}
			const trimmed = parsed[field].trim();
			if (trimmed.length > maxLen) {
				throw new BizError(t('invalidSignatureTemplate'));
			}
			result[field] = trimmed;
		}
	}

	if (parsed.avatar === undefined || parsed.avatar === '') {
		result.avatar = '';
	} else {
		if (typeof parsed.avatar !== 'string') {
			throw new BizError(t('invalidSignatureTemplate'));
		}
		const trimmedAvatar = parsed.avatar.trim();
		if (trimmedAvatar && !SAFE_DATA_IMAGE_REGEX.test(trimmedAvatar)) {
			throw new BizError(t('invalidSignatureTemplate'));
		}
		result.avatar = trimmedAvatar;
	}

	if (parsed.accentColor === undefined || parsed.accentColor === '') {
		result.accentColor = '#2563eb';
	} else {
		if (typeof parsed.accentColor !== 'string' || !HEX_COLOR_REGEX.test(parsed.accentColor.trim())) {
			throw new BizError(t('invalidSignatureTemplate'));
		}
		result.accentColor = parsed.accentColor.trim().toLowerCase();
	}

	if (parsed.fontSize === undefined || parsed.fontSize === '') {
		result.fontSize = 'medium';
	} else {
		if (!VALID_FONT_SIZES.has(parsed.fontSize)) {
			throw new BizError(t('invalidSignatureTemplate'));
		}
		result.fontSize = parsed.fontSize;
	}

	const cleanSocials = {};
	if (parsed.socials !== undefined) {
		if (!isPlainObject(parsed.socials)) {
			throw new BizError(t('invalidSignatureTemplate'));
		}
		for (const key of Object.keys(parsed.socials)) {
			if (!VALID_SOCIAL_KEYS.has(key)) {
				throw new BizError(t('invalidSignatureTemplate'));
			}
			const val = normalizeUrlField(parsed.socials[key], 300);
			if (val) {
				cleanSocials[key] = val;
			}
		}
	}
	result.socials = cleanSocials;

	if (parsed.manualEdited !== undefined) {
		if (typeof parsed.manualEdited !== 'boolean') {
			throw new BizError(t('invalidSignatureTemplate'));
		}
		result.manualEdited = parsed.manualEdited;
	} else {
		result.manualEdited = false;
	}

	const serialized = JSON.stringify(result);
	if (utf8ByteLength(serialized) > MAX_TEMPLATE_JSON_BYTES) {
		throw new BizError(t('signatureTemplateTooLarge'));
	}

	return serialized;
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
		const validatedTemplate = validateTemplateJson(params?.templateJson);
		const templateJson = validatedTemplate === undefined ? null : validatedTemplate;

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
				templateJson,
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
		const validatedTemplate = validateTemplateJson(params?.templateJson);
		const now = utcNowSql();

		const updateValues = {
			name,
			content,
			updateTime: now
		};
		if (validatedTemplate !== undefined) {
			updateValues.templateJson = validatedTemplate;
		}

		return orm(c)
			.update(signature)
			.set(updateValues)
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
