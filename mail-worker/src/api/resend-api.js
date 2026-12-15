import resendService from '../service/resend-service';
import app from '../hono/hono';
import { verifyResendWebhook } from '../utils/webhook-verify';
import { t } from '../i18n/i18n';

app.post('/webhooks', async (c) => {
	const secret = c.env.resend_webhook_secret;
	if (!secret) {
		console.warn('[webhook] resend_webhook_secret is not configured; rejecting webhook request.');
		return c.text(t('webhookNotConfigured'), 401);
	}

	const rawBody = await c.req.text();
	const verified = await verifyResendWebhook({
		rawBody,
		headers: c.req.raw.headers,
		secret
	});

	if (!verified.ok) {
		console.warn(`[webhook] Resend webhook signature verification failed: ${verified.reason}`);
		return c.text(t('webhookVerifyFail'), 401);
	}

	let body;
	try {
		body = JSON.parse(rawBody);
	} catch {
		return c.text(t('webhookInvalidBody'), 400);
	}

	try {
		await resendService.webhooks(c, body);
		return c.text('success', 200);
	} catch (e) {
		return c.text(e.message, 500);
	}
});
