import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import auditService from '../service/audit-service';

app.get('/audit/list', async (c) => {
	const data = await auditService.listAdmin(c, c.req.query());
	return c.json(result.ok(data));
});

app.get('/my/audit', async (c) => {
	const data = await auditService.listMySecurity(c, userContext.getUserId(c), c.req.query());
	return c.json(result.ok(data));
});

app.get('/my/login-alerts', async (c) => {
	const list = await auditService.getLoginAlerts(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/my/login-alerts/dismiss', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const data = await auditService.dismissLoginAlerts(c, userContext.getUserId(c), body?.id || null);
	return c.json(result.ok(data));
});
