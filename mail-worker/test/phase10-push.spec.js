import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import pushService, { isAllowedPushEndpoint } from '../src/service/push-service';
import {
	base64UrlEncode,
	base64UrlDecode,
	encryptWebPushPayload,
	createVapidJwt,
	verifyVapidJwt
} from '../src/utils/web-push';

async function fetchWorker(path, init = {}, customEnv = env) {
	const req = new Request(`http://127.0.0.1${path}`, init);
	const ctx = createExecutionContext();
	const res = await worker.fetch(req, customEnv, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

async function apiJson(path, { method = 'GET', token, body, customEnv = env } = {}) {
	const headers = {};
	if (token) headers.Authorization = token;
	if (body !== undefined) headers['Content-Type'] = 'application/json';
	const res = await fetchWorker(path, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined
	}, customEnv);
	const json = await res.json();
	return { status: res.status, json };
}

async function createAuthedUser({ email, roleId = 1 }) {
	const userRow = await env.db.prepare(
		`INSERT INTO user (email, type, password, salt, status, is_del, thread_mode)
		 VALUES (?, ?, 'hash', 'salt', 0, 0, 1)
		 RETURNING user_id, email, type`
	).bind(email, roleId).first();

	const accountRow = await env.db.prepare(
		`INSERT INTO account (email, name, user_id, is_del)
		 VALUES (?, ?, ?, 0)
		 RETURNING account_id, email, user_id`
	).bind(email, email.split('@')[0], userRow.user_id).first();

	const tokenUuid = crypto.randomUUID();
	const jwt = await jwtUtils.generateToken({ env }, { userId: userRow.user_id, token: tokenUuid });
	await env.kv.put(
		KvConst.AUTH_INFO + userRow.user_id,
		JSON.stringify({
			tokens: [tokenUuid],
			user: {
				userId: userRow.user_id,
				email: userRow.email,
				type: userRow.type
			},
			refreshTime: new Date().toISOString()
		})
	);

	return {
		userId: userRow.user_id,
		accountId: accountRow.account_id,
		email: userRow.email,
		token: jwt
	};
}

async function generateVapidKeys() {
	const kp = await crypto.subtle.generateKey(
		{ name: 'ECDSA', namedCurve: 'P-256' },
		true,
		['sign', 'verify']
	);
	const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
	const jwkPriv = await crypto.subtle.exportKey('jwk', kp.privateKey);
	return {
		publicKey: base64UrlEncode(rawPub),
		privateKey: jwkPriv.d,
		subject: 'mailto:admin@example.test'
	};
}

async function generateSubscriberKeys() {
	const kp = await crypto.subtle.generateKey(
		{ name: 'ECDH', namedCurve: 'P-256' },
		true,
		['deriveBits']
	);
	const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
	const authBytes = crypto.getRandomValues(new Uint8Array(16));
	return {
		p256dh: base64UrlEncode(rawPub),
		auth: base64UrlEncode(authBytes)
	};
}

describe('Phase 10 Web Push (RFC 8291, VAPID ES256, subscriptions & delivery)', () => {
	let userA;
	let userB;
	let testDomain;
	let vapid;
	let pushEnv;

	beforeAll(async () => {
		// Verify v3_9DB migration idempotency
		const res1 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res1.status).toBe(200);

		const res2 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res2.status).toBe(200);

		const domains = typeof env.domain === 'string' ? JSON.parse(env.domain) : env.domain;
		testDomain = domains[0];

		userA = await createAuthedUser({ email: `p10alice@${testDomain}` });
		userB = await createAuthedUser({ email: `p10bob@${testDomain}` });

		vapid = await generateVapidKeys();
		pushEnv = {
			...env,
			vapid_public_key: vapid.publicKey,
			vapid_private_key: vapid.privateKey,
			vapid_subject: vapid.subject
		};
	});

	describe('RFC 8291 Section 5 test vector (aes128gcm)', () => {
		it('matches the official RFC 8291 Section 5 intermediate values, ciphertext, and full aes128gcm body byte-for-byte', async () => {
			const result = await encryptWebPushPayload({
				payload: 'When I grow up, I want to be a watermelon',
				p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
				auth: 'BTBZMqHH6r4Tts7J_aSIgg',
				salt: 'DGv6ra1nlYgDCS1FRnbzlw',
				localKeyPair: {
					privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
					publicKeyBytes: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
				},
				rs: 4096
			});

			expect(base64UrlEncode(result.ecdhSecret)).toBe('kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs');
			expect(base64UrlEncode(result.ikm)).toBe('S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg');
			expect(base64UrlEncode(result.cek)).toBe('oIhVW04MRdy2XN9CiKLxTg');
			expect(base64UrlEncode(result.nonce)).toBe('4h_95klXJ5E_qnoN');
			expect(base64UrlEncode(result.ciphertext)).toBe(
				'8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ'
			);
			expect(base64UrlEncode(result.body)).toBe(
				'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
			);
		});
	});

	describe('RFC 8292 VAPID ES256 JWT', () => {
		it('produces valid ES256 header, aud/exp/sub claims, Authorization header, and verifiable ECDSA P-256 signature', async () => {
			const nowSeconds = 1765920000;
			const { jwt, authorization } = await createVapidJwt({
				endpoint: 'https://fcm.googleapis.com/fcm/send/some-subscription-id',
				subject: vapid.subject,
				publicKey: vapid.publicKey,
				privateKey: vapid.privateKey,
				ttlSeconds: 43200,
				nowSeconds
			});

			const parts = jwt.split('.');
			expect(parts.length).toBe(3);

			const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
			const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));

			expect(header).toEqual({ typ: 'JWT', alg: 'ES256' });
			expect(payload).toEqual({
				aud: 'https://fcm.googleapis.com',
				exp: nowSeconds + 43200,
				sub: 'mailto:admin@example.test'
			});
			expect(authorization).toBe(`vapid t=${jwt}, k=${vapid.publicKey}`);

			// Signature verifies against VAPID public key
			expect(await verifyVapidJwt(jwt, vapid.publicKey)).toBe(true);
			// Tampered payload fails verification
			const tampered = `${parts[0]}.${base64UrlEncode(new TextEncoder().encode('{"aud":"https://evil.test"}'))}.${parts[2]}`;
			expect(await verifyVapidJwt(tampered, vapid.publicKey)).toBe(false);
		});
	});

	describe('Push API config, ownership isolation, 410 cleanup, and inbox/unread/hideContent rules', () => {
		it('hides feature when VAPID secrets are absent and exposes public key when configured', async () => {
			const disabledRes = await apiJson('/api/push/config', { token: userA.token });
			expect(disabledRes.json.code).toBe(200);
			expect(disabledRes.json.data.enabled).toBe(false);
			expect(disabledRes.json.data.publicKey).toBe('');

			const enabledRes = await apiJson('/api/push/config', { token: userA.token, customEnv: pushEnv });
			expect(enabledRes.json.code).toBe(200);
			expect(enabledRes.json.data.enabled).toBe(true);
			expect(enabledRes.json.data.publicKey).toBe(vapid.publicKey);
		});

		it('blocks another user from unsubscribing a subscription and deletes endpoint on HTTP 410', async () => {
			const subKeys = await generateSubscriberKeys();
			const endpointA = 'https://fcm.googleapis.com/fcm/send/alice-device-1';

			const subRes = await apiJson('/api/push/subscribe', {
				method: 'POST',
				token: userA.token,
				customEnv: pushEnv,
				body: {
					endpoint: endpointA,
					keys: subKeys
				}
			});
			expect(subRes.json.code).toBe(200);
			const subId = subRes.json.data.id;
			expect(subId).toBeGreaterThan(0);

			// User B cannot unsubscribe User A's subscription by endpoint or by id
			const crossByEndpoint = await apiJson('/api/push/unsubscribe', {
				method: 'POST',
				token: userB.token,
				customEnv: pushEnv,
				body: { endpoint: endpointA }
			});
			expect(crossByEndpoint.json.code).toBe(403);

			const crossById = await apiJson('/api/push/unsubscribe', {
				method: 'POST',
				token: userB.token,
				customEnv: pushEnv,
				body: { id: subId }
			});
			expect(crossById.json.code).toBe(403);

			// Subscription is still intact for User A
			const stillThere = await env.db
				.prepare(`SELECT id, user_id FROM push_subscription WHERE id = ?`)
				.bind(subId)
				.first();
			expect(stillThere).toBeTruthy();
			expect(Number(stillThere.user_id)).toBe(userA.userId);

			// When Push Service responds 410 Gone, subscription is automatically deleted
			const calls = [];
			const mockFetch410 = async (url, opts) => {
				calls.push({ url, opts });
				return new Response('Gone', { status: 410 });
			};

			const res410 = await pushService.sendTest(
				{ env: pushEnv },
				{ endpoint: endpointA },
				userA.userId,
				{ fetchImpl: mockFetch410 }
			);
			expect(res410.removed).toBe(1);
			expect(res410.sent).toBe(0);
			expect(calls.length).toBe(1);
			expect(calls[0].opts.headers['Content-Encoding']).toBe('aes128gcm');
			expect(calls[0].opts.headers.Authorization).toContain(`k=${vapid.publicKey}`);

			const after410 = await env.db
				.prepare(`SELECT id FROM push_subscription WHERE id = ?`)
				.bind(subId)
				.first();
			expect(after410).toBeNull();
		});

		it('only notifies unread Inbox emails (skips Spam, Trash, and markRead) and respects pushHideContent & 120-char subject cap', async () => {
			const subKeys = await generateSubscriberKeys();
			const endpointA2 = 'https://updates.push.services.mozilla.com/wpush/v2/alice-device-2';

			await apiJson('/api/push/subscribe', {
				method: 'POST',
				token: userA.token,
				customEnv: pushEnv,
				body: { endpoint: endpointA2, keys: subKeys }
			});

			const longSubject = 'S'.repeat(180);
			const normalPayload = pushService.buildNewEmailPayload(
				{ userId: userA.userId, pushHideContent: 0 },
				{ emailId: 99, name: 'Nguyễn Văn A', sendEmail: 'a@ext.test', subject: longSubject }
			);
			expect(normalPayload).toEqual({
				hidden: false,
				sender: 'Nguyễn Văn A',
				subject: 'S'.repeat(120),
				emailId: 99
			});

			const hiddenPayload = pushService.buildNewEmailPayload(
				{ userId: userA.userId, pushHideContent: 1 },
				{ emailId: 99, name: 'Secret Sender', sendEmail: 'secret@ext.test', subject: 'Top Secret' }
			);
			expect(hiddenPayload).toEqual({
				hidden: true,
				emailId: 99
			});
			expect(hiddenPayload.sender).toBeUndefined();
			expect(hiddenPayload.subject).toBeUndefined();

			let sentCalls = 0;
			const mockOkFetch = async () => {
				sentCalls += 1;
				return new Response('', { status: 201 });
			};

			// Spam -> skipped
			await pushService.notifyNewEmail(
				{ env: pushEnv },
				{ userId: userA.userId, pushHideContent: 0 },
				{ emailId: 101, folder: 'spam', isDel: 0, unread: 0, name: 'Spammer', subject: 'Spam' },
				{ fetchImpl: mockOkFetch }
			);
			// Trash -> skipped
			await pushService.notifyNewEmail(
				{ env: pushEnv },
				{ userId: userA.userId, pushHideContent: 0 },
				{ emailId: 102, folder: 'inbox', isDel: 1, unread: 0, name: 'Deleted', subject: 'Trash' },
				{ fetchImpl: mockOkFetch }
			);
			// Marked read by filter rule -> skipped
			await pushService.notifyNewEmail(
				{ env: pushEnv },
				{ userId: userA.userId, pushHideContent: 0 },
				{ emailId: 103, folder: 'inbox', isDel: 0, unread: 1, name: 'Newsletter', subject: 'Read' },
				{ fetchImpl: mockOkFetch }
			);
			expect(sentCalls).toBe(0);

			// Unread inbox email -> delivered!
			const okRes = await pushService.notifyNewEmail(
				{ env: pushEnv },
				{ userId: userA.userId, pushHideContent: 0 },
				{ emailId: 104, folder: 'inbox', isDel: 0, unread: 0, name: 'Alice Friend', subject: 'Hello!' },
				{ fetchImpl: mockOkFetch }
			);
			expect(okRes.sent).toBe(1);
			expect(sentCalls).toBe(1);

			// Preferences update persists pushHideContent
			const prefRes = await apiJson('/api/my/preferences', {
				method: 'PUT',
				token: userA.token,
				customEnv: pushEnv,
				body: { pushHideContent: 1 }
			});
			expect(prefRes.json.code).toBe(200);
			expect(prefRes.json.data.pushHideContent).toBe(1);

			// Clean up User A's own subscription via API
			const unsubRes = await apiJson('/api/push/unsubscribe', {
				method: 'POST',
				token: userA.token,
				customEnv: pushEnv,
				body: { endpoint: endpointA2 }
			});
			expect(unsubRes.json.code).toBe(200);
			expect(unsubRes.json.data.deleted).toBe(1);
		});

		it('enforces ownership on GET /api/email/detail used by notificationclick deep links', async () => {
			const row = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES ('sender@ext.test', 'Sender', ?, ?, 'Deep Link Mail', 'Hello', '<p>Hello</p>', 0, 0, 'inbox', 0, 0)
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();

			const ownRes = await apiJson(`/api/email/detail?emailId=${row.email_id}`, { token: userA.token });
			expect(ownRes.json.code).toBe(200);
			expect(ownRes.json.data.emailId).toBe(row.email_id);
			expect(ownRes.json.data.subject).toBe('Deep Link Mail');

			const otherRes = await apiJson(`/api/email/detail?emailId=${row.email_id}`, { token: userB.token });
			expect(otherRes.json.code).toBe(404);
		});

		it('restricts push subscription endpoints to allowlisted Web Push service hosts (N1)', async () => {
			expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
			expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
			expect(isAllowedPushEndpoint('https://wns2-sg2p.notify.windows.com/w/?token=abc')).toBe(true);
			expect(isAllowedPushEndpoint('https://web.push.apple.com/QABCDEF')).toBe(true);

			expect(isAllowedPushEndpoint('https://evil.example.com/hook')).toBe(false);
			expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.com/fcm/send/abc')).toBe(false);
			expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/fcm/send/abc')).toBe(false);
			expect(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
			expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/fcm/send/abc')).toBe(false);

			const subKeys = await generateSubscriberKeys();
			const ssrfRes = await apiJson('/api/push/subscribe', {
				method: 'POST',
				token: userA.token,
				customEnv: pushEnv,
				body: {
					endpoint: 'https://evil.example.com/ssrf-target',
					keys: subKeys
				}
			});
			expect(ssrfRes.json.code).toBe(400);
		});
	});
});
