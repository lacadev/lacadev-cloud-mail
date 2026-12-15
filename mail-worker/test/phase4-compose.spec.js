import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import emailService from '../src/service/email-service';
import settingService from '../src/service/setting-service';
import { shouldAutoReply } from '../src/service/auto-reply-service';
import { emailConst } from '../src/const/entity-const';

async function fetchWorker(path, init = {}, customEnv = env) {
	const req = new Request(`http://127.0.0.1${path}`, init);
	const ctx = createExecutionContext();
	const res = await worker.fetch(req, customEnv, ctx);
	await waitOnExecutionContext(ctx);
	return res;
}

async function apiJson(path, { method = 'GET', token, body } = {}) {
	const headers = {};
	if (token) headers.Authorization = token;
	if (body !== undefined) headers['Content-Type'] = 'application/json';
	const res = await fetchWorker(path, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined
	});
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

describe('Phase 4 Compose Utilities', () => {
	let userA;
	let userB;
	let accountA2;
	let testDomain;

	beforeAll(async () => {
		const res1 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res1.status).toBe(200);

		// Idempotency check for v3_4DB
		const res2 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res2.status).toBe(200);

		await env.db.prepare(`UPDATE setting SET send = 0, receive = 0`).run();
		await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});

		const domains = typeof env.domain === 'string' ? JSON.parse(env.domain) : env.domain;
		testDomain = domains[0];

		// Role with day send limit = 5 (to test auto-reply doesn't deduct quota!)
		const roleRow = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase4Role', 'Phase 4 role', 0, 'day', 5, 0)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query', 'account:add')`
		).all();
		for (const p of perms.results || []) {
			await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
				.bind(roleRow.role_id, p.perm_id).run();
		}

		userA = await createAuthedUser({ email: `p4alice@${testDomain}`, roleId: roleRow.role_id });
		userB = await createAuthedUser({ email: `p4bob@${testDomain}`, roleId: roleRow.role_id });

		const acc2 = await env.db.prepare(
			`INSERT INTO account (email, name, user_id, is_del)
			 VALUES (?, 'Alice Work', ?, 0)
			 RETURNING account_id, email`
		).bind(`p4alice-work@${testDomain}`, userA.userId).first();
		accountA2 = acc2;
	});

	describe('4.1 Per-account email signatures', () => {
		it('saves distinct signatures per account and enforces user isolation', async () => {
			const res1 = await apiJson('/api/account/setSignature', {
				method: 'PUT',
				token: userA.token,
				body: { accountId: userA.accountId, signature: 'Best,\nAlice Personal' }
			});
			expect(res1.json.code).toBe(200);

			const res2 = await apiJson('/api/account/setSignature', {
				method: 'PUT',
				token: userA.token,
				body: { accountId: accountA2.account_id, signature: 'Regards,\nAlice Work' }
			});
			expect(res2.json.code).toBe(200);

			const listA = await apiJson('/api/account/list?accountId=0&size=20', { token: userA.token });
			expect(listA.json.code).toBe(200);
			const sig1 = listA.json.data.find(a => a.accountId === userA.accountId)?.signature;
			const sig2 = listA.json.data.find(a => a.accountId === accountA2.account_id)?.signature;
			expect(sig1).toBe('Best,\nAlice Personal');
			expect(sig2).toBe('Regards,\nAlice Work');

			// Cross-user isolation: User B cannot modify User A's signature
			const cross = await apiJson('/api/account/setSignature', {
				method: 'PUT',
				token: userB.token,
				body: { accountId: userA.accountId, signature: 'Hacked!' }
			});
			expect(cross.json.code).not.toBe(200);

			const rowAfter = await env.db.prepare(`SELECT signature FROM account WHERE account_id = ?`).bind(userA.accountId).first();
			expect(rowAfter.signature).toBe('Best,\nAlice Personal');

			// Rejects signature > 4000 chars
			const tooLong = await apiJson('/api/account/setSignature', {
				method: 'PUT',
				token: userA.token,
				body: { accountId: userA.accountId, signature: 'a'.repeat(4001) }
			});
			expect(tooLong.json.code).not.toBe(200);
		});
	});

	describe('4.2 Out-of-office auto-reply', () => {
		it('evaluates header, sender, SPF/DMARC auth, spam, and date-window guards accurately', () => {
			const baseUser = {
				autoReplyEnabled: 1,
				autoReplyBody: 'I am on vacation.',
				autoReplyStart: '2026-06-01',
				autoReplyEnd: '2026-06-10'
			};
			const inWindowMs = Date.UTC(2026, 5, 5, 12, 0, 0);
			const trustedAuthServ = 'mx.cloudflare.net';
			const passAuth = [{ key: 'Authentication-Results', value: 'mx.cloudflare.net; spf=pass smtp.mailfrom=friend@example.com; dmarc=pass header.from=example.com' }];

			// Unconfigured authServId -> blocked (F1 supplement)
			expect(shouldAutoReply({
				headers: passAuth,
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: '',
				nowMs: inWindowMs
			})).toBe(false);

			// Missing Authentication-Results on external email -> blocked (F1)
			expect(shouldAutoReply({
				headers: [],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// spf=fail / dmarc=fail -> blocked (F1)
			expect(shouldAutoReply({
				headers: [{ key: 'Authentication-Results', value: 'mx.cloudflare.net; spf=fail smtp.mailfrom=friend@example.com; dmarc=fail header.from=example.com' }],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// Spoofed pass header BELOW real top-most fail header -> blocked (R1)
			expect(shouldAutoReply({
				headers: [
					{ key: 'Authentication-Results', value: 'mx.cloudflare.net; spf=fail smtp.mailfrom=friend@example.com' },
					{ key: 'Authentication-Results', value: 'mx.cloudflare.net; spf=pass smtp.mailfrom=friend@example.com' }
				],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// Foreign authserv-id -> blocked (R1)
			expect(shouldAutoReply({
				headers: [{ key: 'Authentication-Results', value: 'untrusted.mx.test; spf=pass smtp.mailfrom=friend@example.com' }],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// Domain mismatch in smtp.mailfrom / header.from -> blocked (R1)
			expect(shouldAutoReply({
				headers: [{ key: 'Authentication-Results', value: 'mx.cloudflare.net; spf=pass smtp.mailfrom=attacker@evil.test; dmarc=pass header.from=evil.test' }],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// Valid normal email with passing top-most SPF/DMARC & matching domain in window -> allowed
			expect(shouldAutoReply({
				headers: passAuth,
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: false,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(true);

			// Auto-Submitted: no -> allowed; Auto-Submitted: auto-replied / auto-generated -> blocked
			expect(shouldAutoReply({
				headers: [...passAuth, { key: 'Auto-Submitted', value: 'no' }],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(true);
			expect(shouldAutoReply({
				headers: [...passAuth, { key: 'Auto-Submitted', value: 'auto-replied' }],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);
			expect(shouldAutoReply({
				headers: [...passAuth, { key: 'Auto-Submitted', value: 'auto-generated' }],
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// List-Id -> blocked
			expect(shouldAutoReply({
				headers: [...passAuth, { key: 'List-Id', value: '<news.example.com>' }],
				senderEmail: 'list@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);

			// Precedence: bulk / list / junk -> blocked
			for (const prec of ['bulk', 'list', 'junk']) {
				expect(shouldAutoReply({
					headers: [...passAuth, { key: 'Precedence', value: prec }],
					senderEmail: 'news@example.com',
					recipientEmail: 'me@example.com',
					userRow: baseUser,
					authServId: trustedAuthServ,
					nowMs: inWindowMs
				})).toBe(false);
			}

			// noreply / no-reply / mailer-daemon -> blocked
			for (const addr of ['noreply@shop.com', 'no-reply@shop.com', 'MAILER-DAEMON@mx.com', 'postmaster@mx.com']) {
				expect(shouldAutoReply({
					headers: [{ key: 'Authentication-Results', value: `mx.cloudflare.net; spf=pass smtp.mailfrom=${addr}` }],
					senderEmail: addr,
					recipientEmail: 'me@example.com',
					userRow: baseUser,
					authServId: trustedAuthServ,
					nowMs: inWindowMs
				})).toBe(false);
			}

			// Outside date range -> blocked
			expect(shouldAutoReply({
				headers: passAuth,
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				authServId: trustedAuthServ,
				nowMs: Date.UTC(2026, 5, 15, 12, 0, 0)
			})).toBe(false);

			// Spam -> blocked
			expect(shouldAutoReply({
				headers: passAuth,
				senderEmail: 'friend@example.com',
				recipientEmail: 'me@example.com',
				userRow: baseUser,
				isSpam: true,
				authServId: trustedAuthServ,
				nowMs: inWindowMs
			})).toBe(false);
		});

		it('validates settings, sends one auto-reply per 4 days counting toward role sendCount, and avoids loops', async () => {
			// Invalid date range rejected
			const badDates = await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userB.token,
				body: { enabled: 1, subject: 'OOO', body: 'Away', start: '2026-12-20', end: '2026-12-10' }
			});
			expect(badDates.json.code).not.toBe(200);

			// Empty body when enabled rejected
			const emptyBody = await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userB.token,
				body: { enabled: 1, subject: 'OOO', body: '   ', start: '', end: '' }
			});
			expect(emptyBody.json.code).not.toBe(200);

			// Enable auto-reply on BOTH User B and User A to verify NO infinite loop!
			const saveB = await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userB.token,
				body: { enabled: 1, subject: 'Out of office - Bob', body: 'Bob is away until Monday.', start: '', end: '' }
			});
			expect(saveB.json.code).toBe(200);

			const saveA = await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userA.token,
				body: { enabled: 1, subject: 'Out of office - Alice', body: 'Alice is also away.', start: '', end: '' }
			});
			expect(saveA.json.code).toBe(200);

			const beforeQuotaB = await env.db.prepare(`SELECT send_count FROM user WHERE user_id = ?`).bind(userB.userId).first();
			const beforeSendCountB = Number(beforeQuotaB.send_count || 0);

			// User A sends email #1 to User B
			const send1 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Hello Bob 1',
					text: 'Are you in today?',
					content: '<p>Are you in today?</p>'
				}
			});
			expect(send1.json.code).toBe(200);

			// User A should receive exactly 1 auto-reply from Bob
			const autoRepliesA = await env.db.prepare(
				`SELECT email_id, subject FROM email WHERE user_id = ? AND type = 0 AND subject = 'Out of office - Bob'`
			).bind(userA.userId).all();
			expect(autoRepliesA.results.length).toBe(1);

			// User B should NOT receive an auto-reply back from Alice (no loop!)
			const loopCheckB = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 0 AND subject = 'Out of office - Alice'`
			).bind(userB.userId).all();
			expect(loopCheckB.results.length).toBe(0);

			// User B's send_count quota IS counted toward role sendCount (F1)
			const afterQuotaB = await env.db.prepare(`SELECT send_count FROM user WHERE user_id = ?`).bind(userB.userId).first();
			expect(Number(afterQuotaB.send_count || 0)).toBe(beforeSendCountB + 1);

			// User A sends email #2 to User B -> KV 4-day dedup prevents a second auto-reply
			const send2 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Hello Bob 2',
					text: 'Follow up',
					content: '<p>Follow up</p>'
				}
			});
			expect(send2.json.code).toBe(200);

			const autoRepliesAfter2 = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 0 AND subject = 'Out of office - Bob'`
			).bind(userA.userId).all();
			expect(autoRepliesAfter2.results.length).toBe(1);

			// Disable auto-reply for subsequent tests
			await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userB.token,
				body: { enabled: 0, subject: '', body: '', start: '', end: '' }
			});
			await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userA.token,
				body: { enabled: 0, subject: '', body: '', start: '', end: '' }
			});
		});

		it('does not auto-reply to inbound emails with Auto-Submitted, List-Id, or noreply sender', async () => {
			await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userB.token,
				body: { enabled: 1, subject: 'Bob Inbound OOO', body: 'Away', start: '', end: '' }
			});

			const makeRaw = (from, extraHeaders = '') => [
				`From: ${from}`,
				`To: ${userB.email}`,
				`Subject: Automated Inbound`,
				extraHeaders,
				`Content-Type: text/plain; charset=utf-8`,
				``,
				`Automated message body`
			].filter(Boolean).join('\r\n');

			const sendInbound = async (rawStr, fromAddr) => {
				const fakeMessage = {
					to: userB.email,
					from: fromAddr,
					raw: new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode(rawStr));
							controller.close();
						}
					}),
					setReject() {},
					async forward() {}
				};
				await worker.email(fakeMessage, env, createExecutionContext());
			};

			await sendInbound(makeRaw(`noreply@${testDomain}`), `noreply@${testDomain}`);
			await sendInbound(makeRaw(`alerts@${testDomain}`, `Auto-Submitted: auto-generated`), `alerts@${testDomain}`);
			await sendInbound(makeRaw(`group@${testDomain}`, `List-Id: <dev.${testDomain}>`), `group@${testDomain}`);

			const sentByB = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'Bob Inbound OOO'`
			).bind(userB.userId).all();
			expect(sentByB.results.length).toBe(0);

			await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userB.token,
				body: { enabled: 0, subject: '', body: '', start: '', end: '' }
			});
		});

		it('respects system send=CLOSE, role sendType=ban, sendType=internal, and missing email:send permission silently (R1)', async () => {
			const perms = await env.db.prepare(
				`SELECT perm_id FROM perm WHERE perm_key IN ('email:send', 'account:query')`
			).all();
			const sendPermId = (await env.db.prepare(`SELECT perm_id FROM perm WHERE perm_key = 'email:send'`).first()).perm_id;

			// Helper: create a user with a custom role and auto-reply enabled
			async function createAutoReplyUser(prefix, { sendType = 'day', grantSendPerm = true } = {}) {
				const role = await env.db.prepare(
					`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
					 VALUES (?, 'R1 test role', 0, ?, 5, 0)
					 RETURNING role_id`
				).bind(`R1_${prefix}`, sendType).first();

				if (grantSendPerm) {
					for (const p of perms.results || []) {
						await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
							.bind(role.role_id, p.perm_id).run();
					}
				} else {
					for (const p of (perms.results || []).filter(r => r.perm_id !== sendPermId)) {
						await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
							.bind(role.role_id, p.perm_id).run();
					}
				}

				const u = await createAuthedUser({ email: `${prefix}@${testDomain}`, roleId: role.role_id });
				const saveRes = await apiJson('/api/my/autoReply', {
					method: 'PUT',
					token: u.token,
					body: { enabled: 1, subject: `OOO-${prefix}`, body: 'Out of office', start: '', end: '' }
				});
				expect(saveRes.json.code).toBe(200);
				return u;
			}

			const envWithAuthServ = { ...env, auth_serv_id: 'mx.cloudflare.net' };
			const sendInbound = async (toEmail, fromAddr, authHeader = null, customEnv = envWithAuthServ) => {
				const resolvedAuth = authHeader !== null
					? authHeader
					: `Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=${fromAddr}; dmarc=pass header.from=${fromAddr.split('@')[1]}`;
				const rawStr = [
					`From: Sender <${fromAddr}>`,
					`To: ${toEmail}`,
					`Subject: Hello R1`,
					resolvedAuth,
					`Content-Type: text/plain; charset=utf-8`,
					``,
					`Testing R1 permission guards`
				].filter(Boolean).join('\r\n');
				const fakeMessage = {
					to: toEmail,
					from: fromAddr,
					raw: new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode(rawStr));
							controller.close();
						}
					}),
					setReject() {},
					async forward() {}
				};
				await worker.email(fakeMessage, customEnv, createExecutionContext());
			};

			// Case 1: System send = CLOSE (1) -> inbound received, NO auto-reply sent, no error thrown
			const userClose = await createAutoReplyUser('r1close', { sendType: 'day', grantSendPerm: true });
			await env.db.prepare(`UPDATE setting SET send = 1`).run();
			await settingService.refresh({ env, set: () => {} });

			await sendInbound(userClose.email, userA.email);
			const closeSent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'OOO-r1close'`
			).bind(userClose.userId).all();
			expect(closeSent.results.length).toBe(0);

			// Restore send = OPEN (0)
			await env.db.prepare(`UPDATE setting SET send = 0`).run();
			await settingService.refresh({ env, set: () => {} });

			// Case 2: Role sendType = 'ban' -> inbound received, NO auto-reply sent
			const userBanned = await createAutoReplyUser('r1ban', { sendType: 'ban', grantSendPerm: true });
			await sendInbound(userBanned.email, userA.email);
			const banSent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'OOO-r1ban'`
			).bind(userBanned.userId).all();
			expect(banSent.results.length).toBe(0);

			// Case 3: Role sendType = 'internal' -> external sender skipped silently, internal sender ALLOWED
			const userInternal = await createAutoReplyUser('r1internal', { sendType: 'internal', grantSendPerm: true });
			// External sender -> skipped silently (no error, no sent row, no KV dedup key set)
			await sendInbound(userInternal.email, 'outsider@external-domain.test');
			const extSent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'OOO-r1internal'`
			).bind(userInternal.userId).all();
			expect(extSent.results.length).toBe(0);
			expect(await env.kv.get(`${KvConst.AUTO_REPLY}${userInternal.userId}:outsider@external-domain.test`)).toBeNull();

			// Internal sender -> allowed!
			await sendInbound(userInternal.email, userA.email);
			const intSent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'OOO-r1internal'`
			).bind(userInternal.userId).all();
			expect(intSent.results.length).toBe(1);

			// Case 4: Role missing email:send permission -> inbound received, NO auto-reply sent
			const userNoPerm = await createAutoReplyUser('r1noperm', { sendType: 'day', grantSendPerm: false });
			await sendInbound(userNoPerm.email, userA.email);
			const noPermSent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'OOO-r1noperm'`
			).bind(userNoPerm.userId).all();
			expect(noPermSent.results.length).toBe(0);
		});

		it('enforces 50/day auto-reply cap, role sendCount quota, and strict top-most Authentication-Results check (F1 & R1)', async () => {
			// Create an unlimited-quota role for testing the 50/day auto-reply cap
			const unlimitedRole = await env.db.prepare(
				`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
				 VALUES ('F1Unlimited', 'F1 cap test role', 0, 'internal', 0, 0)
				 RETURNING role_id`
			).first();
			const sendPerms = await env.db.prepare(
				`SELECT perm_id FROM perm WHERE perm_key IN ('email:send', 'account:query')`
			).all();
			for (const p of sendPerms.results || []) {
				await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
					.bind(unlimitedRole.role_id, p.perm_id).run();
			}

			const userCap = await createAuthedUser({ email: `f1cap@${testDomain}`, roleId: unlimitedRole.role_id });
			await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userCap.token,
				body: { enabled: 1, subject: 'F1-Cap-OOO', body: 'Auto reply body', start: '', end: '' }
			});

			const envWithAuthServ = { ...env, auth_serv_id: 'mx.cloudflare.net' };

			const deliverInbound = async (toEmail, fromAddr, authHeaders = [], customEnv = envWithAuthServ) => {
				const headerLines = Array.isArray(authHeaders) ? authHeaders : [authHeaders];
				const rawStr = [
					...headerLines,
					`From: Sender <${fromAddr}>`,
					`To: ${toEmail}`,
					`Subject: Inbound from ${fromAddr}`,
					`Content-Type: text/plain; charset=utf-8`,
					``,
					`Hello`
				].filter(Boolean).join('\r\n');
				const fakeMessage = {
					to: toEmail,
					from: fromAddr,
					raw: new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode(rawStr));
							controller.close();
						}
					}),
					setReject() {},
					async forward() {}
				};
				await worker.email(fakeMessage, customEnv, createExecutionContext());
			};

			// 1. Missing auth_serv_id config -> 0 auto-replies even with valid header
			await deliverInbound(
				userCap.email,
				`unconf@${testDomain}`,
				[`Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=unconf@${testDomain}`],
				{ ...env, auth_serv_id: '' }
			);
			// 2. Missing Authentication-Results -> 0 auto-replies
			await deliverInbound(userCap.email, `noauth@${testDomain}`, []);
			// 3. spf=fail -> 0 auto-replies
			await deliverInbound(
				userCap.email,
				`badspf@${testDomain}`,
				[`Authentication-Results: mx.cloudflare.net; spf=fail smtp.mailfrom=badspf@${testDomain}; dmarc=fail header.from=${testDomain}`]
			);
			// 4. Spoofed pass header BELOW real top-most spf=fail header -> 0 auto-replies
			await deliverInbound(
				userCap.email,
				`spoofbelow@${testDomain}`,
				[
					`Authentication-Results: mx.cloudflare.net; spf=fail smtp.mailfrom=spoofbelow@${testDomain}`,
					`Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=spoofbelow@${testDomain}`
				]
			);
			// 5. Foreign authserv-id -> 0 auto-replies
			await deliverInbound(
				userCap.email,
				`foreignmx@${testDomain}`,
				[`Authentication-Results: foreign.mx.evil; spf=pass smtp.mailfrom=foreignmx@${testDomain}`]
			);
			// 6. Passing result for mismatched domain -> 0 auto-replies
			await deliverInbound(
				userCap.email,
				`mismatch@${testDomain}`,
				[`Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=attacker@other.evil; dmarc=pass header.from=other.evil`]
			);

			const authBlocked = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'F1-Cap-OOO'`
			).bind(userCap.userId).all();
			expect(authBlocked.results.length).toBe(0);

			// 7. 51 distinct senders with valid top-most Authentication-Results -> exact 50 auto-replies
			for (let i = 1; i <= 51; i++) {
				const sender = `sender${i}@${testDomain}`;
				await deliverInbound(
					userCap.email,
					sender,
					[`Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=${sender}; dmarc=pass header.from=${testDomain}`]
				);
			}

			const capSent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'F1-Cap-OOO'`
			).bind(userCap.userId).all();
			expect(capSent.results.length).toBe(50);

			// 8. Role sendCount = 2 -> stops after 2 auto-replies and updates send_count
			const quotaRole = await env.db.prepare(
				`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
				 VALUES ('F1Quota2', 'Quota 2 role', 0, 'day', 2, 0)
				 RETURNING role_id`
			).first();
			for (const p of sendPerms.results || []) {
				await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
					.bind(quotaRole.role_id, p.perm_id).run();
			}
			const userQ2 = await createAuthedUser({ email: `f1q2@${testDomain}`, roleId: quotaRole.role_id });
			await apiJson('/api/my/autoReply', {
				method: 'PUT',
				token: userQ2.token,
				body: { enabled: 1, subject: 'F1-Q2-OOO', body: 'Away', start: '', end: '' }
			});

			for (let i = 1; i <= 3; i++) {
				await deliverInbound(
					userQ2.email,
					`qsender${i}@${testDomain}`,
					[`Authentication-Results: mx.cloudflare.net; dmarc=pass header.from=${testDomain}`]
				);
			}
			const q2Sent = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 1 AND subject = 'F1-Q2-OOO'`
			).bind(userQ2.userId).all();
			expect(q2Sent.results.length).toBe(2);

			const q2User = await env.db.prepare(`SELECT send_count FROM user WHERE user_id = ?`).bind(userQ2.userId).first();
			expect(Number(q2User.send_count)).toBe(2);
		});
	});

	describe('4.3 Scheduled send & cron dispatch', () => {
		it('rejects past sendAt, lists & cancels scheduled emails with user isolation, and dispatches due emails via cron without duplicating', async () => {
			// Past time rejected
			const pastRes = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Past Schedule',
					text: 'Should fail',
					content: '<p>Should fail</p>',
					sendAt: new Date(Date.now() - 60_000).toISOString()
				}
			});
			expect(pastRes.json.code).not.toBe(200);

			// Schedule email #1 (to be cancelled) with an attachment
			const future1 = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
			const sched1 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Scheduled Cancel Me',
					text: 'Cancel this before send',
					content: '<p>Cancel this before send</p>',
					sendAt: future1,
					attachments: [{
						filename: 'sched.txt',
						contentType: 'text/plain',
						size: 5,
						content: btoa('hello')
					}]
				}
			});
			expect(sched1.json.code).toBe(200);
			const schedId1 = sched1.json.data[0].emailId;
			expect(sched1.json.data[0].status).toBe(emailConst.status.SCHEDULED);

			// Appears in /email/scheduled, NOT in /email/list?type=1 (Sent), NOT in Bob's inbox
			const schedListA = await apiJson('/api/email/scheduled?size=50', { token: userA.token });
			expect(schedListA.json.data.list.some(e => e.emailId === schedId1)).toBe(true);

			const sentListA = await apiJson(
				`/api/email/list?accountId=${userA.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=1`,
				{ token: userA.token }
			);
			expect(sentListA.json.data.list.some(e => e.emailId === schedId1)).toBe(false);

			// User B cannot see or cancel User A's scheduled email
			const schedListB = await apiJson('/api/email/scheduled?size=50', { token: userB.token });
			expect(schedListB.json.data.list.some(e => e.emailId === schedId1)).toBe(false);

			const crossCancel = await apiJson(`/api/email/scheduled/${schedId1}`, {
				method: 'DELETE',
				token: userB.token
			});
			expect(crossCancel.json.code).toBe(200);
			expect(crossCancel.json.data.cancelled).toBe(0);

			// User A cancels scheduled email #1 -> row & attachment deleted
			const attBefore = await env.db.prepare(`SELECT key FROM attachments WHERE email_id = ?`).bind(schedId1).first();
			expect(attBefore).toBeTruthy();

			const cancelA = await apiJson(`/api/email/scheduled/${schedId1}`, {
				method: 'DELETE',
				token: userA.token
			});
			expect(cancelA.json.code).toBe(200);
			expect(cancelA.json.data.cancelled).toBe(1);

			expect(await env.db.prepare(`SELECT email_id FROM email WHERE email_id = ?`).bind(schedId1).first()).toBeNull();
			expect(await env.kv.get(attBefore.key)).toBeNull();

			// Schedule email #2 (to be dispatched by cron)
			const sendAtMs = Date.now() + 60 * 60 * 1000;
			const sched2 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Scheduled Deliver Me',
					text: 'Deliver on schedule',
					content: '<p>Deliver on schedule</p>',
					sendAt: new Date(sendAtMs).toISOString()
				}
			});
			expect(sched2.json.code).toBe(200);
			const schedId2 = sched2.json.data[0].emailId;

			// Running cron BEFORE sendAt does not send it
			const earlyRun = await emailService.processScheduledEmails({ env }, sendAtMs - 10_000);
			expect(earlyRun.sent).toBe(0);

			// Running cron AT/AFTER sendAt dispatches it to Bob's Inbox
			const dueRun = await emailService.processScheduledEmails({ env }, sendAtMs + 5_000);
			expect(dueRun.sent).toBe(1);

			const sentRow = await env.db.prepare(`SELECT status FROM email WHERE email_id = ?`).bind(schedId2).first();
			expect(sentRow.status).toBe(emailConst.status.DELIVERED);

			const bobReceived = await env.db.prepare(
				`SELECT email_id, subject FROM email WHERE user_id = ? AND type = 0 AND subject = 'Scheduled Deliver Me'`
			).bind(userB.userId).all();
			expect(bobReceived.results.length).toBe(1);

			// Running cron again does NOT double-send
			const secondRun = await emailService.processScheduledEmails({ env }, sendAtMs + 60_000);
			expect(secondRun.sent).toBe(0);
			const bobReceivedAfter = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND type = 0 AND subject = 'Scheduled Deliver Me'`
			).bind(userB.userId).all();
			expect(bobReceivedAfter.results.length).toBe(1);
		});
	});
});
