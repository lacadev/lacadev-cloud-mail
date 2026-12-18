import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import cryptoUtils from '../src/utils/crypto-utils';
import KvConst from '../src/const/kv-const';
import auditService from '../src/service/audit-service';
import {
	base32Encode,
	base32Decode,
	generateTOTP,
	verifyTOTP,
	encryptSecret,
	decryptSecret,
	generateRecoveryCodes,
	hashRecoveryCode
} from '../src/utils/totp';

async function fetchWorker(path, init = {}, customEnv = env) {
	const req = new Request(`http://127.0.0.1${path}`, init);
	const ctx = createExecutionContext();
	const res = await worker.fetch(req, customEnv, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

async function apiJson(path, { method = 'GET', token, body, headers = {}, customEnv = env } = {}) {
	const reqHeaders = { ...headers };
	if (token) reqHeaders.Authorization = token;
	if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
	const res = await fetchWorker(path, {
		method,
		headers: reqHeaders,
		body: body !== undefined ? JSON.stringify(body) : undefined
	}, customEnv);
	const json = await res.json();
	return { status: res.status, json };
}

async function createUserWithPassword({ email, password, roleId = 2 }) {
	const { salt, hash } = await cryptoUtils.hashPassword(password);
	const userRow = await env.db.prepare(
		`INSERT INTO user (email, type, password, salt, status, is_del, thread_mode)
		 VALUES (?, ?, ?, ?, 0, 0, 1)
		 RETURNING user_id, email, type`
	).bind(email, roleId, hash, salt).first();

	const accountRow = await env.db.prepare(
		`INSERT INTO account (email, name, user_id, is_del)
		 VALUES (?, ?, ?, 0)
		 RETURNING account_id, email, user_id`
	).bind(email, email.split('@')[0], userRow.user_id).first();

	return {
		userId: userRow.user_id,
		accountId: accountRow.account_id,
		email: userRow.email,
		password
	};
}

async function loginApi(email, password, headers = {}) {
	return apiJson('/api/login', {
		method: 'POST',
		body: { email, password },
		headers
	});
}

describe('Phase 11 Security (TOTP 2FA, Sessions, Password Change, Unusual Login Alerts, Audit Log)', () => {
	let testDomain;
	let adminUser;
	let adminToken;

	beforeAll(async () => {
		const res1 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res1.status).toBe(200);

		// v3_10DB idempotency check
		const res2 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res2.status).toBe(200);

		testDomain = Array.isArray(env.domain) ? env.domain[0] : 'example.com';

		// Create admin user using env.admin so security middleware treats it as admin
		const adminEmail = env.admin || `admin@${testDomain}`;
		await env.db.prepare('DELETE FROM account WHERE email = ?').bind(adminEmail).run();
		await env.db.prepare('DELETE FROM user WHERE email = ?').bind(adminEmail).run();
		adminUser = await createUserWithPassword({
			email: adminEmail,
			password: 'AdminPassword123!',
			roleId: 1
		});
		// Ensure admin email matches env.admin or has admin role perms (role_id = 1 has all perms in init)
		const loginRes = await loginApi(adminUser.email, adminUser.password, {
			'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0.0.0'
		});
		expect(loginRes.json.code).toBe(200);
		adminToken = loginRes.json.data.token;
	});

	it('TOTP matches RFC 6238 Appendix B SHA-1 test vectors', async () => {
		// RFC 6238 SHA-1 test secret: ASCII "12345678901234567890" (20 bytes)
		const secretBytes = new TextEncoder().encode('12345678901234567890');
		const secretB32 = base32Encode(secretBytes);
		expect(new TextDecoder().decode(base32Decode(secretB32))).toBe('12345678901234567890');

		const vectors = [
			{ timeSec: 59, expected: '94287082' },
			{ timeSec: 1111111109, expected: '07081804' },
			{ timeSec: 1111111111, expected: '14050471' },
			{ timeSec: 1234567890, expected: '89005924' },
			{ timeSec: 2000000000, expected: '69279037' },
			{ timeSec: 20000000000, expected: '65353130' }
		];

		for (const v of vectors) {
			const code = await generateTOTP(secretB32, { timeMs: v.timeSec * 1000, digits: 8 });
			expect(code).toBe(v.expected);
		}
	});

	it('TOTP accepts ±1 step window, rejects ±2 step, rejects replay, and encrypts/decrypts secret', async () => {
		const secretBytes = new TextEncoder().encode('12345678901234567890');
		const secretB32 = base32Encode(secretBytes);
		const nowMs = 1_700_000_100_000;

		const prevCode = await generateTOTP(secretB32, { timeMs: nowMs - 30_000 });
		const currCode = await generateTOTP(secretB32, { timeMs: nowMs });
		const nextCode = await generateTOTP(secretB32, { timeMs: nowMs + 30_000 });
		const tooOldCode = await generateTOTP(secretB32, { timeMs: nowMs - 60_000 });

		const rPrev = await verifyTOTP(secretB32, prevCode, { timeMs: nowMs, window: 1 });
		expect(rPrev.valid).toBe(true);

		const rCurr = await verifyTOTP(secretB32, currCode, { timeMs: nowMs, window: 1 });
		expect(rCurr.valid).toBe(true);

		const rNext = await verifyTOTP(secretB32, nextCode, { timeMs: nowMs, window: 1 });
		expect(rNext.valid).toBe(true);

		const rOld = await verifyTOTP(secretB32, tooOldCode, { timeMs: nowMs, window: 1 });
		expect(rOld.valid).toBe(false);

		// Replay rejection using lastStep
		const rReplay = await verifyTOTP(secretB32, currCode, { timeMs: nowMs, window: 1, lastStep: rCurr.step });
		expect(rReplay.valid).toBe(false);
		expect(rReplay.replayed).toBe(true);

		// Secret encryption round-trip (AES-GCM with HKDF)
		const encrypted = await encryptSecret(secretB32, env.jwt_secret);
		expect(encrypted).not.toContain(secretB32);
		expect(await decryptSecret(encrypted, env.jwt_secret)).toBe(secretB32);

		// Recovery codes format & hashing
		const codes = generateRecoveryCodes(10);
		expect(codes.length).toBe(10);
		const h1 = await hashRecoveryCode(codes[0]);
		const h2 = await hashRecoveryCode(codes[0].replace('-', '').toLowerCase());
		expect(h1).toBe(h2);
	});

	it('2FA end-to-end: setup, enable, 2-step login, ticket rate limit, one-time recovery code, admin disable + audit log', async () => {
		const u = await createUserWithPassword({
			email: `p11-2fa-${Date.now()}@${testDomain}`,
			password: 'UserPass123!',
			roleId: 2
		});
		const initialLogin = await loginApi(u.email, u.password);
		expect(initialLogin.json.code).toBe(200);
		const token = initialLogin.json.data.token;

		// 1. Setup 2FA
		const setupRes = await apiJson('/api/my/2fa/setup', { method: 'POST', token });
		expect(setupRes.json.code).toBe(200);
		const { secret, otpauthUrl } = setupRes.json.data;
		expect(secret).toBeTruthy();
		expect(otpauthUrl).toContain('otpauth://totp/');
		expect(otpauthUrl).toContain(secret);

		// 2. Enable 2FA with valid TOTP + password
		const validCode = await generateTOTP(secret);
		const enableRes = await apiJson('/api/my/2fa/enable', {
			method: 'POST',
			token,
			body: { password: u.password, code: validCode }
		});
		expect(enableRes.json.code).toBe(200);
		const recoveryCodes = enableRes.json.data.recoveryCodes;
		expect(Array.isArray(recoveryCodes)).toBe(true);
		expect(recoveryCodes.length).toBe(10);

		// Verify DB does not store plaintext secret or plaintext recovery codes
		const dbUser = await env.db.prepare(
			'SELECT totp_secret, totp_enabled, recovery_codes FROM user WHERE user_id = ?'
		).bind(u.userId).first();
		expect(dbUser.totp_enabled).toBe(1);
		expect(dbUser.totp_secret).toMatch(/^v1:/);
		expect(dbUser.totp_secret).not.toContain(secret);
		expect(dbUser.recovery_codes).not.toContain(recoveryCodes[0]);

		// 3. Login returns { require2fa: true, ticket } and NO token
		const step1 = await loginApi(u.email, u.password);
		expect(step1.json.code).toBe(200);
		expect(step1.json.data.require2fa).toBe(true);
		expect(step1.json.data.ticket).toBeTruthy();
		expect(step1.json.data.token).toBeUndefined();
		const ticket1 = step1.json.data.ticket;

		// 4. Wrong codes lock the ticket after 5 attempts
		for (let i = 0; i < 5; i++) {
			const bad = await apiJson('/api/login/2fa', {
				method: 'POST',
				body: { ticket: ticket1, code: '000000' }
			});
			expect(bad.json.code).not.toBe(200);
		}
		const locked = await apiJson('/api/login/2fa', {
			method: 'POST',
			body: { ticket: ticket1, code: recoveryCodes[0] }
		});
		expect(locked.json.code).toBe(429);

		// 5. Fresh ticket + recovery code works ONCE
		const step1b = await loginApi(u.email, u.password);
		const ticket2 = step1b.json.data.ticket;
		const step2Recovery = await apiJson('/api/login/2fa', {
			method: 'POST',
			body: { ticket: ticket2, code: recoveryCodes[0] }
		});
		expect(step2Recovery.json.code).toBe(200);
		expect(step2Recovery.json.data.token).toBeTruthy();

		// Reusing same recovery code must fail
		const step1c = await loginApi(u.email, u.password);
		const step2Reuse = await apiJson('/api/login/2fa', {
			method: 'POST',
			body: { ticket: step1c.json.data.ticket, code: recoveryCodes[0] }
		});
		expect(step2Reuse.json.code).not.toBe(200);

		// 6. Admin disables 2FA for the user
		const adminDis = await apiJson('/api/user/disable2fa', {
			method: 'POST',
			token: adminToken,
			body: { userId: u.userId }
		});
		expect(adminDis.json.code).toBe(200);

		const dbUserAfter = await env.db.prepare(
			'SELECT totp_enabled FROM user WHERE user_id = ?'
		).bind(u.userId).first();
		expect(dbUserAfter.totp_enabled).toBe(0);

		// Verify audit_log captured admin_user_disable_2fa without sensitive data
		const auditRow = await env.db.prepare(
			`SELECT * FROM audit_log WHERE user_id = ? AND action = 'admin_user_disable_2fa' ORDER BY log_id DESC LIMIT 1`
		).bind(u.userId).first();
		expect(auditRow).toBeTruthy();
		expect(auditRow.actor_id).toBe(adminUser.userId);
		expect(String(auditRow.detail || '')).not.toContain(secret);
		expect(String(auditRow.detail || '')).not.toContain(u.password);
	});

	it('Sessions: legacy KV string token still works, revoke single & revoke-others, password change requires currentPassword & revokes others', async () => {
		const u = await createUserWithPassword({
			email: `p11-sess-${Date.now()}@${testDomain}`,
			password: 'OldPassword123!',
			roleId: 2
		});

		// Inject a legacy string token into KV auth-uid:<userId>
		const legacyUuid = crypto.randomUUID();
		const legacyJwt = await jwtUtils.generateToken({ env }, { userId: u.userId, token: legacyUuid });
		await env.kv.put(
			KvConst.AUTH_INFO + u.userId,
			JSON.stringify({
				tokens: [legacyUuid],
				user: { userId: u.userId, email: u.email, type: 2 },
				refreshTime: new Date().toISOString()
			})
		);

		// Legacy string token must authenticate cleanly
		const legacyListRes = await apiJson('/api/my/sessions', { token: legacyJwt });
		expect(legacyListRes.json.code).toBe(200);
		expect(legacyListRes.json.data.length).toBe(1);
		expect(legacyListRes.json.data[0].current).toBe(true);
		// Must never expose raw token
		expect(JSON.stringify(legacyListRes.json.data)).not.toContain(legacyUuid);

		// Login from two additional devices
		const dev2 = await loginApi(u.email, u.password, { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1' });
		const dev3 = await loginApi(u.email, u.password, { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Firefox/121.0' });
		const token2 = dev2.json.data.token;
		const token3 = dev3.json.data.token;

		const list3 = await apiJson('/api/my/sessions', { token: token2 });
		expect(list3.json.code).toBe(200);
		expect(list3.json.data.length).toBe(3);

		// Revoke legacy session by hashed id
		const otherSession = list3.json.data.find(s => !s.current);
		const delRes = await apiJson(`/api/my/sessions/${otherSession.id}`, {
			method: 'DELETE',
			token: token2
		});
		expect(delRes.json.code).toBe(200);

		const listAfterOneRevoke = await apiJson('/api/my/sessions', { token: token2 });
		expect(listAfterOneRevoke.json.data.length).toBe(2);

		// Password change without currentPassword must fail
		const badPwd = await apiJson('/api/my/resetPassword', {
			method: 'PUT',
			token: token2,
			body: { password: 'NewPassword456!' }
		});
		expect(badPwd.json.code).not.toBe(200);

		// Password change with wrong currentPassword must fail
		const wrongPwd = await apiJson('/api/my/resetPassword', {
			method: 'PUT',
			token: token2,
			body: { currentPassword: 'WrongPassword!', password: 'NewPassword456!' }
		});
		expect(wrongPwd.json.code).not.toBe(200);

		// Password change with correct currentPassword succeeds & revokes other sessions
		const okPwd = await apiJson('/api/my/resetPassword', {
			method: 'PUT',
			token: token2,
			body: { currentPassword: 'OldPassword123!', password: 'NewPassword456!' }
		});
		expect(okPwd.json.code).toBe(200);

		// Current session (token2) stays valid, other session (token3) is invalidated
		const checkToken2 = await apiJson('/api/my/sessions', { token: token2 });
		expect(checkToken2.json.code).toBe(200);
		expect(checkToken2.json.data.length).toBe(1);

		const checkToken3 = await apiJson('/api/my/sessions', { token: token3 });
		expect(checkToken3.json.code).not.toBe(200);
	});

	it('Audit log isolation, sensitive field stripping, unusual login alert banner, and 90-day purge', async () => {
		const userA = await createUserWithPassword({
			email: `p11-audit-a-${Date.now()}@${testDomain}`,
			password: 'AuditPasswordA1!',
			roleId: 2
		});
		const userB = await createUserWithPassword({
			email: `p11-audit-b-${Date.now()}@${testDomain}`,
			password: 'AuditPasswordB1!',
			roleId: 2
		});

		const loginA1 = await loginApi(userA.email, userA.password, {
			'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0.0.0'
		});
		const tokenA = loginA1.json.data.token;

		// Second login from a totally different device triggers an unusual login alert
		await loginApi(userA.email, userA.password, {
			'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Firefox/122.0'
		});

		const alertsRes = await apiJson('/api/my/login-alerts', { token: tokenA });
		expect(alertsRes.json.code).toBe(200);
		expect(alertsRes.json.data.length).toBeGreaterThanOrEqual(1);

		const dismissRes = await apiJson('/api/my/login-alerts/dismiss', {
			method: 'POST',
			token: tokenA,
			body: {}
		});
		expect(dismissRes.json.code).toBe(200);

		const alertsAfter = await apiJson('/api/my/login-alerts', { token: tokenA });
		expect(alertsAfter.json.data.length).toBe(0);

		// Regular user CANNOT access /api/audit/list (requires audit:view)
		const forbidRes = await apiJson('/api/audit/list', { token: tokenA });
		expect(forbidRes.json.code).toBe(403);

		// Admin CAN access /api/audit/list
		const adminAudit = await apiJson('/api/audit/list?num=1&size=20', { token: adminToken });
		expect(adminAudit.json.code).toBe(200);
		expect(adminAudit.json.data.list.length).toBeGreaterThan(0);

		// Regular user /api/my/audit returns ONLY their own security logs
		const loginB = await loginApi(userB.email, userB.password);
		const myAuditB = await apiJson('/api/my/audit', { token: loginB.json.data.token });
		expect(myAuditB.json.code).toBe(200);
		expect(myAuditB.json.data.list.every(row => row.userId === userB.userId)).toBe(true);

		// Sensitive keys stripped in auditService.record
		await auditService.record({ env, req: { header: () => '' } }, {
			userId: userA.userId,
			actorId: userA.userId,
			action: 'login_success',
			target: userA.email,
			detail: {
				password: 'SECRET_PASSWORD',
				totpSecret: 'SECRET_TOTP',
				token: 'SECRET_TOKEN',
				safeNote: 'ok'
			}
		});
		const lastRow = await env.db.prepare(
			'SELECT detail FROM audit_log WHERE user_id = ? ORDER BY log_id DESC LIMIT 1'
		).bind(userA.userId).first();
		expect(lastRow.detail).toContain('safeNote');
		expect(lastRow.detail).not.toContain('SECRET_PASSWORD');
		expect(lastRow.detail).not.toContain('SECRET_TOTP');
		expect(lastRow.detail).not.toContain('SECRET_TOKEN');

		// 90-day purge deletes old logs only
		await env.db.prepare(
			`INSERT INTO audit_log (user_id, actor_id, action, target, detail, ip, ua, create_time)
			 VALUES (?, ?, 'login_success', 'old', '{}', '', '', '2020-01-01 00:00:00')`
		).bind(userA.userId, userA.userId).run();

		const purgeDeleted = await auditService.purgeOldLogs({ env }, 90);
		expect(purgeDeleted).toBeGreaterThanOrEqual(1);

		const oldCheck = await env.db.prepare(
			`SELECT COUNT(*) AS cnt FROM audit_log WHERE target = 'old'`
		).first();
		expect(oldCheck.cnt).toBe(0);
	});

	it('R7, N2, N6: parallel 2FA brute-force strictly capped at 5, parallel recovery code single-use, /public/genToken enforces 2FA, /my/audit hides admin IP/UA', async () => {
		const u = await createUserWithPassword({
			email: `p11-race-${Date.now()}@${testDomain}`,
			password: 'RacePassword123!',
			roleId: 2
		});
		const initLogin = await loginApi(u.email, u.password);
		const token = initLogin.json.data.token;

		const setup = await apiJson('/api/my/2fa/setup', { method: 'POST', token });
		const { secret } = setup.json.data;
		const enableCode = await generateTOTP(secret);
		const enabled = await apiJson('/api/my/2fa/enable', {
			method: 'POST',
			token,
			body: { password: u.password, code: enableCode }
		});
		const recoveryCodes = enabled.json.data.recoveryCodes;

		// R7a: Fire 15 parallel wrong-code requests against a single ticket -> strictly at most 5 evaluated, >= 10 return 429
		const s1 = await loginApi(u.email, u.password);
		const ticketA = s1.json.data.ticket;
		const parallelBad = await Promise.all(
			Array.from({ length: 15 }, (_, idx) =>
				apiJson('/api/login/2fa', {
					method: 'POST',
					body: { ticket: ticketA, code: String(100000 + idx) }
				})
			)
		);
		const rateLimitedCount = parallelBad.filter(r => r.json.code === 429).length;
		const non429Count = parallelBad.length - rateLimitedCount;
		expect(non429Count).toBeLessThanOrEqual(5);
		expect(rateLimitedCount).toBeGreaterThanOrEqual(10);

		// R7b: Fire 5 parallel requests with the SAME valid recovery code across fresh tickets -> only 1 succeeds
		const tickets = [];
		for (let i = 0; i < 3; i++) {
			const r = await loginApi(u.email, u.password);
			tickets.push(r.json.data.ticket);
		}
		const parallelRecovery = await Promise.all(
			tickets.map(tk =>
				apiJson('/api/login/2fa', {
					method: 'POST',
					body: { ticket: tk, code: recoveryCodes[0] }
				})
			)
		);
		const recoverySuccessCount = parallelRecovery.filter(r => r.json.code === 200).length;
		expect(recoverySuccessCount).toBe(1);

		// N6: Admin disables 2FA with distinct IP/UA; user's /my/audit hides admin's IP and UA
		await apiJson('/api/user/disable2fa', {
			method: 'POST',
			token: adminToken,
			headers: {
				'cf-connecting-ip': '203.0.113.99',
				'User-Agent': 'AdminSecretBrowser/9.9'
			},
			body: { userId: u.userId }
		});
		const myAudit = await apiJson('/api/my/audit', { token });
		const adminActionRow = myAudit.json.data.list.find(r => r.action === 'admin_user_disable_2fa');
		expect(adminActionRow).toBeTruthy();
		expect(adminActionRow.ip).toBe('');
		expect(adminActionRow.ua).toBe('');

		// N2: /api/public/genToken enforces 2FA when admin has 2FA enabled
		const adminSetup = await apiJson('/api/my/2fa/setup', { method: 'POST', token: adminToken });
		const adminSecret = adminSetup.json.data.secret;
		const adminCode1 = await generateTOTP(adminSecret, { timeMs: Date.now() - 30_000 });
		await apiJson('/api/my/2fa/enable', {
			method: 'POST',
			token: adminToken,
			body: { password: adminUser.password, code: adminCode1 }
		});

		const genNoCode = await apiJson('/api/public/genToken', {
			method: 'POST',
			body: { email: adminUser.email, password: adminUser.password }
		});
		expect(genNoCode.json.code).not.toBe(200);

		const adminCode2 = await generateTOTP(adminSecret);
		const genWithCode = await apiJson('/api/public/genToken', {
			method: 'POST',
			body: { email: adminUser.email, password: adminUser.password, code: adminCode2 }
		});
		expect(genWithCode.json.code).toBe(200);
		expect(genWithCode.json.data.token).toBeTruthy();

		// Clean up admin 2FA
		await env.db.prepare(`UPDATE user SET totp_enabled = 0, totp_secret = '', recovery_codes = '[]' WHERE user_id = ?`).bind(adminUser.userId).run();
	});
});
