import app from '../hono/hono';
import userService from '../service/user-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/my/loginUserInfo', async (c) => {
	const user = await userService.loginUserInfo(c, userContext.getUserId(c));
	return c.json(result.ok(user));
});

app.put('/my/resetPassword', async (c) => {
	await userService.resetPassword(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/my/preferences', async (c) => {
	const prefs = await userService.updatePreferences(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(prefs));
});

app.get('/my/autoReply', async (c) => {
	const data = await userService.getAutoReply(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/my/autoReply', async (c) => {
	const data = await userService.setAutoReply(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/my/delete', async (c) => {
	await userService.delete(c, userContext.getUserId(c));
	return c.json(result.ok());
});


