import r2Service from '../service/r2-service';
import app from '../hono/hono';
import fileUtils from '../utils/file-utils';

app.get('/oss/*', async (c) => {
	const key = c.req.path.split('/oss/')[1];
	const obj = await r2Service.getObj(c, key);
	if (!obj) {
		return c.notFound();
	}
	if (obj instanceof Response) {
		return obj;
	}
	const headers = {
		'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream'
	};
	const safeDisp = fileUtils.sanitizeContentDisposition(obj.httpMetadata?.contentDisposition);
	if (safeDisp) {
		headers['Content-Disposition'] = safeDisp;
	}
	if (obj.httpMetadata?.cacheControl) {
		headers['Cache-Control'] = obj.httpMetadata.cacheControl;
	}
	return new Response(obj.body, { headers });
});


