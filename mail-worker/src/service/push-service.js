import orm from '../entity/orm';
import pushSubscription from '../entity/push-subscription';
import user from '../entity/user';
import { and, desc, eq } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { emailConst, isDel } from '../const/entity-const';
import { base64UrlDecode, sendWebPush } from '../utils/web-push';
import { t } from '../i18n/i18n';

const MAX_SUBSCRIPTIONS_PER_USER = 20;
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_SUBJECT_LENGTH = 120;
const MAX_SENDER_LENGTH = 80;

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
	'fcm.googleapis.com',
	'android.googleapis.com',
	'web.push.apple.com'
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
	'.push.services.mozilla.com',
	'.notify.windows.com',
	'.push.apple.com'
];

export function isAllowedPushEndpoint(endpoint) {
	let parsedUrl;
	try {
		parsedUrl = new URL(String(endpoint || '').trim());
	} catch (_) {
		return false;
	}
	if (parsedUrl.protocol !== 'https:') return false;
	if (parsedUrl.username || parsedUrl.password) return false;
	if (parsedUrl.port && parsedUrl.port !== '443') return false;
	const host = parsedUrl.hostname.toLowerCase();
	if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) return true;
	return ALLOWED_PUSH_HOST_SUFFIXES.some(suffix => host.endsWith(suffix) && host.length > suffix.length);
}

function getVapidConfig(c) {
	const publicKey = String(c?.env?.vapid_public_key || '').trim();
	const privateKey = String(c?.env?.vapid_private_key || '').trim();
	const subject = String(c?.env?.vapid_subject || '').trim();
	if (!publicKey || !privateKey || !subject) {
		return null;
	}
	try {
		const pubBytes = base64UrlDecode(publicKey);
		const privBytes = base64UrlDecode(privateKey);
		if (pubBytes.byteLength !== 65 || pubBytes[0] !== 0x04 || privBytes.byteLength !== 32) {
			return null;
		}
	} catch (_) {
		return null;
	}
	return { publicKey, privateKey, subject };
}

function validateSubscriptionInput(params) {
	const endpoint = String(params?.endpoint || '').trim();
	const p256dh = String(params?.keys?.p256dh ?? params?.p256dh ?? '').trim();
	const auth = String(params?.keys?.auth ?? params?.auth ?? '').trim();

	if (!endpoint || endpoint.length > MAX_ENDPOINT_LENGTH || !isAllowedPushEndpoint(endpoint)) {
		throw new BizError(t('pushInvalidSubscription'), 400);
	}

	try {
		const pubBytes = base64UrlDecode(p256dh);
		const authBytes = base64UrlDecode(auth);
		if (pubBytes.byteLength !== 65 || pubBytes[0] !== 0x04 || authBytes.byteLength !== 16) {
			throw new BizError(t('pushInvalidSubscription'), 400);
		}
	} catch (e) {
		if (e instanceof BizError) throw e;
		throw new BizError(t('pushInvalidSubscription'), 400);
	}

	return { endpoint, p256dh, auth };
}

const pushService = {

	isConfigured(c) {
		return getVapidConfig(c) !== null;
	},

	async getConfig(c, userId) {
		const vapid = getVapidConfig(c);
		if (!vapid) {
			return {
				enabled: false,
				publicKey: '',
				pushHideContent: 0,
				subscriptionCount: 0
			};
		}

		const [userRow, countRow] = await Promise.all([
			orm(c).select({ pushHideContent: user.pushHideContent }).from(user).where(eq(user.userId, userId)).get(),
			c.env.db
				.prepare(`SELECT COUNT(*) AS cnt FROM push_subscription WHERE user_id = ?`)
				.bind(userId)
				.first()
		]);

		return {
			enabled: true,
			publicKey: vapid.publicKey,
			pushHideContent: Number(userRow?.pushHideContent || 0) ? 1 : 0,
			subscriptionCount: Number(countRow?.cnt || 0)
		};
	},

	async subscribe(c, params, userId, uaHeader = '') {
		if (!this.isConfigured(c)) {
			throw new BizError(t('pushNotConfigured'), 503);
		}

		const { endpoint, p256dh, auth } = validateSubscriptionInput(params);
		const ua = String(params?.ua || uaHeader || '').trim().slice(0, 300);

		const existing = await orm(c)
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.endpoint, endpoint))
			.get();

		let row;
		if (existing) {
			row = await orm(c)
				.update(pushSubscription)
				.set({ userId, p256dh, auth, ua })
				.where(eq(pushSubscription.id, existing.id))
				.returning()
				.get();
		} else {
			row = await orm(c)
				.insert(pushSubscription)
				.values({ userId, endpoint, p256dh, auth, ua })
				.returning()
				.get();
		}

		// Keep at most MAX_SUBSCRIPTIONS_PER_USER per user
		const userSubs = await orm(c)
			.select({ id: pushSubscription.id })
			.from(pushSubscription)
			.where(eq(pushSubscription.userId, userId))
			.orderBy(desc(pushSubscription.id))
			.all();

		if (userSubs.length > MAX_SUBSCRIPTIONS_PER_USER) {
			const toPrune = userSubs.slice(MAX_SUBSCRIPTIONS_PER_USER);
			for (const stale of toPrune) {
				await orm(c).delete(pushSubscription).where(eq(pushSubscription.id, stale.id)).run();
			}
		}

		return {
			id: row.id,
			endpoint: row.endpoint
		};
	},

	async unsubscribe(c, params, userId) {
		const id = Number(params?.id || 0);
		const endpoint = String(params?.endpoint || '').trim();

		if (!id && !endpoint) {
			throw new BizError(t('pushInvalidSubscription'), 400);
		}

		const target = id > 0
			? await orm(c).select().from(pushSubscription).where(eq(pushSubscription.id, id)).get()
			: await orm(c).select().from(pushSubscription).where(eq(pushSubscription.endpoint, endpoint)).get();

		if (!target) {
			return { deleted: 0 };
		}

		if (Number(target.userId) !== Number(userId)) {
			throw new BizError(t('accessDenied'), 403);
		}

		await orm(c)
			.delete(pushSubscription)
			.where(and(eq(pushSubscription.id, target.id), eq(pushSubscription.userId, userId)))
			.run();

		return { deleted: 1 };
	},

	async sendToSubscriptions(c, subs, payload, { fetchImpl = fetch } = {}) {
		const vapid = getVapidConfig(c);
		if (!vapid || !Array.isArray(subs) || subs.length === 0) {
			return { sent: 0, removed: 0, failed: 0 };
		}

		let sent = 0;
		let removed = 0;
		let failed = 0;

		await Promise.all(subs.map(async (sub) => {
			try {
				const res = await sendWebPush({
					subscription: sub,
					payload,
					vapid,
					fetchImpl
				});

				if (res.gone) {
					await orm(c).delete(pushSubscription).where(eq(pushSubscription.id, sub.id)).run();
					removed += 1;
				} else if (res.ok) {
					sent += 1;
				} else {
					failed += 1;
					console.warn(`[push] endpoint returned HTTP ${res.status} for sub ${sub.id}`);
				}
			} catch (err) {
				failed += 1;
				console.warn(`[push] delivery error for sub ${sub.id}: ${err?.message || err}`);
			}
		}));

		return { sent, removed, failed };
	},

	async sendTest(c, params, userId, { fetchImpl = fetch } = {}) {
		if (!this.isConfigured(c)) {
			throw new BizError(t('pushNotConfigured'), 503);
		}

		const endpoint = String(params?.endpoint || '').trim();
		let subs = await orm(c)
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.userId, userId))
			.all();

		if (endpoint) {
			const matched = subs.filter(s => s.endpoint === endpoint);
			if (matched.length > 0) subs = matched;
		}

		if (subs.length === 0) {
			throw new BizError(t('pushNoSubscription'), 400);
		}

		const payload = {
			title: t('pushTestTitle'),
			body: t('pushTestBody'),
			emailId: 0,
			isTest: true
		};

		return this.sendToSubscriptions(c, subs, payload, { fetchImpl });
	},

	buildNewEmailPayload(userRow, emailRow) {
		const hideContent = Number(userRow?.pushHideContent || 0) === 1;
		if (hideContent) {
			return {
				hidden: true,
				emailId: Number(emailRow.emailId)
			};
		}

		const sender = String(emailRow.name || emailRow.sendEmail || '').trim().slice(0, MAX_SENDER_LENGTH);
		const subject = String(emailRow.subject || '').trim().slice(0, MAX_SUBJECT_LENGTH);
		return {
			hidden: false,
			sender,
			subject,
			emailId: Number(emailRow.emailId)
		};
	},

	async notifyNewEmail(c, userRow, emailRow, { fetchImpl = fetch } = {}) {
		if (!this.isConfigured(c) || !userRow?.userId || !emailRow?.emailId) {
			return { sent: 0, removed: 0, failed: 0 };
		}

		// Only notify for unread emails remaining in Inbox (not Spam, not Trash, not marked read by filter rule)
		if (
			emailRow.folder !== emailConst.folder.INBOX ||
			Number(emailRow.isDel) !== isDel.NORMAL ||
			Number(emailRow.unread) !== emailConst.unread.UNREAD
		) {
			return { sent: 0, removed: 0, failed: 0 };
		}

		const subs = await orm(c)
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.userId, userRow.userId))
			.all();

		if (subs.length === 0) {
			return { sent: 0, removed: 0, failed: 0 };
		}

		const payload = this.buildNewEmailPayload(userRow, emailRow);
		if (emailRow.threadId) {
			payload.tag = `thread-${Number(emailRow.threadId)}`;
		} else {
			payload.tag = `email-${Number(emailRow.emailId)}`;
		}
		try {
			const cntRow = await c.env.db
				.prepare(`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ?1 AND folder = 'inbox' AND is_del = 0 AND type = 0 AND unread = 0 AND (snooze_until IS NULL OR snooze_until <= ?2)`)
				.bind(userRow.userId, Date.now())
				.first();
			payload.unreadCount = Number(cntRow?.cnt || 0);
		} catch (_) {
			// Ignore if column not yet migrated
		}
		return this.sendToSubscriptions(c, subs, payload, { fetchImpl });
	},

	async sendSecurityAlert(c, userId, { title, body, device = '', country = '' }, { fetchImpl = fetch } = {}) {
		if (!this.isConfigured(c) || !userId) {
			return { sent: 0, removed: 0, failed: 0 };
		}
		const subs = await orm(c)
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.userId, userId))
			.all();
		if (subs.length === 0) {
			return { sent: 0, removed: 0, failed: 0 };
		}
		const payload = {
			type: 'security-alert',
			title: String(title || 'New sign-in').slice(0, 100),
			body: String(body || '').slice(0, 200),
			device: String(device || '').slice(0, 80),
			country: String(country || '').slice(0, 20),
			tag: `security-${userId}`,
			url: '/settings'
		};
		return this.sendToSubscriptions(c, subs, payload, { fetchImpl });
	},

	async notifySnoozeReturned(c, userRow, emailRow, { fetchImpl = fetch } = {}) {
		if (!this.isConfigured(c) || !userRow?.userId || !emailRow?.emailId) {
			return { sent: 0, removed: 0, failed: 0 };
		}
		const subs = await orm(c)
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.userId, userRow.userId))
			.all();
		if (subs.length === 0) {
			return { sent: 0, removed: 0, failed: 0 };
		}
		const payload = this.buildNewEmailPayload(userRow, emailRow);
		payload.tag = emailRow.threadId ? `thread-${Number(emailRow.threadId)}` : `email-${Number(emailRow.emailId)}`;
		payload.isReminder = true;
		return this.sendToSubscriptions(c, subs, payload, { fetchImpl });
	}
};

export default pushService;
