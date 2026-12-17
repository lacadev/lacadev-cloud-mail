import app from '../hono/hono';
import exportService from '../service/export-service';
import result from '../model/result';
import userContext from '../security/user-context';

function contentDispositionHeader(filename) {
	const asciiFallback = String(filename || 'download')
		.replace(/[^\x20-\x7E]+/g, '_')
		.replace(/["\\]/g, '_');
	const utf8Encoded = encodeURIComponent(filename || 'download');
	return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`;
}

app.get('/email/export/eml', async (c) => {
	const { eml, filename } = await exportService.exportEml(c, c.req.query(), userContext.getUserId(c));
	return new Response(eml, {
		status: 200,
		headers: {
			'Content-Type': 'message/rfc822; charset=utf-8',
			'Content-Disposition': contentDispositionHeader(filename),
			'Access-Control-Expose-Headers': 'Content-Disposition',
			'Cache-Control': 'no-store'
		}
	});
});

app.get('/email/export/count', async (c) => {
	const data = await exportService.countMbox(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/export/mbox', async (c) => {
	const data = await exportService.exportMbox(c, c.req.query(), userContext.getUserId(c));
	return new Response(data.stream, {
		status: 200,
		headers: {
			'Content-Type': 'application/mbox; charset=utf-8',
			'Content-Disposition': contentDispositionHeader(data.filename),
			'X-Export-Count': String(data.count),
			'X-Export-Total': String(data.total),
			'X-Export-Next-After': String(data.nextAfterId),
			'Access-Control-Expose-Headers': 'Content-Disposition, X-Export-Count, X-Export-Total, X-Export-Next-After',
			'Cache-Control': 'no-store'
		}
	});
});
