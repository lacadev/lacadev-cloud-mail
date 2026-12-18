import orm from '../entity/orm';
import filterRule from '../entity/filter-rule';
import email from '../entity/email';
import account from '../entity/account';
import label from '../entity/label';
import { att } from '../entity/att';
import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { attConst, emailConst, isDel } from '../const/entity-const';
import verifyUtils from '../utils/verify-utils';
import labelService from './label-service';
import emailService from './email-service';
import { t } from '../i18n/i18n';

export const MAX_FILTER_RULES_PER_USER = 30;
export const MAX_RULE_NAME_LENGTH = 60;
export const MAX_MATCH_TEXT_LENGTH = 200;

const ALLOWED_MATCH_KEYS = new Set(['from', 'to', 'subject', 'body', 'hasAttachment', 'accountId']);
const ALLOWED_ACTION_KEYS = new Set([
	'labelIds',
	'markRead',
	'star',
	'archive',
	'moveToSpam',
	'moveToTrash',
	'forwardTo',
	'stopProcessing'
]);

function isPlainObject(val) {
	return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function toUtcSqlTimestamp(ms = Date.now()) {
	return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

function parseJsonOrObject(raw, fallback = {}) {
	if (raw === undefined || raw === null || raw === '') return fallback;
	if (typeof raw === 'string') {
		try {
			const parsed = JSON.parse(raw);
			return isPlainObject(parsed) ? parsed : null;
		} catch (_) {
			return null;
		}
	}
	return isPlainObject(raw) ? raw : null;
}

function escapeHtmlText(text) {
	return String(text || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function stripHtmlToText(html) {
	return String(html || '')
		.replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<script[\s\S]*?<\/script>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function extractRecipientSearchText(emailRow) {
	const parts = [];
	if (emailRow.toEmail) parts.push(String(emailRow.toEmail));
	if (emailRow.toName) parts.push(String(emailRow.toName));
	for (const rawJson of [emailRow.recipient, emailRow.cc]) {
		if (!rawJson) continue;
		try {
			const list = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
			if (Array.isArray(list)) {
				for (const item of list) {
					if (typeof item === 'string') {
						parts.push(item);
					} else if (item && typeof item === 'object') {
						if (item.address) parts.push(String(item.address));
						if (item.name) parts.push(String(item.name));
					}
				}
			}
		} catch (_) {
			parts.push(String(rawJson));
		}
	}
	return parts.join(' ').toLowerCase();
}

export function isAutoSubmittedHeaders(headers = []) {
	if (!Array.isArray(headers)) return false;
	for (const h of headers) {
		const key = String(h?.key || h?.name || '').trim().toLowerCase();
		const val = String(h?.value || '').trim().toLowerCase();
		if (!key) continue;
		if (key === 'auto-submitted' && val && val !== 'no') {
			return true;
		}
		if (key === 'list-id' && val) {
			return true;
		}
		if (key === 'precedence' && /\b(bulk|junk|list|auto_reply)\b/.test(val)) {
			return true;
		}
		if (key === 'x-auto-response-suppress' && val) {
			return true;
		}
		if (key === 'x-loop' && val) {
			return true;
		}
	}
	return false;
}

export function evaluateRuleMatch(match, emailRow, hasAttachment = false) {
	if (!match || typeof match !== 'object') return false;

	let hasCondition = false;

	if (match.accountId && Number(match.accountId) > 0) {
		hasCondition = true;
		if (Number(emailRow.accountId) !== Number(match.accountId)) {
			return false;
		}
	}

	if (match.from) {
		hasCondition = true;
		const needle = String(match.from).toLowerCase();
		const haystack = `${emailRow.sendEmail || ''} ${emailRow.name || ''}`.toLowerCase();
		if (!haystack.includes(needle)) {
			return false;
		}
	}

	if (match.to) {
		hasCondition = true;
		const needle = String(match.to).toLowerCase();
		const haystack = extractRecipientSearchText(emailRow);
		if (!haystack.includes(needle)) {
			return false;
		}
	}

	if (match.subject) {
		hasCondition = true;
		const needle = String(match.subject).toLowerCase();
		const haystack = String(emailRow.subject || '').toLowerCase();
		if (!haystack.includes(needle)) {
			return false;
		}
	}

	if (match.body) {
		hasCondition = true;
		const needle = String(match.body).toLowerCase();
		const textBody = String(emailRow.text || '').toLowerCase();
		const htmlText = stripHtmlToText(emailRow.content || '').toLowerCase();
		if (!textBody.includes(needle) && !htmlText.includes(needle)) {
			return false;
		}
	}

	if (match.hasAttachment) {
		hasCondition = true;
		if (!hasAttachment) {
			return false;
		}
	}

	return hasCondition;
}

async function validateMatch(c, rawMatch, userId) {
	const parsed = parseJsonOrObject(rawMatch, null);
	if (!parsed) {
		throw new BizError(t('invalidFilterRule'));
	}
	for (const key of Object.keys(parsed)) {
		if (!ALLOWED_MATCH_KEYS.has(key)) {
			throw new BizError(t('invalidFilterRule'));
		}
	}

	const clean = {
		from: '',
		to: '',
		subject: '',
		body: '',
		hasAttachment: false,
		accountId: 0
	};

	for (const field of ['from', 'to', 'subject', 'body']) {
		if (parsed[field] !== undefined && parsed[field] !== null) {
			if (typeof parsed[field] !== 'string') {
				throw new BizError(t('invalidFilterRule'));
			}
			const trimmed = parsed[field].trim();
			if (trimmed.length > MAX_MATCH_TEXT_LENGTH) {
				throw new BizError(t('filterRuleValueTooLong'));
			}
			clean[field] = trimmed;
		}
	}

	if (parsed.hasAttachment !== undefined) {
		if (typeof parsed.hasAttachment !== 'boolean') {
			throw new BizError(t('invalidFilterRule'));
		}
		clean.hasAttachment = parsed.hasAttachment;
	}

	if (parsed.accountId !== undefined && parsed.accountId !== null && parsed.accountId !== '' && Number(parsed.accountId) !== 0) {
		const accId = Number(parsed.accountId);
		if (!Number.isInteger(accId) || accId < 0) {
			throw new BizError(t('invalidFilterRule'));
		}
		const accRow = await orm(c)
			.select({ accountId: account.accountId })
			.from(account)
			.where(and(eq(account.accountId, accId), eq(account.userId, userId)))
			.get();
		if (!accRow) {
			throw new BizError(t('accountNotExist'));
		}
		clean.accountId = accId;
	}

	const hasAny = Boolean(clean.from || clean.to || clean.subject || clean.body || clean.hasAttachment || clean.accountId > 0);
	if (!hasAny) {
		throw new BizError(t('emptyFilterRuleCondition'));
	}

	return clean;
}

async function validateAction(c, rawAction, userId) {
	const parsed = parseJsonOrObject(rawAction, null);
	if (!parsed) {
		throw new BizError(t('invalidFilterRule'));
	}
	for (const key of Object.keys(parsed)) {
		if (!ALLOWED_ACTION_KEYS.has(key)) {
			throw new BizError(t('invalidFilterRule'));
		}
	}

	const clean = {
		labelIds: [],
		markRead: false,
		star: false,
		archive: false,
		moveToSpam: false,
		moveToTrash: false,
		forwardTo: '',
		stopProcessing: false
	};

	if (parsed.labelIds !== undefined) {
		if (!Array.isArray(parsed.labelIds)) {
			throw new BizError(t('invalidFilterRule'));
		}
		const uniqueIds = [];
		for (const item of parsed.labelIds) {
			const id = Number(item);
			if (!Number.isInteger(id) || id <= 0) {
				throw new BizError(t('invalidFilterRule'));
			}
			if (!uniqueIds.includes(id)) uniqueIds.push(id);
		}
		if (uniqueIds.length > 0) {
			await labelService.assertOwnedLabelIds(c, uniqueIds, userId);
		}
		clean.labelIds = uniqueIds;
	}

	for (const flag of ['markRead', 'star', 'archive', 'moveToSpam', 'moveToTrash', 'stopProcessing']) {
		if (parsed[flag] !== undefined) {
			if (typeof parsed[flag] !== 'boolean') {
				throw new BizError(t('invalidFilterRule'));
			}
			clean[flag] = parsed[flag];
		}
	}

	if (parsed.forwardTo !== undefined && parsed.forwardTo !== null && parsed.forwardTo !== '') {
		if (typeof parsed.forwardTo !== 'string') {
			throw new BizError(t('invalidFilterRule'));
		}
		const fwd = parsed.forwardTo.trim();
		if (fwd.length > MAX_MATCH_TEXT_LENGTH || !verifyUtils.isEmail(fwd)) {
			throw new BizError(t('notEmail'));
		}
		clean.forwardTo = fwd;
	}

	const hasAnyAction =
		clean.labelIds.length > 0 ||
		clean.markRead ||
		clean.star ||
		clean.archive ||
		clean.moveToSpam ||
		clean.moveToTrash ||
		Boolean(clean.forwardTo);

	if (!hasAnyAction) {
		throw new BizError(t('emptyFilterRuleAction'));
	}

	return clean;
}

function formatRuleRow(row) {
	return {
		ruleId: row.ruleId,
		userId: row.userId,
		name: row.name,
		enabled: Number(row.enabled) ? 1 : 0,
		sort: row.sort,
		matchJson: row.matchJson,
		actionJson: row.actionJson,
		match: parseJsonOrObject(row.matchJson, {}) || {},
		action: parseJsonOrObject(row.actionJson, {}) || {},
		createTime: row.createTime
	};
}

const filterRuleService = {

	async list(c, userId) {
		const rows = await orm(c)
			.select()
			.from(filterRule)
			.where(eq(filterRule.userId, userId))
			.orderBy(asc(filterRule.sort), asc(filterRule.ruleId))
			.all();
		return rows.map(formatRuleRow);
	},

	async selectByIdForUser(c, ruleId, userId) {
		const id = Number(ruleId);
		if (!Number.isInteger(id) || id <= 0) return null;
		return orm(c)
			.select()
			.from(filterRule)
			.where(and(eq(filterRule.ruleId, id), eq(filterRule.userId, userId)))
			.get();
	},

	async add(c, params, userId) {
		const name = String(params?.name || '').trim();
		if (!name) {
			throw new BizError(t('emptyFilterRuleName'));
		}
		if (name.length > MAX_RULE_NAME_LENGTH) {
			throw new BizError(t('filterRuleNameTooLong'));
		}

		const countRow = await orm(c)
			.select({ total: count() })
			.from(filterRule)
			.where(eq(filterRule.userId, userId))
			.get();

		const existingCount = Number(countRow?.total || 0);
		if (existingCount >= MAX_FILTER_RULES_PER_USER) {
			throw new BizError(t('filterRuleLimit'));
		}

		const match = await validateMatch(c, params?.match ?? params?.matchJson, userId);
		const action = await validateAction(c, params?.action ?? params?.actionJson, userId);
		const enabled = params?.enabled === undefined ? 1 : (Number(params.enabled) ? 1 : 0);

		const inserted = await orm(c)
			.insert(filterRule)
			.values({
				userId,
				name,
				enabled,
				sort: existingCount,
				matchJson: JSON.stringify(match),
				actionJson: JSON.stringify(action)
			})
			.returning()
			.get();

		return formatRuleRow(inserted);
	},

	async set(c, params, userId) {
		const id = Number(params?.ruleId);
		const existing = await this.selectByIdForUser(c, id, userId);
		if (!existing) {
			throw new BizError(t('filterRuleNotFound'));
		}

		const updateValues = {};

		if (params?.name !== undefined) {
			const name = String(params.name || '').trim();
			if (!name) {
				throw new BizError(t('emptyFilterRuleName'));
			}
			if (name.length > MAX_RULE_NAME_LENGTH) {
				throw new BizError(t('filterRuleNameTooLong'));
			}
			updateValues.name = name;
		}

		if (params?.enabled !== undefined) {
			updateValues.enabled = Number(params.enabled) ? 1 : 0;
		}

		if (params?.match !== undefined || params?.matchJson !== undefined) {
			const match = await validateMatch(c, params?.match ?? params?.matchJson, userId);
			updateValues.matchJson = JSON.stringify(match);
		}

		if (params?.action !== undefined || params?.actionJson !== undefined) {
			const action = await validateAction(c, params?.action ?? params?.actionJson, userId);
			updateValues.actionJson = JSON.stringify(action);
		}

		const updated = await orm(c)
			.update(filterRule)
			.set(updateValues)
			.where(and(eq(filterRule.ruleId, id), eq(filterRule.userId, userId)))
			.returning()
			.get();

		return formatRuleRow(updated);
	},

	async reorder(c, params, userId) {
		const rawIds = Array.isArray(params?.ruleIds) ? params.ruleIds : [];
		const orderedIds = [];
		for (const item of rawIds) {
			const id = Number(item);
			if (Number.isInteger(id) && id > 0 && !orderedIds.includes(id)) {
				orderedIds.push(id);
			}
		}
		if (orderedIds.length === 0) {
			return { updated: 0 };
		}

		const ownedRows = await orm(c)
			.select({ ruleId: filterRule.ruleId })
			.from(filterRule)
			.where(and(eq(filterRule.userId, userId), inArray(filterRule.ruleId, orderedIds)))
			.all();

		if (ownedRows.length !== orderedIds.length) {
			throw new BizError(t('filterRuleNotFound'));
		}

		const stmts = orderedIds.map((ruleId, idx) =>
			c.env.db
				.prepare(`UPDATE filter_rule SET sort = ? WHERE rule_id = ? AND user_id = ?`)
				.bind(idx, ruleId, userId)
		);
		await c.env.db.batch(stmts);
		return { updated: orderedIds.length };
	},

	async remove(c, params, userId) {
		const id = Number(params?.ruleId);
		const existing = await this.selectByIdForUser(c, id, userId);
		if (!existing) {
			throw new BizError(t('filterRuleNotFound'));
		}

		await orm(c)
			.delete(filterRule)
			.where(and(eq(filterRule.ruleId, id), eq(filterRule.userId, userId)))
			.run();

		return { deleted: 1 };
	},

	async testMatch(c, params, userId) {
		const match = await validateMatch(c, params?.match ?? params?.matchJson, userId);

		const recentEmails = await orm(c)
			.select()
			.from(email)
			.where(
				and(
					eq(email.userId, userId),
					eq(email.type, emailConst.type.RECEIVE),
					eq(email.isDel, isDel.NORMAL),
					ne(email.status, emailConst.status.SAVING),
					ne(email.status, emailConst.status.SCHEDULED)
				)
			)
			.orderBy(desc(email.emailId))
			.limit(50)
			.all();

		if (recentEmails.length === 0) {
			return { totalChecked: 0, matchedCount: 0 };
		}

		let attEmailIdSet = new Set();
		if (match.hasAttachment) {
			const emailIds = recentEmails.map(e => e.emailId);
			const attRows = await orm(c)
				.select({ emailId: att.emailId })
				.from(att)
				.where(and(inArray(att.emailId, emailIds), eq(att.type, attConst.type.ATT)))
				.all();
			attEmailIdSet = new Set(attRows.map(r => r.emailId));
		}

		let matchedCount = 0;
		for (const row of recentEmails) {
			if (evaluateRuleMatch(match, row, attEmailIdSet.has(row.emailId))) {
				matchedCount++;
			}
		}

		return {
			totalChecked: recentEmails.length,
			matchedCount
		};
	},

	/**
	 * Execute user's enabled filter rules on a newly saved incoming email.
	 * Errors inside individual rules are caught and logged so mail delivery is never lost.
	 */
	async applyRulesToIncomingEmail(c, { userRow, accountRow, emailRow, headers = [], hasAttachment = false, isSpam = false, isAutoReply = false, isFilterForward = false }) {
		if (!userRow?.userId || !accountRow?.accountId || !emailRow?.emailId) {
			return { matchedRules: 0, stopped: false };
		}
		if (isSpam || emailRow.folder === emailConst.folder.SPAM) {
			return { matchedRules: 0, stopped: false };
		}

		const userId = userRow.userId;
		const rules = await orm(c)
			.select()
			.from(filterRule)
			.where(and(eq(filterRule.userId, userId), eq(filterRule.enabled, 1)))
			.orderBy(asc(filterRule.sort), asc(filterRule.ruleId))
			.all();

		if (rules.length === 0) {
			return { matchedRules: 0, stopped: false };
		}

		let ownEmailsSet = null;
		const getOwnEmails = async () => {
			if (ownEmailsSet) return ownEmailsSet;
			const rows = await orm(c)
				.select({ email: account.email })
				.from(account)
				.where(eq(account.userId, userId))
				.all();
			ownEmailsSet = new Set(rows.map(r => String(r.email || '').trim().toLowerCase()).filter(Boolean));
			return ownEmailsSet;
		};

		let currentFolder = emailRow.folder || emailConst.folder.INBOX;
		let matchedRules = 0;
		let stopped = false;

		for (const rule of rules) {
			try {
				const match = parseJsonOrObject(rule.matchJson, null);
				const action = parseJsonOrObject(rule.actionJson, null);
				if (!match || !action) continue;

				if (!evaluateRuleMatch(match, emailRow, hasAttachment)) {
					continue;
				}

				matchedRules++;

				// 1. Labels
				if (Array.isArray(action.labelIds) && action.labelIds.length > 0) {
					const validLabels = await orm(c)
						.select({ labelId: label.labelId })
						.from(label)
						.where(and(eq(label.userId, userId), inArray(label.labelId, action.labelIds)))
						.all();

					if (validLabels.length > 0) {
						const stmts = validLabels.map(l =>
							c.env.db
								.prepare(`INSERT OR IGNORE INTO email_label (email_id, label_id, user_id) VALUES (?, ?, ?)`)
								.bind(emailRow.emailId, l.labelId, userId)
						);
						await c.env.db.batch(stmts);
					}
				}

				// 2. Email column updates (markRead / archive / moveToSpam / moveToTrash)
				const emailUpdate = {};
				if (action.markRead) {
					emailUpdate.unread = emailConst.unread.READ;
				}
				if (action.archive && !action.moveToSpam && currentFolder !== emailConst.folder.SPAM) {
					emailUpdate.folder = emailConst.folder.ARCHIVE;
					currentFolder = emailConst.folder.ARCHIVE;
				}
				if (action.moveToSpam) {
					emailUpdate.folder = emailConst.folder.SPAM;
					currentFolder = emailConst.folder.SPAM;
				}
				if (action.moveToTrash) {
					emailUpdate.isDel = isDel.DELETE;
					emailUpdate.delTime = toUtcSqlTimestamp();
				}
				if (Object.keys(emailUpdate).length > 0) {
					await orm(c)
						.update(email)
						.set(emailUpdate)
						.where(and(eq(email.emailId, emailRow.emailId), eq(email.userId, userId)))
						.run();
					Object.assign(emailRow, emailUpdate);
				}

				// 3. Star
				if (action.star) {
					await c.env.db
						.prepare(`INSERT OR IGNORE INTO star (user_id, email_id) VALUES (?, ?)`)
						.bind(userId, emailRow.emailId)
						.run();
				}

				// 4. Forward to address (subject to role send perm, quota, spam guard, and auto-submitted loop guard)
				if (action.forwardTo) {
					const targetEmail = String(action.forwardTo).trim();
					const targetLower = targetEmail.toLowerCase();
					const senderLower = String(emailRow.sendEmail || '').trim().toLowerCase();
					const ownEmails = await getOwnEmails();

					const blockedForForward =
						isSpam ||
						currentFolder === emailConst.folder.SPAM ||
						Boolean(action.moveToSpam) ||
						isAutoReply ||
						isFilterForward ||
						isAutoSubmittedHeaders(headers) ||
						!verifyUtils.isEmail(targetEmail) ||
						targetLower === senderLower ||
						ownEmails.has(targetLower);

					if (!blockedForForward) {
						try {
							const attRows = await orm(c)
								.select({ attId: att.attId })
								.from(att)
								.where(and(eq(att.emailId, emailRow.emailId), eq(att.type, attConst.type.ATT)))
								.all();
							const forwardAttIds = attRows.map(r => r.attId);
							const rawSubject = String(emailRow.subject || '');
							const fwdSubject = /^fwd:/i.test(rawSubject.trim()) ? rawSubject : `Fwd: ${rawSubject}`;
							const fwdContent = emailRow.content || (emailRow.text ? `<pre>${escapeHtmlText(emailRow.text)}</pre>` : '');

							await emailService.send(
								c,
								{
									accountId: accountRow.accountId,
									name: accountRow.name || accountRow.email,
									sendType: 'forward',
									emailId: emailRow.emailId,
									receiveEmail: [targetEmail],
									cc: [],
									bcc: [],
									forwardAttIds,
									subject: fwdSubject,
									content: fwdContent,
									text: emailRow.text || '',
									attachments: []
								},
								userId,
								{ isFilterForward: true }
							);
						} catch (fwdErr) {
							console.warn(`[filter-rule] forward skipped for rule ${rule.ruleId}: ${fwdErr?.message || fwdErr}`);
						}
					}
				}

				// 5. Stop processing subsequent rules
				if (action.stopProcessing) {
					stopped = true;
					break;
				}
			} catch (ruleErr) {
				console.error(`[filter-rule] rule ${rule.ruleId} failed:`, ruleErr);
			}
		}

		return { matchedRules, stopped };
	}
};

export default filterRuleService;
