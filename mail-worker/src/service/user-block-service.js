import orm from '../entity/orm';
import userBlock from '../entity/user-block';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import verifyUtils from '../utils/verify-utils';
import emailUtils from '../utils/email-utils';
import { t } from '../i18n/i18n';

const DOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

function normalizePattern(raw) {
	const cleaned = String(raw || '').trim().toLowerCase().replace(/^@+/, '');
	if (!cleaned || cleaned.length > 255 || /\s/.test(cleaned)) {
		return '';
	}
	if (verifyUtils.isEmail(cleaned) || DOMAIN_REGEX.test(cleaned)) {
		return cleaned;
	}
	return '';
}

const userBlockService = {

	normalizePattern,

	async list(c, userId) {
		return orm(c)
			.select()
			.from(userBlock)
			.where(eq(userBlock.userId, userId))
			.orderBy(desc(userBlock.id))
			.all();
	},

	async add(c, params, userId) {
		const pattern = normalizePattern(params?.pattern);
		if (!pattern) {
			throw new BizError(t('invalidBlockPattern'));
		}

		const existing = await orm(c)
			.select()
			.from(userBlock)
			.where(
				and(
					eq(userBlock.userId, userId),
					sql`${userBlock.pattern} COLLATE NOCASE = ${pattern}`
				)
			)
			.get();

		if (existing) {
			return existing;
		}

		return orm(c)
			.insert(userBlock)
			.values({ userId, pattern })
			.returning()
			.get();
	},

	async remove(c, params, userId) {
		const id = Number(params?.id);
		if (!Number.isInteger(id) || id <= 0) {
			return;
		}
		await orm(c)
			.delete(userBlock)
			.where(and(eq(userBlock.userId, userId), eq(userBlock.id, id)))
			.run();
	},

	async removeByPatterns(c, patterns, userId) {
		const normalized = [...new Set(
			(patterns || []).map(p => normalizePattern(p)).filter(Boolean)
		)];
		if (normalized.length === 0) {
			return;
		}
		await orm(c)
			.delete(userBlock)
			.where(
				and(
					eq(userBlock.userId, userId),
					inArray(sql`LOWER(${userBlock.pattern})`, normalized)
				)
			)
			.run();
	},

	async isBlocked(c, userId, senderEmail) {
		if (!userId || !senderEmail) {
			return false;
		}
		const addr = String(senderEmail).trim().toLowerCase();
		if (!addr) {
			return false;
		}
		const domain = (emailUtils.getDomain(addr) || '').toLowerCase();
		const cond = domain
			? or(
				sql`${userBlock.pattern} COLLATE NOCASE = ${addr}`,
				sql`${userBlock.pattern} COLLATE NOCASE = ${domain}`
			)
			: sql`${userBlock.pattern} COLLATE NOCASE = ${addr}`;

		const row = await orm(c)
			.select({ id: userBlock.id })
			.from(userBlock)
			.where(and(eq(userBlock.userId, userId), cond))
			.limit(1)
			.get();

		return Boolean(row);
	}
};

export default userBlockService;
