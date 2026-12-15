import cryptoUtils from './crypto-utils';

const encoder = new TextEncoder();

export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

function readHeader(headers, name) {
	if (!headers) return null;
	if (typeof headers.get === 'function') {
		return headers.get(name);
	}
	if (typeof headers === 'function') {
		return headers(name);
	}
	const target = name.toLowerCase();
	for (const [k, v] of Object.entries(headers)) {
		if (k.toLowerCase() === target) {
			return v;
		}
	}
	return null;
}

function decodeBase64(b64) {
	const binary = atob(b64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function encodeBase64(buffer) {
	const bytes = new Uint8Array(buffer);
	let binary = '';
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

export async function verifyResendWebhook({ rawBody, headers, secret, nowSeconds }) {
	if (!secret || typeof secret !== 'string' || !secret.trim()) {
		return { ok: false, reason: 'missing_secret' };
	}

	const svixId = readHeader(headers, 'svix-id');
	const svixTimestamp = readHeader(headers, 'svix-timestamp');
	const svixSignature = readHeader(headers, 'svix-signature');

	if (!svixId || !svixTimestamp || !svixSignature) {
		return { ok: false, reason: 'missing_headers' };
	}

	if (!/^\d+$/.test(svixTimestamp)) {
		return { ok: false, reason: 'invalid_timestamp' };
	}

	const timestampSec = Number(svixTimestamp);
	const now = typeof nowSeconds === 'number' ? nowSeconds : Math.floor(Date.now() / 1000);
	if (!Number.isSafeInteger(timestampSec) || Math.abs(now - timestampSec) > WEBHOOK_TOLERANCE_SECONDS) {
		return { ok: false, reason: 'timestamp_expired' };
	}

	const secretBody = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
	if (!secretBody) {
		return { ok: false, reason: 'invalid_secret' };
	}

	let keyBytes;
	try {
		keyBytes = decodeBase64(secretBody);
	} catch {
		return { ok: false, reason: 'invalid_secret' };
	}

	if (keyBytes.length === 0) {
		return { ok: false, reason: 'invalid_secret' };
	}

	const key = await crypto.subtle.importKey(
		'raw',
		keyBytes,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);

	const signedContent = `${svixId}.${svixTimestamp}.${rawBody ?? ''}`;
	const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(signedContent));
	const expectedSig = encodeBase64(signatureBuffer);

	const entries = svixSignature.trim().split(/\s+/);
	let matched = false;
	for (const entry of entries) {
		const commaIdx = entry.indexOf(',');
		if (commaIdx === -1) continue;
		const version = entry.slice(0, commaIdx);
		const sig = entry.slice(commaIdx + 1);
		if (version !== 'v1' || !sig) continue;
		if (cryptoUtils.timingSafeEqual(sig, expectedSig)) {
			matched = true;
		}
	}

	if (!matched) {
		return { ok: false, reason: 'invalid_signature' };
	}

	return { ok: true };
}
