import app from './hono/webs';
import { email } from './email/email';
import userService from './service/user-service';
import verifyRecordService from './service/verify-record-service';
import emailService from './service/email-service';
import attService from './service/att-service';
import kvObjService from './service/kv-obj-service';
import oauthService from "./service/oauth-service";
import analysisService from './service/analysis-service';
import rateLimit from './utils/rate-limit';
import storageService from './service/storage-service';
import auditService from './service/audit-service';
export default {
	 async fetch(req, env, ctx) {

		const url = new URL(req.url)

		if (url.pathname.startsWith('/api/')) {
			url.pathname = url.pathname.replace('/api', '')
			req = new Request(url.toString(), req)
			return app.fetch(req, env, ctx);
		}

		 if (['/static/','/attachments/'].some(p => url.pathname.startsWith(p))) {
			 return await kvObjService.toObjResp( { env }, url.pathname.substring(1));
		 }

		return env.assets.fetch(req);
	},
	email: email,
	async scheduled(c, env, ctx) {
		if (c.cron === '*/5 * * * *') {
			await emailService.processScheduledEmails({ env })
			await emailService.processDueSnoozedEmails({ env })
			return;
		}

		if (c.cron === '*/30 * * * *') {
			await analysisService.refreshEchartsCache({ env })
			return;
		}

		await verifyRecordService.clearRecord({ env })
		await rateLimit.clearExpired({ env })
		await userService.resetDaySendCount({ env })
		await emailService.completeReceiveAll({ env })
		await emailService.purgeExpiredTrash({ env })
		await auditService.purgeOldLogs({ env })
		await emailService.processScheduledEmails({ env })
		await emailService.processDueSnoozedEmails({ env })
		await storageService.recalculateAllUsersStorage({ env })
		const deleteOrphans = env.orphan_cleanup_delete === 'true' || env.orphan_cleanup_delete === true
		await attService.cleanOrphanAttachments({ env }, { dryRun: !deleteOrphans, persistCursor: true })
		await oauthService.clearNoBindOathUser({ env })
		await analysisService.refreshEchartsCache({ env })
	},
};
