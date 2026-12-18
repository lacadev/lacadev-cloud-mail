import { and, desc, eq, inArray } from 'drizzle-orm';
import orm from '../entity/orm';
import draft from '../entity/draft';
import BizError from '../error/biz-error';
import r2Service from './r2-service';
import storageService, { utf8ByteLength } from './storage-service';
import { v4 as uuidv4 } from 'uuid';
import { t } from '../i18n/i18n';
import fileUtils from '../utils/file-utils';

export const DRAFT_ATT_PREFIX = 'draft-att/';
const MAX_DRAFTS_PER_USER = 200;
const MAX_DRAFT_ATT_COUNT = 10;

function safeParseJsonArray(str) {
	try {
		const parsed = JSON.parse(str || '[]');
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

function calcDraftBytes(content, attachmentsMeta = []) {
	let total = utf8ByteLength(content || '');
	for (const a of attachmentsMeta || []) {
		const sz = Number(a?.size || 0);
		if (Number.isFinite(sz) && sz > 0) total += sz;
	}
	return total;
}

function base64ToUint8Array(b64) {
	const clean = String(b64 || '').includes(',') ? String(b64).split(',').pop() : String(b64 || '');
	const binary = atob(clean);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function uint8ArrayToBase64(bytes) {
	const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let binary = '';
	const chunk = 0x8000;
	for (let i = 0; i < arr.length; i += chunk) {
		binary += String.fromCharCode(...arr.subarray(i, i + chunk));
	}
	return btoa(binary);
}

function normalizeEmailArray(val) {
	if (!Array.isArray(val)) return [];
	return val
		.map(v => String(v || '').trim())
		.filter(Boolean)
		.slice(0, 100);
}

function formatDraftRow(row) {
	if (!row) return null;
	return {
		draftId: row.draftId,
		userId: row.userId,
		accountId: row.accountId,
		receiveEmail: safeParseJsonArray(row.toJson),
		cc: safeParseJsonArray(row.ccJson),
		bcc: safeParseJsonArray(row.bccJson),
		subject: row.subject || '',
		content: row.content || '',
		replyEmailId: Number(row.replyEmailId || 0),
		forwardEmailId: Number(row.forwardEmailId || 0),
		attachments: safeParseJsonArray(row.attachmentsJson),
		createTime: row.createTime,
		updateTime: row.updateTime
	};
}

const draftService = {
	async list(c, userId) {
		const rows = await orm(c)
			.select()
			.from(draft)
			.where(eq(draft.userId, userId))
			.orderBy(desc(draft.updateTime), desc(draft.draftId))
			.limit(MAX_DRAFTS_PER_USER)
			.all();
		return rows.map(formatDraftRow);
	},

	async detail(c, draftId, userId) {
		const id = Number(draftId);
		if (!Number.isInteger(id) || id <= 0) {
			throw new BizError(t('draftNotFound'), 404);
		}
		const row = await orm(c)
			.select()
			.from(draft)
			.where(and(eq(draft.draftId, id), eq(draft.userId, userId)))
			.get();
		if (!row) {
			throw new BizError(t('draftNotFound'), 404);
		}
		const formatted = formatDraftRow(row);
		const loadedAtts = [];
		for (const meta of formatted.attachments) {
			if (meta?.key && String(meta.key).startsWith(`${DRAFT_ATT_PREFIX}${userId}/`)) {
				try {
					const obj = await r2Service.getObj(c, meta.key);
					if (obj) {
						const buf = await obj.arrayBuffer();
						loadedAtts.push({
							key: meta.key,
							filename: meta.filename || 'attachment',
							type: meta.type || 'application/octet-stream',
							size: meta.size || buf.byteLength,
							content: uint8ArrayToBase64(new Uint8Array(buf))
						});
					}
				} catch (err) {
					console.warn('[draft] failed loading attachment:', meta.key, err?.message || err);
				}
			}
		}
		formatted.attachments = loadedAtts;
		return formatted;
	},

	async save(c, params, userId) {
		const draftId = Number(params?.draftId || 0);
		const accountId = Number(params?.accountId || 0);
		const toArr = normalizeEmailArray(params?.receiveEmail ?? params?.to);
		const ccArr = normalizeEmailArray(params?.cc);
		const bccArr = normalizeEmailArray(params?.bcc);
		const subject = String(params?.subject || '').slice(0, 500);
		const content = String(params?.content || '');
		const replyEmailId = Number(params?.replyEmailId || 0);
		const forwardEmailId = Number(params?.forwardEmailId || 0);
		const incomingAtts = Array.isArray(params?.attachments) ? params.attachments.slice(0, MAX_DRAFT_ATT_COUNT) : [];
		const expectedUpdateTime = params?.expectedUpdateTime ? String(params.expectedUpdateTime) : '';

		let existing = null;
		let conflict = false;
		let prevBytes = 0;
		const prevMetaMap = new Map();

		if (draftId > 0) {
			existing = await orm(c)
				.select()
				.from(draft)
				.where(and(eq(draft.draftId, draftId), eq(draft.userId, userId)))
				.get();
			if (!existing) {
				throw new BizError(t('draftNotFound'), 404);
			}
			if (expectedUpdateTime && existing.updateTime && expectedUpdateTime !== existing.updateTime) {
				conflict = true;
			}
			const prevMeta = safeParseJsonArray(existing.attachmentsJson);
			prevBytes = calcDraftBytes(existing.content, prevMeta);
			for (const m of prevMeta) {
				if (m?.key) prevMetaMap.set(m.key, m);
			}
		}

		// Stage 1: Validate retained metadata from server DB (never trust client size)
		// and decode new attachments in memory BEFORE writing anything to R2/KV.
		const storedMeta = [];
		const retainedKeys = new Set();
		const pendingUploads = [];

		for (const item of incomingAtts) {
			if (!item) continue;
			const filename = String(item.filename || 'attachment').slice(0, 200);
			const mimeType = String(item.type || 'application/octet-stream').slice(0, 120);

			if (item.key && prevMetaMap.has(item.key) && String(item.key).startsWith(`${DRAFT_ATT_PREFIX}${userId}/`)) {
				const trustedPrev = prevMetaMap.get(item.key);
				retainedKeys.add(item.key);
				storedMeta.push({
					key: item.key,
					filename: trustedPrev.filename || filename,
					type: trustedPrev.type || mimeType,
					size: Number(trustedPrev.size || 0)
				});
				continue;
			}

			if (item.content) {
				let bytes;
				try {
					bytes = base64ToUint8Array(item.content);
				} catch {
					continue;
				}
				const key = `${DRAFT_ATT_PREFIX}${userId}/${uuidv4()}`;
				pendingUploads.push({ key, bytes, mimeType, filename });
				retainedKeys.add(key);
				storedMeta.push({
					key,
					filename,
					type: mimeType,
					size: bytes.byteLength
				});
			}
		}

		// Stage 2: Check storage quota BEFORE uploading new files to R2/KV (prevents orphan objects on 403)
		const newBytes = calcDraftBytes(content, storedMeta);
		const deltaBytes = newBytes - prevBytes;
		if (deltaBytes > 0) {
			await storageService.assertWithinQuota(c, userId, { incomingBytes: deltaBytes });
		}

		// Stage 3: Perform uploads and clean up removed draft attachments
		for (const up of pendingUploads) {
			await r2Service.putObj(c, up.key, up.bytes, {
				contentType: up.mimeType,
				contentDisposition: fileUtils.buildContentDisposition('attachment', up.filename)
			});
		}

		for (const oldKey of prevMetaMap.keys()) {
			if (!retainedKeys.has(oldKey) && String(oldKey).startsWith(`${DRAFT_ATT_PREFIX}${userId}/`)) {
				await r2Service.delete(c, oldKey).catch(() => {});
			}
		}

		const nowSql = new Date().toISOString().replace('T', ' ').slice(0, 19);
		const payload = {
			accountId,
			toJson: JSON.stringify(toArr),
			ccJson: JSON.stringify(ccArr),
			bccJson: JSON.stringify(bccArr),
			subject,
			content,
			replyEmailId,
			forwardEmailId,
			attachmentsJson: JSON.stringify(storedMeta),
			updateTime: nowSql
		};

		let savedRow;
		if (existing) {
			savedRow = await orm(c)
				.update(draft)
				.set(payload)
				.where(and(eq(draft.draftId, existing.draftId), eq(draft.userId, userId)))
				.returning()
				.get();
		} else {
			savedRow = await orm(c)
				.insert(draft)
				.values({
					userId,
					...payload,
					createTime: nowSql
				})
				.returning()
				.get();
		}

		if (deltaBytes !== 0) {
			await storageService.adjustUserStorage(c, userId, deltaBytes);
		}

		return {
			...formatDraftRow(savedRow),
			conflict
		};
	},

	async deleteByIds(c, rawIds, userId) {
		const ids = (Array.isArray(rawIds) ? rawIds : String(rawIds || '').split(','))
			.map(Number)
			.filter(n => Number.isInteger(n) && n > 0);
		if (ids.length === 0) return { deleted: 0 };

		const rows = await orm(c)
			.select()
			.from(draft)
			.where(and(eq(draft.userId, userId), inArray(draft.draftId, ids)))
			.all();

		if (rows.length === 0) return { deleted: 0 };

		let freedBytes = 0;
		for (const row of rows) {
			const meta = safeParseJsonArray(row.attachmentsJson);
			freedBytes += calcDraftBytes(row.content, meta);
			for (const m of meta) {
				if (m?.key && String(m.key).startsWith(`${DRAFT_ATT_PREFIX}${userId}/`)) {
					await r2Service.delete(c, m.key).catch(() => {});
				}
			}
		}

		const ownedIds = rows.map(r => r.draftId);
		await orm(c)
			.delete(draft)
			.where(and(eq(draft.userId, userId), inArray(draft.draftId, ownedIds)))
			.run();

		if (freedBytes > 0) {
			await storageService.adjustUserStorage(c, userId, -freedBytes);
		}

		return { deleted: ownedIds.length };
	},

	async deleteAllByUserIds(c, userIds) {
		const ids = (Array.isArray(userIds) ? userIds : [])
			.map(Number)
			.filter(n => Number.isInteger(n) && n > 0);
		if (ids.length === 0) return;

		const rows = await orm(c)
			.select()
			.from(draft)
			.where(inArray(draft.userId, ids))
			.all();

		const keysToDelete = [];
		for (const row of rows) {
			const meta = safeParseJsonArray(row.attachmentsJson);
			for (const m of meta) {
				if (m?.key && String(m.key).startsWith(`${DRAFT_ATT_PREFIX}${row.userId}/`)) {
					keysToDelete.push(m.key);
				}
			}
		}
		if (keysToDelete.length > 0) {
			await r2Service.delete(c, keysToDelete).catch(() => {});
		}
		await orm(c).delete(draft).where(inArray(draft.userId, ids)).run().catch(() => {});
	},

	async migrateLegacy(c, items, userId) {
		const list = Array.isArray(items) ? items.slice(0, 50) : [];
		const savedIds = [];
		for (const item of list) {
			if (!item) continue;
			const hasAny = (item.subject && String(item.subject).trim()) ||
				(item.content && String(item.content).trim()) ||
				(Array.isArray(item.receiveEmail) && item.receiveEmail.length > 0);
			if (!hasAny) continue;
			try {
				const res = await this.save(c, {
					accountId: item.accountId || 0,
					receiveEmail: item.receiveEmail || [],
					cc: item.cc || [],
					bcc: item.bcc || [],
					subject: item.subject || '',
					content: item.content || '',
					attachments: Array.isArray(item.attachments) ? item.attachments : []
				}, userId);
				savedIds.push(res.draftId);
			} catch (err) {
				console.warn('[draft] migrate item failed:', err?.message || err);
			}
		}
		return { migrated: savedIds.length, ids: savedIds };
	}
};

export default draftService;
