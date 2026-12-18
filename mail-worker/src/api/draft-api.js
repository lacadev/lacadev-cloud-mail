import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import draftService from '../service/draft-service';

app.get('/draft/list', async (c) => {
	const list = await draftService.list(c, userContext.getUserId(c));
	return c.json(result.ok({ list }));
});

app.get('/draft/detail', async (c) => {
	const data = await draftService.detail(c, c.req.query('draftId'), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/draft/save', async (c) => {
	const data = await draftService.save(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/draft/delete', async (c) => {
	let params = c.req.query();
	if (!params.draftIds && !params.draftId) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await draftService.deleteByIds(c, params.draftIds || params.draftId, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/draft/migrate', async (c) => {
	const body = await c.req.json();
	const data = await draftService.migrateLegacy(c, body?.drafts || [], userContext.getUserId(c));
	return c.json(result.ok(data));
});
