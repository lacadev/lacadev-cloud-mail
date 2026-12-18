import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import replyTemplateService from '../service/reply-template-service';

app.get('/replyTemplate/list', async (c) => {
	const list = await replyTemplateService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/replyTemplate/add', async (c) => {
	const data = await replyTemplateService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/replyTemplate/set', async (c) => {
	const data = await replyTemplateService.set(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/replyTemplate/reorder', async (c) => {
	const list = await replyTemplateService.reorder(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.delete('/replyTemplate/delete', async (c) => {
	let templateId = c.req.query('templateId');
	if (!templateId) {
		try {
			const body = await c.req.json();
			templateId = body?.templateId;
		} catch (_) {}
	}
	const data = await replyTemplateService.delete(c, templateId, userContext.getUserId(c));
	return c.json(result.ok(data));
});
