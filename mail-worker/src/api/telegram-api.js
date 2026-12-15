import app from '../hono/hono';
import telegramService from '../service/telegram-service';

app.get('/telegram/getEmail/:token', async (c) => {
	const { content, status, maxAge } = await telegramService.getEmailContent(c, c.req.param());
	if (status === 200 && maxAge > 0) {
		c.header('Cache-Control', `private, max-age=${maxAge}`);
	} else {
		c.header('Cache-Control', 'no-store');
	}
	return c.html(content, status);
});

