import app from '../hono/hono';
import emailService from '../service/email-service';
import result from '../model/result';
import userContext from '../security/user-context';
import attService from '../service/att-service';

app.get('/email/list', async (c) => {
	const data = await emailService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/latest', async (c) => {
	const list = await emailService.latest(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.delete('/email/delete', async (c) => {
	await emailService.delete(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.get('/email/attList', async (c) => {
	const attList = await attService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(attList));
});

app.post('/email/send', async (c) => {
	const email = await emailService.send(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(email));
});

app.put('/email/read', async (c) => {
	await emailService.read(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/email/batch', async (c) => {
	const data = await emailService.batch(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/trash', async (c) => {
	const data = await emailService.trashList(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/restore', async (c) => {
	const data = await emailService.restore(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/email/permanent', async (c) => {
	let params = c.req.query();
	if (!params.emailIds) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await emailService.permanentDelete(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/spam', async (c) => {
	const data = await emailService.spamList(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/spam', async (c) => {
	const data = await emailService.markSpam(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/notSpam', async (c) => {
	const data = await emailService.markNotSpam(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/search', async (c) => {
	const data = await emailService.search(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/thread/:threadId', async (c) => {
	const list = await emailService.thread(c, c.req.param('threadId'), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.get('/email/detail', async (c) => {
	const data = await emailService.detail(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/scheduled', async (c) => {
	const data = await emailService.scheduledList(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/email/scheduled', async (c) => {
	let params = c.req.query();
	if (!params.emailIds && !params.emailId) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await emailService.cancelScheduled(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/email/scheduled/:emailId', async (c) => {
	const data = await emailService.cancelScheduled(c, { emailIds: [c.req.param('emailId')] }, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/email/cancel-scheduled', async (c) => {
	const data = await emailService.cancelScheduled(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/archive', async (c) => {
	const data = await emailService.archiveList(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/archive', async (c) => {
	const data = await emailService.archive(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/unarchive', async (c) => {
	const data = await emailService.unarchive(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/snoozed', async (c) => {
	const data = await emailService.snoozedList(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/snooze', async (c) => {
	const data = await emailService.snooze(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/unsnooze', async (c) => {
	const data = await emailService.unsnooze(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

