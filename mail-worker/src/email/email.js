import PostalMime from 'postal-mime';
import emailService from '../service/email-service';
import accountService from '../service/account-service';
import settingService from '../service/setting-service';
import attService from '../service/att-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { emailConst, isDel, settingConst } from '../const/entity-const';
import emailUtils from '../utils/email-utils';
import roleService from '../service/role-service';
import userService from '../service/user-service';
import telegramService from '../service/telegram-service';
import aiService from '../service/ai-service';
import userBlockService from '../service/user-block-service';
import autoReplyService from '../service/auto-reply-service';
import filterRuleService from '../service/filter-rule-service';
import storageService, { calcEmailBytes } from '../service/storage-service';
import pushService from '../service/push-service';
import { t } from '../i18n/i18n';

export async function email(message, env, ctx) {

	try {

		const {
			receive,
			tgChatId,
			tgBotStatus,
			forwardStatus,
			forwardEmail,
			ruleEmail,
			ruleType,
			r2Domain,
			noRecipient,
			blackSubject,
			blackContent,
			blackFrom,
			aiCode,
			aiCodeFilter,
			blockAction
		} = await settingService.query({ env });

		if (receive === settingConst.receive.CLOSE) {
			message.setReject('Service suspended');
			return;
		}

		const reader = message.raw.getReader();
		let content = '';

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			content += new TextDecoder().decode(value);
		}

		const email = await PostalMime.parse(content);


		const blockFlag = checkBlock(blackSubject, blackContent, blackFrom, email);
		let isSpam = false;

		if (blockFlag) {
			if (blockAction === settingConst.blockAction.SPAM) {
				isSpam = true;
			} else {
				message.setReject('Message rejected');
				return;
			}
		}

		const account = await accountService.selectByEmailIncludeDel({ env: env }, message.to);

		if (!account && noRecipient === settingConst.noRecipient.CLOSE) {
			message.setReject('Recipient not found');
			return;
		}

		let userRow = {}
		let recipientRole = null

		if (account) {
			 userRow = await userService.selectByIdIncludeDel({ env: env }, account.userId);
		}

		if (account && userRow.email !== env.admin) {

			recipientRole = await roleService.selectByUserId({ env: env }, account.userId);
			let { banEmail, availDomain } = recipientRole || {};

			if (!roleService.hasAvailDomainPerm(availDomain, message.to)) {
				message.setReject('The recipient is not authorized to use this domain.');
				return;
			}

			if (roleService.isBanEmail(banEmail, email.from.address)) {
				if (blockAction === settingConst.blockAction.SPAM) {
					isSpam = true;
				} else {
					message.setReject('The recipient is disabled from receiving emails.');
					return;
				}
			}

		}

		const incomingBytes = calcEmailBytes(
			{ content: email.html || '', text: email.text || '' },
			(email.attachments || []).map(item => ({ size: item.content?.length ?? item.content?.byteLength ?? 0 }))
		);

		if (account && userRow?.userId && userRow.email !== env.admin) {
			const overQuota = await storageService.isOverQuota(
				{ env },
				account.userId,
				{ userRow, roleRow: recipientRole, incomingBytes }
			);
			if (overQuota) {
				message.setReject(t('storageQuotaExceeded'));
				return;
			}
		}

		if (account && !isSpam) {
			const userBlocked = await userBlockService.isBlocked({ env }, account.userId, email.from.address);
			if (userBlocked) {
				isSpam = true;
			}
		}


		if (!email.to) {
			email.to = [{ address: message.to, name: emailUtils.getName(message.to)}]
		}

		const toName = email.to.find(item => item.address === message.to)?.name || '';
		const code = await aiService.extractCode({ env }, email, { aiCode, aiCodeFilter });

		const params = {
			toEmail: message.to,
			toName: toName,
			sendEmail: email.from.address,
			name: email.from.name || emailUtils.getName(email.from.address),
			subject: email.subject,
			code,
			content: email.html,
			text: email.text,
			cc: email.cc ? JSON.stringify(email.cc) : '[]',
			bcc: email.bcc ? JSON.stringify(email.bcc) : '[]',
			recipient: JSON.stringify(email.to),
			inReplyTo: email.inReplyTo || '',
			relation: Array.isArray(email.references) ? email.references.join(' ') : (email.references || ''),
			messageId: email.messageId || '',
			userId: account ? account.userId : 0,
			accountId: account ? account.accountId : 0,
			isDel: isDel.DELETE,
			status: emailConst.status.SAVING,
			folder: isSpam ? emailConst.folder.SPAM : emailConst.folder.INBOX
		};

		const attachments = [];
		const cidAttachments = [];

		for (let item of email.attachments) {
			let attachment = { ...item };
			attachment.key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(attachment.content) + fileUtils.getExtFileName(item.filename);
			attachment.size = item.content.length ?? item.content.byteLength;
			attachments.push(attachment);
			if (attachment.contentId) {
				cidAttachments.push(attachment);
			}
		}

		let emailRow = await emailService.receive({ env }, params, cidAttachments, r2Domain);

		attachments.forEach(attachment => {
			attachment.emailId = emailRow.emailId;
			attachment.userId = emailRow.userId;
			attachment.accountId = emailRow.accountId;
		});

		try {
			if (attachments.length > 0) {
				await attService.addAtt({ env }, attachments);
			}
		} catch (e) {
			console.error(e);
		}

		emailRow = await emailService.completeReceive({ env }, account ? emailConst.status.RECEIVE : emailConst.status.NOONE, emailRow.emailId);

		if (account && emailRow.userId > 0) {
			const savedBytes = calcEmailBytes({ content: emailRow.content, text: emailRow.text }, attachments);
			await storageService.adjustUserStorage({ env }, emailRow.userId, savedBytes);
		}

		if (isSpam) {
			return;
		}

		if (account && account.isDel === isDel.NORMAL && userRow && userRow.isDel === isDel.NORMAL) {
			try {
				const hasRealAtt = attachments.some(a => !a.contentId);
				await filterRuleService.applyRulesToIncomingEmail(
					{ env },
					{
						userRow,
						accountRow: account,
						emailRow,
						headers: email.headers,
						hasAttachment: hasRealAtt,
						isSpam
					}
				);
			} catch (filterErr) {
				console.error('Filter rule execution failed:', filterErr);
			}

			if (emailRow.folder === emailConst.folder.INBOX && emailRow.isDel === isDel.NORMAL) {
				try {
					await autoReplyService.maybeSendAutoReply(
						{ env },
						{
							userRow,
							accountRow: account,
							incomingEmail: emailRow,
							headers: email.headers,
							isSpam
						}
					);
				} catch (autoReplyErr) {
					console.error('Auto-reply failed:', autoReplyErr);
				}

				if (Number(emailRow.unread) === emailConst.unread.UNREAD) {
					const pushPromise = pushService.notifyNewEmail({ env }, userRow, emailRow).catch(pushErr => {
						console.error('Web Push notification failed:', pushErr);
					});
					if (ctx && typeof ctx.waitUntil === 'function') {
						ctx.waitUntil(pushPromise);
					} else {
						await pushPromise;
					}
				}
			}
		}


		if (ruleType === settingConst.ruleType.RULE) {

			const emails = ruleEmail.split(',');

			if (!emails.includes(message.to)) {
				return;
			}

		}

		//转发到TG
		if (tgBotStatus === settingConst.tgBotStatus.OPEN && tgChatId) {
			await telegramService.sendEmailToBot({ env }, emailRow)
		}

		//转发到其他邮箱
		if (forwardStatus === settingConst.forwardStatus.OPEN && forwardEmail) {

			const emails = forwardEmail.split(',');

			await Promise.all(emails.map(async email => {

				try {
					await message.forward(email);
				} catch (e) {
					console.error(`转发邮箱 ${email} 失败：`, e);
				}

			}));

		}

	} catch (e) {
		console.error('邮件接收异常: ', e);
		throw e
	}
}

function checkBlock(blackSubjectStr, blackContentStr, blackFromStr, email) {

	const blackFromList = blackFromStr ? blackFromStr.split(',') : []
	const blackContentList = blackContentStr ? blackContentStr.split(',') : []
	const blackSubjectList = blackSubjectStr ? blackSubjectStr.split(',') : []

	for (const blackSubject of blackSubjectList) {
		if (email.subject?.includes(blackSubject)) {
			return true
		}
	}

	for (const blackContent of blackContentList) {
		if (email.html?.includes(blackContent) || email.text?.includes(blackContent)) {
			return true
		}
	}

	for (const blackFrom of blackFromList) {
		if (email.from.address === blackFrom || emailUtils.getDomain(email.from.address) === blackFrom) {
			return true
		}
	}

	return false

}
