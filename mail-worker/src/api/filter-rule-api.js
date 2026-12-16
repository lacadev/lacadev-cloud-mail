import app from '../hono/hono';
import filterRuleService from '../service/filter-rule-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/filterRule/list', async (c) => {
	const list = await filterRuleService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/filterRule/add', async (c) => {
	const row = await filterRuleService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(row));
});

app.put('/filterRule/set', async (c) => {
	const row = await filterRuleService.set(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(row));
});

app.put('/filterRule/reorder', async (c) => {
	const data = await filterRuleService.reorder(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/filterRule/delete', async (c) => {
	let params = c.req.query();
	if (!params.ruleId) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await filterRuleService.remove(c, params, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/filterRule/test', async (c) => {
	const data = await filterRuleService.testMatch(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});
