import { attConst, emailConst } from '../const/entity-const';

const textEncoder = new TextEncoder();

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n) {
	return String(n).padStart(2, '0');
}

function parseUtcDate(raw) {
	if (!raw) return new Date();
	if (raw instanceof Date) return raw;
	const str = String(raw).trim();
	// SQLite CURRENT_TIMESTAMP format: "YYYY-MM-DD HH:mm:ss" (UTC)
	if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
		const d = new Date(str.replace(' ', 'T') + 'Z');
		if (!Number.isNaN(d.getTime())) return d;
	}
	const d = new Date(str);
	return Number.isNaN(d.getTime()) ? new Date() : d;
}

export function formatRfc5322Date(raw) {
	const d = parseUtcDate(raw);
	return `${DAYS[d.getUTCDay()]}, ${pad2(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} +0000`;
}

export function formatMboxFromDate(raw) {
	const d = parseUtcDate(raw);
	const dayNum = String(d.getUTCDate()).padStart(2, ' ');
	return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${dayNum} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
}

export function bytesToBase64(bytes) {
	const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
	const chunkSize = 0x8000;
	let binary = '';
	for (let i = 0; i < arr.length; i += chunkSize) {
		const slice = arr.subarray(i, i + chunkSize);
		binary += String.fromCharCode(...slice);
	}
	return btoa(binary);
}

export function wrapBase64(b64, lineLength = 76) {
	if (!b64) return '';
	const lines = [];
	for (let i = 0; i < b64.length; i += lineLength) {
		lines.push(b64.slice(i, i + lineLength));
	}
	return lines.join('\r\n');
}

export function textToBase64Wrapped(str) {
	return wrapBase64(bytesToBase64(textEncoder.encode(String(str || ''))), 76);
}

function stripHeaderCtl(str) {
	return String(str || '').replace(/[\r\n\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, ' ').trim();
}

/**
 * RFC 2047 UTF-8 Base64 header encoding for non-ASCII strings.
 * Splits cleanly on Unicode code points so no multi-byte UTF-8 sequence is broken.
 */
export function encodeRfc2047(raw) {
	const clean = stripHeaderCtl(raw);
	if (!clean) return '';
	if (/^[\x20-\x7E]*$/.test(clean) && !clean.includes('=?')) {
		return clean;
	}

	const words = [];
	let current = '';
	let currentBytes = 0;

	for (const ch of clean) {
		const chBytes = textEncoder.encode(ch).byteLength;
		if (currentBytes + chBytes > 42 && current) {
			words.push(`=?UTF-8?B?${bytesToBase64(textEncoder.encode(current))}?=`);
			current = ch;
			currentBytes = chBytes;
		} else {
			current += ch;
			currentBytes += chBytes;
		}
	}
	if (current) {
		words.push(`=?UTF-8?B?${bytesToBase64(textEncoder.encode(current))}?=`);
	}

	return words.join('\r\n ');
}

function formatSingleAddress(address, name = '') {
	const cleanAddr = stripHeaderCtl(address).replace(/[<>]/g, '');
	if (!cleanAddr) return '';
	const cleanName = stripHeaderCtl(name);
	if (!cleanName || cleanName.toLowerCase() === cleanAddr.toLowerCase()) {
		return `<${cleanAddr}>`;
	}
	if (/^[\x20-\x7E]*$/.test(cleanName) && !cleanName.includes('=?')) {
		const escaped = cleanName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
		return `"${escaped}" <${cleanAddr}>`;
	}
	return `${encodeRfc2047(cleanName)} <${cleanAddr}>`;
}

function parseAddressJson(rawJson) {
	if (!rawJson) return [];
	try {
		const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
		if (!Array.isArray(parsed)) return [];
		return parsed
			.map(item => {
				if (typeof item === 'string') return { address: item.trim(), name: '' };
				if (item && typeof item === 'object') {
					return {
						address: String(item.address || '').trim(),
						name: String(item.name || '').trim()
					};
				}
				return null;
			})
			.filter(x => x && x.address);
	} catch (_) {
		return [];
	}
}

function formatAddressList(list) {
	return list
		.map(item => formatSingleAddress(item.address, item.name))
		.filter(Boolean)
		.join(', ');
}

function escapeRegExp(str) {
	return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeFilenameParam(filename) {
	const clean = stripHeaderCtl(filename || 'attachment.bin').replace(/["\\]/g, '_');
	return encodeRfc2047(clean) || 'attachment.bin';
}

function makeBoundary(prefix) {
	return `----=_LacaMail_${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

function buildTextPart(text) {
	return [
		'Content-Type: text/plain; charset="UTF-8"',
		'Content-Transfer-Encoding: base64',
		'',
		textToBase64Wrapped(text)
	].join('\r\n');
}

function buildHtmlPart(html) {
	return [
		'Content-Type: text/html; charset="UTF-8"',
		'Content-Transfer-Encoding: base64',
		'',
		textToBase64Wrapped(html)
	].join('\r\n');
}

/**
 * Rebuild an RFC 5322 / MIME .eml message from a stored email row + attachment binaries.
 * @param {object} emailRow
 * @param {Array<{ key, filename, mimeType, contentId, type, bytes: Uint8Array }>} attachments
 */
export function buildEml(emailRow, attachments = []) {
	const headers = [];

	const fromHeader = formatSingleAddress(emailRow.sendEmail || 'unknown@local', emailRow.name || '');
	if (fromHeader) headers.push(`From: ${fromHeader}`);

	let toList = parseAddressJson(emailRow.recipient);
	if (toList.length === 0 && emailRow.toEmail) {
		toList = [{ address: emailRow.toEmail, name: emailRow.toName || '' }];
	}
	const toHeader = formatAddressList(toList);
	if (toHeader) headers.push(`To: ${toHeader}`);

	const ccList = parseAddressJson(emailRow.cc);
	const ccHeader = formatAddressList(ccList);
	if (ccHeader) headers.push(`Cc: ${ccHeader}`);

	// Never write Bcc for received emails (strict privacy rule)
	if (emailRow.type === emailConst.type.SEND) {
		const bccList = parseAddressJson(emailRow.bcc);
		const bccHeader = formatAddressList(bccList);
		if (bccHeader) headers.push(`Bcc: ${bccHeader}`);
	}

	const subjectHeader = encodeRfc2047(emailRow.subject || '');
	headers.push(`Subject: ${subjectHeader}`);
	headers.push(`Date: ${formatRfc5322Date(emailRow.createTime)}`);

	const rawMsgId = stripHeaderCtl(emailRow.messageId || '');
	const messageId = rawMsgId
		? (rawMsgId.startsWith('<') && rawMsgId.endsWith('>') ? rawMsgId : `<${rawMsgId}>`)
		: `<email-${emailRow.emailId || Date.now()}@lacamail.local>`;
	headers.push(`Message-ID: ${messageId}`);

	const inReplyTo = stripHeaderCtl(emailRow.inReplyTo || '');
	if (inReplyTo) {
		headers.push(`In-Reply-To: ${inReplyTo.startsWith('<') ? inReplyTo : `<${inReplyTo}>`}`);
	}

	const references = stripHeaderCtl(emailRow.relation || '');
	if (references) {
		headers.push(`References: ${references}`);
	}

	headers.push('MIME-Version: 1.0');

	const embedAtts = attachments.filter(a => a.type === attConst.type.EMBED && a.bytes && a.bytes.byteLength > 0);
	const regularAtts = attachments.filter(a => a.type !== attConst.type.EMBED && a.bytes && a.bytes.byteLength > 0);

	const rawText = String(emailRow.text || '');
	let rawHtml = String(emailRow.content || '');

	// Rewrite stored {{domain}}attachments/... references back to cid:... for embedded images
	const preparedEmbeds = embedAtts.map((att, idx) => {
		const cleanCid = stripHeaderCtl(att.contentId || `embed-${idx + 1}@lacamail.local`).replace(/^<|>$/g, '');
		if (rawHtml && att.key) {
			const escapedKey = escapeRegExp(att.key);
			const keyPattern = new RegExp(`(?:\\{\\{domain\\}\\}|https?:\\/\\/[^"'\\s>]+\\/|\\/)?${escapedKey}`, 'g');
			rawHtml = rawHtml.replace(keyPattern, `cid:${cleanCid}`);
		}
		return { ...att, cleanCid };
	});

	// 1. Build body part (text / html / multipart/alternative)
	let bodyHeaders = '';
	let bodyContent = '';

	if (rawText && rawHtml) {
		const altBoundary = makeBoundary('alt');
		bodyHeaders = `Content-Type: multipart/alternative; boundary="${altBoundary}"`;
		bodyContent = [
			`--${altBoundary}`,
			buildTextPart(rawText),
			`--${altBoundary}`,
			buildHtmlPart(rawHtml),
			`--${altBoundary}--`
		].join('\r\n');
	} else if (rawHtml) {
		bodyHeaders = 'Content-Type: text/html; charset="UTF-8"\r\nContent-Transfer-Encoding: base64';
		bodyContent = textToBase64Wrapped(rawHtml);
	} else {
		bodyHeaders = 'Content-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64';
		bodyContent = textToBase64Wrapped(rawText);
	}

	// 2. Wrap with multipart/related if embedded CID images exist
	if (preparedEmbeds.length > 0) {
		const relBoundary = makeBoundary('rel');
		const parts = [
			`--${relBoundary}\r\n${bodyHeaders}\r\n\r\n${bodyContent}`
		];
		for (const emb of preparedEmbeds) {
			const mime = stripHeaderCtl(emb.mimeType || 'image/png') || 'image/png';
			const encodedName = sanitizeFilenameParam(emb.filename || `${emb.cleanCid}.png`);
			parts.push([
				`--${relBoundary}`,
				`Content-Type: ${mime}; name="${encodedName}"`,
				`Content-Transfer-Encoding: base64`,
				`Content-ID: <${emb.cleanCid}>`,
				`Content-Disposition: inline; filename="${encodedName}"`,
				'',
				wrapBase64(bytesToBase64(emb.bytes), 76)
			].join('\r\n'));
		}
		parts.push(`--${relBoundary}--`);
		bodyHeaders = `Content-Type: multipart/related; boundary="${relBoundary}"`;
		bodyContent = parts.join('\r\n');
	}

	// 3. Wrap with multipart/mixed if regular attachments exist
	if (regularAtts.length > 0) {
		const mixBoundary = makeBoundary('mix');
		const parts = [
			`--${mixBoundary}\r\n${bodyHeaders}\r\n\r\n${bodyContent}`
		];
		for (const att of regularAtts) {
			const mime = stripHeaderCtl(att.mimeType || 'application/octet-stream') || 'application/octet-stream';
			const encodedName = sanitizeFilenameParam(att.filename || 'attachment.bin');
			parts.push([
				`--${mixBoundary}`,
				`Content-Type: ${mime}; name="${encodedName}"`,
				`Content-Transfer-Encoding: base64`,
				`Content-Disposition: attachment; filename="${encodedName}"`,
				'',
				wrapBase64(bytesToBase64(att.bytes), 76)
			].join('\r\n'));
		}
		parts.push(`--${mixBoundary}--`);
		bodyHeaders = `Content-Type: multipart/mixed; boundary="${mixBoundary}"`;
		bodyContent = parts.join('\r\n');
	}

	return `${headers.join('\r\n')}\r\n${bodyHeaders}\r\n\r\n${bodyContent}\r\n`;
}

/**
 * Format a single EML string as an mboxrd entry:
 * - Leading "From <sender> <UTC asctime>\n"
 * - Escape any line matching /^>*From / -> ">" + match (mboxrd reversible quoting)
 * - Trailing blank line separator
 */
export function formatMboxrdEntry(emlString, senderEmail = 'MAILER-DAEMON', createTime = null) {
	const safeSender = stripHeaderCtl(senderEmail || 'MAILER-DAEMON').replace(/\s+/g, '') || 'MAILER-DAEMON';
	const fromLine = `From ${safeSender} ${formatMboxFromDate(createTime)}`;
	const lfBody = String(emlString || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
	const escapedBody = lfBody.replace(/^(>*From )/gm, '>$1');
	const trimmed = escapedBody.endsWith('\n') ? escapedBody : `${escapedBody}\n`;
	return `${fromLine}\n${trimmed}\n`;
}

export default {
	encodeRfc2047,
	formatRfc5322Date,
	formatMboxFromDate,
	bytesToBase64,
	wrapBase64,
	buildEml,
	formatMboxrdEntry
};
