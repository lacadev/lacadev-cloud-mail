import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import contactService from '../service/contact-service';

app.get('/contact/list', async (c) => {
	const data = await contactService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/contact/suggest', async (c) => {
	const list = await contactService.suggest(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/contact/add', async (c) => {
	const data = await contactService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/contact/set', async (c) => {
	const data = await contactService.set(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/contact/delete', async (c) => {
	let params = c.req.query();
	if (!params.contactIds && !params.contactId) {
		try {
			params = await c.req.json();
		} catch (_) {
			params = c.req.query();
		}
	}
	const data = await contactService.deleteByIds(c, params.contactIds || params.contactId, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/contact/import-csv', async (c) => {
	const body = await c.req.json();
	const data = await contactService.importCsv(c, body?.csv || '', userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/contact/export-csv', async (c) => {
	const csv = await contactService.exportCsv(c, userContext.getUserId(c));
	return new Response(csv, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="contacts.csv"; filename*=UTF-8''contacts.csv`
		}
	});
});

app.get('/contact/export-vcf', async (c) => {
	const vcf = await contactService.exportVcf(c, userContext.getUserId(c));
	return new Response(vcf, {
		headers: {
			'Content-Type': 'text/vcard; charset=utf-8',
			'Content-Disposition': `attachment; filename="contacts.vcf"; filename*=UTF-8''contacts.vcf`
		}
	});
});

app.post('/contact/migrate-recent', async (c) => {
	const body = await c.req.json();
	const data = await contactService.migrateRecent(c, body?.emails || [], userContext.getUserId(c));
	return c.json(result.ok(data));
});
