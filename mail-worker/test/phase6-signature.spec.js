import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import { sanitizeSignatureHtml, escapePlainTextToHtml } from '../src/utils/sanitize-html';
import { attConst } from '../src/const/entity-const';

// 1x1 transparent PNG
const TINY_PNG_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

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

describe('Phase 6 Gmail-Style Email Signatures', () => {
	let userA;
	let userB;
	let userLimit;
	let testDomain;

	beforeAll(async () => {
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

		const roleRow = await env.db.prepare(
			`INSERT INTO role (name, description, is_default, send_type, send_count, account_count)
			 VALUES ('Phase6Role', 'Phase 6 role', 0, 'count', 100, 10)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query', 'account:add')`
		).all();
		for (const p of perms.results || []) {
			await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
				.bind(roleRow.role_id, p.perm_id).run();
		}

		userA = await createAuthedUser({ email: `p6alice@${testDomain}`, roleId: roleRow.role_id });
		userB = await createAuthedUser({ email: `p6bob@${testDomain}`, roleId: roleRow.role_id });
		userLimit = await createAuthedUser({ email: `p6limit@${testDomain}`, roleId: roleRow.role_id });
	});

	describe('6.1 Migration v3_5DB legacy conversion and idempotency', () => {
		it('migrates legacy account.signature to signature table once without duplicating on re-init', async () => {
			// Seed a legacy plain-text signature with HTML-sensitive characters and newlines
			const legacyText = 'Best regards,\n<Alice & Co>';
			await env.db.prepare(
				`UPDATE account SET signature = ?, sig_new_id = 0, sig_reply_id = 0 WHERE account_id = ?`
			).bind(legacyText, userA.accountId).run();

			// First init triggers v3_5DB migration for this account
			const init1 = await fetchWorker('/api/init', {
				method: 'POST',
				headers: { 'x-init-secret': env.jwt_secret }
			});
			expect(init1.status).toBe(200);

			const sigs1 = await env.db.prepare(
				`SELECT * FROM signature WHERE user_id = ?`
			).bind(userA.userId).all();
			expect(sigs1.results.length).toBe(1);
			const migrated = sigs1.results[0];
			expect(migrated.name).toBe(userA.email.slice(0, 50));
			expect(migrated.content).toBe('Best regards,<br>&lt;Alice &amp; Co&gt;');

			const accAfter1 = await env.db.prepare(
				`SELECT signature, sig_new_id, sig_reply_id FROM account WHERE account_id = ?`
			).bind(userA.accountId).first();
			expect(accAfter1.signature).toBe(legacyText);
			expect(accAfter1.sig_new_id).toBe(migrated.signature_id);
			expect(accAfter1.sig_reply_id).toBe(migrated.signature_id);

			// Second init MUST be idempotent (no duplicate signature rows)
			const init2 = await fetchWorker('/api/init', {
				method: 'POST',
				headers: { 'x-init-secret': env.jwt_secret }
			});
			expect(init2.status).toBe(200);

			const sigs2 = await env.db.prepare(
				`SELECT * FROM signature WHERE user_id = ?`
			).bind(userA.userId).all();
			expect(sigs2.results.length).toBe(1);
		});
	});

	describe('6.2 Server-side HTML sanitizer', () => {
		it('strips dangerous tags, event handlers, javascript:/data:text/html/svg URIs, and preserves safe HTML + base64 PNG', () => {
			const malicious = [
				'<p style="color: #18181b; background-image: url(javascript:alert(1)); font-weight: bold;">',
				'<strong>Alice</strong>',
				'</p>',
				'<script>alert("xss")</script>',
				'<iframe src="https://evil.test"></iframe>',
				'<object data="evil.swf"></object>',
				'<embed src="evil.swf">',
				'<form action="https://evil.test"><input name="x"></form>',
				'<svg onload="alert(1)"><script>alert(2)</script></svg>',
				'<a href="javascript:alert(1)" onclick="alert(2)">Bad JS link</a>',
				'<a href="vbscript:msgbox(1)">Bad VB link</a>',
				'<a href="data:text/html,<script>alert(1)</script>">Bad Data link</a>',
				'<a href="https://lacadev.com" target="_blank">Good link</a>',
				'<a href="mailto:alice@lacadev.com">Email</a>',
				'<img src="data:image/svg+xml;base64,PHN2Zy8+" onerror="alert(1)">',
				`<img src="${TINY_PNG_DATA_URI}" alt="Logo" onerror="alert(1)" width="80">`
			].join('');

			const cleaned = sanitizeSignatureHtml(malicious);

			expect(cleaned).not.toMatch(/<script/i);
			expect(cleaned).not.toMatch(/<iframe/i);
			expect(cleaned).not.toMatch(/<object/i);
			expect(cleaned).not.toMatch(/<embed/i);
			expect(cleaned).not.toMatch(/<form/i);
			expect(cleaned).not.toMatch(/<svg/i);
			expect(cleaned).not.toMatch(/onerror\s*=/i);
			expect(cleaned).not.toMatch(/onclick\s*=/i);
			expect(cleaned).not.toMatch(/javascript:/i);
			expect(cleaned).not.toMatch(/vbscript:/i);
			expect(cleaned).not.toMatch(/data:text\/html/i);
			expect(cleaned).not.toMatch(/data:image\/svg\+xml/i);
			expect(cleaned).not.toMatch(/background-image/i);

			expect(cleaned).toContain('<strong>Alice</strong>');
			expect(cleaned).toContain('href="https://lacadev.com"');
			expect(cleaned).toContain('href="mailto:alice@lacadev.com"');
			expect(cleaned).toContain(TINY_PNG_DATA_URI);
			expect(cleaned).toContain('color: #18181b');

			expect(escapePlainTextToHtml('A & B\n<C>')).toBe('A &amp; B<br>&lt;C&gt;');
		});
	});

	describe('6.2 Ownership isolation across all 5 signature APIs', () => {
		it('strictly isolates signature CRUD and account signature defaults per user', async () => {
			// User A creates a signature with XSS payload -> sanitized on save
			const addA = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userA.token,
				body: {
					name: 'Work Signature',
					content: '<p><b>Alice</b></p><script>alert(1)</script><img src="x" onerror="alert(1)">'
				}
			});
			expect(addA.json.code).toBe(200);
			const sigA = addA.json.data;
			expect(sigA.name).toBe('Work Signature');
			expect(sigA.content).toContain('<b>Alice</b>');
			expect(sigA.content).not.toMatch(/<script|onerror/i);

			// User B lists signatures -> MUST NOT see User A's signatures
			const listB = await apiJson('/api/signature/list', { token: userB.token });
			expect(listB.json.code).toBe(200);
			expect(listB.json.data.some(s => s.signatureId === sigA.signatureId)).toBe(false);

			// User B cannot update User A's signature
			const hijackSet = await apiJson('/api/signature/set', {
				method: 'PUT',
				token: userB.token,
				body: { signatureId: sigA.signatureId, name: 'Hacked', content: '<p>Hacked</p>' }
			});
			expect(hijackSet.json.code).not.toBe(200);

			// User B cannot delete User A's signature
			const hijackDel = await apiJson(`/api/signature/delete?signatureId=${sigA.signatureId}`, {
				method: 'DELETE',
				token: userB.token
			});
			expect(hijackDel.json.code).not.toBe(200);

			// User B cannot update User A's account signature defaults
			const hijackAcc = await apiJson('/api/account/setSignatureDefaults', {
				method: 'PUT',
				token: userB.token,
				body: { accountId: userA.accountId, sigNewId: 0, sigReplyId: 0 }
			});
			expect(hijackAcc.json.code).not.toBe(200);

			// User B cannot point their OWN account to User A's signatureId
			const crossSigRef = await apiJson('/api/account/setSignatureDefaults', {
				method: 'PUT',
				token: userB.token,
				body: { accountId: userB.accountId, sigNewId: sigA.signatureId, sigReplyId: 0 }
			});
			expect(crossSigRef.json.code).not.toBe(200);

			// User A CAN set defaults on their own account pointing to their own signature
			const setDefA = await apiJson('/api/account/setSignatureDefaults', {
				method: 'PUT',
				token: userA.token,
				body: { accountId: userA.accountId, sigNewId: sigA.signatureId, sigReplyId: sigA.signatureId }
			});
			expect(setDefA.json.code).toBe(200);
			expect(setDefA.json.data.sigNewId).toBe(sigA.signatureId);
			expect(setDefA.json.data.sigReplyId).toBe(sigA.signatureId);

			// Deleting User A's signature resets account.sig_new_id and sig_reply_id back to 0
			const delA = await apiJson(`/api/signature/delete?signatureId=${sigA.signatureId}`, {
				method: 'DELETE',
				token: userA.token
			});
			expect(delA.json.code).toBe(200);

			const accRowAfterDel = await env.db.prepare(
				`SELECT sig_new_id, sig_reply_id FROM account WHERE account_id = ?`
			).bind(userA.accountId).first();
			expect(accRowAfterDel.sig_new_id).toBe(0);
			expect(accRowAfterDel.sig_reply_id).toBe(0);
		});
	});

	describe('6.2 Signature validation and quota limits', () => {
		it('enforces max 20 signatures, name length <= 50, non-empty name, and content <= 200 KB', async () => {
			// Empty name rejected
			const emptyName = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userLimit.token,
				body: { name: '   ', content: '<p>Hi</p>' }
			});
			expect(emptyName.json.code).not.toBe(200);

			// Name > 50 chars rejected
			const longName = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userLimit.token,
				body: { name: 'A'.repeat(51), content: '<p>Hi</p>' }
			});
			expect(longName.json.code).not.toBe(200);

			// Content > 200 KB rejected
			const hugeContent = '<p>' + 'X'.repeat(200 * 1024 + 50) + '</p>';
			const tooBig = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userLimit.token,
				body: { name: 'Too Big', content: hugeContent }
			});
			expect(tooBig.json.code).not.toBe(200);

			// Create 20 signatures -> all succeed
			for (let i = 1; i <= 20; i++) {
				const res = await apiJson('/api/signature/add', {
					method: 'POST',
					token: userLimit.token,
					body: { name: `Sig ${i}`, content: `<p>Signature ${i}</p>` }
				});
				expect(res.json.code).toBe(200);
			}

			// 21st signature rejected
			const twentyFirst = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userLimit.token,
				body: { name: 'Sig 21', content: '<p>Overflow</p>' }
			});
			expect(twentyFirst.json.code).not.toBe(200);
		});
	});

	describe('6.2 & 6.4 Sending internal email with inline base64 PNG logo in signature', () => {
		it('converts base64 PNG signature logo via toImageUrlHtml and preserves EMBED attachment for recipient', async () => {
			const htmlWithLogoSig = [
				'<p>Hello Bob, please see my new logo below.</p>',
				`<div class="laca-signature" data-signature="1"><p><strong>Alice</strong></p><img src="${TINY_PNG_DATA_URI}" alt="logo"></div>`
			].join('');

			const sendRes = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					sendEmail: userA.email,
					receiveEmail: [userB.email],
					subject: 'Phase 6 Logo Signature Test',
					content: htmlWithLogoSig,
					text: 'Hello Bob, please see my new logo below.',
					attachments: []
				}
			});
			expect(sendRes.json.code).toBe(200);

			// Check recipient User B's received email
			const receivedEmail = await env.db.prepare(
				`SELECT email_id, content FROM email WHERE user_id = ? AND subject = ? ORDER BY email_id DESC LIMIT 1`
			).bind(userB.userId, 'Phase 6 Logo Signature Test').first();
			expect(receivedEmail).toBeTruthy();
			expect(receivedEmail.content).not.toContain('data:image/png;base64');
			expect(receivedEmail.content).toMatch(/\{\{domain\}\}attachments\/[a-zA-Z0-9._-]+/);

			// Extract attachment key and verify it is stored in KV and served via /attachments/...
			const match = receivedEmail.content.match(/\{\{domain\}\}(attachments\/[a-zA-Z0-9._-]+)/);
			expect(match).toBeTruthy();
			const attKey = match[1];

			// Recipient has an EMBED attachment row referencing this key
			const recipientEmbedAtt = await env.db.prepare(
				`SELECT * FROM attachments WHERE email_id = ? AND user_id = ? AND type = ?`
			).bind(receivedEmail.email_id, userB.userId, attConst.type.EMBED).first();
			expect(recipientEmbedAtt).toBeTruthy();
			expect(recipientEmbedAtt.key).toBe(attKey);

			// The stored image is directly retrievable via the worker's attachment endpoint
			const imgRes = await fetchWorker(`/${attKey}`);
			expect(imgRes.status).toBe(200);
			expect(imgRes.headers.get('content-type')).toContain('image/png');
		});
	});
});

describe('Signature CSS repair (Gmail paste divider)', () => {
	it('replaces CSS-wide keywords inside multi-value border declarations', () => {
		const pasted = '<table><tr><td style="padding: 0px 7px 0px 0px; border-width: 0px 3px 0px 0px; border-color: initial #333333 initial initial; border-style: initial solid initial initial">logo</td></tr></table>';
		const cleaned = sanitizeSignatureHtml(pasted);
		expect(cleaned).toContain('border-style: none solid none none');
		expect(cleaned).toContain('border-color: currentcolor #333333 currentcolor currentcolor');
		expect(cleaned).toContain('border-width: 0px 3px 0px 0px');
		expect(cleaned).not.toMatch(/initial/);
	});

	it('leaves a keyword used as the whole value untouched', () => {
		const cleaned = sanitizeSignatureHtml('<td style="font-style: inherit; border: 0px">x</td>');
		expect(cleaned).toContain('font-style: inherit');
	});
});
