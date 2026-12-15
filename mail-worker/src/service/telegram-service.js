import orm from '../entity/orm';
import email from '../entity/email';
import settingService from './setting-service';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
dayjs.extend(utc);
dayjs.extend(timezone);
import { eq } from 'drizzle-orm';
import jwtUtils from '../utils/jwt-utils';
import emailMsgTemplate from '../template/email-msg';
import emailTextTemplate from '../template/email-text';
import emailHtmlTemplate from '../template/email-html';
import verifyUtils from '../utils/verify-utils';
import domainUtils from "../utils/domain-uitls";
import { t } from '../i18n/i18n';

const TG_EMAIL_TOKEN_PURPOSE = 'tg-email';
const TG_EMAIL_TOKEN_EXPIRE = 60 * 60 * 24 * 7;

const telegramService = {

	async getEmailContent(c, params) {

		const { token } = params

		const result = await jwtUtils.verifyToken(c, token);

		if (!result || result.purpose !== TG_EMAIL_TOKEN_PURPOSE || typeof result.exp !== 'number') {
			return {
				status: 401,
				content: emailTextTemplate(t('accessDenied')),
				maxAge: 0
			};
		}

		const emailRow = await orm(c).select().from(email).where(eq(email.emailId, result.emailId)).get();

		if (emailRow) {
			const now = Math.floor(Date.now() / 1000);
			const maxAge = Math.max(0, result.exp - now);

			if (emailRow.content) {
				const { r2Domain } = await settingService.query(c);
				return {
					status: 200,
					content: emailHtmlTemplate(emailRow.content || '', r2Domain),
					maxAge
				};
			} else {
				return {
					status: 200,
					content: emailTextTemplate(emailRow.text || ''),
					maxAge
				};
			}

		} else {
			return {
				status: 404,
				content: emailTextTemplate(t('emailNotExist')),
				maxAge: 0
			};
		}

	},

	async sendEmailToBot(c, email) {

		const { tgBotToken, tgChatId, customDomain, tgMsgTo, tgMsgFrom, tgMsgText } = await settingService.query(c);

		const tgChatIds = tgChatId.split(',');

		const jwtToken = await jwtUtils.generateToken(
			c,
			{ emailId: email.emailId, purpose: TG_EMAIL_TOKEN_PURPOSE },
			TG_EMAIL_TOKEN_EXPIRE
		)

		const webAppUrl = customDomain ? `${domainUtils.toOssDomain(customDomain)}/api/telegram/getEmail/${jwtToken}` : 'https://www.cloudflare.com/404'
		const inlineKeyboard = [
			[
				{
					text: 'View',
					web_app: { url: webAppUrl }
				}
			]
		];

		if (email.code) {
			inlineKeyboard.push([
				{
					text: email.code,
					copy_text: { text: email.code }
				}
			]);
		}

		await Promise.all(tgChatIds.map(async chatId => {
			try {
				const res = await fetch(`https://api.telegram.org/bot${tgBotToken}/sendMessage`, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						chat_id: chatId,
						parse_mode: 'HTML',
						text: emailMsgTemplate(email, tgMsgTo, tgMsgFrom, tgMsgText),
						reply_markup: {
							inline_keyboard: inlineKeyboard
						}
					})
				});
				if (!res.ok) {
					console.error(`转发 Telegram 失败 status: ${res.status} response: ${await res.text()}`);
				}
			} catch (e) {
				console.error(`转发 Telegram 失败:`, e.message);
			}
		}));

	}

}

export default telegramService
