import app from '../hono/hono';
import signatureService from '../service/signature-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/signature/list', async (c) => {
	const list = await signatureService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/signature/add', async (c) => {
	const row = await signatureService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(row));
});

app.put('/signature/set', async (c) => {
	const row = await signatureService.set(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(row));
});

app.delete('/signature/delete', async (c) => {
	let params = c.req.query();
	if (!params.signatureId) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await signatureService.remove(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});
