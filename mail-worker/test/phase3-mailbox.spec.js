import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import emailService from '../src/service/email-service';
import settingService from '../src/service/setting-service';
import ftsUtils from '../src/utils/fts-utils';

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

describe('Phase 3 Core Mailbox Features', () => {
	let userA;
	let userB;
	let userNoDel;
	let testDomain;

	beforeAll(async () => {
		const res1 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res1.status).toBe(200);

		// Verify v3_3DB migration is idempotent on second init call
		const res2 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res2.status).toBe(200);

		// Enable sending & ensure default role (role_id=1) has email:delete and email:send perms
		await env.db.prepare(`UPDATE setting SET send = 0, receive = 0`).run();
		await env.kv.delete(KvConst.SETTING);
		const settingRefresh = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(settingRefresh.status).toBe(200);

		const domains = typeof env.domain === 'string' ? JSON.parse(env.domain) : env.domain;
		testDomain = domains[0];

		// Create a role with email:send & email:delete
		const fullRole = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase3Full', 'Full mailbox role', 0, 'internal', 0, 0)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query')`
		).all();

		for (const p of perms.results || []) {
			await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
				.bind(fullRole.role_id, p.perm_id).run();
		}

		// Role WITHOUT email:delete permission
		const limitedRole = await env.db.prepare(
			`INSERT INTO role (name, description, is_default)
			 VALUES ('Phase3Limited', 'No delete role', 0)
			 RETURNING role_id`
		).first();

		userA = await createAuthedUser({ email: `alice@${testDomain}`, roleId: fullRole.role_id });
		userB = await createAuthedUser({ email: `bob@${testDomain}`, roleId: fullRole.role_id });
		userNoDel = await createAuthedUser({ email: `readonly@${testDomain}`, roleId: limitedRole.role_id });
	});

	describe('3.1 Batch operations & cross-user isolation', () => {
		let emailA1;
		let emailA2;
		let emailB1;

		beforeAll(async () => {
			const r1 = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, unread, is_del, folder)
				 VALUES ('ext@other.com', 'Ext', ?, ?, 'Batch A1', 'Body A1', '<p>Body A1</p>', 0, 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();
			emailA1 = r1.email_id;

			const r2 = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, unread, is_del, folder)
				 VALUES ('ext@other.com', 'Ext', ?, ?, 'Batch A2', 'Body A2', '<p>Body A2</p>', 0, 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();
			emailA2 = r2.email_id;

			const r3 = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, unread, is_del, folder)
				 VALUES ('ext@other.com', 'Ext', ?, ?, 'Batch B1', 'Body B1', '<p>Body B1</p>', 0, 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userB.accountId, userB.userId).first();
			emailB1 = r3.email_id;
		});

		it('supports read, unread, star, unstar, and delete on own emails', async () => {
			// Read
			let res = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [emailA1, emailA2], action: 'read' }
			});
			expect(res.json.code).toBe(200);
			expect(res.json.data.affected).toBe(2);

			let rowA1 = await env.db.prepare(`SELECT unread FROM email WHERE email_id = ?`).bind(emailA1).first();
			expect(rowA1.unread).toBe(1);

			// Unread
			res = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [emailA1], action: 'unread' }
			});
			expect(res.json.code).toBe(200);
			rowA1 = await env.db.prepare(`SELECT unread FROM email WHERE email_id = ?`).bind(emailA1).first();
			expect(rowA1.unread).toBe(0);

			// Star
			res = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [emailA1, emailA2], action: 'star' }
			});
			expect(res.json.code).toBe(200);
			const stars = await env.db.prepare(`SELECT email_id FROM star WHERE user_id = ? AND email_id IN (?, ?)`).bind(userA.userId, emailA1, emailA2).all();
			expect(stars.results.length).toBe(2);

			// Unstar
			res = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [emailA1], action: 'unstar' }
			});
			expect(res.json.code).toBe(200);
			const starsAfter = await env.db.prepare(`SELECT email_id FROM star WHERE user_id = ? AND email_id IN (?, ?)`).bind(userA.userId, emailA1, emailA2).all();
			expect(starsAfter.results.length).toBe(1);

			// Delete
			res = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [emailA2], action: 'delete' }
			});
			expect(res.json.code).toBe(200);
			const rowA2 = await env.db.prepare(`SELECT is_del, del_time FROM email WHERE email_id = ?`).bind(emailA2).first();
			expect(rowA2.is_del).toBe(1);
			expect(rowA2.del_time).toBeTruthy();
		});

		it('prevents User A from modifying, starring, or deleting User B emails', async () => {
			for (const action of ['read', 'unread', 'star', 'unstar', 'delete']) {
				const res = await apiJson('/api/email/batch', {
					method: 'POST',
					token: userA.token,
					body: { emailIds: [emailB1], action }
				});
				expect(res.json.code).toBe(200);
				expect(res.json.data.affected).toBe(0);
			}

			const rowB1 = await env.db.prepare(`SELECT unread, is_del FROM email WHERE email_id = ?`).bind(emailB1).first();
			expect(rowB1.unread).toBe(0);
			expect(rowB1.is_del).toBe(0);

			const starB1 = await env.db.prepare(`SELECT * FROM star WHERE email_id = ?`).bind(emailB1).all();
			expect(starB1.results.length).toBe(0);
		});

		it('rejects batch delete and permanent delete when user lacks email:delete permission', async () => {
			const r = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, del_time)
				 VALUES ('x@y.com', 'X', ?, ?, 'NoDel', 'Body', 0, 1, '2026-01-01 00:00:00')
				 RETURNING email_id`
			).bind(userNoDel.accountId, userNoDel.userId).first();

			const batchDel = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userNoDel.token,
				body: { emailIds: [r.email_id], action: 'delete' }
			});
			expect(batchDel.json.code).toBe(403);

			const permDel = await apiJson(`/api/email/permanent?emailIds=${r.email_id}`, {
				method: 'DELETE',
				token: userNoDel.token
			});
			expect(permDel.json.code).toBe(403);
		});
	});

	describe('3.2 Trash, restore, permanent delete & 30-day cron purge', () => {
		it('soft-deletes, lists trash, restores, and permanently deletes with attachment cleanup', async () => {
			const inserted = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, folder)
				 VALUES ('trash@test.com', 'TrashSender', ?, ?, 'Trash Lifecycle', 'Body', 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();
			const eid = inserted.email_id;

			// Attach a KV-backed attachment (kv fallback when r2 isn't configured)
			const attKey = `attachments/phase3-perm-${eid}.txt`;
			await env.kv.put(attKey, 'attachment-bytes');
			await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, status, type)
				 VALUES (?, ?, ?, ?, 'doc.txt', 'text/plain', 16, 0, 0)`
			).bind(userA.userId, eid, userA.accountId, attKey).run();

			// Soft delete
			const delRes = await apiJson(`/api/email/delete?emailIds=${eid}`, {
				method: 'DELETE',
				token: userA.token
			});
			expect(delRes.json.code).toBe(200);

			// Appears in User A trash, not in User B trash
			const trashA = await apiJson('/api/email/trash?size=50', { token: userA.token });
			expect(trashA.json.data.list.some(item => item.emailId === eid)).toBe(true);

			const trashB = await apiJson('/api/email/trash?size=50', { token: userB.token });
			expect(trashB.json.data.list.some(item => item.emailId === eid)).toBe(false);

			// Restore
			const restoreRes = await apiJson('/api/email/restore', {
				method: 'PUT',
				token: userA.token,
				body: { emailIds: [eid] }
			});
			expect(restoreRes.json.code).toBe(200);
			expect(restoreRes.json.data.restored).toBe(1);

			const restoredRow = await env.db.prepare(`SELECT is_del, del_time FROM email WHERE email_id = ?`).bind(eid).first();
			expect(restoredRow.is_del).toBe(0);
			expect(restoredRow.del_time).toBeNull();

			// Soft delete again, then permanent delete
			await apiJson(`/api/email/delete?emailIds=${eid}`, { method: 'DELETE', token: userA.token });
			const permRes = await apiJson(`/api/email/permanent?emailIds=${eid}`, {
				method: 'DELETE',
				token: userA.token
			});
			expect(permRes.json.code).toBe(200);
			expect(permRes.json.data.deleted).toBe(1);

			const goneRow = await env.db.prepare(`SELECT * FROM email WHERE email_id = ?`).bind(eid).first();
			expect(goneRow).toBeNull();
			const goneAtt = await env.db.prepare(`SELECT * FROM attachments WHERE email_id = ?`).bind(eid).all();
			expect(goneAtt.results.length).toBe(0);
			const goneKv = await env.kv.get(attKey);
			expect(goneKv).toBeNull();
		});

		it('purges >30d trashed emails and preserves recent & legacy NULL del_time emails', async () => {
			const nowMs = Date.UTC(2026, 5, 15, 12, 0, 0);
			const oldTs = new Date(nowMs - 31 * 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
			const recentTs = new Date(nowMs - 10 * 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);

			const expired = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, del_time)
				 VALUES ('old@test.com', 'Old', ?, ?, 'Expired Trash', 'Old body', 0, 1, ?)
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId, oldTs).first();

			const recent = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, del_time)
				 VALUES ('rec@test.com', 'Recent', ?, ?, 'Recent Trash', 'Recent body', 0, 1, ?)
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId, recentTs).first();

			const legacyNull = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, del_time)
				 VALUES ('leg@test.com', 'Legacy', ?, ?, 'Legacy Trash', 'Legacy body', 0, 1, NULL)
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();

			const attKey = `attachments/phase3-expired-${expired.email_id}.txt`;
			await env.kv.put(attKey, 'expired-bytes');
			await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, status, type)
				 VALUES (?, ?, ?, ?, 'old.txt', 'text/plain', 13, 0, 0)`
			).bind(userA.userId, expired.email_id, userA.accountId, attKey).run();

			const purgedCount = await emailService.purgeExpiredTrash({ env }, nowMs);
			expect(purgedCount).toBeGreaterThanOrEqual(1);

			expect(await env.db.prepare(`SELECT email_id FROM email WHERE email_id = ?`).bind(expired.email_id).first()).toBeNull();
			expect(await env.kv.get(attKey)).toBeNull();
			expect(await env.db.prepare(`SELECT email_id FROM email WHERE email_id = ?`).bind(recent.email_id).first()).not.toBeNull();
			expect(await env.db.prepare(`SELECT email_id FROM email WHERE email_id = ?`).bind(legacyNull.email_id).first()).not.toBeNull();
		});
	});

	describe('3.3 Spam folder & user blocklist', () => {
		it('routes internal email from blocked sender into spam folder and not inbox', async () => {
			// User B blocks User A's address
			const addRes = await apiJson('/api/block/add', {
				method: 'POST',
				token: userB.token,
				body: { pattern: userA.email }
			});
			expect(addRes.json.code).toBe(200);
			const blockId = addRes.json.data.id;

			// User A sends an internal email to User B
			const sendRes = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Blocked Promo Offer',
					text: 'Buy now spam test',
					content: '<p>Buy now spam test</p>'
				}
			});
			expect(sendRes.json.code).toBe(200);

			// Verify it is in User B's spam list and NOT in User B's inbox
			const inboxB = await apiJson(`/api/email/list?accountId=${userB.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0`, {
				token: userB.token
			});
			expect(inboxB.json.data.list.some(e => e.subject === 'Blocked Promo Offer')).toBe(false);

			const spamB = await apiJson('/api/email/spam?size=50', { token: userB.token });
			const spamMail = spamB.json.data.list.find(e => e.subject === 'Blocked Promo Offer');
			expect(spamMail).toBeTruthy();
			expect(spamMail.folder).toBe('spam');

			// Mark not spam + unblock sender
			const notSpamRes = await apiJson('/api/email/notSpam', {
				method: 'PUT',
				token: userB.token,
				body: { emailIds: [spamMail.emailId], unblockSender: true }
			});
			expect(notSpamRes.json.code).toBe(200);

			// Now appears in Inbox and block entry is removed
			const inboxBAfter = await apiJson(`/api/email/list?accountId=${userB.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0`, {
				token: userB.token
			});
			expect(inboxBAfter.json.data.list.some(e => e.emailId === spamMail.emailId)).toBe(true);

			const blocksAfter = await apiJson('/api/block/list', { token: userB.token });
			expect(blocksAfter.json.data.some(b => b.id === blockId)).toBe(false);
		});

		it('supports markSpam with blockSender and respects system blockAction=spam on inbound email', async () => {
			// Insert an inbox email for User B and mark it spam with blockSender: true
			const row = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, type, is_del, folder)
				 VALUES ('annoying@spammers.test', 'Annoying', ?, ?, 'Mark Me Spam', 'Body', 0, 0, 'inbox')
				 RETURNING email_id`
			).bind(userB.accountId, userB.userId).first();

			const res = await apiJson('/api/email/spam', {
				method: 'PUT',
				token: userB.token,
				body: { emailIds: [row.email_id], blockSender: true }
			});
			expect(res.json.code).toBe(200);

			const blocks = await apiJson('/api/block/list', { token: userB.token });
			expect(blocks.json.data.some(b => b.pattern === 'annoying@spammers.test')).toBe(true);

			// Test inbound worker.email() with system blackFrom + blockAction = 'spam'
			await env.db.prepare(`UPDATE setting SET black_from = 'sysblocked.test', block_action = 'spam'`).run();
			await settingService.refresh({ env, set: () => {} });

			const rawMime = [
				`From: Sys Spam <promo@sysblocked.test>`,
				`To: ${userB.email}`,
				`Subject: System Blacklist To Spam`,
				`Message-ID: <sys-spam-1@sysblocked.test>`,
				`Content-Type: text/plain; charset=utf-8`,
				``,
				`This should land in spam folder instead of SMTP reject.`
			].join('\r\n');

			let rejectedReason = null;
			const makeFakeMessage = (rawStr) => ({
				to: userB.email,
				from: 'promo@sysblocked.test',
				raw: new ReadableStream({
					start(controller) {
						controller.enqueue(new TextEncoder().encode(rawStr));
						controller.close();
					}
				}),
				setReject(reason) {
					rejectedReason = reason;
				},
				async forward() {}
			});

			await worker.email(makeFakeMessage(rawMime), env, createExecutionContext());
			expect(rejectedReason).toBeNull();

			const landed = await env.db.prepare(
				`SELECT folder, is_del FROM email WHERE user_id = ? AND subject = 'System Blacklist To Spam'`
			).bind(userB.userId).first();
			expect(landed).toBeTruthy();
			expect(landed.folder).toBe('spam');
			expect(landed.is_del).toBe(0);

			// Switch blockAction to 'reject' and verify SMTP reject triggers
			await env.db.prepare(`UPDATE setting SET block_action = 'reject'`).run();
			await settingService.refresh({ env, set: () => {} });
			rejectedReason = null;
			await worker.email(makeFakeMessage(rawMime), env, createExecutionContext());
			expect(rejectedReason).toBe('Message rejected');

			// Reset blacklist & blockAction
			await env.db.prepare(`UPDATE setting SET black_from = '', block_action = 'reject'`).run();
			await settingService.refresh({ env, set: () => {} });
		});
	});

	describe('3.4 Full-text search (FTS5 + sanitization + isolation)', () => {
		beforeAll(async () => {
			await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, is_del, folder)
				 VALUES ('finance@vendor.test', 'Finance Team', ?, ?, 'Quarterly Report', 'Unique keyword: xylophone_alpha_99 inside body text', '<p>body</p>', 0, 0, 'inbox')`
			).bind(userA.accountId, userA.userId).run();

			await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, is_del, folder)
				 VALUES ('secret@vendor.test', 'Secret Team', ?, ?, 'Bob Private', 'Contains xylophone_alpha_99 and bob_only_secret_77', '<p>secret</p>', 0, 0, 'inbox')`
			).bind(userB.accountId, userB.userId).run();
		});

		it('finds emails by word in body and enforces strict user isolation', async () => {
			const resA = await apiJson('/api/email/search?q=xylophone_alpha_99&size=20', { token: userA.token });
			expect(resA.json.code).toBe(200);
			expect(resA.json.data.list.length).toBe(1);
			expect(resA.json.data.list[0].subject).toBe('Quarterly Report');
			expect(resA.json.data.list.every(item => item.userId === userA.userId)).toBe(true);

			const leakCheck = await apiJson('/api/email/search?q=bob_only_secret_77&size=20', { token: userA.token });
			expect(leakCheck.json.code).toBe(200);
			expect(leakCheck.json.data.list.length).toBe(0);
		});

		it('handles FTS5 special characters without throwing errors', async () => {
			expect(ftsUtils.buildFtsQuery('hello "world" * - NEAR')).toBe('"hello"* "world"* "*"* "-"* "NEAR"*');
			expect(ftsUtils.buildFtsQuery('"""   ')).toBe('');

			const weirdQueries = ['"quoted*" -foo NEAR OR', '*** ---', '"""', 'Quarterly "Report"*'];
			for (const q of weirdQueries) {
				const res = await apiJson(`/api/email/search?q=${encodeURIComponent(q)}&size=20`, { token: userA.token });
				expect(res.json.code).toBe(200);
				expect(Array.isArray(res.json.data.list)).toBe(true);
			}
		});
	});

	describe('3.5 Conversation threading (A -> B -> A) & preferences', () => {
		it('groups A -> B -> A replies into the same thread_id on both sides and serves thread endpoint', async () => {
			// Step 1: A sends E1 to B
			const send1 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					receiveEmail: [userB.email],
					subject: 'Project Kickoff Thread',
					text: 'Hi Bob, kickoff message 1',
					content: '<p>Hi Bob, kickoff message 1</p>'
				}
			});
			expect(send1.json.code).toBe(200);
			const e1SentA = send1.json.data[0];
			expect(e1SentA.messageId).toBeTruthy();

			const e1RecvB = await env.db.prepare(
				`SELECT email_id, thread_id, message_id FROM email WHERE user_id = ? AND message_id = ?`
			).bind(userB.userId, e1SentA.messageId).first();
			expect(e1RecvB).toBeTruthy();

			// Step 2: B replies E2 to A
			const send2 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userB.token,
				body: {
					accountId: userB.accountId,
					name: 'Bob',
					sendType: 'reply',
					emailId: e1RecvB.email_id,
					receiveEmail: [userA.email],
					subject: 'Re: Project Kickoff Thread',
					text: 'Thanks Alice, reply 2 from Bob',
					content: '<p>Thanks Alice, reply 2 from Bob</p>'
				}
			});
			expect(send2.json.code).toBe(200);
			const e2SentB = send2.json.data[0];

			const e2RecvA = await env.db.prepare(
				`SELECT email_id, thread_id, message_id FROM email WHERE user_id = ? AND message_id = ?`
			).bind(userA.userId, e2SentB.messageId).first();
			expect(e2RecvA).toBeTruthy();

			// Step 3: A replies E3 to B
			const send3 = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					sendType: 'reply',
					emailId: e2RecvA.email_id,
					receiveEmail: [userB.email],
					subject: 'Re: Project Kickoff Thread',
					text: 'Great Bob, message 3 from Alice',
					content: '<p>Great Bob, message 3 from Alice</p>'
				}
			});
			expect(send3.json.code).toBe(200);
			const e3SentA = send3.json.data[0];

			const e3RecvB = await env.db.prepare(
				`SELECT email_id, thread_id, message_id FROM email WHERE user_id = ? AND message_id = ?`
			).bind(userB.userId, e3SentA.messageId).first();
			expect(e3RecvB).toBeTruthy();

			// Verify all 3 messages on A's side share the exact same thread_id
			expect(e1SentA.threadId).toBe(e1SentA.emailId);
			expect(e2RecvA.thread_id).toBe(e1SentA.threadId);
			expect(e3SentA.threadId).toBe(e1SentA.threadId);

			// Verify all 3 messages on B's side share the exact same thread_id
			expect(e1RecvB.thread_id).toBe(e1RecvB.email_id);
			expect(e2SentB.threadId).toBe(e1RecvB.thread_id);
			expect(e3RecvB.thread_id).toBe(e1RecvB.thread_id);

			// Verify GET /email/thread/:threadId returns all 3 chronologically for A, and nothing for B querying A's threadId
			const threadA = await apiJson(`/api/email/thread/${e1SentA.threadId}`, { token: userA.token });
			expect(threadA.json.code).toBe(200);
			expect(threadA.json.data.length).toBe(3);
			expect(threadA.json.data.map(m => m.emailId)).toEqual([e1SentA.emailId, e2RecvA.email_id, e3SentA.emailId]);

			const crossThread = await apiJson(`/api/email/thread/${e1SentA.threadId}`, { token: userB.token });
			expect(crossThread.json.code).toBe(200);
			expect(crossThread.json.data.length).toBe(0);

			// Verify B's inbox in threadMode=1 collapses E1 & E3 into 1 row with threadCount=3 (E1, E2, E3)
			const inboxGroupedB = await apiJson(
				`/api/email/list?accountId=${userB.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0&threadMode=1`,
				{ token: userB.token }
			);
			const groupedItems = inboxGroupedB.json.data.list.filter(m => m.threadId === e1RecvB.thread_id);
			expect(groupedItems.length).toBe(1);
			expect(groupedItems[0].emailId).toBe(e3RecvB.email_id);
			expect(groupedItems[0].threadCount).toBe(3);

			// Verify threadMode=0 returns flat rows (both E1 and E3 separately)
			const inboxFlatB = await apiJson(
				`/api/email/list?accountId=${userB.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0&threadMode=0`,
				{ token: userB.token }
			);
			const flatItems = inboxFlatB.json.data.list.filter(m => m.threadId === e1RecvB.thread_id);
			expect(flatItems.length).toBe(2);

			// Verify PUT /my/preferences persists threadMode
			const prefOff = await apiJson('/api/my/preferences', {
				method: 'PUT',
				token: userB.token,
				body: { threadMode: 0 }
			});
			expect(prefOff.json.code).toBe(200);
			expect(prefOff.json.data.threadMode).toBe(0);

			const infoB = await apiJson('/api/my/loginUserInfo', { token: userB.token });
			expect(infoB.json.data.threadMode).toBe(0);

			await apiJson('/api/my/preferences', {
				method: 'PUT',
				token: userB.token,
				body: { threadMode: 1 }
			});
		});

		it('expands thread for delete, spam, notSpam, read/unread while keeping star single-message and showing aggregate unread (R1 & N1)', async () => {
			// Helper to insert a 2-message inbox thread for userA
			async function createTwoMsgThread(subject, { olderUnread = 0, latestUnread = 0 } = {}) {
				const m1 = await env.db.prepare(
					`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, unread, is_del, folder)
					 VALUES ('client@partner.test', 'Partner', ?, ?, ?, 'Older msg', '<p>Older</p>', 0, ?, 0, 'inbox')
					 RETURNING email_id`
				).bind(userA.accountId, userA.userId, subject, olderUnread).first();
				await env.db.prepare(`UPDATE email SET thread_id = ? WHERE email_id = ?`).bind(m1.email_id, m1.email_id).run();

				const m2 = await env.db.prepare(
					`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, unread, is_del, folder, thread_id)
					 VALUES ('client@partner.test', 'Partner', ?, ?, ?, 'Latest msg', '<p>Latest</p>', 0, ?, 0, 'inbox', ?)
					 RETURNING email_id`
				).bind(userA.accountId, userA.userId, `Re: ${subject}`, latestUnread, m1.email_id).first();

				return { olderId: m1.email_id, latestId: m2.email_id, threadId: m1.email_id };
			}

			// 1. Delete via batch with threadMode: 1 moves BOTH messages to Trash and inbox has 0 rows of this thread
			const delThread = await createTwoMsgThread('Invoice Thread Delete');
			const batchDel = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [delThread.latestId], action: 'delete', threadMode: 1 }
			});
			expect(batchDel.json.code).toBe(200);
			expect(batchDel.json.data.affected).toBe(2);

			const inboxAfterDel = await apiJson(
				`/api/email/list?accountId=${userA.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0&threadMode=1`,
				{ token: userA.token }
			);
			expect(inboxAfterDel.json.data.list.some(m => m.threadId === delThread.threadId)).toBe(false);

			const delRows = await env.db.prepare(
				`SELECT email_id, is_del, del_time FROM email WHERE email_id IN (?, ?)`
			).bind(delThread.olderId, delThread.latestId).all();
			expect(delRows.results.every(r => r.is_del === 1 && Boolean(r.del_time))).toBe(true);

			// 1b. Quick-delete endpoint DELETE /email/delete?expandThread=1 also deletes the whole thread
			const quickDelThread = await createTwoMsgThread('Quick Delete Thread');
			const quickDelRes = await apiJson(
				`/api/email/delete?emailIds=${quickDelThread.latestId}&expandThread=1`,
				{ method: 'DELETE', token: userA.token }
			);
			expect(quickDelRes.json.code).toBe(200);
			const quickDelRows = await env.db.prepare(
				`SELECT is_del FROM email WHERE email_id IN (?, ?)`
			).bind(quickDelThread.olderId, quickDelThread.latestId).all();
			expect(quickDelRows.results.every(r => r.is_del === 1)).toBe(true);

			// 2. Spam & Not Spam with threadMode: 1 moves BOTH messages to spam, then back to inbox
			const spamThread = await createTwoMsgThread('Spam Thread');
			const spamRes = await apiJson('/api/email/spam', {
				method: 'PUT',
				token: userA.token,
				body: { emailIds: [spamThread.latestId], blockSender: false, threadMode: 1 }
			});
			expect(spamRes.json.code).toBe(200);
			expect(spamRes.json.data.affected).toBe(2);

			const inboxAfterSpam = await apiJson(
				`/api/email/list?accountId=${userA.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0&threadMode=1`,
				{ token: userA.token }
			);
			expect(inboxAfterSpam.json.data.list.some(m => m.threadId === spamThread.threadId)).toBe(false);

			const spamRows = await env.db.prepare(
				`SELECT folder FROM email WHERE email_id IN (?, ?)`
			).bind(spamThread.olderId, spamThread.latestId).all();
			expect(spamRows.results.every(r => r.folder === 'spam')).toBe(true);

			const notSpamRes = await apiJson('/api/email/notSpam', {
				method: 'PUT',
				token: userA.token,
				body: { emailIds: [spamThread.latestId], unblockSender: false, threadMode: 1 }
			});
			expect(notSpamRes.json.code).toBe(200);
			expect(notSpamRes.json.data.affected).toBe(2);

			const restoredInboxRows = await env.db.prepare(
				`SELECT folder FROM email WHERE email_id IN (?, ?)`
			).bind(spamThread.olderId, spamThread.latestId).all();
			expect(restoredInboxRows.results.every(r => r.folder === 'inbox')).toBe(true);

			// 3. N1 Aggregate Unread + R1 Read/Unread expansion + Star stays single-message
			const unreadThread = await createTwoMsgThread('Unread Thread N1', { olderUnread: 0, latestUnread: 1 });
			const inboxBeforeRead = await apiJson(
				`/api/email/list?accountId=${userA.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0&threadMode=1`,
				{ token: userA.token }
			);
			const rowBeforeRead = inboxBeforeRead.json.data.list.find(m => m.threadId === unreadThread.threadId);
			expect(rowBeforeRead).toBeTruthy();
			// Older message is unread (0), latest is read (1) -> thread row MUST be unread (0)
			expect(rowBeforeRead.unread).toBe(0);

			// Mark read with threadMode: 1 -> BOTH become read (1)
			const readRes = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [unreadThread.latestId], action: 'read', threadMode: 1 }
			});
			expect(readRes.json.code).toBe(200);
			expect(readRes.json.data.affected).toBe(2);

			const inboxAfterRead = await apiJson(
				`/api/email/list?accountId=${userA.accountId}&allReceive=0&emailId=0&timeSort=0&size=50&type=0&threadMode=1`,
				{ token: userA.token }
			);
			const rowAfterRead = inboxAfterRead.json.data.list.find(m => m.threadId === unreadThread.threadId);
			expect(rowAfterRead.unread).toBe(1);

			// Star with threadMode: 1 -> ONLY latest message is starred
			const starRes = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [unreadThread.latestId], action: 'star', threadMode: 1 }
			});
			expect(starRes.json.code).toBe(200);
			expect(starRes.json.data.affected).toBe(1);
			const starRows = await env.db.prepare(
				`SELECT email_id FROM star WHERE user_id = ? AND email_id IN (?, ?)`
			).bind(userA.userId, unreadThread.olderId, unreadThread.latestId).all();
			expect(starRows.results.map(r => r.email_id)).toEqual([unreadThread.latestId]);

			// 4. Cross-user isolation: User B sending threadMode: 1 / expandThread: true cannot touch User A's thread
			const crossDel = await apiJson('/api/email/batch', {
				method: 'POST',
				token: userB.token,
				body: { emailIds: [unreadThread.latestId], action: 'delete', threadMode: 1 }
			});
			expect(crossDel.json.code).toBe(200);
			expect(crossDel.json.data.affected).toBe(0);

			const crossSpam = await apiJson('/api/email/spam', {
				method: 'PUT',
				token: userB.token,
				body: { emailIds: [unreadThread.latestId], expandThread: true }
			});
			expect(crossSpam.json.code).toBe(200);
			expect(crossSpam.json.data.affected).toBe(0);

			const crossQuickDel = await apiJson(
				`/api/email/delete?emailIds=${unreadThread.latestId}&expandThread=1`,
				{ method: 'DELETE', token: userB.token }
			);
			expect(crossQuickDel.json.code).toBe(200);

			const untouched = await env.db.prepare(
				`SELECT is_del, folder, unread FROM email WHERE email_id IN (?, ?)`
			).bind(unreadThread.olderId, unreadThread.latestId).all();
			expect(untouched.results.every(r => r.is_del === 0 && r.folder === 'inbox' && r.unread === 1)).toBe(true);
		});
	});
});
