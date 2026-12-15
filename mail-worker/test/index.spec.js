import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import { normalizeAddressList } from '../src/service/email-service';
import attService from '../src/service/att-service';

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

describe('Core Email Worker Backend Suite (Phase 5)', () => {
	let userA;
	let userB;
	let userC;
	let userD;
	let testDomain;

	beforeAll(async () => {
		const initRes = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(initRes.status).toBe(200);

		await env.db.prepare(`UPDATE setting SET send = 0, receive = 0`).run();
		await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});

		const domains = typeof env.domain === 'string' ? JSON.parse(env.domain) : env.domain;
		testDomain = domains[0];

		const roleRow = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase5Role', 'Core backend test role', 0, 'internal', 0, 0)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query')`
		).all();
		for (const p of perms.results || []) {
			await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
				.bind(roleRow.role_id, p.perm_id).run();
		}

		userA = await createAuthedUser({ email: `p5alice@${testDomain}`, roleId: roleRow.role_id });
		userB = await createAuthedUser({ email: `p5bob@${testDomain}`, roleId: roleRow.role_id });
		userC = await createAuthedUser({ email: `p5carol@${testDomain}`, roleId: roleRow.role_id });
		userD = await createAuthedUser({ email: `p5dave@${testDomain}`, roleId: roleRow.role_id });
	});

	describe('normalizeAddressList', () => {
		it('trims, deduplicates case-insensitively, and excludes higher-priority recipients', () => {
			expect(normalizeAddressList(['  Alice@Example.com ', 'alice@example.com', '', 'bob@example.com']))
				.toEqual(['Alice@Example.com', 'bob@example.com']);

			expect(normalizeAddressList('solo@example.com')).toEqual(['solo@example.com']);
			expect(normalizeAddressList(null)).toEqual([]);

			const to = normalizeAddressList(['to@example.com']);
			const cc = normalizeAddressList(['TO@example.com', 'cc@example.com'], to);
			const bcc = normalizeAddressList(['to@example.com', 'CC@example.com', 'bcc@example.com'], [...to, ...cc]);

			expect(to).toEqual(['to@example.com']);
			expect(cc).toEqual(['cc@example.com']);
			expect(bcc).toEqual(['bcc@example.com']);
		});

		it('throws BizError on invalid email addresses', () => {
			expect(() => normalizeAddressList(['not-an-email'])).toThrow();
			expect(() => normalizeAddressList(['ok@example.com', 'bad@'])).toThrow();
		});
	});

	describe('CC / BCC delivery & BCC privacy', () => {
		it('delivers to To, Cc, and Bcc recipients without leaking Bcc to any recipient copy', async () => {
			const sendRes = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					cc: [userC.email, userB.email],
					bcc: [userD.email, userC.email],
					subject: 'Secret BCC Test',
					text: 'Hello everyone',
					content: '<p>Hello everyone</p>'
				}
			});
			expect(sendRes.json.code).toBe(200);

			// Sender's sent copy preserves To, Cc, AND Bcc
			const sentCopy = sendRes.json.data[0];
			expect(JSON.parse(sentCopy.recipient).map(r => r.address)).toEqual([userB.email]);
			expect(JSON.parse(sentCopy.cc).map(r => r.address)).toEqual([userC.email]);
			expect(JSON.parse(sentCopy.bcc).map(r => r.address)).toEqual([userD.email]);

			// All three recipients (To=B, Cc=C, Bcc=D) received the email, and NONE see Bcc
			for (const recipient of [userB, userC, userD]) {
				const recv = await env.db.prepare(
					`SELECT recipient, cc, bcc, subject FROM email WHERE user_id = ? AND type = 0 AND subject = 'Secret BCC Test'`
				).bind(recipient.userId).first();
				expect(recv).toBeTruthy();
				expect(JSON.parse(recv.recipient).map(r => r.address)).toEqual([userB.email]);
				expect(JSON.parse(recv.cc).map(r => r.address)).toEqual([userC.email]);
				expect(JSON.parse(recv.bcc)).toEqual([]);
			}
		});
	});

	describe('Forward ownership protection', () => {
		it('blocks forwarding an email and its attachments that belong to another user', async () => {
			const privateRow = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, is_del, folder)
				 VALUES ('boss@corp.test', 'Boss', ?, ?, 'Alice Confidential', 'Top secret text', '<p>Top secret</p>', 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();

			const attKey = `attachments/phase5-secret-${privateRow.email_id}.txt`;
			await env.kv.put(attKey, 'secret-file-bytes');
			const attRow = await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, status, type)
				 VALUES (?, ?, ?, ?, 'secret.txt', 'text/plain', 17, 0, 0)
				 RETURNING att_id`
			).bind(userA.userId, privateRow.email_id, userA.accountId, attKey).first();

			// User B tries to forward User A's email & attachment to User C
			const fwdRes = await apiJson('/api/email/send', {
				method: 'POST',
				token: userB.token,
				body: {
					accountId: userB.accountId,
					name: 'Bob',
					sendType: 'forward',
					emailId: privateRow.email_id,
					forwardAttIds: [attRow.att_id],
					receiveEmail: [userC.email],
					subject: 'Fwd: Alice Confidential',
					text: 'Trying to steal',
					content: '<p>Trying to steal</p>'
				}
			});
			expect(fwdRes.json.code).not.toBe(200);

			// Nothing delivered to User C
			const leaked = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND subject = 'Fwd: Alice Confidential'`
			).bind(userC.userId).first();
			expect(leaked).toBeNull();
		});
	});

	describe('5.1 Orphan attachment cleanup (dry-run and delete)', () => {
		it('detects orphans in dry-run without deleting, then deletes only unreferenced attachment keys', async () => {
			const emailRow = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, folder)
				 VALUES ('att@test.com', 'Att', ?, ?, 'Has Valid Att', 'Body', 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();

			const validKey = `attachments/phase5-valid-${emailRow.email_id}.txt`;
			const orphanKey1 = `attachments/phase5-orphan-1-${Date.now()}.txt`;
			const orphanKey2 = `attachments/phase5-orphan-2-${Date.now()}.txt`;
			const bgKey = `static/background/phase5-bg-${Date.now()}.png`;

			await env.kv.put(validKey, 'valid-bytes');
			await env.kv.put(orphanKey1, 'orphan-bytes-1');
			await env.kv.put(orphanKey2, 'orphan-bytes-2');
			await env.kv.put(bgKey, 'bg-bytes');

			await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, status, type)
				 VALUES (?, ?, ?, ?, 'valid.txt', 'text/plain', 11, 0, 0)`
			).bind(userA.userId, emailRow.email_id, userA.accountId, validKey).run();

			// Dry-run: reports both orphans, deletes nothing
			const dryRes = await attService.cleanOrphanAttachments({ env }, { dryRun: true });
			expect(dryRes.dryRun).toBe(true);
			expect(dryRes.deleted).toBe(0);
			expect(dryRes.orphans).toContain(orphanKey1);
			expect(dryRes.orphans).toContain(orphanKey2);
			expect(dryRes.orphans).not.toContain(validKey);
			expect(dryRes.orphans).not.toContain(bgKey);

			expect(await env.kv.get(orphanKey1)).not.toBeNull();
			expect(await env.kv.get(orphanKey2)).not.toBeNull();

			// Actual cleanup: deletes only orphan attachment keys; preserves referenced attachment & background
			const delRes = await attService.cleanOrphanAttachments({ env }, { dryRun: false });
			expect(delRes.dryRun).toBe(false);
			expect(delRes.deleted).toBeGreaterThanOrEqual(2);
			expect(delRes.orphans).toContain(orphanKey1);
			expect(delRes.orphans).toContain(orphanKey2);

			expect(await env.kv.get(orphanKey1)).toBeNull();
			expect(await env.kv.get(orphanKey2)).toBeNull();
			expect(await env.kv.get(validKey)).not.toBeNull();
			expect(await env.kv.get(bgKey)).not.toBeNull();
		});

		it('persists scan cursor in KV across runs and resets cursor at the end (N1)', async () => {
			const ts = Date.now();
			const k1 = `attachments/phase5-cursor-1-${ts}.txt`;
			const k2 = `attachments/phase5-cursor-2-${ts}.txt`;
			const k3 = `attachments/phase5-cursor-3-${ts}.txt`;
			await env.kv.put(k1, '1');
			await env.kv.put(k2, '2');
			await env.kv.put(k3, '3');

			await env.kv.delete(KvConst.ORPHAN_CLEANUP_CURSOR);

			const discovered = [];
			let iterations = 0;
			let sawSavedCursor = false;

			while (iterations < 20) {
				iterations++;
				const res = await attService.cleanOrphanAttachments({ env }, {
					dryRun: true,
					maxKeys: 1,
					persistCursor: true
				});
				discovered.push(...res.orphans);
				const savedCursor = await env.kv.get(KvConst.ORPHAN_CLEANUP_CURSOR);
				if (res.hasMore) {
					expect(savedCursor).toBeTruthy();
					sawSavedCursor = true;
				} else {
					expect(savedCursor).toBeNull();
					break;
				}
			}

			expect(sawSavedCursor).toBe(true);
			expect(discovered).toContain(k1);
			expect(discovered).toContain(k2);
			expect(discovered).toContain(k3);

			// Clean up test keys
			await env.kv.delete(k1);
			await env.kv.delete(k2);
			await env.kv.delete(k3);
		});
	});
});
