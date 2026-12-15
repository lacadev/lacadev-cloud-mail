const encoder = new TextEncoder();

const saltHashUtils = {

	generateSalt(length = 16) {
		const array = new Uint8Array(length);
		crypto.getRandomValues(array);
		return btoa(String.fromCharCode(...array));
	},


	async hashPassword(password) {
		const salt = this.generateSalt();
		const hash = await this.genHashPassword(password, salt);
		return { salt, hash };
	},

	async genHashPassword(password, salt) {
		const data = encoder.encode(salt + password);
		const hashBuffer = await crypto.subtle.digest('SHA-256', data);
		const hashArray = Array.from(new Uint8Array(hashBuffer));
		return btoa(String.fromCharCode(...hashArray));
	},

	async verifyPassword(inputPassword, salt, storedHash) {
		const hash = await this.genHashPassword(inputPassword, salt);
		return hash === storedHash;
	},

	genRandomPwd(length = 8) {
		const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
		let result = '';
		for (let i = 0; i < length; i++) {
			result += chars.charAt(Math.floor(Math.random() * chars.length));
		}
		return result;
	},

	timingSafeEqual(a, b) {
		if ((typeof a !== 'string' && !(a instanceof Uint8Array)) ||
			(typeof b !== 'string' && !(b instanceof Uint8Array))) {
			return false;
		}
		const bufA = typeof a === 'string' ? encoder.encode(a) : a;
		const bufB = typeof b === 'string' ? encoder.encode(b) : b;
		const maxLen = Math.max(bufA.length, bufB.length);
		let diff = bufA.length ^ bufB.length;
		for (let i = 0; i < maxLen; i++) {
			diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
		}
		return diff === 0;
	}
};

export default saltHashUtils;
