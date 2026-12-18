import fileUtils from '../utils/file-utils';

const kvObjService = {

	async putObj(c, key, content, metadata) {
		await c.env.kv.put(key, content, { metadata: metadata });
	},

	async deleteObj(c, keys) {

		if (typeof keys === 'string') {
			keys = [keys];
		}

		if (keys.length === 0) {
			return;
		}

		await Promise.all(keys.map( key => c.env.kv.delete(key)));
	},

	async getObj(c, key) {
		const obj = await c.env.kv.getWithMetadata(key, { type: "arrayBuffer"});
		if (!obj.value) {
			return null;
		}

		const headers = {
			'Content-Type': obj.metadata?.contentType || 'application/octet-stream'
		};
		const safeDisp = fileUtils.sanitizeContentDisposition(obj.metadata?.contentDisposition);
		if (safeDisp) {
			headers['Content-Disposition'] = safeDisp;
		}
		if (obj.metadata?.cacheControl) {
			headers['Cache-Control'] = obj.metadata.cacheControl;
		}

		return new Response(obj.value, { headers });
	},

	async toObjResp(c, key) {

		return await this.getObj(c, key);

	}

};

export default kvObjService;
