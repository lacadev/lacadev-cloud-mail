import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import sessionService from '../service/session-service';

app.get('/my/sessions', async (c) => {
	const list = await sessionService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.delete('/my/sessions/:id', async (c) => {
	const id = c.req.param('id');
	const data = await sessionService.revokeById(c, userContext.getUserId(c), id);
	return c.json(result.ok(data));
});

app.post('/my/sessions/revoke-others', async (c) => {
	const data = await sessionService.revokeOthers(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});
