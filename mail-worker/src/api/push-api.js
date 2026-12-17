import app from '../hono/hono';
import pushService from '../service/push-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/push/config', async (c) => {
	const data = await pushService.getConfig(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/push/subscribe', async (c) => {
	const data = await pushService.subscribe(
		c,
		await c.req.json(),
		userContext.getUserId(c),
		c.req.header('user-agent') || ''
	);
	return c.json(result.ok(data));
});

app.post('/push/unsubscribe', async (c) => {
	const data = await pushService.unsubscribe(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/push/subscribe', async (c) => {
	let params = c.req.query();
	if (!params.id && !params.endpoint) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await pushService.unsubscribe(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/push/test', async (c) => {
	let params = {};
	try {
		params = await c.req.json();
	} catch (_) {
		params = {};
	}
	const data = await pushService.sendTest(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});
