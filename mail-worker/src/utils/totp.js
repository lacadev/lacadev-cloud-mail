import cryptoUtils from './crypto-utils';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function base32Encode(bytes) {
	const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let bits = 0;
	let value = 0;
	let output = '';
	for (let i = 0; i < arr.length; i++) {
		value = (value << 8) | arr[i];
		bits += 8;
		while (bits >= 5) {
			output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) {
		output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
	}
	return output;
}

export function base32Decode(str) {
	const clean = String(str || '').toUpperCase().replace(/[\s=-]+/g, '');
	let bits = 0;
	let value = 0;
	const out = [];
	for (let i = 0; i < clean.length; i++) {
		const idx = BASE32_ALPHABET.indexOf(clean[i]);
		if (idx === -1) {
			throw new Error('Invalid base32 character');
		}
		value = (value << 5) | idx;
		bits += 5;
		if (bits >= 8) {
			out.push((value >>> (bits - 8)) & 0xff);
			bits -= 8;
		}
	}
	return new Uint8Array(out);
}

export function generateSecret(numBytes = 20) {
	const bytes = new Uint8Array(numBytes);
	crypto.getRandomValues(bytes);
	return base32Encode(bytes);
}

export async function generateHotpFromBytes(keyBytes, counter, digits = 6) {
	const counterBuf = new ArrayBuffer(8);
	const view = new DataView(counterBuf);
	const big = BigInt(counter);
	view.setUint32(0, Number((big >> 32n) & 0xffffffffn), false);
	view.setUint32(4, Number(big & 0xffffffffn), false);

	const cryptoKey = await crypto.subtle.importKey(
		'raw',
		keyBytes,
		{ name: 'HMAC', hash: 'SHA-1' },
		false,
		['sign']
	);
	const macBuf = await crypto.subtle.sign('HMAC', cryptoKey, counterBuf);
	const mac = new Uint8Array(macBuf);
	const offset = mac[mac.length - 1] & 0x0f;
	const binCode =
		((mac[offset] & 0x7f) << 24) |
		((mac[offset + 1] & 0xff) << 16) |
		((mac[offset + 2] & 0xff) << 8) |
		(mac[offset + 3] & 0xff);
	const mod = 10 ** digits;
	return String(binCode % mod).padStart(digits, '0');
}

export async function generateTOTP(secretBase32, { timeMs = Date.now(), stepSeconds = 30, digits = 6, counter = null } = {}) {
	const keyBytes = secretBase32 instanceof Uint8Array ? secretBase32 : base32Decode(secretBase32);
	const step = counter !== null ? Number(counter) : Math.floor(timeMs / 1000 / stepSeconds);
	return generateHotpFromBytes(keyBytes, step, digits);
}

export async function verifyTOTP(secretBase32, code, { timeMs = Date.now(), stepSeconds = 30, window = 1, lastStep = 0, digits = 6 } = {}) {
	const cleanCode = String(code || '').replace(/\s+/g, '');
	if (!new RegExp(`^\\d{${digits}}$`).test(cleanCode)) {
		return { valid: false, step: 0 };
	}
	let keyBytes;
	try {
		keyBytes = secretBase32 instanceof Uint8Array ? secretBase32 : base32Decode(secretBase32);
	} catch {
		return { valid: false, step: 0 };
	}
	const currentStep = Math.floor(timeMs / 1000 / stepSeconds);
	for (let offset = -window; offset <= window; offset++) {
		const step = currentStep + offset;
		if (step < 0) continue;
		const expected = await generateHotpFromBytes(keyBytes, step, digits);
		if (cryptoUtils.timingSafeEqual(cleanCode, expected)) {
			if (lastStep && step <= Number(lastStep)) {
				return { valid: false, step, replayed: true };
			}
			return { valid: true, step };
		}
	}
	return { valid: false, step: 0 };
}

export function buildOtpAuthUrl({ issuer = 'Cloud Mail', email, secret }) {
	const cleanIssuer = String(issuer || 'Cloud Mail').trim() || 'Cloud Mail';
	const cleanEmail = String(email || '').trim();
	const label = `${encodeURIComponent(cleanIssuer)}:${encodeURIComponent(cleanEmail)}`;
	const params = new URLSearchParams({
		secret,
		issuer: cleanIssuer,
		algorithm: 'SHA1',
		digits: '6',
		period: '30'
	});
	return `otpauth://totp/${label}?${params.toString()}`;
}

async function deriveAesKey(jwtSecret) {
	if (!jwtSecret) {
		throw new Error('jwt_secret is required for TOTP encryption');
	}
	const keyMaterial = await crypto.subtle.importKey(
		'raw',
		encoder.encode(String(jwtSecret)),
		{ name: 'HKDF' },
		false,
		['deriveKey']
	);
	return crypto.subtle.deriveKey(
		{
			name: 'HKDF',
			hash: 'SHA-256',
			salt: encoder.encode('cloud-mail-totp-salt-v1'),
			info: encoder.encode('cloud-mail-totp-secret-aes-gcm-v1')
		},
		keyMaterial,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

function bytesToBase64(bytes) {
	let binary = '';
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

function base64ToBytes(b64) {
	const binary = atob(b64);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		out[i] = binary.charCodeAt(i);
	}
	return out;
}

export async function encryptSecret(plainSecret, jwtSecret) {
	const aesKey = await deriveAesKey(jwtSecret);
	const iv = new Uint8Array(12);
	crypto.getRandomValues(iv);
	const ctBuf = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		aesKey,
		encoder.encode(String(plainSecret))
	);
	return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(ctBuf))}`;
}

export async function decryptSecret(encrypted, jwtSecret) {
	const parts = String(encrypted || '').split(':');
	if (parts.length !== 3 || parts[0] !== 'v1') {
		throw new Error('Invalid encrypted TOTP secret');
	}
	const aesKey = await deriveAesKey(jwtSecret);
	const iv = base64ToBytes(parts[1]);
	const ct = base64ToBytes(parts[2]);
	const ptBuf = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv },
		aesKey,
		ct
	);
	return decoder.decode(ptBuf);
}

export function normalizeRecoveryCode(code) {
	return String(code || '').replace(/[\s-]+/g, '').toUpperCase();
}

export function generateRecoveryCodes(count = 10) {
	const codes = [];
	const rand = new Uint8Array(8);
	for (let i = 0; i < count; i++) {
		crypto.getRandomValues(rand);
		let raw = '';
		for (let j = 0; j < 8; j++) {
			raw += RECOVERY_ALPHABET[rand[j] % RECOVERY_ALPHABET.length];
		}
		codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
	}
	return codes;
}

export async function hashRecoveryCode(code) {
	const normalized = normalizeRecoveryCode(code);
	const buf = await crypto.subtle.digest('SHA-256', encoder.encode(normalized));
	return Array.from(new Uint8Array(buf))
		.map(b => b.toString(16).padStart(2, '0'))
		.join('');
}

export async function hashRecoveryCodes(codes) {
	return Promise.all(codes.map(c => hashRecoveryCode(c)));
}

export default {
	base32Encode,
	base32Decode,
	generateSecret,
	generateHotpFromBytes,
	generateTOTP,
	verifyTOTP,
	buildOtpAuthUrl,
	encryptSecret,
	decryptSecret,
	normalizeRecoveryCode,
	generateRecoveryCodes,
	hashRecoveryCode,
	hashRecoveryCodes
};
