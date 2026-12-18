import app from '../hono/hono';
import loginService from '../service/login-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.post('/login', async (c) => {
	const data = await loginService.login(c, await c.req.json());
	if (data && typeof data === 'object' && data.require2fa) {
		return c.json(result.ok({ require2fa: true, ticket: data.ticket }));
	}
	return c.json(result.ok({ token: data }));
});

app.post('/login/2fa', async (c) => {
	const data = await loginService.login2fa(c, await c.req.json());
	return c.json(result.ok({ token: data.token }));
});

app.post('/register', async (c) => {
	const jwt = await loginService.register(c, await c.req.json());
	return c.json(result.ok(jwt));
});

app.delete('/logout', async (c) => {
	await loginService.logout(c, userContext.getUserId(c));
	return c.json(result.ok());
});

