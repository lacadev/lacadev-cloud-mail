import app from '../hono/hono';
import labelService from '../service/label-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/label/list', async (c) => {
	const list = await labelService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/label/add', async (c) => {
	const row = await labelService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(row));
});

app.put('/label/set', async (c) => {
	const row = await labelService.set(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(row));
});

app.delete('/label/delete', async (c) => {
	let params = c.req.query();
	if (!params.labelId) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await labelService.remove(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/label/assign', async (c) => {
	const data = await labelService.assign(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});
