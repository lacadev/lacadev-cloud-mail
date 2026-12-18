import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import totpService from '../service/totp-service';

app.post('/my/2fa/setup', async (c) => {
	const data = await totpService.setup(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/my/2fa/enable', async (c) => {
	const data = await totpService.enable(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/my/2fa/disable', async (c) => {
	const data = await totpService.disable(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/my/2fa/recovery-codes', async (c) => {
	const data = await totpService.regenerateRecoveryCodes(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/user/disable2fa', async (c) => {
	const data = await totpService.adminDisable(c, await c.req.json(), userContext.getUser(c));
	return c.json(result.ok(data));
});
