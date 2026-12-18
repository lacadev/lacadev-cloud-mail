import orm from '../entity/orm';
import email from '../entity/email';
import { att } from '../entity/att';
import { and, eq } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { emailConst } from '../const/entity-const';
import r2Service from './r2-service';
import labelService from './label-service';
import { buildEml, formatMboxrdEntry } from '../utils/mime-builder';
import { t } from '../i18n/i18n';
import auditService from './audit-service';

export const MAX_MBOX_PAGE_SIZE = 500;
export const MAX_MBOX_ATT_BYTES = 25 * 1024 * 1024;
const textEncoder = new TextEncoder();

function sanitizeDownloadFilename(name, fallback = 'message') {
	const cleaned = String(name || '')
		.replace(/[\\/:*?"<>|\r\n\x00-\x1F]+/g, '_')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
	return cleaned || fallback;
}

async function loadSingleEmailAttachments(c, emailId) {
	const attRows = await orm(c)
		.select()
		.from(att)
		.where(eq(att.emailId, emailId))
		.all();
	if (!attRows || attRows.length === 0) return [];

	const attachments = [];
	for (const row of attRows) {
		let bytes = null;
		try {
			const obj = await r2Service.getObj(c, row.key);
			if (obj) {
				const ab = await obj.arrayBuffer();
				bytes = new Uint8Array(ab);
			}
		} catch (e) {
			console.warn(`[export] failed to read attachment ${row.key}: ${e?.message || e}`);
		}
		if (bytes && bytes.byteLength > 0) {
			attachments.push({
				key: row.key,
				filename: row.filename,
				mimeType: row.mimeType,
				contentId: row.contentId,
				type: row.type,
				bytes
			});
		}
	}
	return attachments;
}

async function resolveScopeQuery(c, params, userId) {
	const folder = String(params?.folder || '').trim().toLowerCase();
	const labelId = Number(params?.labelId) || 0;

	if (labelId > 0) {
		const ownedLabel = await labelService.selectByIdForUser(c, labelId, userId);
		if (!ownedLabel) {
			throw new BizError(t('labelNotFound'));
		}
		return {
			scopeName: `label-${sanitizeDownloadFilename(ownedLabel.name, String(labelId))}`,
			fromClause: `FROM email e JOIN email_label el ON el.email_id = e.email_id AND el.user_id = ? AND el.label_id = ?`,
			whereClause: `WHERE e.user_id = ? AND e.is_del = 0 AND e.status NOT IN (?, ?)`,
			bindings: [userId, labelId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	if (folder === 'sent') {
		return {
			scopeName: 'sent',
			fromClause: `FROM email e`,
			whereClause: `WHERE e.user_id = ? AND e.type = ? AND e.is_del = 0 AND e.status NOT IN (?, ?)`,
			bindings: [userId, emailConst.type.SEND, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	if (folder === 'starred') {
		return {
			scopeName: 'starred',
			fromClause: `FROM email e JOIN star s ON s.email_id = e.email_id AND s.user_id = ?`,
			whereClause: `WHERE e.user_id = ? AND e.is_del = 0 AND e.status NOT IN (?, ?)`,
			bindings: [userId, userId, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	if (folder === 'archive') {
		return {
			scopeName: 'archive',
			fromClause: `FROM email e`,
			whereClause: `WHERE e.user_id = ? AND e.is_del = 0 AND e.folder = 'archive' AND e.status NOT IN (?, ?)`,
			bindings: [userId, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	if (folder === 'spam') {
		return {
			scopeName: 'spam',
			fromClause: `FROM email e`,
			whereClause: `WHERE e.user_id = ? AND e.is_del = 0 AND e.folder = 'spam' AND e.status NOT IN (?, ?)`,
			bindings: [userId, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	if (folder === 'trash') {
		return {
			scopeName: 'trash',
			fromClause: `FROM email e`,
			whereClause: `WHERE e.user_id = ? AND e.is_del = 1 AND e.status NOT IN (?, ?)`,
			bindings: [userId, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	if (folder === 'all') {
		return {
			scopeName: 'all',
			fromClause: `FROM email e`,
			whereClause: `WHERE e.user_id = ? AND e.status NOT IN (?, ?)`,
			bindings: [userId, emailConst.status.SAVING, emailConst.status.SCHEDULED]
		};
	}

	// Default: inbox
	return {
		scopeName: 'inbox',
		fromClause: `FROM email e`,
		whereClause: `WHERE e.user_id = ? AND e.type = ? AND e.is_del = 0 AND e.folder = 'inbox' AND e.status NOT IN (?, ?)`,
		bindings: [userId, emailConst.type.RECEIVE, emailConst.status.SAVING, emailConst.status.SCHEDULED]
	};
}

function mapRow(raw) {
	return {
		emailId: raw.email_id,
		sendEmail: raw.send_email,
		name: raw.name,
		accountId: raw.account_id,
		userId: raw.user_id,
		subject: raw.subject,
		text: raw.text,
		content: raw.content,
		cc: raw.cc,
		bcc: raw.bcc,
		recipient: raw.recipient,
		inReplyTo: raw.in_reply_to,
		relation: raw.relation,
		messageId: raw.message_id,
		toEmail: raw.to_email,
		toName: raw.to_name,
		type: raw.type,
		status: raw.status,
		folder: raw.folder,
		createTime: raw.create_time
	};
}

const exportService = {

	async exportEml(c, params, userId) {
		const emailId = Number(params?.emailId);
		if (!Number.isInteger(emailId) || emailId <= 0) {
			throw new BizError(t('emailNotExist'), 404);
		}

		const emailRow = await orm(c)
			.select()
			.from(email)
			.where(and(eq(email.emailId, emailId), eq(email.userId, userId)))
			.get();

		if (!emailRow) {
			throw new BizError(t('emailNotExist'), 404);
		}

		const attachments = await loadSingleEmailAttachments(c, emailRow.emailId);
		const eml = buildEml(emailRow, attachments);
		const filename = `${sanitizeDownloadFilename(emailRow.subject, `email-${emailRow.emailId}`)}.eml`;

		return { eml, filename };
	},

	async countMbox(c, params, userId) {
		const scope = await resolveScopeQuery(c, params, userId);
		const row = await c.env.db
			.prepare(
				`SELECT COUNT(*) AS total, COALESCE(SUM(att_bytes), 0) AS total_att_bytes
				 FROM (
					SELECT e.email_id,
						COALESCE((SELECT SUM(COALESCE(a.size, 0)) FROM attachments a WHERE a.email_id = e.email_id), 0) AS att_bytes
					${scope.fromClause} ${scope.whereClause}
				 )`
			)
			.bind(...scope.bindings)
			.first();

		const total = Number(row?.total || 0);
		const totalAttBytes = Number(row?.total_att_bytes || 0);
		const minFilesByCount = total === 0 ? 0 : Math.ceil(total / MAX_MBOX_PAGE_SIZE);
		const minFilesByBytes = total === 0 ? 0 : Math.max(1, Math.ceil(totalAttBytes / MAX_MBOX_ATT_BYTES));
		const minFiles = total === 0 ? 0 : Math.max(minFilesByCount, minFilesByBytes);

		return {
			total,
			totalAttBytes,
			pageSize: MAX_MBOX_PAGE_SIZE,
			maxAttBytes: MAX_MBOX_ATT_BYTES,
			minFiles,
			totalPages: minFiles,
			scopeName: scope.scopeName
		};
	},

	async exportMbox(c, params, userId) {
		let afterId = Number(params?.afterId) || 0;
		if (!Number.isFinite(afterId) || afterId < 0) afterId = 0;
		let part = Number(params?.part) || 1;
		if (!Number.isFinite(part) || part < 1) part = 1;
		let size = Number(params?.size) || MAX_MBOX_PAGE_SIZE;
		if (!Number.isFinite(size) || size < 1) size = 1;
		if (size > MAX_MBOX_PAGE_SIZE) size = MAX_MBOX_PAGE_SIZE;

		const scope = await resolveScopeQuery(c, params, userId);

		const [totalRow, rowsRes] = await Promise.all([
			c.env.db
				.prepare(`SELECT COUNT(*) AS total ${scope.fromClause} ${scope.whereClause}`)
				.bind(...scope.bindings)
				.first(),
			c.env.db
				.prepare(
					`SELECT e.*,
						COALESCE((SELECT SUM(COALESCE(a.size, 0)) FROM attachments a WHERE a.email_id = e.email_id), 0) AS att_bytes
					 ${scope.fromClause} ${scope.whereClause} AND e.email_id > ?
					 ORDER BY e.email_id ASC
					 LIMIT ?`
				)
				.bind(...scope.bindings, afterId, size + 1)
				.all()
		]);

		const total = Number(totalRow?.total || 0);
		const candidates = rowsRes.results || [];
		const selectedRows = [];
		let runningAttBytes = 0;

		for (let i = 0; i < candidates.length; i++) {
			const raw = candidates[i];
			const rowAttBytes = Math.max(0, Number(raw.att_bytes || 0));
			if (i > 0 && (selectedRows.length >= size || runningAttBytes + rowAttBytes > MAX_MBOX_ATT_BYTES)) {
				break;
			}
			selectedRows.push(raw);
			runningAttBytes += rowAttBytes;
		}

		const hasMore = selectedRows.length < candidates.length;
		const emails = selectedRows.map(mapRow);
		const nextAfterId = hasMore && emails.length > 0 ? String(emails[emails.length - 1].emailId) : '';

		let idx = 0;
		const stream = new ReadableStream({
			async pull(controller) {
				if (idx >= emails.length) {
					controller.close();
					return;
				}
				const row = emails[idx++];
				const attachments = await loadSingleEmailAttachments(c, row.emailId);
				const eml = buildEml(row, attachments);
				const entry = formatMboxrdEntry(eml, row.sendEmail || 'MAILER-DAEMON', row.createTime);
				controller.enqueue(textEncoder.encode(entry));
			}
		});

		const suffix = (hasMore || afterId > 0 || part > 1) ? `-part${part}` : '';
		const filename = `${scope.scopeName}${suffix}.mbox`;

		if (afterId === 0 && part === 1) {
			await auditService.record(c, {
				userId,
				actorId: userId,
				action: 'export_mbox',
				target: scope.scopeName,
				detail: { count: emails.length, total }
			});
		}

		return {
			stream,
			filename,
			count: emails.length,
			total,
			nextAfterId
		};
	}
};

export default exportService;
