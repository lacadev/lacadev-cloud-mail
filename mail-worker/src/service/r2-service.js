import s3Service from './s3-service';
import settingService from './setting-service';
import kvObjService from './kv-obj-service';
import fileUtils from '../utils/file-utils';

const r2Service = {

	async storageType(c) {

		const setting = await settingService.query(c);
		const { bucket, endpoint, s3AccessKey, s3SecretKey } = setting;

		if (!!(bucket && endpoint && s3AccessKey && s3SecretKey)) {
			return 'S3';
		}

		if (c.env.r2) {
			return 'R2';
		}

		return 'KV';
	},

	async putObj(c, key, content, metadata) {

		const safeMetadata = metadata ? { ...metadata } : {};
		if (safeMetadata.contentDisposition) {
			safeMetadata.contentDisposition = fileUtils.sanitizeContentDisposition(safeMetadata.contentDisposition);
		}

		const storageType = await this.storageType(c);

		if (storageType === 'KV') {
			await kvObjService.putObj(c, key, content, safeMetadata);
		}

		if (storageType === 'R2') {
			await c.env.r2.put(key, content, {
				httpMetadata: { ...safeMetadata }
			});
		}

		if (storageType === 'S3') {
			await s3Service.putObj(c, key, content, safeMetadata);
		}

	},

	async getObj(c, key) {
		const storageType = await this.storageType(c);

		if (storageType === 'KV') {
			return await kvObjService.getObj(c, key);
		}

		if (storageType === 'R2') {
			return await c.env.r2.get(key);
		}

		if (storageType === 'S3') {
			return await s3Service.getObj(c, key);
		}
	},

	async delete(c, key) {

		const storageType = await this.storageType(c);

		if (storageType === 'KV') {
			await kvObjService.deleteObj(c, key);
		}

		if (storageType === 'R2') {
			await c.env.r2.delete(key);
		}

		if (storageType === 'S3'){
			await s3Service.deleteObj(c, key);
		}

	},

	async listKeys(c, prefix, cursor = undefined, limit = 500) {
		const storageType = await this.storageType(c);

		if (storageType === 'R2') {
			const opts = { prefix, limit };
			if (cursor) opts.cursor = cursor;
			const res = await c.env.r2.list(opts);
			return {
				storageType,
				keys: (res.objects || []).map(obj => obj.key),
				cursor: res.truncated ? res.cursor : null,
				truncated: Boolean(res.truncated)
			};
		}

		if (storageType === 'KV') {
			const opts = { prefix, limit };
			if (cursor) opts.cursor = cursor;
			const res = await c.env.kv.list(opts);
			return {
				storageType,
				keys: (res.keys || []).map(k => k.name),
				cursor: res.list_complete ? null : res.cursor,
				truncated: !res.list_complete
			};
		}

		return {
			storageType,
			keys: [],
			cursor: null,
			truncated: false
		};
	}

};
export default r2Service;
