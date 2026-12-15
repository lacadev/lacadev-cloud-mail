import app from '../hono/hono';
import userBlockService from '../service/user-block-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/block/list', async (c) => {
	const list = await userBlockService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/block/add', async (c) => {
	const item = await userBlockService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(item));
});

app.delete('/block/delete', async (c) => {
	const query = c.req.query();
	let params = query;
	if (!params.id) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = query;
		}
	}
	await userBlockService.remove(c, params, userContext.getUserId(c));
	return c.json(result.ok());
});
