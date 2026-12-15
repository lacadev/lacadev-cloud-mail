import KvConst from '../const/kv-const';
import { settingConst } from '../const/entity-const';
import emailService from './email-service';
import settingService from './setting-service';
import roleService from './role-service';
import permService from './perm-service';
import emailUtils from '../utils/email-utils';

const AUTO_REPLY_DEDUP_TTL_SECONDS = 4 * 24 * 60 * 60; // 4 days

const IGNORED_LOCAL_PART_REGEX = /^(no-?reply|donotreply|do-not-reply|mailer-daemon|postmaster|bounces?|auto-?reply|notifications?)([+._-].*)?$/i;

function getHeader(headers, targetName) {
	if (!headers) return '';
	const lowerTarget = targetName.toLowerCase();

	if (Array.isArray(headers)) {
		const found = headers.find(h => String(h?.key || h?.name || '').toLowerCase() === lowerTarget);
		return found ? String(found.value || '').trim() : '';
	}

	if (typeof headers.get === 'function') {
		return String(headers.get(targetName) || headers.get(lowerTarget) || '').trim();
	}

	if (typeof headers === 'object') {
		for (const [k, v] of Object.entries(headers)) {
			if (k.toLowerCase() === lowerTarget) {
				return String(v || '').trim();
			}
		}
	}

	return '';
}

function escapeHtml(str) {
	return String(str || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function toUtcDateStr(nowMs = Date.now()) {
	return new Date(nowMs).toISOString().slice(0, 10);
}

export function shouldAutoReply({ headers, senderEmail, recipientEmail, userRow, isSpam = false, nowMs = Date.now() }) {
	if (!userRow || Number(userRow.autoReplyEnabled) !== 1) {
		return false;
	}

	const body = String(userRow.autoReplyBody || '').trim();
	if (!body) {
		return false;
	}

	if (isSpam) {
		return false;
	}

	const sender = String(senderEmail || '').trim().toLowerCase();
	const recipient = String(recipientEmail || '').trim().toLowerCase();
	if (!sender || !sender.includes('@')) {
		return false;
	}

	if (recipient && sender === recipient) {
		return false;
	}

	// Check date range in UTC YYYY-MM-DD
	const today = toUtcDateStr(nowMs);
	const start = String(userRow.autoReplyStart || '').trim();
	const end = String(userRow.autoReplyEnd || '').trim();
	if (start && today < start) {
		return false;
	}
	if (end && today > end) {
		return false;
	}

	// Ignore automated / mailing-list headers (RFC 3834)
	const autoSubmitted = getHeader(headers, 'auto-submitted').toLowerCase();
	if (autoSubmitted && autoSubmitted !== 'no') {
		return false;
	}

	const listId = getHeader(headers, 'list-id');
	if (listId) {
		return false;
	}

	const precedence = getHeader(headers, 'precedence').toLowerCase();
	if (precedence && /\b(bulk|list|junk|auto_reply)\b/.test(precedence)) {
		return false;
	}

	const suppress = getHeader(headers, 'x-auto-response-suppress').toLowerCase();
	if (suppress && /\b(all|oof)\b/.test(suppress)) {
		return false;
	}

	// Ignore noreply / mailer-daemon senders
	const localPart = sender.split('@')[0] || '';
	if (IGNORED_LOCAL_PART_REGEX.test(localPart)) {
		return false;
	}

	return true;
}

const autoReplyService = {
	shouldAutoReply,

	async maybeSendAutoReply(c, { userRow, accountRow, incomingEmail, headers, isSpam = false, nowMs = Date.now() }) {
		if (!userRow || !accountRow || !incomingEmail) {
			return false;
		}

		const senderEmail = String(incomingEmail.sendEmail || '').trim().toLowerCase();
		const recipientEmail = String(accountRow.email || incomingEmail.toEmail || '').trim().toLowerCase();

		if (!shouldAutoReply({
			headers,
			senderEmail,
			recipientEmail,
			userRow,
			isSpam,
			nowMs
		})) {
			return false;
		}

		// Respect system send switch, role sendType, role email:send permission, and domain permission
		const { send, domainList } = await settingService.query(c);
		if (send === settingConst.send.CLOSE) {
			return false;
		}

		const isInternalSender = domainList.includes('@' + emailUtils.getDomain(senderEmail));
		if (c.env.admin !== userRow.email) {
			const [roleRow, permKeys] = await Promise.all([
				roleService.selectById(c, userRow.type),
				permService.userPermKeys(c, userRow.userId)
			]);
			if (!permKeys.includes('email:send')) {
				return false;
			}
			if (!roleRow || roleRow.sendType === 'ban') {
				return false;
			}
			if (roleRow.sendType === 'internal' && !isInternalSender) {
				return false;
			}
			if (!roleService.hasAvailDomainPerm(roleRow.availDomain, accountRow.email)) {
				return false;
			}
		}

		const dedupKey = `${KvConst.AUTO_REPLY}${userRow.userId}:${senderEmail}`;
		const alreadySent = await c.env.kv.get(dedupKey);
		if (alreadySent) {
			return false;
		}

		// Mark dedup key first to prevent duplicate replies on concurrent messages
		await c.env.kv.put(dedupKey, '1', { expirationTtl: AUTO_REPLY_DEDUP_TTL_SECONDS });

		const bodyText = String(userRow.autoReplyBody || '').trim();
		const replySubject = String(userRow.autoReplySubject || '').trim()
			|| `Re: ${incomingEmail.subject || ''}`.trim();
		const bodyHtml = `<div style="white-space: pre-wrap;">${escapeHtml(bodyText)}</div>`;

		try {
			await emailService.send(
				c,
				{
					accountId: accountRow.accountId,
					name: accountRow.name || emailUtils.getName(accountRow.email),
					sendType: 'reply',
					emailId: incomingEmail.emailId,
					receiveEmail: [senderEmail],
					subject: replySubject,
					text: bodyText,
					content: bodyHtml,
					attachments: []
				},
				userRow.userId,
				{ isAutoReply: true }
			);
			return true;
		} catch (err) {
			await c.env.kv.delete(dedupKey);
			if (err?.code === 403) {
				return false;
			}
			console.error('Auto-reply send failed:', err);
			return false;
		}
	}
};

export default autoReplyService;
