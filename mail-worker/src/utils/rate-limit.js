import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

export const LOGIN_IP_LIMIT = 10;
export const LOGIN_EMAIL_LIMIT = 5;
export const LOGIN_WINDOW_SECONDS = 15 * 60;

export const REGISTER_IP_LIMIT = 5;
export const REGISTER_WINDOW_SECONDS = 60 * 60;

export const SEND_USER_LIMIT = 30;
export const SEND_WINDOW_SECONDS = 10 * 60;

export const AUTO_REPLY_DAILY_LIMIT = 50;
export const AUTO_REPLY_DAY_WINDOW_SECONDS = 24 * 60 * 60;

export const TOTP_TICKET_LIMIT = 5;
export const TOTP_TICKET_WINDOW_SECONDS = 5 * 60;
export const TOTP_USER_LIMIT = 10;
export const TOTP_USER_WINDOW_SECONDS = 15 * 60;

const RATE_LIMIT_PREFIX = 'rl:';

const ATOMIC_UPSERT_SQL = `
	INSERT INTO rate_limit (rl_key, count, reset_at) VALUES (?1, 1, ?2 + ?3)
	ON CONFLICT(rl_key) DO UPDATE SET
		count    = CASE WHEN reset_at <= ?2 THEN 1 ELSE count + 1 END,
		reset_at = CASE WHEN reset_at <= ?2 THEN ?2 + ?3 ELSE reset_at END
	RETURNING count, reset_at
`;

export function getClientIp(c) {
	const cfIp = c.req.header('cf-connecting-ip');
	return cfIp ? cfIp.trim() : 'unknown';
}

export function normalizeEmailKey(email) {
	return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function loginIpKey(ip) {
	return `${RATE_LIMIT_PREFIX}login:ip:${ip}`;
}

export function loginEmailKey(email) {
	return `${RATE_LIMIT_PREFIX}login:email:${normalizeEmailKey(email)}`;
}

export function registerIpKey(ip) {
	return `${RATE_LIMIT_PREFIX}register:ip:${ip}`;
}

export function sendUserKey(userId) {
	return `${RATE_LIMIT_PREFIX}send:user:${userId}`;
}

export function autoReplyDayKey(userId, dateStr) {
	return `${RATE_LIMIT_PREFIX}autoreply:user:${userId}:${dateStr}`;
}

export function totpTicketKey(ticket) {
	return `${RATE_LIMIT_PREFIX}2fa:ticket:${ticket}`;
}

export function totpUserKey(userId) {
	return `${RATE_LIMIT_PREFIX}2fa:user:${userId}`;
}

const rateLimit = {
	async isLimited(db, key, limit, nowMs = Date.now()) {
		const nowSec = Math.floor(nowMs / 1000);
		try {
			const row = await db.prepare(
				`SELECT count, reset_at FROM rate_limit WHERE rl_key = ?1`
			).bind(key).first();
			return row !== null && row !== undefined && row.reset_at > nowSec && row.count >= limit;
		} catch (err) {
			console.error('[rate-limit] isLimited failed:', err);
			return false;
		}
	},

	async increment(db, key, windowSeconds, nowMs = Date.now()) {
		const nowSec = Math.floor(nowMs / 1000);
		try {
			const row = await db.prepare(ATOMIC_UPSERT_SQL).bind(key, nowSec, windowSeconds).first();
			return { count: row.count, resetAt: row.reset_at };
		} catch (err) {
			console.error('[rate-limit] increment failed:', err);
			return { count: 0, resetAt: nowSec + windowSeconds };
		}
	},

	async consume(db, key, limit, windowSeconds, nowMs = Date.now()) {
		const nowSec = Math.floor(nowMs / 1000);
		try {
			const row = await db.prepare(ATOMIC_UPSERT_SQL).bind(key, nowSec, windowSeconds).first();
			return {
				allowed: row.count <= limit,
				count: row.count,
				resetAt: row.reset_at
			};
		} catch (err) {
			console.error('[rate-limit] consume failed:', err);
			return { allowed: true, count: 0, resetAt: nowSec + windowSeconds };
		}
	},

	async reset(db, key) {
		try {
			await db.prepare(`DELETE FROM rate_limit WHERE rl_key = ?1`).bind(key).run();
		} catch (err) {
			console.error('[rate-limit] reset failed:', err);
		}
	},

	async clearExpired(c, nowMs = Date.now()) {
		const nowSec = Math.floor(nowMs / 1000);
		try {
			await c.env.db.prepare(`DELETE FROM rate_limit WHERE reset_at < ?1`).bind(nowSec).run();
		} catch (err) {
			console.error('[rate-limit] clearExpired failed:', err);
		}
	},

	async assertLoginAllowed(c, email) {
		const ip = getClientIp(c);
		const ipLimited = await this.isLimited(c.env.db, loginIpKey(ip), LOGIN_IP_LIMIT);
		if (ipLimited) {
			throw new BizError(t('tooManyAttempts'), 429);
		}
		const normalizedEmail = normalizeEmailKey(email);
		if (normalizedEmail) {
			const emailLimited = await this.isLimited(c.env.db, loginEmailKey(normalizedEmail), LOGIN_EMAIL_LIMIT);
			if (emailLimited) {
				throw new BizError(t('tooManyAttempts'), 429);
			}
		}
	},

	async recordLoginFailure(c, email) {
		const ip = getClientIp(c);
		await this.increment(c.env.db, loginIpKey(ip), LOGIN_WINDOW_SECONDS);
		const normalizedEmail = normalizeEmailKey(email);
		if (normalizedEmail) {
			await this.increment(c.env.db, loginEmailKey(normalizedEmail), LOGIN_WINDOW_SECONDS);
		}
	},

	async resetLoginEmailLimit(c, email) {
		const normalizedEmail = normalizeEmailKey(email);
		if (normalizedEmail) {
			await this.reset(c.env.db, loginEmailKey(normalizedEmail));
		}
	},

	async assertRegisterAllowed(c) {
		const ip = getClientIp(c);
		const res = await this.consume(c.env.db, registerIpKey(ip), REGISTER_IP_LIMIT, REGISTER_WINDOW_SECONDS);
		if (!res.allowed) {
			throw new BizError(t('tooManyAttempts'), 429);
		}
	},

	async assertSendAllowed(c, userId) {
		const res = await this.consume(c.env.db, sendUserKey(userId), SEND_USER_LIMIT, SEND_WINDOW_SECONDS);
		if (!res.allowed) {
			throw new BizError(t('tooManyAttempts'), 429);
		}
	},

	async consumeAutoReplyDaily(c, userId, nowMs = Date.now(), limit = AUTO_REPLY_DAILY_LIMIT) {
		const dateStr = new Date(nowMs).toISOString().slice(0, 10);
		return this.consume(c.env.db, autoReplyDayKey(userId, dateStr), limit, AUTO_REPLY_DAY_WINDOW_SECONDS, nowMs);
	},

	async consume2faTicketAttempt(c, ticket) {
		if (!ticket) return;
		const res = await this.consume(c.env.db, totpTicketKey(ticket), TOTP_TICKET_LIMIT, TOTP_TICKET_WINDOW_SECONDS);
		if (!res.allowed) {
			throw new BizError(t('tooManyAttempts'), 429);
		}
	},

	async consume2faUserAttempt(c, userId) {
		if (!userId) return;
		const res = await this.consume(c.env.db, totpUserKey(userId), TOTP_USER_LIMIT, TOTP_USER_WINDOW_SECONDS);
		if (!res.allowed) {
			throw new BizError(t('tooManyAttempts'), 429);
		}
	},

	async release2faUserAttemptOnSuccess(c, userId) {
		if (!userId) return;
		try {
			await c.env.db
				.prepare(`UPDATE rate_limit SET count = CASE WHEN count > 0 THEN count - 1 ELSE 0 END WHERE rl_key = ?1`)
				.bind(totpUserKey(userId))
				.run();
		} catch (err) {
			console.error('[rate-limit] release2faUserAttemptOnSuccess failed:', err);
		}
	},

	async claim2faTicketOnce(c, ticket, ttlSeconds = 600) {
		if (!ticket) return false;
		const nowSec = Math.floor(Date.now() / 1000);
		const usedKey = `${RATE_LIMIT_PREFIX}2fa:used:${ticket}`;
		try {
			const res = await c.env.db
				.prepare(`INSERT OR IGNORE INTO rate_limit (rl_key, count, reset_at) VALUES (?1, 1, ?2)`)
				.bind(usedKey, nowSec + ttlSeconds)
				.run();
			return Number(res?.meta?.changes || 0) === 1;
		} catch (err) {
			console.error('[rate-limit] claim2faTicketOnce failed:', err);
			return false;
		}
	},

	async assert2faAllowed(c, ticket, userId) {
		if (ticket) {
			const ticketLimited = await this.isLimited(c.env.db, totpTicketKey(ticket), TOTP_TICKET_LIMIT);
			if (ticketLimited) {
				throw new BizError(t('tooManyAttempts'), 429);
			}
		}
		if (userId) {
			const userLimited = await this.isLimited(c.env.db, totpUserKey(userId), TOTP_USER_LIMIT);
			if (userLimited) {
				throw new BizError(t('tooManyAttempts'), 429);
			}
		}
	},

	async record2faFailure(c, ticket, userId) {
		if (ticket) {
			await this.increment(c.env.db, totpTicketKey(ticket), TOTP_TICKET_WINDOW_SECONDS);
		}
		if (userId) {
			await this.increment(c.env.db, totpUserKey(userId), TOTP_USER_WINDOW_SECONDS);
		}
	},

	async reset2faTicketLimit(c, ticket) {
		if (ticket) {
			await this.reset(c.env.db, totpTicketKey(ticket));
		}
	}
};

export default rateLimit;
