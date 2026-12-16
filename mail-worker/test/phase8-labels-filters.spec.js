import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import emailService from '../src/service/email-service';
import { evaluateRuleMatch, isAutoSubmittedHeaders } from '../src/service/filter-rule-service';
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

function buildRawEmail({ from, to, subject, text, extraHeaders = [] }) {
	const lines = [
		`From: ${from}`,
		`To: ${to}`,
		`Subject: ${subject}`,
		`Message-ID: <${crypto.randomUUID()}@external.test>`,
		`MIME-Version: 1.0`,
		`Content-Type: text/plain; charset=utf-8`,
		...extraHeaders,
		'',
		text
	];
	return lines.join('\r\n');
}

async function deliverRawEmail({ from, to, raw }) {
	const encoded = new TextEncoder().encode(raw);
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(encoded);
			controller.close();
		}
	});
	let rejected = null;
	const message = {
		from,
		to,
		raw: stream,
		setReject(reason) {
			rejected = reason;
		},
		async forward() {}
	};
	const ctx = createExecutionContext();
	await worker.email(message, env, ctx);
	await waitOnExecutionContext(ctx);
	return { rejected };
}

describe('Phase 8 Spam Fixes, Labels, and Filter Rules', () => {
	let userA;
	let userB;
	let userBanSend;
	let userQuota;
	let forwardTargetUser;
	let testDomain;

	beforeAll(async () => {
		// Verify v3_7DB idempotency
		const res1 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res1.status).toBe(200);

		await env.db.prepare(`UPDATE setting SET send = 0, receive = 0, r2_domain = ''`).run();
		const res2 = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res2.status).toBe(200);

		const domains = typeof env.domain === 'string' ? JSON.parse(env.domain) : env.domain;
		testDomain = domains[0];

		const roleOk = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase8Role', 'Phase 8 role', 0, 'count', 100, 10)
			 RETURNING role_id`
		).first();

		const roleBanSend = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase8BanSend', 'Banned send', 0, 'ban', 0, 5)
			 RETURNING role_id`
		).first();

		const roleQuota1 = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase8Quota1', 'Quota 1', 0, 'count', 1, 5)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query', 'account:add')`
		).all();
		for (const rId of [roleOk.role_id, roleBanSend.role_id, roleQuota1.role_id]) {
			for (const p of perms.results || []) {
				await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
					.bind(rId, p.perm_id).run();
			}
		}

		userA = await createAuthedUser({ email: `p8alice@${testDomain}`, roleId: roleOk.role_id });
		userB = await createAuthedUser({ email: `p8bob@${testDomain}`, roleId: roleOk.role_id });
		userBanSend = await createAuthedUser({ email: `p8banned@${testDomain}`, roleId: roleBanSend.role_id });
		userQuota = await createAuthedUser({ email: `p8quota@${testDomain}`, roleId: roleQuota1.role_id });
		forwardTargetUser = await createAuthedUser({ email: `p8fwdtarget@${testDomain}`, roleId: roleOk.role_id });
	});

	describe('8.1 Spam fixes (never spam sent mail, never block own address)', () => {
		it('moves only received emails in a thread to spam, keeps sent reply untouched, and never blocks own address', async () => {
			// Insert a received email + a sent reply in the same thread
			const recvRow = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES ('spammer@bad.test', 'Spammer', ?, ?, 'Buy now', 'Spam text', '<p>Spam</p>', 0, 0, 'inbox', 0, 0)
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();

			await env.db.prepare(`UPDATE email SET thread_id = ? WHERE email_id = ?`)
				.bind(recvRow.email_id, recvRow.email_id).run();

			const sentRow = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread, thread_id)
				 VALUES (?, 'Alice', ?, ?, 'Re: Buy now', 'Stop', '<p>Stop</p>', 1, 2, 'inbox', 0, 1, ?)
				 RETURNING email_id`
			).bind(userA.email, userA.accountId, userA.userId, recvRow.email_id).first();

			// Mark thread as spam + blockSender
			const res = await apiJson('/api/email/spam', {
				method: 'PUT',
				token: userA.token,
				body: { emailIds: [recvRow.email_id], blockSender: true, expandThread: true }
			});
			expect(res.json.code).toBe(200);
			expect(res.json.data.affected).toBe(1);

			const recvAfter = await env.db.prepare(`SELECT folder FROM email WHERE email_id = ?`).bind(recvRow.email_id).first();
			const sentAfter = await env.db.prepare(`SELECT folder FROM email WHERE email_id = ?`).bind(sentRow.email_id).first();
			expect(recvAfter.folder).toBe('spam');
			expect(sentAfter.folder).toBe('inbox');

			const blocks = await env.db.prepare(`SELECT pattern FROM user_block WHERE user_id = ?`).bind(userA.userId).all();
			const patterns = (blocks.results || []).map(r => r.pattern);
			expect(patterns).toContain('spammer@bad.test');
			expect(patterns).not.toContain(userA.email.toLowerCase());

			// Clean up block for subsequent tests
			await env.db.prepare(`DELETE FROM user_block WHERE user_id = ?`).bind(userA.userId).run();
		});

		it('creates 0 user_block rows when marking a sent-only email or self-sent email as spam + block', async () => {
			const sentOnly = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES (?, 'Alice', ?, ?, 'Sent Only', 'Hello', '<p>Hello</p>', 1, 2, 'inbox', 0, 1)
				 RETURNING email_id`
			).bind(userA.email, userA.accountId, userA.userId).first();

			const res1 = await apiJson('/api/email/spam', {
				method: 'PUT',
				token: userA.token,
				body: { emailIds: [sentOnly.email_id], blockSender: true, expandThread: false }
			});
			expect(res1.json.code).toBe(200);
			expect(res1.json.data.affected).toBe(0);

			const sentCheck = await env.db.prepare(`SELECT folder FROM email WHERE email_id = ?`).bind(sentOnly.email_id).first();
			expect(sentCheck.folder).toBe('inbox');

			// Self-sent received email (send_email === user's own address)
			const selfRecv = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES (?, 'Alice', ?, ?, 'Note to self', 'Remember', '<p>Remember</p>', 0, 0, 'inbox', 0, 0)
				 RETURNING email_id`
			).bind(userA.email, userA.accountId, userA.userId).first();

			const res2 = await apiJson('/api/email/spam', {
				method: 'PUT',
				token: userA.token,
				body: { emailIds: [selfRecv.email_id], blockSender: true, expandThread: false }
			});
			expect(res2.json.code).toBe(200);
			expect(res2.json.data.affected).toBe(1);

			const blocks = await env.db.prepare(`SELECT pattern FROM user_block WHERE user_id = ?`).bind(userA.userId).all();
			expect((blocks.results || []).length).toBe(0);
		});
	});

	describe('8.2 Labels CRUD, ownership isolation, filtering, and permanent delete cleanup', () => {
		it('enforces label validation, user isolation, filtering across list/search/trash/spam, and cleanup on delete', async () => {
			// Invalid color rejected
			const badColor = await apiJson('/api/label/add', {
				method: 'POST',
				token: userA.token,
				body: { name: 'BadColor', color: '#ff0000' }
			});
			expect(badColor.json.code).not.toBe(200);

			// Create labels for User A and User B
			const lblA = await apiJson('/api/label/add', {
				method: 'POST',
				token: userA.token,
				body: { name: 'Invoices', color: 'blue' }
			});
			expect(lblA.json.code).toBe(200);
			const labelIdA = lblA.json.data.labelId;

			// Duplicate name rejected
			const dup = await apiJson('/api/label/add', {
				method: 'POST',
				token: userA.token,
				body: { name: 'Invoices', color: 'red' }
			});
			expect(dup.json.code).not.toBe(200);

			const lblB = await apiJson('/api/label/add', {
				method: 'POST',
				token: userB.token,
				body: { name: 'BobPrivate', color: 'green' }
			});
			expect(lblB.json.code).toBe(200);
			const labelIdB = lblB.json.data.labelId;

			// Seed emails for User A and User B
			const emailA1 = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES ('billing@vendor.test', 'Vendor', ?, ?, 'Invoice 9981', 'Total due 100', '<p>Due</p>', 0, 0, 'inbox', 0, 0)
				 RETURNING email_id`
			).bind(userA.accountId, userA.userId).first();

			const emailB1 = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES ('someone@vendor.test', 'Vendor', ?, ?, 'Bob mail', 'Bob body', '<p>Bob</p>', 0, 0, 'inbox', 0, 0)
				 RETURNING email_id`
			).bind(userB.accountId, userB.userId).first();

			// Ownership checks: B cannot edit/delete A's label
			const hijackEdit = await apiJson('/api/label/set', {
				method: 'PUT',
				token: userB.token,
				body: { labelId: labelIdA, name: 'Hacked', color: 'red' }
			});
			expect(hijackEdit.json.code).not.toBe(200);

			// B cannot assign A's label to B's email
			const hijackAssignLbl = await apiJson('/api/label/assign', {
				method: 'POST',
				token: userB.token,
				body: { emailIds: [emailB1.email_id], addLabelIds: [labelIdA] }
			});
			expect(hijackAssignLbl.json.code).not.toBe(200);

			// B cannot assign B's label to A's email
			const hijackAssignEmail = await apiJson('/api/label/assign', {
				method: 'POST',
				token: userB.token,
				body: { emailIds: [emailA1.email_id], addLabelIds: [labelIdB] }
			});
			expect(hijackAssignEmail.json.code).not.toBe(200);

			// A assigns labelIdA to emailA1
			const assignRes = await apiJson('/api/label/assign', {
				method: 'POST',
				token: userA.token,
				body: { emailIds: [emailA1.email_id], addLabelIds: [labelIdA], expandThread: true }
			});
			expect(assignRes.json.code).toBe(200);

			// List labels returns unreadCount = 1
			const listLbls = await apiJson('/api/label/list', { token: userA.token });
			expect(listLbls.json.code).toBe(200);
			const invoicesLbl = listLbls.json.data.find(l => l.labelId === labelIdA);
			expect(invoicesLbl.unreadCount).toBe(1);

			// Filter email list by labelId
			const labeledEmails = await apiJson(`/api/email/list?labelId=${labelIdA}&size=20`, { token: userA.token });
			expect(labeledEmails.json.code).toBe(200);
			expect(labeledEmails.json.data.list.some(e => e.emailId === emailA1.email_id)).toBe(true);
			expect(labeledEmails.json.data.list[0].labels.some(l => l.labelId === labelIdA)).toBe(true);

			// Search combined with labelId
			const searchRes = await apiJson(`/api/email/search?q=9981&labelId=${labelIdA}&size=20`, { token: userA.token });
			expect(searchRes.json.code).toBe(200);
			expect(searchRes.json.data.list.some(e => e.emailId === emailA1.email_id)).toBe(true);

			// Move emailA1 to Trash -> filter Trash by labelId -> permanent delete cleans email_label!
			await env.db.prepare(`UPDATE email SET is_del = 1, del_time = datetime('now', '-35 days') WHERE email_id = ?`)
				.bind(emailA1.email_id).run();

			const trashLabeled = await apiJson(`/api/email/trash?labelId=${labelIdA}&size=20`, { token: userA.token });
			expect(trashLabeled.json.code).toBe(200);
			expect(trashLabeled.json.data.list.some(e => e.emailId === emailA1.email_id)).toBe(true);

			const purged = await emailService.purgeExpiredTrash({ env });
			expect(purged).toBeGreaterThanOrEqual(1);

			const orphanLink = await env.db.prepare(`SELECT * FROM email_label WHERE email_id = ?`)
				.bind(emailA1.email_id).first();
			expect(orphanLink).toBeNull();
		});
	});

	describe('8.3 Filter rules (matching, ordering, stopProcessing, label ownership, forwarding guards)', () => {
		it('evaluates match conditions accurately (case-insensitive AND) and detects auto-submitted headers', () => {
			const sample = {
				accountId: 10,
				sendEmail: 'Alerts@Billing.Example.com',
				name: 'Billing Bot',
				toEmail: 'alice@lacadev.com',
				recipient: JSON.stringify([{ address: 'alice@lacadev.com', name: 'Alice' }]),
				cc: JSON.stringify([{ address: 'team@lacadev.com', name: 'Team' }]),
				subject: 'Monthly Invoice #42',
				text: 'Please review the attached PDF',
				content: '<p>Please review the attached PDF</p>'
			};

			expect(evaluateRuleMatch({ from: 'billing.example', subject: 'invoice', hasAttachment: true, accountId: 10 }, sample, true)).toBe(true);
			expect(evaluateRuleMatch({ from: 'billing.example', hasAttachment: true }, sample, false)).toBe(false);
			expect(evaluateRuleMatch({ to: 'team@lacadev.com', body: 'attached pdf' }, sample, false)).toBe(true);
			expect(evaluateRuleMatch({ accountId: 99 }, sample, true)).toBe(false);

			expect(isAutoSubmittedHeaders([{ key: 'Auto-Submitted', value: 'auto-generated' }])).toBe(true);
			expect(isAutoSubmittedHeaders([{ key: 'Auto-Submitted', value: 'no' }])).toBe(false);
			expect(isAutoSubmittedHeaders([{ key: 'List-Id', value: '<news.example.com>' }])).toBe(true);
			expect(isAutoSubmittedHeaders([{ key: 'Precedence', value: 'bulk' }])).toBe(true);
		});

		it('rejects foreign labelId in action_json and enforces rule order + stopProcessing + test endpoint', async () => {
			// User A creates 2 labels; User B creates 1 label
			const l1 = (await apiJson('/api/label/add', { method: 'POST', token: userA.token, body: { name: 'RuleL1', color: 'teal' } })).json.data;
			const l2 = (await apiJson('/api/label/add', { method: 'POST', token: userA.token, body: { name: 'RuleL2', color: 'purple' } })).json.data;
			const lForeign = (await apiJson('/api/label/add', { method: 'POST', token: userB.token, body: { name: 'ForeignLbl', color: 'red' } })).json.data;

			// Saving rule with another user's labelId MUST fail
			const badRule = await apiJson('/api/filterRule/add', {
				method: 'POST',
				token: userA.token,
				body: {
					name: 'Bad Label Ref',
					match: { from: 'news@example.test' },
					action: { labelIds: [lForeign.labelId] }
				}
			});
			expect(badRule.json.code).not.toBe(200);

			// Rule 1: matches 'vip-stop', applies l1 + markRead + stopProcessing
			const r1 = (await apiJson('/api/filterRule/add', {
				method: 'POST',
				token: userA.token,
				body: {
					name: 'VIP First',
					match: { subject: 'vip-stop' },
					action: { labelIds: [l1.labelId], markRead: true, stopProcessing: true }
				}
			})).json.data;
			expect(r1.ruleId).toBeGreaterThan(0);

			// Rule 2: matches 'vip-stop', would apply l2 + star
			const r2 = (await apiJson('/api/filterRule/add', {
				method: 'POST',
				token: userA.token,
				body: {
					name: 'VIP Second',
					match: { subject: 'vip-stop' },
					action: { labelIds: [l2.labelId], star: true }
				}
			})).json.data;
			expect(r2.ruleId).toBeGreaterThan(0);

			// Deliver incoming email matching both rules -> Rule 1 runs and stops before Rule 2!
			await deliverRawEmail({
				from: 'boss@client.test',
				to: userA.email,
				raw: buildRawEmail({
					from: 'boss@client.test',
					to: userA.email,
					subject: 'Urgent VIP-STOP order',
					text: 'Please process this order.'
				})
			});

			const savedEmail = await env.db.prepare(
				`SELECT email_id, unread FROM email WHERE user_id = ? AND subject = 'Urgent VIP-STOP order' ORDER BY email_id DESC LIMIT 1`
			).bind(userA.userId).first();
			expect(savedEmail).toBeTruthy();
			expect(savedEmail.unread).toBe(emailConst.unread.READ);

			const appliedLbls = await env.db.prepare(`SELECT label_id FROM email_label WHERE email_id = ?`).bind(savedEmail.email_id).all();
			const appliedIds = (appliedLbls.results || []).map(r => r.label_id);
			expect(appliedIds).toContain(l1.labelId);
			expect(appliedIds).not.toContain(l2.labelId);

			const starRow = await env.db.prepare(`SELECT * FROM star WHERE user_id = ? AND email_id = ?`)
				.bind(userA.userId, savedEmail.email_id).first();
			expect(starRow).toBeNull();

			// Test endpoint counts matching recent emails without mutating them
			const testRes = await apiJson('/api/filterRule/test', {
				method: 'POST',
				token: userA.token,
				body: { match: { subject: 'vip-stop' } }
			});
			expect(testRes.json.code).toBe(200);
			expect(testRes.json.data.matchedCount).toBeGreaterThanOrEqual(1);
		});

		it('enforces send permission, quota, and auto-submitted guards when forwarding via filter rule', async () => {
			// 1. Banned-send user creates a forward rule -> email arrives, NOT forwarded, email still saved
			const banRule = await apiJson('/api/filterRule/add', {
				method: 'POST',
				token: userBanSend.token,
				body: {
					name: 'Fwd Banned',
					match: { subject: 'fwd-ban-check' },
					action: { forwardTo: forwardTargetUser.email }
				}
			});
			expect(banRule.json.code).toBe(200);

			await deliverRawEmail({
				from: 'sender@ext.test',
				to: userBanSend.email,
				raw: buildRawEmail({
					from: 'sender@ext.test',
					to: userBanSend.email,
					subject: 'fwd-ban-check',
					text: 'Should stay in inbox, not forwarded.'
				})
			});

			const savedBan = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND subject = 'fwd-ban-check'`
			).bind(userBanSend.userId).first();
			expect(savedBan).toBeTruthy();

			const fwdBanCount = await env.db.prepare(
				`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject LIKE '%fwd-ban-check%'`
			).bind(forwardTargetUser.userId).first();
			expect(Number(fwdBanCount.cnt)).toBe(0);

			// 2. Quota-1 user creates a forward rule:
			//    - Auto-submitted mail -> NOT forwarded (0 quota spent)
			//    - 1st normal mail -> forwarded (quota reaches 1/1)
			//    - 2nd normal mail -> blocked by quota (not forwarded, still delivered!)
			const qRule = await apiJson('/api/filterRule/add', {
				method: 'POST',
				token: userQuota.token,
				body: {
					name: 'Fwd Quota',
					match: { subject: 'fwd-quota-check' },
					action: { forwardTo: forwardTargetUser.email }
				}
			});
			expect(qRule.json.code).toBe(200);

			// Auto-submitted email -> MUST NOT forward
			await deliverRawEmail({
				from: 'bot@ext.test',
				to: userQuota.email,
				raw: buildRawEmail({
					from: 'bot@ext.test',
					to: userQuota.email,
					subject: 'fwd-quota-check auto',
					text: 'Automated message',
					extraHeaders: ['Auto-Submitted: auto-generated']
				})
			});

			const afterAuto = await env.db.prepare(
				`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject LIKE '%fwd-quota-check%'`
			).bind(forwardTargetUser.userId).first();
			expect(Number(afterAuto.cnt)).toBe(0);

			// 1st normal email -> forwarded!
			await deliverRawEmail({
				from: 'human1@ext.test',
				to: userQuota.email,
				raw: buildRawEmail({
					from: 'human1@ext.test',
					to: userQuota.email,
					subject: 'fwd-quota-check first',
					text: 'First human email'
				})
			});

			const afterFirst = await env.db.prepare(
				`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject LIKE '%fwd-quota-check%'`
			).bind(forwardTargetUser.userId).first();
			expect(Number(afterFirst.cnt)).toBe(1);

			// 2nd normal email -> quota exhausted, NOT forwarded, but still delivered to userQuota
			await deliverRawEmail({
				from: 'human2@ext.test',
				to: userQuota.email,
				raw: buildRawEmail({
					from: 'human2@ext.test',
					to: userQuota.email,
					subject: 'fwd-quota-check second',
					text: 'Second human email'
				})
			});

			const afterSecond = await env.db.prepare(
				`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject LIKE '%fwd-quota-check%'`
			).bind(forwardTargetUser.userId).first();
			expect(Number(afterSecond.cnt)).toBe(1);

			const deliveredSecond = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND subject = 'fwd-quota-check second'`
			).bind(userQuota.userId).first();
			expect(deliveredSecond).toBeTruthy();
		});
	});
});
