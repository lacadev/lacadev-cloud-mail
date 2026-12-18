import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import contact from '../entity/contact';
import BizError from '../error/biz-error';
import verifyUtils from '../utils/verify-utils';
import { t } from '../i18n/i18n';

export const MAX_CONTACTS_PER_USER = 5000;

function parseCsvRows(csvText) {
	const rows = [];
	let row = [];
	let field = '';
	let inQuotes = false;
	const text = String(csvText || '').replace(/^\uFEFF/, '');

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				field += ch;
			}
		} else if (ch === '"') {
			inQuotes = true;
		} else if (ch === ',') {
			row.push(field.trim());
			field = '';
		} else if (ch === '\r' || ch === '\n') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(field.trim());
			if (row.some(cell => cell !== '')) {
				rows.push(row);
			}
			row = [];
			field = '';
		} else {
			field += ch;
		}
	}
	row.push(field.trim());
	if (row.some(cell => cell !== '')) {
		rows.push(row);
	}
	return rows;
}

function escapeCsvCell(val) {
	const s = String(val ?? '');
	if (/[",\r\n]/.test(s)) {
		return `"${s.replace(/"/g, '""')}"`;
	}
	return s;
}

function escapeVcardText(val) {
	return String(val ?? '')
		.replace(/\\/g, '\\\\')
		.replace(/\r?\n/g, '\\n')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,');
}

const contactService = {
	async countByUser(c, userId) {
		const row = await c.env.db
			.prepare(`SELECT COUNT(*) AS cnt FROM contact WHERE user_id = ?1`)
			.bind(userId)
			.first();
		return Number(row?.cnt || 0);
	},

	async list(c, params, userId) {
		let num = Math.max(1, Number(params?.num) || 1);
		let size = Math.min(100, Math.max(1, Number(params?.size) || 20));
		const offset = (num - 1) * size;
		const q = String(params?.q || '').trim();

		const conditions = [eq(contact.userId, userId)];
		if (q) {
			const pattern = `%${q}%`;
			conditions.push(
				sql`(${contact.email} COLLATE NOCASE LIKE ${pattern} OR ${contact.name} COLLATE NOCASE LIKE ${pattern} OR ${contact.note} COLLATE NOCASE LIKE ${pattern})`
			);
		}
		const whereClause = and(...conditions);

		const [rows, totalRow] = await Promise.all([
			orm(c)
				.select()
				.from(contact)
				.where(whereClause)
				.orderBy(desc(contact.useCount), desc(contact.lastUsed), desc(contact.contactId))
				.limit(size)
				.offset(offset)
				.all(),
			orm(c)
				.select({ total: sql`COUNT(*)` })
				.from(contact)
				.where(whereClause)
				.get()
		]);

		return { list: rows, total: Number(totalRow?.total || 0) };
	},

	async suggest(c, params, userId) {
		const q = String(params?.q || '').trim();
		const limit = Math.min(20, Math.max(1, Number(params?.limit) || 10));

		const conditions = [eq(contact.userId, userId)];
		if (q) {
			const pattern = `%${q}%`;
			conditions.push(
				sql`(${contact.email} COLLATE NOCASE LIKE ${pattern} OR ${contact.name} COLLATE NOCASE LIKE ${pattern})`
			);
		}

		return await orm(c)
			.select()
			.from(contact)
			.where(and(...conditions))
			.orderBy(desc(contact.useCount), desc(contact.lastUsed), desc(contact.contactId))
			.limit(limit)
			.all();
	},

	async add(c, params, userId) {
		const emailAddr = String(params?.email || '').trim().toLowerCase();
		const name = String(params?.name || '').trim().slice(0, 120);
		const note = String(params?.note || '').trim().slice(0, 500);

		if (!emailAddr || !verifyUtils.isEmail(emailAddr)) {
			throw new BizError(t('notEmail'));
		}

		const existing = await orm(c)
			.select()
			.from(contact)
			.where(and(eq(contact.userId, userId), sql`${contact.email} COLLATE NOCASE = ${emailAddr}`))
			.get();
		if (existing) {
			throw new BizError(t('contactExists'));
		}

		const total = await this.countByUser(c, userId);
		if (total >= MAX_CONTACTS_PER_USER) {
			throw new BizError(t('contactLimit'));
		}

		return await orm(c)
			.insert(contact)
			.values({ userId, email: emailAddr, name, note })
			.returning()
			.get();
	},

	async set(c, params, userId) {
		const contactId = Number(params?.contactId);
		if (!Number.isInteger(contactId) || contactId <= 0) {
			throw new BizError(t('contactNotFound'), 404);
		}

		const existing = await orm(c)
			.select()
			.from(contact)
			.where(and(eq(contact.contactId, contactId), eq(contact.userId, userId)))
			.get();
		if (!existing) {
			throw new BizError(t('contactNotFound'), 404);
		}

		const emailAddr = String(params?.email ?? existing.email).trim().toLowerCase();
		const name = String(params?.name ?? existing.name).trim().slice(0, 120);
		const note = String(params?.note ?? existing.note).trim().slice(0, 500);

		if (!emailAddr || !verifyUtils.isEmail(emailAddr)) {
			throw new BizError(t('notEmail'));
		}

		const dup = await orm(c)
			.select({ contactId: contact.contactId })
			.from(contact)
			.where(and(eq(contact.userId, userId), sql`${contact.email} COLLATE NOCASE = ${emailAddr}`))
			.get();
		if (dup && dup.contactId !== contactId) {
			throw new BizError(t('contactExists'));
		}

		return await orm(c)
			.update(contact)
			.set({ email: emailAddr, name, note })
			.where(and(eq(contact.contactId, contactId), eq(contact.userId, userId)))
			.returning()
			.get();
	},

	async deleteByIds(c, rawIds, userId) {
		const ids = (Array.isArray(rawIds) ? rawIds : String(rawIds || '').split(','))
			.map(Number)
			.filter(n => Number.isInteger(n) && n > 0);
		if (ids.length === 0) return { deleted: 0 };

		const owned = await orm(c)
			.select({ contactId: contact.contactId })
			.from(contact)
			.where(and(eq(contact.userId, userId), inArray(contact.contactId, ids)))
			.all();
		const ownedIds = owned.map(r => r.contactId);
		if (ownedIds.length === 0) return { deleted: 0 };

		await orm(c)
			.delete(contact)
			.where(and(eq(contact.userId, userId), inArray(contact.contactId, ownedIds)))
			.run();
		return { deleted: ownedIds.length };
	},

	async recordRecipients(c, userId, emails) {
		if (!userId || !Array.isArray(emails) || emails.length === 0) return;
		try {
			const nowSql = new Date().toISOString().replace('T', ' ').slice(0, 19);
			let currentCount = await this.countByUser(c, userId);

			for (const raw of emails) {
				const addr = String(raw || '').trim().toLowerCase();
				if (!addr || !verifyUtils.isEmail(addr)) continue;

				const existing = await orm(c)
					.select({ contactId: contact.contactId })
					.from(contact)
					.where(and(eq(contact.userId, userId), sql`${contact.email} COLLATE NOCASE = ${addr}`))
					.get();

				if (existing) {
					await c.env.db
						.prepare(`UPDATE contact SET use_count = use_count + 1, last_used = ?1 WHERE contact_id = ?2 AND user_id = ?3`)
						.bind(nowSql, existing.contactId, userId)
						.run();
				} else if (currentCount < MAX_CONTACTS_PER_USER) {
					await c.env.db
						.prepare(`INSERT OR IGNORE INTO contact (user_id, email, name, note, use_count, last_used) VALUES (?1, ?2, '', '', 1, ?3)`)
						.bind(userId, addr, nowSql)
						.run();
					currentCount++;
				}
			}
		} catch (err) {
			console.warn('[contact] recordRecipients failed:', err?.message || err);
		}
	},

	async importCsv(c, csvText, userId) {
		const rawCsv = String(csvText || '');
		const MAX_CSV_BYTES = 1024 * 1024; // 1 MB cap
		const MAX_IMPORT_ROWS = 2000;
		if (rawCsv.length > MAX_CSV_BYTES) {
			throw new BizError(t('invalidCsv'));
		}

		const rows = parseCsvRows(rawCsv);
		if (rows.length === 0) {
			return { imported: 0, updated: 0, skipped: 0 };
		}

		let startIdx = 0;
		let nameIdx = 0;
		let emailIdx = 1;
		let noteIdx = 2;

		const firstLower = rows[0].map(cell => cell.toLowerCase());
		if (firstLower.includes('email') || firstLower.includes('e-mail') || firstLower.includes('mail')) {
			startIdx = 1;
			emailIdx = firstLower.findIndex(col => col === 'email' || col === 'e-mail' || col === 'mail');
			const foundName = firstLower.findIndex(col => col === 'name' || col === 'full name');
			const foundNote = firstLower.findIndex(col => col === 'note' || col === 'notes');
			nameIdx = foundName > -1 ? foundName : (emailIdx === 0 ? 1 : 0);
			noteIdx = foundNote > -1 ? foundNote : 2;
		}

		const existingRows = await c.env.db
			.prepare('SELECT LOWER(email) AS email FROM contact WHERE user_id = ?')
			.bind(userId)
			.all();
		const existingSet = new Set((existingRows.results || []).map(r => r.email));
		let currentCount = existingSet.size;

		let imported = 0;
		let updated = 0;
		let skipped = 0;

		// Deduplicate incoming rows by email (last row wins) within MAX_IMPORT_ROWS cap
		const deduped = new Map();
		const endIdx = Math.min(rows.length, startIdx + MAX_IMPORT_ROWS);
		if (rows.length > endIdx) {
			skipped += rows.length - endIdx;
		}

		for (let i = startIdx; i < endIdx; i++) {
			const cols = rows[i];
			const emailAddr = String(cols[emailIdx] || '').trim().toLowerCase();
			if (!emailAddr || !verifyUtils.isEmail(emailAddr)) {
				skipped++;
				continue;
			}
			const name = String(cols[nameIdx] || '').trim().slice(0, 120);
			const note = String(cols[noteIdx] || '').trim().slice(0, 500);
			deduped.set(emailAddr, { email: emailAddr, name, note });
		}

		const toUpsert = [];
		for (const item of deduped.values()) {
			if (existingSet.has(item.email)) {
				updated++;
				toUpsert.push(item);
			} else if (currentCount < MAX_CONTACTS_PER_USER) {
				currentCount++;
				imported++;
				toUpsert.push(item);
			} else {
				skipped++;
			}
		}

		// Execute batched upserts (50 rows per D1 batch)
		const BATCH_SIZE = 50;
		const upsertSql = `
			INSERT INTO contact (user_id, email, name, note)
			VALUES (?1, ?2, ?3, ?4)
			ON CONFLICT(user_id, email) DO UPDATE SET
				name = CASE WHEN excluded.name != '' THEN excluded.name ELSE contact.name END,
				note = CASE WHEN excluded.note != '' THEN excluded.note ELSE contact.note END
		`;
		for (let i = 0; i < toUpsert.length; i += BATCH_SIZE) {
			const chunk = toUpsert.slice(i, i + BATCH_SIZE);
			const stmts = chunk.map(item =>
				c.env.db.prepare(upsertSql).bind(userId, item.email, item.name, item.note)
			);
			await c.env.db.batch(stmts);
		}

		return { imported, updated, skipped };
	},

	async exportCsv(c, userId) {
		const rows = await orm(c)
			.select()
			.from(contact)
			.where(eq(contact.userId, userId))
			.orderBy(desc(contact.useCount), desc(contact.contactId))
			.all();

		const lines = ['name,email,note'];
		for (const r of rows) {
			lines.push(`${escapeCsvCell(r.name)},${escapeCsvCell(r.email)},${escapeCsvCell(r.note)}`);
		}
		return '\uFEFF' + lines.join('\r\n') + '\r\n';
	},

	async exportVcf(c, userId) {
		const rows = await orm(c)
			.select()
			.from(contact)
			.where(eq(contact.userId, userId))
			.orderBy(desc(contact.useCount), desc(contact.contactId))
			.all();

		const cards = [];
		for (const r of rows) {
			const fn = r.name || r.email;
			const lines = [
				'BEGIN:VCARD',
				'VERSION:3.0',
				`FN:${escapeVcardText(fn)}`,
				`EMAIL;TYPE=INTERNET:${r.email}`
			];
			if (r.note) {
				lines.push(`NOTE:${escapeVcardText(r.note)}`);
			}
			lines.push('END:VCARD');
			cards.push(lines.join('\r\n'));
		}
		return cards.join('\r\n') + (cards.length > 0 ? '\r\n' : '');
	},

	async migrateRecent(c, emails, userId) {
		const list = Array.isArray(emails) ? emails.slice(0, 200) : [];
		let currentCount = await this.countByUser(c, userId);
		let added = 0;
		for (const raw of list) {
			const addr = String(raw || '').trim().toLowerCase();
			if (!addr || !verifyUtils.isEmail(addr)) continue;
			if (currentCount >= MAX_CONTACTS_PER_USER) break;
			const existing = await orm(c)
				.select({ contactId: contact.contactId })
				.from(contact)
				.where(and(eq(contact.userId, userId), sql`${contact.email} COLLATE NOCASE = ${addr}`))
				.get();
			if (!existing) {
				await orm(c).insert(contact).values({ userId, email: addr, name: '', note: '', useCount: 1 }).run();
				currentCount++;
				added++;
			}
		}
		return { migrated: added };
	}
};

export default contactService;
