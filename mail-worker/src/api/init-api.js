import app from '../hono/hono';
import { dbInit } from '../init/init';

app.post('/init', (c) => {
	return dbInit.init(c, c.req.header('x-init-secret'));
});

app.get('/init/:secret', (c) => {
	console.warn('[DEPRECATED] GET /api/init/:secret is deprecated and will be removed. Use POST /api/init with the x-init-secret header instead.');
	return dbInit.init(c, c.req.param('secret'));
});
