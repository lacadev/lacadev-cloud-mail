import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll, vi } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import cryptoUtils from '../src/utils/crypto-utils';
import KvConst from '../src/const/kv-const';
import { verifyResendWebhook, WEBHOOK_TOLERANCE_SECONDS } from '../src/utils/webhook-verify';
import rateLimit, {
	getClientIp,
	LOGIN_IP_LIMIT,
	LOGIN_EMAIL_LIMIT,
	REGISTER_IP_LIMIT,
	SEND_USER_LIMIT
} from '../src/utils/rate-limit';

const encoder = new TextEncoder();

async function fetchWorker(path, init = {}, customEnv = env) {
	const req = new Request(`http://127.0.0.1${path}`, init);
	const ctx = createExecutionContext();
	const res = await worker.fetch(req, customEnv, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

async function signSvix({ secret, svixId, svixTimestamp, rawBody }) {
	const rawSecret = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
	const binary = atob(rawSecret);
	const keyBytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		keyBytes[i] = binary.charCodeAt(i);
	}
	const key = await crypto.subtle.importKey(
		'raw',
		keyBytes,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(`${svixId}.${svixTimestamp}.${rawBody}`));
	const sigBytes = new Uint8Array(sigBuffer);
	let bin = '';
	for (let i = 0; i < sigBytes.length; i++) {
		bin += String.fromCharCode(sigBytes[i]);
	}
	return `v1,${btoa(bin)}`;
}

describe('Phase 1 Security', () => {
	beforeAll(async () => {
		const res = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res.status).toBe(200);
		expect(await res.text()).toBe('success');
	});

	describe('1.2 Constant-time comparison & /api/init', () => {
		it('timingSafeEqual compares strings and buffers safely', () => {
			expect(cryptoUtils.timingSafeEqual('secret-abc', 'secret-abc')).toBe(true);
			expect(cryptoUtils.timingSafeEqual('secret-abc', 'secret-abd')).toBe(false);
			expect(cryptoUtils.timingSafeEqual('secret-abc', 'secret-ab')).toBe(false);
			expect(cryptoUtils.timingSafeEqual('', '')).toBe(true);
			expect(cryptoUtils.timingSafeEqual(null, 'a')).toBe(false);
			expect(cryptoUtils.timingSafeEqual('a', undefined)).toBe(false);
		});

		it('POST /api/init succeeds with valid x-init-secret and rejects wrong/missing secret', async () => {
			const okRes = await fetchWorker('/api/init', {
				method: 'POST',
				headers: { 'x-init-secret': env.jwt_secret }
			});
			expect(okRes.status).toBe(200);
			expect(await okRes.text()).toBe('success');

			const badRes = await fetchWorker('/api/init', {
				method: 'POST',
				headers: { 'x-init-secret': 'wrong-secret' }
			});
			expect(badRes.status).toBe(401);

			const missingRes = await fetchWorker('/api/init', {
				method: 'POST'
			});
			expect(missingRes.status).toBe(401);
		});

		it('GET /api/init/:secret still works with deprecation warning and rejects wrong secret', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			try {
				const okRes = await fetchWorker(`/api/init/${env.jwt_secret}`);
				expect(okRes.status).toBe(200);
				expect(await okRes.text()).toBe('success');
				expect(warnSpy).toHaveBeenCalled();

				const badRes = await fetchWorker('/api/init/wrong-secret');
				expect(badRes.status).toBe(401);
			} finally {
				warnSpy.mockRestore();
			}
		});
	});

	describe('1.3 Telegram JWT expiry and purpose isolation', () => {
		let testEmailId;

		beforeAll(async () => {
			const inserted = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, content, text, is_del)
				 VALUES ('sender@example.com', 'Sender', 1, 1, 'TG Test', '<p>Hello Telegram Body</p>', 'Hello Telegram Text', 0)
				 RETURNING email_id`
			).first();
			testEmailId = inserted.email_id;
		});

		it('allows reading email with a valid non-expired tg-email token', async () => {
			const token = await jwtUtils.generateToken(
				{ env },
				{ emailId: testEmailId, purpose: 'tg-email' },
				60 * 60 * 24 * 7
			);
			const res = await fetchWorker(`/api/telegram/getEmail/${token}`);
			expect(res.status).toBe(200);
			const html = await res.text();
			expect(html).toContain('Hello Telegram Body');
		});

		it('rejects an expired tg-email token', async () => {
			const expiredToken = await jwtUtils.generateToken(
				{ env },
				{ emailId: testEmailId, purpose: 'tg-email' },
				-10
			);
			const res = await fetchWorker(`/api/telegram/getEmail/${expiredToken}`);
			expect(res.status).toBe(401);
			expect(res.headers.get('cache-control')).toBe('no-store');
			const html = await res.text();
			expect(html).not.toContain('Hello Telegram Body');
		});

		it('rejects a login token on the Telegram email link', async () => {
			const loginToken = await jwtUtils.generateToken(
				{ env },
				{ userId: 1, token: 'login-session-uuid', emailId: testEmailId }
			);
			const res = await fetchWorker(`/api/telegram/getEmail/${loginToken}`);
			expect(res.status).toBe(401);
			const html = await res.text();
			expect(html).not.toContain('Hello Telegram Body');
		});

		it('rejects a tg-email token on authenticated API endpoints', async () => {
			const sessionUuid = 'tg-cross-use-test-uuid';
			await env.kv.put(
				`${KvConst.AUTH_INFO}1`,
				JSON.stringify({
					tokens: [sessionUuid],
					user: { userId: 1, email: env.admin },
					refreshTime: new Date().toISOString()
				})
			);

			const tgToken = await jwtUtils.generateToken(
				{ env },
				{ emailId: testEmailId, userId: 1, token: sessionUuid, purpose: 'tg-email' },
				60 * 60 * 24 * 7
			);

			const res = await fetchWorker('/api/my/loginUserInfo', {
				headers: { Authorization: tgToken }
			});
			const body = await res.json();
			expect(body.code).toBe(401);
		});
	});

	describe('1.4 Resend Svix webhook signature verification', () => {
		const secretBytes = new Uint8Array(32);
		for (let i = 0; i < 32; i++) secretBytes[i] = i + 1;
		const secret = `whsec_${btoa(String.fromCharCode(...secretBytes))}`;
		const rawBody = JSON.stringify({
			type: 'email.delivered',
			data: { email_id: 're_test_123' }
		});

		it('accepts valid Svix v1 signature (single and multi-signature header)', async () => {
			const now = Math.floor(Date.now() / 1000);
			const svixId = 'msg_valid_1';
			const svixTimestamp = String(now);
			const validSig = await signSvix({ secret, svixId, svixTimestamp, rawBody });

			const single = await verifyResendWebhook({
				rawBody,
				headers: {
					'svix-id': svixId,
					'svix-timestamp': svixTimestamp,
					'svix-signature': validSig
				},
				secret,
				nowSeconds: now
			});
			expect(single.ok).toBe(true);

			const multi = await verifyResendWebhook({
				rawBody,
				headers: {
					'svix-id': svixId,
					'svix-timestamp': svixTimestamp,
					'svix-signature': `v1,invalidbase64== ${validSig}`
				},
				secret,
				nowSeconds: now
			});
			expect(multi.ok).toBe(true);
		});

		it('rejects wrong signature or tampered body', async () => {
			const now = Math.floor(Date.now() / 1000);
			const svixId = 'msg_bad_sig';
			const svixTimestamp = String(now);
			const validSig = await signSvix({ secret, svixId, svixTimestamp, rawBody });

			const wrongSig = await verifyResendWebhook({
				rawBody,
				headers: {
					'svix-id': svixId,
					'svix-timestamp': svixTimestamp,
					'svix-signature': 'v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
				},
				secret,
				nowSeconds: now
			});
			expect(wrongSig.ok).toBe(false);
			expect(wrongSig.reason).toBe('invalid_signature');

			const tamperedBody = await verifyResendWebhook({
				rawBody: rawBody + ' ',
				headers: {
					'svix-id': svixId,
					'svix-timestamp': svixTimestamp,
					'svix-signature': validSig
				},
				secret,
				nowSeconds: now
			});
			expect(tamperedBody.ok).toBe(false);
			expect(tamperedBody.reason).toBe('invalid_signature');
		});

		it('rejects stale timestamp older than 5 minutes', async () => {
			const now = Math.floor(Date.now() / 1000);
			const oldTs = String(now - WEBHOOK_TOLERANCE_SECONDS - 10);
			const svixId = 'msg_old_ts';
			const validSig = await signSvix({ secret, svixId, svixTimestamp: oldTs, rawBody });

			const res = await verifyResendWebhook({
				rawBody,
				headers: {
					'svix-id': svixId,
					'svix-timestamp': oldTs,
					'svix-signature': validSig
				},
				secret,
				nowSeconds: now
			});
			expect(res.ok).toBe(false);
			expect(res.reason).toBe('timestamp_expired');
		});

		it('rejects when required Svix headers are missing', async () => {
			const res = await verifyResendWebhook({
				rawBody,
				headers: {
					'svix-id': 'msg_missing'
				},
				secret
			});
			expect(res.ok).toBe(false);
			expect(res.reason).toBe('missing_headers');
		});

		it('POST /api/webhooks returns 401 when secret is not configured or signature is invalid, and 200 on valid signature', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			try {
				const unconfiguredRes = await fetchWorker('/api/webhooks', {
					method: 'POST',
					body: rawBody
				});
				expect(unconfiguredRes.status).toBe(401);

				const badSigRes = await fetchWorker(
					'/api/webhooks',
					{
						method: 'POST',
						headers: {
							'svix-id': 'msg_1',
							'svix-timestamp': String(Math.floor(Date.now() / 1000)),
							'svix-signature': 'v1,invalid=='
						},
						body: rawBody
					},
					{ ...env, resend_webhook_secret: secret }
				);
				expect(badSigRes.status).toBe(401);

				await env.db.prepare(
					`INSERT INTO email (send_email, name, account_id, user_id, subject, content, text, is_del, type, status, resend_email_id)
					 VALUES ('admin@example.com', 'Admin', 1, 1, 'Webhook Test', '', 'hi', 0, 1, 1, 're_test_123')`
				).run();

				const nowTs = String(Math.floor(Date.now() / 1000));
				const svixId = 'msg_ok_1';
				const goodSig = await signSvix({ secret, svixId, svixTimestamp: nowTs, rawBody });

				const okRes = await fetchWorker(
					'/api/webhooks',
					{
						method: 'POST',
						headers: {
							'content-type': 'application/json',
							'svix-id': svixId,
							'svix-timestamp': nowTs,
							'svix-signature': goodSig
						},
						body: rawBody
					},
					{ ...env, resend_webhook_secret: secret }
				);
				expect(okRes.status).toBe(200);
				expect(await okRes.text()).toBe('success');
			} finally {
				warnSpy.mockRestore();
			}
		});
	});

	describe('1.5 D1 atomic rate limiting', () => {
		it('getClientIp reads cf-connecting-ip and ignores x-forwarded-for', () => {
			const makeCtx = (headers) => ({
				req: {
					header: (name) => headers[name.toLowerCase()]
				}
			});
			expect(getClientIp(makeCtx({ 'cf-connecting-ip': '203.0.113.1', 'x-forwarded-for': '1.2.3.4' }))).toBe('203.0.113.1');
			expect(getClientIp(makeCtx({ 'x-forwarded-for': '1.2.3.4' }))).toBe('unknown');
			expect(getClientIp(makeCtx({}))).toBe('unknown');
		});

		it('tracks fixed-window counts, blocks over limit, resets on window expiry and manual reset', async () => {
			const key = 'rl:test:unit-counter';
			const startMs = 1_700_000_000_000;

			for (let i = 1; i <= 3; i++) {
				const r = await rateLimit.consume(env.db, key, 3, 120, startMs);
				expect(r.allowed).toBe(true);
				expect(r.count).toBe(i);
			}

			const blocked = await rateLimit.consume(env.db, key, 3, 120, startMs + 10_000);
			expect(blocked.allowed).toBe(false);
			expect(blocked.count).toBe(4);

			const afterWindow = await rateLimit.consume(env.db, key, 3, 120, startMs + 121_000);
			expect(afterWindow.allowed).toBe(true);
			expect(afterWindow.count).toBe(1);

			await rateLimit.reset(env.db, key);
			expect(await rateLimit.isLimited(env.db, key, 1, startMs + 122_000)).toBe(false);
		});

		it('allows exactly 10 out of 20 parallel requests with limit 10', async () => {
			const key = 'rl:test:parallel-20';
			const nowMs = 1_700_000_500_000;
			const results = await Promise.all(
				Array.from({ length: 20 }, () => rateLimit.consume(env.db, key, 10, 600, nowMs))
			);
			const allowedCount = results.filter((r) => r.allowed).length;
			const blockedCount = results.filter((r) => !r.allowed).length;
			expect(allowedCount).toBe(10);
			expect(blockedCount).toBe(10);
		});

		it('fails open on login when rate_limit table does not exist', async () => {
			const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
			try {
				const email = 'failopen-user@example.com';
				const { salt, hash } = await cryptoUtils.hashPassword('secret123');
				await env.db.prepare(
					`INSERT INTO user (email, type, password, salt, status, is_del)
					 VALUES (?, 1, ?, ?, 0, 0)`
				).bind(email, hash, salt).run();

				const dbWithoutRateLimit = new Proxy(env.db, {
					get(target, prop, receiver) {
						if (prop === 'prepare') {
							return (sql) => {
								if (typeof sql === 'string' && sql.includes('rate_limit')) {
									const err = new Error('D1_ERROR: no such table: rate_limit: SQLITE_ERROR');
									const failingStmt = {
										bind: () => failingStmt,
										first: () => Promise.reject(err),
										run: () => Promise.reject(err),
										all: () => Promise.reject(err)
									};
									return failingStmt;
								}
								return target.prepare(sql);
							};
						}
						const val = Reflect.get(target, prop, receiver);
						return typeof val === 'function' ? val.bind(target) : val;
					}
				});

				const customEnv = { ...env, db: dbWithoutRateLimit };

				const badPwdRes = await fetchWorker(
					'/api/login',
					{
						method: 'POST',
						headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.77' },
						body: JSON.stringify({ email, password: 'wrong' })
					},
					customEnv
				);
				expect(badPwdRes.status).toBe(200);
				const badPwdBody = await badPwdRes.json();
				expect(badPwdBody.code).toBe(501);

				const okRes = await fetchWorker(
					'/api/login',
					{
						method: 'POST',
						headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.77' },
						body: JSON.stringify({ email, password: 'secret123' })
					},
					customEnv
				);
				expect(okRes.status).toBe(200);
				const okBody = await okRes.json();
				expect(okBody.code).toBe(200);
				expect(okBody.data.token).toBeTruthy();
				expect(errSpy).toHaveBeenCalled();
			} finally {
				errSpy.mockRestore();
			}
		});

		it('clears expired rows in daily cleanup while keeping active rows', async () => {
			const nowMs = 1_700_001_000_000;
			const nowSec = Math.floor(nowMs / 1000);
			await env.db.prepare(
				`INSERT OR REPLACE INTO rate_limit (rl_key, count, reset_at) VALUES (?1, 5, ?2)`
			).bind('rl:test:expired', nowSec - 10).run();
			await env.db.prepare(
				`INSERT OR REPLACE INTO rate_limit (rl_key, count, reset_at) VALUES (?1, 2, ?2)`
			).bind('rl:test:active', nowSec + 300).run();

			await rateLimit.clearExpired({ env }, nowMs);

			const expiredRow = await env.db.prepare(`SELECT * FROM rate_limit WHERE rl_key = 'rl:test:expired'`).first();
			const activeRow = await env.db.prepare(`SELECT * FROM rate_limit WHERE rl_key = 'rl:test:active'`).first();
			expect(expiredRow).toBeNull();
			expect(activeRow).not.toBeNull();
			expect(activeRow.count).toBe(2);
		});

		it('returns HTTP 429 on the 11th failed login attempt from the same IP', async () => {
			const ip = '198.51.100.10';
			for (let i = 1; i <= LOGIN_IP_LIMIT; i++) {
				const res = await fetchWorker('/api/login', {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						'cf-connecting-ip': ip
					},
					body: JSON.stringify({ email: `ip-test-${i}@example.com`, password: 'wrong-password' })
				});
				expect(res.status).toBe(200);
				const data = await res.json();
				expect(data.code).not.toBe(429);
			}

			const eleventh = await fetchWorker('/api/login', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'cf-connecting-ip': ip
				},
				body: JSON.stringify({ email: 'ip-test-11@example.com', password: 'wrong-password' })
			});
			expect(eleventh.status).toBe(429);
			const eleventhBody = await eleventh.json();
			expect(eleventhBody.code).toBe(429);
		});

		it('blocks after 5 failed logins for the same email and resets email counter on successful login', async () => {
			const email = 'rate-limit-user@example.com';
			const { salt, hash } = await cryptoUtils.hashPassword('correct123');
			await env.db.prepare(
				`INSERT INTO user (email, type, password, salt, status, is_del)
				 VALUES (?, 1, ?, ?, 0, 0)`
			).bind(email, hash, salt).run();

			// 4 failed attempts from IP A -> still allowed
			for (let i = 1; i <= LOGIN_EMAIL_LIMIT - 1; i++) {
				const res = await fetchWorker('/api/login', {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						'cf-connecting-ip': '198.51.100.20'
					},
					body: JSON.stringify({ email, password: 'wrong' })
				});
				expect(res.status).toBe(200);
			}

			// Successful login resets email counter
			const okRes = await fetchWorker('/api/login', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'cf-connecting-ip': '198.51.100.20'
				},
				body: JSON.stringify({ email, password: 'correct123' })
			});
			expect(okRes.status).toBe(200);
			const okBody = await okRes.json();
			expect(okBody.code).toBe(200);
			expect(okBody.data.token).toBeTruthy();

			// 5 more failed attempts from IP B -> allowed, 6th returns 429
			for (let i = 1; i <= LOGIN_EMAIL_LIMIT; i++) {
				const res = await fetchWorker('/api/login', {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						'cf-connecting-ip': '198.51.100.21'
					},
					body: JSON.stringify({ email, password: 'wrong' })
				});
				expect(res.status).toBe(200);
			}

			const sixth = await fetchWorker('/api/login', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'cf-connecting-ip': '198.51.100.21'
				},
				body: JSON.stringify({ email, password: 'wrong' })
			});
			expect(sixth.status).toBe(429);
		});

		it('rate limits registration after 5 attempts per hour per IP', async () => {
			const ip = '198.51.100.30';
			for (let i = 1; i <= REGISTER_IP_LIMIT; i++) {
				const res = await fetchWorker('/api/register', {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						'cf-connecting-ip': ip
					},
					body: JSON.stringify({ email: 'not-an-email', password: '123' })
				});
				expect(res.status).toBe(200);
			}

			const sixth = await fetchWorker('/api/register', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'cf-connecting-ip': ip
				},
				body: JSON.stringify({ email: 'not-an-email', password: '123' })
			});
			expect(sixth.status).toBe(429);
		});

		it('rate limits email sending after 30 attempts in 10 minutes per user', async () => {
			const mockCtx = { env };
			const userId = 9999;

			for (let i = 1; i <= SEND_USER_LIMIT; i++) {
				await expect(rateLimit.assertSendAllowed(mockCtx, userId)).resolves.toBeUndefined();
			}

			await expect(rateLimit.assertSendAllowed(mockCtx, userId)).rejects.toMatchObject({
				code: 429
			});
		});
	});
});
