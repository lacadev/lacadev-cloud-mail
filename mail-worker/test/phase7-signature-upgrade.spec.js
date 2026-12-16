import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import worker from '../src';
import jwtUtils from '../src/utils/jwt-utils';
import KvConst from '../src/const/kv-const';
import { sanitizeSignatureHtml } from '../src/utils/sanitize-html';
import { attConst } from '../src/const/entity-const';
import { renderSignatureTemplate, serializeTemplateData } from '../../mail-vue/src/utils/signature-template.js';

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

describe('Phase 7 Signature Template Upgrade', () => {
	let userA;
	let userB;
	let testDomain;

	const sampleTemplateBase = {
		fullName: 'Alice Nguyen',
		jobTitle: 'Product Lead',
		company: 'LacaDev Studio',
		phone: '+84 901 234 567',
		website: 'https://lacadev.com',
		email: 'alice@lacadev.com',
		address: 'Ho Chi Minh City, Vietnam',
		avatar: TINY_PNG_DATA_URI,
		accentColor: '#2563eb',
		fontSize: 'medium',
		socials: {
			facebook: 'https://facebook.com/lacadev',
			linkedin: 'https://linkedin.com/in/lacadev',
			github: 'https://github.com/lacadev'
		}
	};

	beforeAll(async () => {
		// Run init twice to verify v3_6DB idempotency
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
			 VALUES ('Phase7Role', 'Phase 7 role', 0, 'count', 100, 10)
			 RETURNING role_id`
		).first();

		const perms = await env.db.prepare(
			`SELECT perm_id FROM perm WHERE perm_key IN ('email:delete', 'email:send', 'account:query', 'account:add')`
		).all();
		for (const p of perms.results || []) {
			await env.db.prepare(`INSERT INTO role_perm (role_id, perm_id) VALUES (?, ?)`)
				.bind(roleRow.role_id, p.perm_id).run();
		}

		userA = await createAuthedUser({ email: `p7alice@${testDomain}`, roleId: roleRow.role_id });
		userB = await createAuthedUser({ email: `p7bob@${testDomain}`, roleId: roleRow.role_id });
	});

	describe('7.4 All 3 template layouts survive sanitizeSignatureHtml with Gmail/Outlook table structure', () => {
		it('preserves border-left, bgcolor, width, and base64 PNG images across layouts A, B, and C without classes/SVG/flex', () => {
			const iconResolver = () => TINY_PNG_DATA_URI;

			for (const layout of ['A', 'B', 'C']) {
				const rawHtml = renderSignatureTemplate({ ...sampleTemplateBase, layout }, { iconResolver });
				const cleaned = sanitizeSignatureHtml(rawHtml);

				// Gmail/Outlook compatibility constraints
				expect(cleaned).toContain('<table');
				expect(cleaned).toContain('width=');
				expect(cleaned).toContain('bgcolor="#2563eb"');
				expect(cleaned).toContain(TINY_PNG_DATA_URI);
				expect(cleaned).not.toMatch(/\bclass=/i);
				expect(cleaned).not.toMatch(/<style/i);
				expect(cleaned).not.toMatch(/<svg/i);
				expect(cleaned).not.toMatch(/display:\s*(flex|grid)/i);

				if (layout === 'A' || layout === 'C') {
					expect(cleaned).toContain('width="1"');
					expect(cleaned).toContain('border-left: 2px solid #2563eb');
				}
				if (layout === 'B') {
					expect(cleaned).toContain('border-top: 2px solid #2563eb');
				}
			}
		});
	});

	describe('7.4 & 7.5 template_json schema validation, 20 KB cap, and ownership isolation', () => {
		it('rejects invalid template_json schemas and payloads over 20 KB', async () => {
			const baseHtml = '<p>Valid</p>';

			const invalidCases = [
				'not-valid-json',
				JSON.stringify(['array-not-object']),
				JSON.stringify({ layout: 'D', fullName: 'Invalid Layout' }),
				JSON.stringify({ layout: 'A', unknownField: 'hack' }),
				JSON.stringify({ layout: 'A', accentColor: 'red; background:url(x)' }),
				JSON.stringify({ layout: 'A', fontSize: 'huge' }),
				JSON.stringify({ layout: 'A', avatar: 'data:image/svg+xml;base64,PHN2Zy8+' }),
				JSON.stringify({ layout: 'A', website: 'javascript:alert(1)' }),
				JSON.stringify({ layout: 'A', socials: { myspace: 'https://myspace.com/a' } }),
				JSON.stringify({ layout: 'A', socials: { github: 'javascript:alert(1)' } }),
				JSON.stringify({ layout: 'A', manualEdited: 'yes' })
			];

			for (const badTpl of invalidCases) {
				const res = await apiJson('/api/signature/add', {
					method: 'POST',
					token: userA.token,
					body: { name: 'Bad Tpl', content: baseHtml, templateJson: badTpl }
				});
				expect(res.json.code).not.toBe(200);
			}

			// > 20 KB template_json rejected
			const hugeAvatar = 'data:image/png;base64,' + 'A'.repeat(21 * 1024);
			const tooLargeRes = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userA.token,
				body: {
					name: 'Too Big Tpl',
					content: baseHtml,
					templateJson: JSON.stringify({ layout: 'A', fullName: 'Alice', avatar: hugeAvatar })
				}
			});
			expect(tooLargeRes.json.code).not.toBe(200);
		});

		it('stores, returns, preserves, and isolates template_json by user ownership', async () => {
			const iconResolver = () => TINY_PNG_DATA_URI;
			const htmlA = renderSignatureTemplate({ ...sampleTemplateBase, layout: 'A' }, { iconResolver });
			const tplJson = serializeTemplateData({ ...sampleTemplateBase, layout: 'A' }, false);

			const addRes = await apiJson('/api/signature/add', {
				method: 'POST',
				token: userA.token,
				body: { name: 'Template Work', content: htmlA, templateJson: tplJson }
			});
			expect(addRes.json.code).toBe(200);
			const created = addRes.json.data;
			expect(created.templateJson).toBeTruthy();
			expect(JSON.parse(created.templateJson).layout).toBe('A');

			// GET /signature/list returns templateJson for owner A, never for B
			const listA = await apiJson('/api/signature/list', { token: userA.token });
			expect(listA.json.code).toBe(200);
			const foundA = listA.json.data.find(s => s.signatureId === created.signatureId);
			expect(foundA).toBeTruthy();
			expect(JSON.parse(foundA.templateJson).fullName).toBe('Alice Nguyen');

			const listB = await apiJson('/api/signature/list', { token: userB.token });
			expect(listB.json.code).toBe(200);
			expect(listB.json.data.some(s => s.signatureId === created.signatureId)).toBe(false);

			// User B cannot update User A's templateJson
			const hijack = await apiJson('/api/signature/set', {
				method: 'PUT',
				token: userB.token,
				body: {
					signatureId: created.signatureId,
					name: 'Hijacked',
					content: '<p>Nope</p>',
					templateJson: serializeTemplateData({ ...sampleTemplateBase, layout: 'C' }, false)
				}
			});
			expect(hijack.json.code).not.toBe(200);

			// Updating content without sending templateJson preserves existing templateJson
			const renameOnly = await apiJson('/api/signature/set', {
				method: 'PUT',
				token: userA.token,
				body: { signatureId: created.signatureId, name: 'Template Work Renamed', content: htmlA }
			});
			expect(renameOnly.json.code).toBe(200);
			expect(JSON.parse(renameOnly.json.data.templateJson).layout).toBe('A');

			// Internal email send preserves divider and converts logo + social icons to attachments
			const sendRes = await apiJson('/api/email/send', {
				method: 'POST',
				token: userA.token,
				body: {
					accountId: userA.accountId,
					name: 'Alice',
					sendEmail: userA.email,
					receiveEmail: [userB.email],
					subject: 'Phase 7 Template Signature Delivery',
					content: `<p>Hi Bob,</p><div class="laca-signature" data-signature="1">${created.content}</div>`,
					text: 'Hi Bob',
					attachments: []
				}
			});
			expect(sendRes.json.code).toBe(200);

			const received = await env.db.prepare(
				`SELECT email_id, content FROM email WHERE user_id = ? AND subject = ? ORDER BY email_id DESC LIMIT 1`
			).bind(userB.userId, 'Phase 7 Template Signature Delivery').first();
			expect(received).toBeTruthy();
			expect(received.content).toContain('bgcolor="#2563eb"');
			expect(received.content).toContain('border-left: 2px solid #2563eb');
			expect(received.content).not.toContain('data:image/png;base64');
			expect(received.content).toMatch(/\{\{domain\}\}attachments\/[a-zA-Z0-9._-]+/);

			const embedAtts = await env.db.prepare(
				`SELECT * FROM attachments WHERE email_id = ? AND user_id = ? AND type = ?`
			).bind(received.email_id, userB.userId, attConst.type.EMBED).all();
			expect((embedAtts.results || []).length).toBeGreaterThanOrEqual(1);
		});
	});
});
