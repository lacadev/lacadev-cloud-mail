import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import emailService from '../src/service/email-service';
import attService from '../src/service/att-service';
import r2Service from '../src/service/r2-service';
import fileUtils from '../src/utils/file-utils';
import filterRuleService from '../src/service/filter-rule-service';
import { emailConst } from '../src/const/entity-const';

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
		`INSERT INTO user (email, type, password, salt, status, is_del, thread_mode, undo_send_seconds, auto_add_contacts, keyboard_shortcuts)
		 VALUES (?, ?, 'hash', 'salt', 0, 0, 1, 10, 1, 1)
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

async function insertReceivedEmail({ userId, accountId, toEmail, fromEmail = 'sender@external.test', subject = 'Hello', content = '<p>Body</p>', folder = 'inbox' }) {
	const row = await env.db.prepare(
		`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, recipient, type, status, folder, is_del, unread)
		 VALUES (?, 'Sender', ?, ?, ?, 'Body', ?, ?, ?, ?, ?, 0, ?)
		 RETURNING email_id`
	).bind(
		fromEmail,
		accountId,
		userId,
		subject,
		content,
		JSON.stringify([{ address: toEmail, name: '' }]),
		emailConst.type.RECEIVE,
		emailConst.status.RECEIVE,
		folder,
		emailConst.unread.UNREAD
	).first();
	await env.db.prepare('UPDATE email SET thread_id = email_id WHERE email_id = ?').bind(row.email_id).run();
	return row.email_id;
}

describe('Phase 11 Features (Undo Send, Server Drafts, Contacts, Reply Templates, Archive, Snooze, RFC 5987)', () => {
	let testDomain;
	let userA;
	let userB;

	beforeAll(async () => {
		const res = await fetchWorker('/api/init', {
			method: 'POST',
			headers: { 'x-init-secret': env.jwt_secret }
		});
		expect(res.status).toBe(200);

		testDomain = Array.isArray(env.domain) ? env.domain[0] : 'example.com';

		// Enable sending for role_id=1 (internal send works without Resend token)
		await env.db.prepare(`UPDATE role SET send_type = 'internal' WHERE role_id = 1`).run();
		await env.db.prepare(`UPDATE setting SET send = 0`).run();

		userA = await createAuthedUser({ email: `p11a-${Date.now()}@${testDomain}`, roleId: 1 });
		userB = await createAuthedUser({ email: `p11b-${Date.now()}@${testDomain}`, roleId: 1 });
	});

	it('RFC 5987 Content-Disposition builds pure-ASCII headers for Vietnamese filenames and protects R2/KV puts', async () => {
		const vnFilename = 'Báo cáo tháng 12 (bản cuối).pdf';
		const header = fileUtils.buildContentDisposition('attachment', vnFilename);
		expect(/^[\x20-\x7E]+$/.test(header)).toBe(true);
		expect(header).toContain('attachment; filename="');
		expect(header).toContain("filename*=UTF-8''");
		expect(header).toContain(encodeURIComponent('Báo'));

		// Legacy raw non-ASCII header gets sanitized automatically
		const legacySanitized = fileUtils.sanitizeContentDisposition(`attachment;filename=${vnFilename}`);
		expect(/^[\x20-\x7E]+$/.test(legacySanitized)).toBe(true);
		expect(legacySanitized).toContain("filename*=UTF-8''");

		// r2Service.putObj normalizes even if caller passes non-ASCII contentDisposition
		const key = `attachments/test-rfc5987-${Date.now()}.txt`;
		await r2Service.putObj({ env }, key, new TextEncoder().encode('hello'), {
			contentType: 'text/plain',
			contentDisposition: `attachment;filename=${vnFilename}`
		});
		const obj = await r2Service.getObj({ env }, key);
		const disp = obj instanceof Response ? obj.headers.get('Content-Disposition') : obj?.httpMetadata?.contentDisposition;
		expect(disp).toBeTruthy();
		expect(/^[\x20-\x7E]+$/.test(disp)).toBe(true);
		await r2Service.delete({ env }, key);
	});

	it('Undo Send: cancel before deadline prevents delivery; uncancelled delivers exactly once even with concurrent cron claim', async () => {
		// 1. Send with undoSend=true (schedule 25s ahead so we can cancel cleanly)
		const req = new Request('http://127.0.0.1/api/email/send', {
			method: 'POST',
			headers: {
				Authorization: userA.token,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				accountId: userA.accountId,
				receiveEmail: [userB.email],
				subject: 'Undo Cancelled Test',
				text: 'Should not arrive',
				html: '<p>Should not arrive</p>',
				undoSend: true,
				undoSeconds: 3
			})
		});
		// Do NOT waitOnExecutionContext here because waitUntil sleeps for undoSeconds;
		// instead inspect response & cancel right away.
		const ctx1 = createExecutionContext();
		const sendRes = await worker.fetch(req, env, ctx1);
		const sendJson = await sendRes.json();
		expect(sendJson.code).toBe(200);
		expect(Array.isArray(sendJson.data)).toBe(true);
		expect(sendJson.data[0].isUndoSend).toBe(1);
		expect(sendJson.data[0].undoSeconds).toBe(3);
		const undoEmailId = sendJson.data[0].emailId;

		// Must NOT appear in /api/email/scheduled
		const schedList = await apiJson(`/api/email/scheduled?accountId=${userA.accountId}&emailId=0&size=20`, { token: userA.token });
		expect(schedList.json.code).toBe(200);
		expect((schedList.json.data.list || []).some(e => e.emailId === undoEmailId)).toBe(false);

		// Cancel before deadline
		const cancelRes = await apiJson('/api/email/cancel-scheduled', {
			method: 'POST',
			token: userA.token,
			body: { emailId: undoEmailId }
		});
		expect(cancelRes.json.code).toBe(200);

		// Even if cron runs after cancellation, recipient receives nothing
		await emailService.processScheduledEmails({ env });
		const cancelledArrived = await env.db.prepare(
			`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject = 'Undo Cancelled Test'`
		).bind(userB.userId).first();
		expect(cancelledArrived.cnt).toBe(0);

		// 2. Uncancelled Undo Send: simulate due undo-send row and fire two concurrent claims
		const dueRow = await env.db.prepare(
			`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, recipient, type, status, folder, is_del, send_at, is_undo_send)
			 VALUES (?, 'UserA', ?, ?, 'Undo Delivered Once', 'Hello once', '<p>Hello once</p>', ?, ?, ?, 'sent', 0, ?, 1)
			 RETURNING email_id`
		).bind(
			userA.email,
			userA.accountId,
			userA.userId,
			JSON.stringify([{ address: userB.email, name: '' }]),
			emailConst.type.SEND,
			emailConst.status.SCHEDULED,
			new Date(Date.now() - 1000).toISOString().replace('T', ' ').slice(0, 19)
		).first();

		// Fire claimAndDispatchScheduledEmail and processScheduledEmails concurrently
		await Promise.all([
			emailService.claimAndDispatchScheduledEmail({ env }, dueRow.email_id),
			emailService.processScheduledEmails({ env })
		]);

		const deliveredRows = await env.db.prepare(
			`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject = 'Undo Delivered Once' AND type = ?`
		).bind(userB.userId, emailConst.type.RECEIVE).first();
		expect(deliveredRows.cnt).toBe(1);
	});

	it('Server Drafts: save with attachment, detail/list, conflict flag, user isolation, orphan cleanup ignores draft-att/, delete cleans up', async () => {
		const b64 = btoa('Draft attachment payload');
		const save1 = await apiJson('/api/draft/save', {
			method: 'POST',
			token: userA.token,
			body: {
				accountId: userA.accountId,
				receiveEmail: [userB.email],
				subject: 'Server Draft 1',
				content: '<p>Draft body</p>',
				attachments: [
					{
						filename: 'Tài liệu nháp.txt',
						type: 'text/plain',
						content: b64
					}
				]
			}
		});
		expect(save1.json.code).toBe(200);
		const draftId = save1.json.data.draftId;
		const firstUpdateTime = save1.json.data.updateTime;
		expect(draftId).toBeGreaterThan(0);
		expect(save1.json.data.attachments.length).toBe(1);
		const attKey = save1.json.data.attachments[0].key;
		expect(attKey.startsWith(`draft-att/${userA.userId}/`)).toBe(true);

		// List & detail
		const listRes = await apiJson('/api/draft/list', { token: userA.token });
		expect(listRes.json.code).toBe(200);
		expect(listRes.json.data.list.some(d => d.draftId === draftId)).toBe(true);

		const detailRes = await apiJson(`/api/draft/detail?draftId=${draftId}`, { token: userA.token });
		expect(detailRes.json.code).toBe(200);
		expect(detailRes.json.data.subject).toBe('Server Draft 1');
		expect(detailRes.json.data.attachments.length).toBe(1);
		expect(atob(detailRes.json.data.attachments[0].content)).toBe('Draft attachment payload');

		// User B cannot read or delete User A's draft
		const detailB = await apiJson(`/api/draft/detail?draftId=${draftId}`, { token: userB.token });
		expect(detailB.json.code).toBe(404);
		await apiJson(`/api/draft/delete?draftIds=${draftId}`, { method: 'DELETE', token: userB.token });
		const stillThere = await apiJson(`/api/draft/detail?draftId=${draftId}`, { token: userA.token });
		expect(stillThere.json.code).toBe(200);

		// Conflict detection when expectedUpdateTime is stale
		const conflictSave = await apiJson('/api/draft/save', {
			method: 'POST',
			token: userA.token,
			body: {
				draftId,
				accountId: userA.accountId,
				receiveEmail: [userB.email],
				subject: 'Server Draft Updated',
				content: '<p>Updated</p>',
				expectedUpdateTime: '2000-01-01 00:00:00',
				attachments: save1.json.data.attachments
			}
		});
		expect(conflictSave.json.code).toBe(200);
		expect(conflictSave.json.data.conflict).toBe(true);
		expect(firstUpdateTime).toBeTruthy();

		// Orphan cleanup (which scans attachments/) must NEVER delete draft-att/
		await attService.cleanOrphanAttachments({ env }, { dryRun: false });
		const draftObjAfterCleanup = await r2Service.getObj({ env }, attKey);
		expect(draftObjAfterCleanup).toBeTruthy();

		// Deleting draft removes its R2/KV draft-att/ object
		const delA = await apiJson(`/api/draft/delete?draftIds=${draftId}`, { method: 'DELETE', token: userA.token });
		expect(delA.json.code).toBe(200);
		const draftObjAfterDel = await r2Service.getObj({ env }, attKey);
		expect(draftObjAfterDel).toBeNull();
	});

	it('Contacts: unique per user, isolation, CSV import/export, vCard export, suggest', async () => {
		const add1 = await apiJson('/api/contact/add', {
			method: 'POST',
			token: userA.token,
			body: { email: 'Alice@Example.org', name: 'Alice Nguyen', note: 'VIP' }
		});
		expect(add1.json.code).toBe(200);
		const contactIdA = add1.json.data.contactId;

		// Duplicate email (case-insensitive) for same user rejected
		const dupA = await apiJson('/api/contact/add', {
			method: 'POST',
			token: userA.token,
			body: { email: 'alice@example.org', name: 'Alice Dup' }
		});
		expect(dupA.json.code).not.toBe(200);

		// Same email for User B is allowed (per-user unique)
		const addB = await apiJson('/api/contact/add', {
			method: 'POST',
			token: userB.token,
			body: { email: 'alice@example.org', name: 'User B Alice' }
		});
		expect(addB.json.code).toBe(200);

		// User B cannot modify or delete User A's contact
		const badEditB = await apiJson('/api/contact/set', {
			method: 'PUT',
			token: userB.token,
			body: { contactId: contactIdA, email: 'hacked@example.org', name: 'Hacked' }
		});
		expect(badEditB.json.code).toBe(404);

		// CSV import
		const csv = 'name,email,note\nBob Tran,bob@example.org,Colleague\nCarol Le,carol@example.org,"Design, Lead"';
		const imp = await apiJson('/api/contact/import-csv', {
			method: 'POST',
			token: userA.token,
			body: { csv }
		});
		expect(imp.json.code).toBe(200);
		expect(imp.json.data.imported).toBe(2);

		// Suggest
		const sug = await apiJson('/api/contact/suggest?q=bob', { token: userA.token });
		expect(sug.json.code).toBe(200);
		expect(sug.json.data.some(c => c.email === 'bob@example.org')).toBe(true);

		// Export CSV & vCard
		const csvRes = await fetchWorker('/api/contact/export-csv', {
			headers: { Authorization: userA.token }
		});
		expect(csvRes.status).toBe(200);
		const csvText = await csvRes.text();
		expect(csvText).toContain('bob@example.org');
		expect(csvText).toContain('Alice Nguyen');

		const vcfRes = await fetchWorker('/api/contact/export-vcf', {
			headers: { Authorization: userA.token }
		});
		expect(vcfRes.status).toBe(200);
		const vcfText = await vcfRes.text();
		expect(vcfText).toContain('BEGIN:VCARD');
		expect(vcfText).toContain('EMAIL;TYPE=INTERNET:alice@example.org');
		expect(vcfText).toContain('END:VCARD');
	});

	it('Reply Templates: HTML sanitization, 100 KB limit, reorder, and user isolation', async () => {
		const addRes = await apiJson('/api/replyTemplate/add', {
			method: 'POST',
			token: userA.token,
			body: {
				name: 'Quick Thanks',
				content: '<p>Thanks!</p><script>alert(1)</script><img src="x" onerror="alert(2)">'
			}
		});
		expect(addRes.json.code).toBe(200);
		const tplId = addRes.json.data.templateId;
		expect(addRes.json.data.content).toContain('Thanks!');
		expect(addRes.json.data.content).not.toContain('<script');
		expect(addRes.json.data.content).not.toContain('onerror');

		// Reject > 100 KB template
		const bigRes = await apiJson('/api/replyTemplate/add', {
			method: 'POST',
			token: userA.token,
			body: { name: 'Too Big', content: 'A'.repeat(105 * 1024) }
		});
		expect(bigRes.json.code).not.toBe(200);

		// User B cannot edit or delete User A's template
		const editB = await apiJson('/api/replyTemplate/set', {
			method: 'PUT',
			token: userB.token,
			body: { templateId: tplId, name: 'Hacked', content: '<p>x</p>' }
		});
		expect(editB.json.code).toBe(404);

		// Add second template & reorder
		const add2 = await apiJson('/api/replyTemplate/add', {
			method: 'POST',
			token: userA.token,
			body: { name: 'Follow up', content: '<p>Following up</p>' }
		});
		const tplId2 = add2.json.data.templateId;

		const reorderRes = await apiJson('/api/replyTemplate/reorder', {
			method: 'PUT',
			token: userA.token,
			body: { templateIds: [tplId2, tplId] }
		});
		expect(reorderRes.json.code).toBe(200);
		expect(reorderRes.json.data[0].templateId).toBe(tplId2);
	});

	it('Archive, Filter Rule Archive Action, Snooze + Cron Return & Reminders Group', async () => {
		// 1. Archive & Unarchive
		const archEmailId = await insertReceivedEmail({
			userId: userA.userId,
			accountId: userA.accountId,
			toEmail: userA.email,
			subject: 'Archive Target Email'
		});

		const archRes = await apiJson('/api/email/archive', {
			method: 'PUT',
			token: userA.token,
			body: { emailIds: [archEmailId] }
		});
		expect(archRes.json.code).toBe(200);

		const archList = await apiJson(`/api/email/archive?accountId=${userA.accountId}&emailId=0&size=20`, { token: userA.token });
		expect(archList.json.code).toBe(200);
		expect(archList.json.data.list.some(e => e.emailId === archEmailId)).toBe(true);

		const inboxAfterArch = await apiJson(`/api/email/list?accountId=${userA.accountId}&type=0&emailId=0&size=20`, { token: userA.token });
		expect(inboxAfterArch.json.data.list.some(e => e.emailId === archEmailId)).toBe(false);

		const unarchRes = await apiJson('/api/email/unarchive', {
			method: 'PUT',
			token: userA.token,
			body: { emailIds: [archEmailId] }
		});
		expect(unarchRes.json.code).toBe(200);

		// 2. Filter rule with archive: true skips inbox
		const ruleRes = await apiJson('/api/filterRule/add', {
			method: 'POST',
			token: userA.token,
			body: {
				name: 'Auto Archive Newsletters',
				enabled: 1,
				match: { from: 'newsletter@promo.test' },
				action: { archive: true }
			}
		});
		expect(ruleRes.json.code).toBe(200);

		const newsEmailId = await insertReceivedEmail({
			userId: userA.userId,
			accountId: userA.accountId,
			toEmail: userA.email,
			fromEmail: 'newsletter@promo.test',
			subject: 'Weekly Digest'
		});
		await filterRuleService.applyRulesToIncomingEmail({ env }, {
			userRow: { userId: userA.userId, email: userA.email },
			accountRow: { accountId: userA.accountId, email: userA.email },
			emailRow: {
				emailId: newsEmailId,
				userId: userA.userId,
				accountId: userA.accountId,
				sendEmail: 'newsletter@promo.test',
				recipient: JSON.stringify([{ address: userA.email }]),
				subject: 'Weekly Digest',
				text: 'News',
				content: '<p>News</p>',
				folder: 'inbox',
				unread: emailConst.unread.UNREAD
			}
		});
		const newsRow = await env.db.prepare('SELECT folder FROM email WHERE email_id = ?').bind(newsEmailId).first();
		expect(newsRow.folder).toBe('archive');

		// 3. Snooze + Cron Return + Reminders Group (without duplicate in main list)
		const snoozeEmailId = await insertReceivedEmail({
			userId: userA.userId,
			accountId: userA.accountId,
			toEmail: userA.email,
			subject: 'Snooze Me Please'
		});

		const futureTs = Date.now() + 60 * 60 * 1000;
		const snoozeRes = await apiJson('/api/email/snooze', {
			method: 'PUT',
			token: userA.token,
			body: { emailIds: [snoozeEmailId], snoozeUntil: futureTs }
		});
		expect(snoozeRes.json.code).toBe(200);

		// Hidden from inbox while snoozed, present in /api/email/snoozed
		const inboxWhileSnoozed = await apiJson(`/api/email/list?accountId=${userA.accountId}&type=0&emailId=0&size=20`, { token: userA.token });
		expect(inboxWhileSnoozed.json.data.list.some(e => e.emailId === snoozeEmailId)).toBe(false);

		const snoozedList = await apiJson(`/api/email/snoozed?accountId=${userA.accountId}&emailId=0&size=20`, { token: userA.token });
		expect(snoozedList.json.code).toBe(200);
		expect(snoozedList.json.data.list.some(e => e.emailId === snoozeEmailId)).toBe(true);

		// Make it due & run cron processor
		await env.db.prepare('UPDATE email SET snooze_until = ?, unread = ? WHERE email_id = ?')
			.bind(Date.now() - 5000, emailConst.unread.READ, snoozeEmailId).run();

		const cronRes = await emailService.processDueSnoozedEmails({ env });
		expect(cronRes.returned).toBeGreaterThanOrEqual(1);

		// Now page 1 of inbox shows it in `reminders` (unread) and NOT duplicated in `list`
		const inboxReturned = await apiJson(`/api/email/list?accountId=${userA.accountId}&type=0&emailId=0&size=20`, { token: userA.token });
		expect(inboxReturned.json.code).toBe(200);
		expect((inboxReturned.json.data.reminders || []).some(e => e.emailId === snoozeEmailId && e.unread === emailConst.unread.UNREAD)).toBe(true);
		expect((inboxReturned.json.data.list || []).some(e => e.emailId === snoozeEmailId)).toBe(false);

		// Reading the email removes it from `reminders`
		await apiJson('/api/email/read', {
			method: 'PUT',
			token: userA.token,
			body: { emailIds: [snoozeEmailId] }
		});
		const inboxAfterRead = await apiJson(`/api/email/list?accountId=${userA.accountId}&type=0&emailId=0&size=20`, { token: userA.token });
		expect((inboxAfterRead.json.data.reminders || []).some(e => e.emailId === snoozeEmailId)).toBe(false);
		expect((inboxAfterRead.json.data.list || []).some(e => e.emailId === snoozeEmailId)).toBe(true);
	});

	it('Round 2 regressions: R3 pagination+reminders, R4/N7 draft quota integrity, R5/R6 atomic cancel & stuck SAVING recovery, N3/N5 spam & snooze isolation', async () => {
		const uR = await createAuthedUser({ email: `p11r2-${Date.now()}@${testDomain}`, roleId: 1 });

		// R3: 14 inbox emails, page size 5; make newest (#14) and an older one (#3) reminders
		const createdIds = [];
		for (let i = 1; i <= 14; i++) {
			const eid = await insertReceivedEmail({
				userId: uR.userId,
				accountId: uR.accountId,
				toEmail: uR.email,
				subject: `Page Email #${i}`
			});
			createdIds.push(eid);
		}
		const oldRemId = createdIds[2];
		const newestRemId = createdIds[13];
		const returnedNow = Date.now();
		await env.db.prepare('UPDATE email SET snooze_returned_at = ? WHERE email_id IN (?, ?)')
			.bind(returnedNow, oldRemId, newestRemId).run();

		// Page 1 must return BOTH reminders AND a FULL 5 non-reminder items (not 4!)
		const p1 = await apiJson(`/api/email/list?accountId=${uR.accountId}&type=0&emailId=0&size=5`, { token: uR.token });
		expect(p1.json.code).toBe(200);
		expect(p1.json.data.reminders.length).toBe(2);
		expect(p1.json.data.list.length).toBe(5);

		// Paginate through all remaining pages -> total non-reminder items = 12, ZERO duplicates of reminders
		const allListIds = p1.json.data.list.map(e => e.emailId);
		let cursor = p1.json.data.list[p1.json.data.list.length - 1].emailId;
		while (true) {
			const page = await apiJson(`/api/email/list?accountId=${uR.accountId}&type=0&emailId=${cursor}&size=5`, { token: uR.token });
			const rows = page.json.data.list || [];
			if (rows.length === 0) break;
			allListIds.push(...rows.map(e => e.emailId));
			if (rows.length < 5) break;
			cursor = rows[rows.length - 1].emailId;
		}
		expect(allListIds.length).toBe(12);
		expect(allListIds.includes(oldRemId)).toBe(false);
		expect(allListIds.includes(newestRemId)).toBe(false);

		// R4: Re-saving draft with tampered client size: 0 must NOT reduce storage_used
		const payloadBytes = 'X'.repeat(5000);
		const d1 = await apiJson('/api/draft/save', {
			method: 'POST',
			token: uR.token,
			body: {
				accountId: uR.accountId,
				receiveEmail: [userB.email],
				subject: 'Quota Tamper Test',
				content: '<p>Body</p>',
				attachments: [{ filename: 'big.txt', type: 'text/plain', content: btoa(payloadBytes) }]
			}
		});
		expect(d1.json.code).toBe(200);
		const savedKey = d1.json.data.attachments[0].key;
		const storageBefore = (await env.db.prepare('SELECT storage_used FROM user WHERE user_id = ?').bind(uR.userId).first()).storage_used;
		expect(storageBefore).toBeGreaterThanOrEqual(5000);

		const d2 = await apiJson('/api/draft/save', {
			method: 'POST',
			token: uR.token,
			body: {
				draftId: d1.json.data.draftId,
				accountId: uR.accountId,
				receiveEmail: [userB.email],
				subject: 'Quota Tamper Test',
				content: '<p>Body</p>',
				attachments: [{ key: savedKey, filename: 'big.txt', type: 'text/plain', size: 0 }]
			}
		});
		expect(d2.json.code).toBe(200);
		expect(d2.json.data.attachments[0].size).toBe(5000);
		const storageAfter = (await env.db.prepare('SELECT storage_used FROM user WHERE user_id = ?').bind(uR.userId).first()).storage_used;
		expect(storageAfter).toBe(storageBefore);

		// R5: Atomic cancel vs claimAndDispatchScheduledEmail -> strictly mutually exclusive
		const raceRow = await env.db.prepare(
			`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, recipient, type, status, folder, is_del, send_at, is_undo_send)
			 VALUES (?, 'UserR', ?, ?, 'Atomic Cancel Race', 'Hello', '<p>Hello</p>', ?, ?, ?, 'sent', 0, ?, 1)
			 RETURNING email_id`
		).bind(
			uR.email,
			uR.accountId,
			uR.userId,
			JSON.stringify([{ address: userB.email, name: '' }]),
			emailConst.type.SEND,
			emailConst.status.SCHEDULED,
			new Date(Date.now() - 1000).toISOString().replace('T', ' ').slice(0, 19)
		).first();

		const [claimRes, cancelRes] = await Promise.all([
			emailService.claimAndDispatchScheduledEmail({ env }, raceRow.email_id),
			emailService.cancelScheduled({ env }, { emailId: raceRow.email_id }, uR.userId)
		]);
		expect(Number(claimRes.claimed) + Number(cancelRes.cancelled)).toBe(1);

		// R6: Stuck undo-send row in SAVING > 3 min is recovered & delivered by processScheduledEmails
		const stuckRow = await env.db.prepare(
			`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, recipient, type, status, folder, is_del, send_at, is_undo_send)
			 VALUES (?, 'UserR', ?, ?, 'Stuck Saving Recovery', 'Recovered', '<p>Recovered</p>', ?, ?, ?, 'sent', 0, ?, 1)
			 RETURNING email_id`
		).bind(
			uR.email,
			uR.accountId,
			uR.userId,
			JSON.stringify([{ address: userB.email, name: '' }]),
			emailConst.type.SEND,
			emailConst.status.SAVING,
			new Date(Date.now() - 5 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19)
		).first();
		await emailService.processScheduledEmails({ env });
		const recoveredDelivered = await env.db.prepare(
			`SELECT COUNT(*) AS cnt FROM email WHERE user_id = ? AND subject = 'Stuck Saving Recovery' AND type = ?`
		).bind(userB.userId, emailConst.type.RECEIVE).first();
		expect(recoveredDelivered.cnt).toBe(1);
		expect(stuckRow.email_id).toBeGreaterThan(0);

		// N5: Snoozing a thread only snoozes received inbox emails (never Spam or Sent in same thread)
		const inboxMsgId = await insertReceivedEmail({
			userId: uR.userId,
			accountId: uR.accountId,
			toEmail: uR.email,
			subject: 'Thread Snooze Isolation'
		});
		const spamMsgId = await insertReceivedEmail({
			userId: uR.userId,
			accountId: uR.accountId,
			toEmail: uR.email,
			subject: 'Thread Snooze Isolation',
			folder: 'spam'
		});
		await env.db.prepare('UPDATE email SET thread_id = ? WHERE email_id = ?').bind(inboxMsgId, spamMsgId).run();

		await apiJson('/api/email/snooze', {
			method: 'PUT',
			token: uR.token,
			body: { emailIds: [inboxMsgId], snoozeUntil: Date.now() + 3600_000, expandThread: true }
		});
		const spamCheck = await env.db.prepare('SELECT snooze_until, folder FROM email WHERE email_id = ?').bind(spamMsgId).first();
		expect(spamCheck.snooze_until).toBeNull();
		expect(spamCheck.folder).toBe('spam');
	});
});
