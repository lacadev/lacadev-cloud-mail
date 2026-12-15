import KvConst from '../const/kv-const';
import { settingConst } from '../const/entity-const';
import emailService from './email-service';
import settingService from './setting-service';
import roleService from './role-service';
import permService from './perm-service';
import emailUtils from '../utils/email-utils';
import rateLimit, { AUTO_REPLY_DAILY_LIMIT } from '../utils/rate-limit';

const AUTO_REPLY_DEDUP_TTL_SECONDS = 4 * 24 * 60 * 60; // 4 days

const IGNORED_LOCAL_PART_REGEX = /^(no-?reply|donotreply|do-not-reply|mailer-daemon|postmaster|bounces?|auto-?reply|notifications?)([+._-].*)?$/i;

function getHeaderValues(headers, targetName) {
	if (!headers) return [];
	const lowerTarget = targetName.toLowerCase();

	if (Array.isArray(headers)) {
		return headers
			.filter(h => String(h?.key || h?.name || '').toLowerCase() === lowerTarget)
			.map(h => String(h?.value || '').trim())
			.filter(Boolean);
	}

	if (typeof headers.get === 'function') {
		const val = headers.get(targetName) || headers.get(lowerTarget);
		return val ? [String(val).trim()] : [];
	}

	if (typeof headers === 'object') {
		const vals = [];
		for (const [k, v] of Object.entries(headers)) {
			if (k.toLowerCase() === lowerTarget && v !== undefined && v !== null) {
				if (Array.isArray(v)) {
					vals.push(...v.map(item => String(item || '').trim()).filter(Boolean));
				} else {
					const s = String(v).trim();
					if (s) vals.push(s);
				}
			}
		}
		return vals;
	}

	return [];
}

function getHeader(headers, targetName) {
	return getHeaderValues(headers, targetName)[0] || '';
}

function extractDomainFromParam(rawVal) {
	if (!rawVal) return '';
	const cleaned = String(rawVal)
		.trim()
		.replace(/^["'<]+|["'>]+$/g, '')
		.replace(/\.$/, '')
		.toLowerCase();
	if (!cleaned) return '';
	const atIdx = cleaned.lastIndexOf('@');
	return atIdx > -1 ? cleaned.slice(atIdx + 1) : cleaned;
}

function extractParamValue(clause, paramName) {
	const regex = new RegExp(`(?:^|[\\s(])${paramName}\\s*=\\s*(?:"([^"]+)"|<([^>]+)>|([^\\s;()]+))`, 'i');
	const match = clause.match(regex);
	if (!match) return '';
	return match[1] || match[2] || match[3] || '';
}

/**
 * Verify ONLY the top-most Authentication-Results header (added by our receiving edge):
 * 1. Expected authserv-id must be configured (otherwise returns false).
 * 2. Top-most header's authserv-id must match expectedAuthServId.
 * 3. A passing clause (spf=pass with smtp.mailfrom=... OR dmarc=pass with header.from=...)
 *    must match the sender's domain.
 */
export function hasPassingAuthResults(headers, { senderEmail = '', authServId = '' } = {}) {
	const expectedAuthServId = String(authServId || '').trim().toLowerCase();
	if (!expectedAuthServId) {
		return false;
	}

	const senderDomain = String(emailUtils.getDomain(senderEmail || '') || '').trim().toLowerCase();
	if (!senderDomain) {
		return false;
	}

	// Only trust the top-most Authentication-Results header (index 0)
	const topHeader = getHeaderValues(headers, 'authentication-results')[0];
	if (!topHeader) {
		return false;
	}

	const firstSemi = topHeader.indexOf(';');
	if (firstSemi === -1) {
		return false;
	}

	const rawAuthServ = topHeader
		.slice(0, firstSemi)
		.replace(/\([^)]*\)/g, '')
		.trim()
		.split(/\s+/)[0]
		?.toLowerCase() || '';

	if (!rawAuthServ || rawAuthServ !== expectedAuthServId) {
		return false;
	}

	const clauses = topHeader.slice(firstSemi + 1).split(';');
	for (const rawClause of clauses) {
		const clause = rawClause.replace(/\([^)]*\)/g, ' ').trim();
		if (!clause) continue;

		if (/\bspf=pass\b/i.test(clause)) {
			const mailfromVal = extractParamValue(clause, 'smtp\\.mailfrom');
			if (extractDomainFromParam(mailfromVal) === senderDomain) {
				return true;
			}
		}

		if (/\bdmarc=pass\b/i.test(clause)) {
			const headerFromVal = extractParamValue(clause, 'header\\.from');
			if (extractDomainFromParam(headerFromVal) === senderDomain) {
				return true;
			}
		}
	}

	return false;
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

export function shouldAutoReply({ headers, senderEmail, recipientEmail, userRow, isSpam = false, isInternal = false, authServId = '', nowMs = Date.now() }) {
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

	// External inbound emails must pass top-most trusted Authentication-Results SPF/DMARC with matching domain
	if (!isInternal && !hasPassingAuthResults(headers, { senderEmail: sender, authServId })) {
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
	hasPassingAuthResults,

	async maybeSendAutoReply(c, { userRow, accountRow, incomingEmail, headers, isSpam = false, isInternal = false, nowMs = Date.now(), dailyLimit = AUTO_REPLY_DAILY_LIMIT }) {
		if (!userRow || !accountRow || !incomingEmail) {
			return false;
		}

		const senderEmail = String(incomingEmail.sendEmail || '').trim().toLowerCase();
		const recipientEmail = String(accountRow.email || incomingEmail.toEmail || '').trim().toLowerCase();
		const authServId = String(c.env?.auth_serv_id || '').trim();

		if (!shouldAutoReply({
			headers,
			senderEmail,
			recipientEmail,
			userRow,
			isSpam,
			isInternal,
			authServId,
			nowMs
		})) {
			return false;
		}

		// Respect system send switch, role sendType, role email:send permission, domain permission, and role quota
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
			if (roleRow.sendCount && Number(userRow.sendCount || 0) + 1 > roleRow.sendCount) {
				return false;
			}
		}

		const dedupKey = `${KvConst.AUTO_REPLY}${userRow.userId}:${senderEmail}`;
		const alreadySent = await c.env.kv.get(dedupKey);
		if (alreadySent) {
			return false;
		}

		// Enforce dedicated daily auto-reply cap per user (default 50/day) using atomic D1 counter
		const daily = await rateLimit.consumeAutoReplyDaily(c, userRow.userId, nowMs, dailyLimit);
		if (!daily.allowed) {
			console.warn(`[auto-reply] daily limit reached for user ${userRow.userId} (${daily.count}/${dailyLimit})`);
			return false;
		}

		// Mark dedup key before sending to prevent duplicate replies on concurrent messages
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
