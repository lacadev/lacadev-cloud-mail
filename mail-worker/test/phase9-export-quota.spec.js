import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import PostalMime from 'postal-mime';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import storageService from '../src/service/storage-service';
import { attConst } from '../src/const/entity-const';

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

function buildRawEmail({ from, to, subject, text }) {
	return [
		`From: ${from}`,
		`To: ${to}`,
		`Subject: ${subject}`,
		`Message-ID: <${crypto.randomUUID()}@ext.test>`,
		`MIME-Version: 1.0`,
		`Content-Type: text/plain; charset=utf-8`,
		'',
		text
	].join('\r\n');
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

describe('Phase 9 Export (.eml / mbox) and Storage Quota', () => {
	let userA;
	let userB;
	let userLimited;
	let userUnlimited;
	let testDomain;

	beforeAll(async () => {
		// Verify v3_8DB idempotency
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

		const roleUnlimited = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count, storage_limit)
			 VALUES ('Phase9Unlimited', 'Unlimited storage', 0, 'count', 100, 10, 0)
			 RETURNING role_id`
		).first();

		const role1MB = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count, storage_limit)
			 VALUES ('Phase9OneMB', '1 MB limit', 0, 'count', 100, 10, 1)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query', 'account:add')`
		).all();
		for (const rId of [roleUnlimited.role_id, role1MB.role_id]) {
			for (const p of perms.results || []) {
				await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
					.bind(rId, p.perm_id).run();
			}
		}

		userA = await createAuthedUser({ email: `p9alice@${testDomain}`, roleId: roleUnlimited.role_id });
		userB = await createAuthedUser({ email: `p9bob@${testDomain}`, roleId: roleUnlimited.role_id });
		userLimited = await createAuthedUser({ email: `p9limited@${testDomain}`, roleId: role1MB.role_id });
		userUnlimited = await createAuthedUser({ email: `p9unlim@${testDomain}`, roleId: roleUnlimited.role_id });
	});

	describe('9.1 Export .eml and mboxrd with Vietnamese text, attachments, inline images, and ownership checks', () => {
		it('builds RFC-compliant .eml readable by PostalMime, omits Bcc on received mail, formats mboxrd, and blocks cross-user access', async () => {
			// Store a PDF attachment and an inline PNG image in KV
			const pdfBytes = new TextEncoder().encode('%PDF-1.4\nSample Vietnamese Report\n%%EOF');
			const pngBytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

			const pdfKey = 'attachments/p9-report.pdf';
			const imgKey = 'attachments/p9-logo.png';
			await env.kv.put(pdfKey, pdfBytes, { metadata: { contentType: 'application/pdf' } });
			await env.kv.put(imgKey, pngBytes, { metadata: { contentType: 'image/png' } });

			const viSubject = 'Báo cáo tài chính quý 4 — LacaDev';
			const viSenderName = 'Nguyễn Văn An';
			const textBody = 'Xin chào,\nFrom phòng kế toán gửi anh báo cáo.\nTrân trọng.';
			const htmlBody = `<p>Xin chào,</p><img src="{{domain}}${imgKey}" alt="logo"><p>Trân trọng.</p>`;

			const emailRow = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, recipient, cc, bcc, to_email, to_name, message_id, type, status, folder, is_del, unread)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'inbox', 0, 0)
				 RETURNING email_id`
			).bind(
				'an@partner.test',
				viSenderName,
				userA.accountId,
				userA.userId,
				viSubject,
				textBody,
				htmlBody,
				JSON.stringify([{ address: userA.email, name: 'Alice' }]),
				JSON.stringify([{ address: 'cc-team@partner.test', name: 'Nhóm Kế Toán' }]),
				JSON.stringify([{ address: 'secret-bcc@hidden.test', name: 'Secret' }]),
				userA.email,
				'Alice',
				'<p9-msg-1@partner.test>'
			).first();

			await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, type)
				 VALUES (?, ?, ?, ?, 'bao-cao.pdf', 'application/pdf', ?, ?)`
			).bind(userA.userId, emailRow.email_id, userA.accountId, pdfKey, pdfBytes.byteLength, attConst.type.ATT).run();

			await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, content_id, type)
				 VALUES (?, ?, ?, ?, 'logo.png', 'image/png', ?, '<logo1@partner.test>', ?)`
			).bind(userA.userId, emailRow.email_id, userA.accountId, imgKey, pngBytes.byteLength, attConst.type.EMBED).run();

			// 1. Owner downloads .eml
			const emlRes = await fetchWorker(`/api/email/export/eml?emailId=${emailRow.email_id}`, {
				headers: { Authorization: userA.token }
			});
			expect(emlRes.status).toBe(200);
			expect(emlRes.headers.get('content-type')).toContain('message/rfc822');

			const emlText = await emlRes.text();
			// Bcc must NEVER appear in exported received email
			expect(emlText).not.toContain('secret-bcc@hidden.test');

			// Round-trip parse via PostalMime!
			const parsed = await PostalMime.parse(emlText);
			expect(parsed.subject).toBe(viSubject);
			expect(parsed.from?.address).toBe('an@partner.test');
			expect(parsed.from?.name).toBe(viSenderName);
			expect(parsed.text).toContain('Xin chào');
			expect(parsed.html).toContain('cid:logo1@partner.test');
			expect(parsed.attachments.length).toBe(2);
			expect(parsed.attachments.some(a => a.filename === 'bao-cao.pdf')).toBe(true);
			expect(parsed.attachments.some(a => a.contentId === '<logo1@partner.test>')).toBe(true);

			// 2. Cross-user ownership check: User B cannot export User A's email
			const crossRes = await fetchWorker(`/api/email/export/eml?emailId=${emailRow.email_id}`, {
				headers: { Authorization: userB.token }
			});
			const crossJson = await crossRes.json();
			expect(crossJson.code).not.toBe(200);

			// 3. mboxrd export & count
			const countRes = await apiJson('/api/email/export/count?folder=inbox', { token: userA.token });
			expect(countRes.json.code).toBe(200);
			expect(countRes.json.data.total).toBeGreaterThanOrEqual(1);
			expect(countRes.json.data.totalPages).toBe(1);

			const mboxRes = await fetchWorker('/api/email/export/mbox?folder=inbox&afterId=0&part=1', {
				headers: { Authorization: userA.token }
			});
			expect(mboxRes.status).toBe(200);
			expect(mboxRes.headers.get('content-type')).toContain('application/mbox');
			expect(mboxRes.headers.get('x-export-next-after')).toBe('');
			const mboxText = await mboxRes.text();
			expect(mboxText.startsWith('From an@partner.test ')).toBe(true);
		});

		it('splits mbox export across multiple files by 25 MB attachment byte cap using cursor pagination without duplicates or missing emails (R2)', async () => {
			const roleRow = await env.db.prepare(`SELECT role_id FROM role WHERE name = 'Phase9Unlimited'`).first();
			const userBig = await createAuthedUser({ email: `p9big@${testDomain}`, roleId: roleRow.role_id });

			const attKey = 'attachments/p9-r2-big-stub.bin';
			const stubBytes = new TextEncoder().encode('STUB-ATTACHMENT-CONTENT');
			await env.kv.put(attKey, stubBytes, { metadata: { contentType: 'application/octet-stream' } });

			const fifteenMb = 15 * 1024 * 1024;
			const expectedSubjects = ['R2 Big Mail Alpha', 'R2 Big Mail Beta', 'R2 Big Mail Gamma'];

			for (let i = 0; i < expectedSubjects.length; i++) {
				const row = await env.db.prepare(
					`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, recipient, to_email, to_name, message_id, type, status, folder, is_del, unread)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'inbox', 0, 0)
					 RETURNING email_id`
				).bind(
					`big${i}@partner.test`,
					`Sender ${i}`,
					userBig.accountId,
					userBig.userId,
					expectedSubjects[i],
					`Body for ${expectedSubjects[i]}`,
					`<p>Body for ${expectedSubjects[i]}</p>`,
					JSON.stringify([{ address: userBig.email, name: 'Big' }]),
					userBig.email,
					'Big',
					`<p9-r2-big-${i}@partner.test>`
				).first();

				await env.db.prepare(
					`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, type)
					 VALUES (?, ?, ?, ?, ?, 'application/octet-stream', ?, ?)`
				).bind(userBig.userId, row.email_id, userBig.accountId, attKey, `big-${i}.bin`, fifteenMb, attConst.type.ATT).run();
			}

			// Count endpoint reports total=3 and minFiles >= 2
			const countRes = await apiJson('/api/email/export/count?folder=inbox', { token: userBig.token });
			expect(countRes.json.code).toBe(200);
			expect(countRes.json.data.total).toBe(3);
			expect(countRes.json.data.minFiles).toBeGreaterThanOrEqual(2);

			// Follow X-Export-Next-After cursor until empty
			const files = [];
			let afterId = 0;
			let part = 1;
			while (part <= 10) {
				const res = await fetchWorker(`/api/email/export/mbox?folder=inbox&afterId=${afterId}&part=${part}`, {
					headers: { Authorization: userBig.token }
				});
				expect(res.status).toBe(200);
				const text = await res.text();
				const nextAfter = res.headers.get('x-export-next-after') || '';
				const disp = res.headers.get('content-disposition') || '';
				const countHeader = Number(res.headers.get('x-export-count') || 0);
				files.push({ part, text, nextAfter, disp, countHeader });
				if (!nextAfter) break;
				afterId = Number(nextAfter);
				part += 1;
			}

			// 3 emails * 15 MB with 25 MB cap -> 3 separate files (1 email each)
			expect(files.length).toBeGreaterThanOrEqual(2);
			expect(files.length).toBe(3);
			expect(files[0].disp).toContain('inbox-part1.mbox');
			expect(files[1].disp).toContain('inbox-part2.mbox');
			expect(files[2].disp).toContain('inbox-part3.mbox');
			expect(files[files.length - 1].nextAfter).toBe('');

			// Verify all 3 emails exported across files with 0 duplicates and 0 missing
			const foundSubjects = [];
			for (const f of files) {
				expect(f.countHeader).toBe(1);
				for (const subj of expectedSubjects) {
					if (f.text.includes(`Subject: ${subj}`)) {
						foundSubjects.push(subj);
					}
				}
			}
			expect(foundSubjects.length).toBe(3);
			expect(new Set(foundSubjects)).toEqual(new Set(expectedSubjects));
		});
	});

	describe('9.2 Storage quota enforcement, permanent delete reduction, recalc, and unlimited role', () => {
		it('rejects incoming mail and blocks sending when over quota, reduces storage_used on permanent delete, and allows unlimited (0)', async () => {
			// Insert an existing email in Trash for userLimited (~2000 bytes) and set storage_used right near 1 MB
			const bodyChunk = 'A'.repeat(2000);
			const trashMail = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, del_time, unread)
				 VALUES ('old@ext.test', 'Old', ?, ?, 'Old Large Mail', ?, ?, 0, 0, 'inbox', 1, datetime('now'), 1)
				 RETURNING email_id`
			).bind(userLimited.accountId, userLimited.userId, bodyChunk, `<p>${bodyChunk}</p>`).first();

			// Put userLimited at 1 MB - 100 bytes (over quota for any > 100 byte email)
			await env.db.prepare(`UPDATE user SET storage_used = ? WHERE user_id = ?`)
				.bind(1024 * 1024 - 100, userLimited.userId).run();

			// 1. Incoming external email exceeding remaining 100 bytes -> rejected via setReject!
			const { rejected } = await deliverRawEmail({
				from: 'sender@ext.test',
				to: userLimited.email,
				raw: buildRawEmail({
					from: 'sender@ext.test',
					to: userLimited.email,
					subject: 'Quota Reject Check',
					text: 'X'.repeat(500)
				})
			});
			expect(rejected).toBeTruthy();
			expect(rejected).toContain('quota');

			const rejectedSaved = await env.db.prepare(
				`SELECT email_id FROM email WHERE user_id = ? AND subject = 'Quota Reject Check'`
			).bind(userLimited.userId).first();
			expect(rejectedSaved).toBeNull();

			// 2. Sending while over quota -> blocked with 403!
			const sendBlocked = await apiJson('/api/email/send', {
				method: 'POST',
				token: userLimited.token,
				body: {
					accountId: userLimited.accountId,
					name: 'Limited',
					sendEmail: userLimited.email,
					receiveEmail: [userUnlimited.email],
					subject: 'Blocked by quota',
					content: '<p>' + 'Y'.repeat(500) + '</p>',
					text: 'Y'.repeat(500),
					attachments: []
				}
			});
			expect(sendBlocked.json.code).toBe(403);

			// 3. Permanent delete STILL works while over quota and decreases storage_used!
			const beforeDel = await env.db.prepare(`SELECT storage_used FROM user WHERE user_id = ?`)
				.bind(userLimited.userId).first();

			const delRes = await apiJson(`/api/email/permanent?emailIds=${trashMail.email_id}`, {
				method: 'DELETE',
				token: userLimited.token
			});
			expect(delRes.json.code).toBe(200);

			const afterDel = await env.db.prepare(`SELECT storage_used FROM user WHERE user_id = ?`)
				.bind(userLimited.userId).first();
			expect(Number(afterDel.storage_used)).toBeLessThan(Number(beforeDel.storage_used));

			// 4. Recalculate fixes drift down to exact 0 (since userLimited has no remaining emails)
			await storageService.recalculateAllUsersStorage({ env });
			const afterRecalc = await env.db.prepare(`SELECT storage_used FROM user WHERE user_id = ?`)
				.bind(userLimited.userId).first();
			expect(Number(afterRecalc.storage_used)).toBe(0);

			// 5. Unlimited role (storage_limit = 0): even with huge storage_used, receive & send succeed!
			await env.db.prepare(`UPDATE user SET storage_used = ? WHERE user_id = ?`)
				.bind(500 * 1024 * 1024, userUnlimited.userId).run();

			const { rejected: unlimRejected } = await deliverRawEmail({
				from: 'sender@ext.test',
				to: userUnlimited.email,
				raw: buildRawEmail({
					from: 'sender@ext.test',
					to: userUnlimited.email,
					subject: 'Unlimited OK',
					text: 'Unlimited storage test body'
				})
			});
			expect(unlimRejected).toBeNull();

			const sendUnlim = await apiJson('/api/email/send', {
				method: 'POST',
				token: userUnlimited.token,
				body: {
					accountId: userUnlimited.accountId,
					name: 'Unlim',
					sendEmail: userUnlimited.email,
					receiveEmail: [userA.email],
					subject: 'Unlimited Send OK',
					content: '<p>Hello unlimited</p>',
					text: 'Hello unlimited',
					attachments: []
				}
			});
			expect(sendUnlim.json.code).toBe(200);
		});

		it('backfills storage_used for pre-existing emails during POST /api/init (R1)', async () => {
			const roleRow = await env.db.prepare(`SELECT role_id FROM role WHERE name = 'Phase9Unlimited'`).first();
			const legacyUser = await createAuthedUser({ email: `p9legacy@${testDomain}`, roleId: roleRow.role_id });

			const legacyText = 'Legacy email body bytes';
			const legacyHtml = '<p>Legacy email body bytes</p>';
			const attSize = 4096;

			const legacyEmail = await env.db.prepare(
				`INSERT INTO email (send_email, name, account_id, user_id, subject, text, content, type, status, folder, is_del, unread)
				 VALUES ('old@ext.test', 'Old', ?, ?, 'Pre-v3.8 Mail', ?, ?, 0, 0, 'inbox', 0, 1)
				 RETURNING email_id`
			).bind(legacyUser.accountId, legacyUser.userId, legacyText, legacyHtml).first();

			await env.db.prepare(
				`INSERT INTO attachments (user_id, email_id, account_id, key, filename, mime_type, size, type)
				 VALUES (?, ?, ?, 'attachments/legacy.bin', 'legacy.bin', 'application/octet-stream', ?, ?)`
			).bind(legacyUser.userId, legacyEmail.email_id, legacyUser.accountId, attSize, attConst.type.ATT).run();

			// Simulate pre-migration state where storage_used is still 0
			await env.db.prepare(`UPDATE user SET storage_used = 0 WHERE user_id = ?`).bind(legacyUser.userId).run();

			const initRes = await fetchWorker('/api/init', {
				method: 'POST',
				headers: { 'x-init-secret': env.jwt_secret }
			});
			expect(initRes.status).toBe(200);

			const updatedUser = await env.db.prepare(`SELECT storage_used FROM user WHERE user_id = ?`)
				.bind(legacyUser.userId).first();
			const expectedBytes =
				new TextEncoder().encode(legacyText).byteLength +
				new TextEncoder().encode(legacyHtml).byteLength +
				attSize;
			expect(Number(updatedUser.storage_used)).toBe(expectedBytes);
		});
	});

	describe('Phase 8 N2 regression: HTML escaping in filter-rule plain-text forwarding', () => {
		it('escapes HTML special characters when forwarding text-only email via filter rule', async () => {
			const ruleRes = await apiJson('/api/filterRule/add', {
				method: 'POST',
				token: userA.token,
				body: {
					name: 'Escape Fwd Test',
					match: { subject: 'n2-escape-check' },
					action: { forwardTo: userB.email }
				}
			});
			expect(ruleRes.json.code).toBe(200);

			await deliverRawEmail({
				from: 'ext@partner.test',
				to: userA.email,
				raw: buildRawEmail({
					from: 'ext@partner.test',
					to: userA.email,
					subject: 'n2-escape-check',
					text: 'Hello <script>alert("x")</script> & <b>tag</b>'
				})
			});

			const fwdMail = await env.db.prepare(
				`SELECT content FROM email WHERE user_id = ? AND subject LIKE '%n2-escape-check%' ORDER BY email_id DESC LIMIT 1`
			).bind(userB.userId).first();
			expect(fwdMail).toBeTruthy();
			expect(fwdMail.content).toContain('&lt;script&gt;alert("x")&lt;/script&gt; &amp; &lt;b&gt;tag&lt;/b&gt;');
			expect(fwdMail.content).not.toContain('<script>');
			expect(fwdMail.content).not.toContain('<b>');
		});
	});
});
