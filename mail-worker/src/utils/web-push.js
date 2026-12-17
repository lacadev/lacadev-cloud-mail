const textEncoder = new TextEncoder();

export function base64UrlEncode(input) {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	let binary = '';
	const chunkSize = 0x8000;
	for (let i = 0; i < bytes.length; i += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str) {
	const cleaned = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
	const padLen = (4 - (cleaned.length % 4)) % 4;
	const padded = cleaned + '='.repeat(padLen);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function concatBytes(...arrays) {
	let total = 0;
	for (const a of arrays) total += a.byteLength;
	const out = new Uint8Array(total);
	let offset = 0;
	for (const a of arrays) {
		out.set(a, offset);
		offset += a.byteLength;
	}
	return out;
}

async function hmacSha256(keyBytes, dataBytes) {
	const key = await crypto.subtle.importKey(
		'raw',
		keyBytes,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = await crypto.subtle.sign('HMAC', key, dataBytes);
	return new Uint8Array(sig);
}

function toBytes(value) {
	if (value instanceof Uint8Array) return value;
	if (typeof value === 'string') return base64UrlDecode(value);
	return new Uint8Array(value);
}

function buildEcPrivateJwk(publicKeyBytes, privateKeyBytes) {
	if (publicKeyBytes.byteLength !== 65 || publicKeyBytes[0] !== 0x04) {
		throw new Error('Invalid uncompressed P-256 public key');
	}
	if (privateKeyBytes.byteLength !== 32) {
		throw new Error('Invalid raw P-256 private key');
	}
	return {
		kty: 'EC',
		crv: 'P-256',
		x: base64UrlEncode(publicKeyBytes.subarray(1, 33)),
		y: base64UrlEncode(publicKeyBytes.subarray(33, 65)),
		d: base64UrlEncode(privateKeyBytes),
		ext: true
	};
}

/**
 * Encrypt a Web Push payload using RFC 8291 (aes128gcm content encoding).
 * Supports injecting ephemeral AS key pair & salt for RFC 8291 test vector verification.
 */
export async function encryptWebPushPayload({
	payload,
	p256dh,
	auth,
	salt = null,
	localKeyPair = null,
	rs = 4096
}) {
	const plaintextBytes = typeof payload === 'string'
		? textEncoder.encode(payload)
		: (payload instanceof Uint8Array ? payload : new Uint8Array(payload));

	const uaPublicBytes = toBytes(p256dh);
	if (uaPublicBytes.byteLength !== 65 || uaPublicBytes[0] !== 0x04) {
		throw new Error('Invalid subscriber p256dh public key');
	}

	const authSecretBytes = toBytes(auth);
	if (authSecretBytes.byteLength !== 16) {
		throw new Error('Invalid subscriber auth secret');
	}

	let asPrivateKey;
	let asPublicBytes;

	if (localKeyPair) {
		asPublicBytes = toBytes(localKeyPair.publicKeyBytes ?? localKeyPair.publicKey);
		if (localKeyPair.privateKey instanceof CryptoKey) {
			asPrivateKey = localKeyPair.privateKey;
		} else {
			const privBytes = toBytes(localKeyPair.privateKey);
			const jwk = buildEcPrivateJwk(asPublicBytes, privBytes);
			asPrivateKey = await crypto.subtle.importKey(
				'jwk',
				jwk,
				{ name: 'ECDH', namedCurve: 'P-256' },
				false,
				['deriveBits']
			);
		}
	} else {
		const generated = await crypto.subtle.generateKey(
			{ name: 'ECDH', namedCurve: 'P-256' },
			true,
			['deriveBits']
		);
		asPrivateKey = generated.privateKey;
		asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', generated.publicKey));
	}

	const uaCryptoKey = await crypto.subtle.importKey(
		'raw',
		uaPublicBytes,
		{ name: 'ECDH', namedCurve: 'P-256' },
		false,
		[]
	);

	// 1. ECDH shared secret (32 bytes)
	const ecdhSecret = new Uint8Array(
		await crypto.subtle.deriveBits({ name: 'ECDH', public: uaCryptoKey }, asPrivateKey, 256)
	);

	// 2. PRK_key = HKDF-Extract(salt=auth_secret, IKM=ecdh_secret)
	const prkKey = await hmacSha256(authSecretBytes, ecdhSecret);

	// 3. IKM = HKDF-Expand(PRK_key, "WebPush: info\0" || ua_public || as_public, 32)
	const keyInfo = concatBytes(textEncoder.encode('WebPush: info\0'), uaPublicBytes, asPublicBytes);
	const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([0x01])));

	// 4. Salt (16 bytes) & PRK = HKDF-Extract(salt=salt, IKM=IKM)
	const saltBytes = salt ? toBytes(salt) : crypto.getRandomValues(new Uint8Array(16));
	if (saltBytes.byteLength !== 16) {
		throw new Error('Invalid aes128gcm salt length');
	}
	const prk = await hmacSha256(saltBytes, ikm);

	// 5. CEK (16 bytes) & NONCE (12 bytes) per RFC 8188
	const cekInfo = textEncoder.encode('Content-Encoding: aes128gcm\0');
	const cek = (await hmacSha256(prk, concatBytes(cekInfo, new Uint8Array([0x01])))).slice(0, 16);

	const nonceInfo = textEncoder.encode('Content-Encoding: nonce\0');
	const nonce = (await hmacSha256(prk, concatBytes(nonceInfo, new Uint8Array([0x01])))).slice(0, 12);

	// 6. Plaintext + 0x02 final-record delimiter, encrypted with AES-128-GCM
	const padded = concatBytes(plaintextBytes, new Uint8Array([0x02]));
	const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
	const ciphertext = new Uint8Array(
		await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, padded)
	);

	// 7. RFC 8188 header: salt(16) || rs(4 BE) || idlen(1=65) || keyid(as_public 65)
	const header = new Uint8Array(16 + 4 + 1 + asPublicBytes.byteLength);
	header.set(saltBytes, 0);
	const dv = new DataView(header.buffer);
	dv.setUint32(16, rs, false);
	header[20] = asPublicBytes.byteLength;
	header.set(asPublicBytes, 21);

	const body = concatBytes(header, ciphertext);

	return {
		body,
		header,
		ciphertext,
		salt: saltBytes,
		asPublicBytes,
		ecdhSecret,
		ikm,
		cek,
		nonce
	};
}

/**
 * Create a VAPID ES256 JWT and Authorization header per RFC 8292.
 */
export async function createVapidJwt({
	endpoint,
	subject,
	publicKey,
	privateKey,
	ttlSeconds = 12 * 3600,
	nowSeconds = null
}) {
	const aud = new URL(endpoint).origin;
	const now = nowSeconds !== null ? Math.floor(nowSeconds) : Math.floor(Date.now() / 1000);
	const exp = now + Math.min(24 * 3600, Math.max(60, Math.floor(ttlSeconds)));

	const pubStr = String(publicKey || '').trim();
	const privStr = String(privateKey || '').trim();
	const subStr = String(subject || '').trim();

	const pubBytes = base64UrlDecode(pubStr);
	const privBytes = base64UrlDecode(privStr);
	const jwk = buildEcPrivateJwk(pubBytes, privBytes);

	const signingKey = await crypto.subtle.importKey(
		'jwk',
		jwk,
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);

	const headerObj = { typ: 'JWT', alg: 'ES256' };
	const payloadObj = { aud, exp, sub: subStr };

	const signingInput = `${base64UrlEncode(textEncoder.encode(JSON.stringify(headerObj)))}.${base64UrlEncode(textEncoder.encode(JSON.stringify(payloadObj)))}`;
	const signature = new Uint8Array(
		await crypto.subtle.sign(
			{ name: 'ECDSA', hash: 'SHA-256' },
			signingKey,
			textEncoder.encode(signingInput)
		)
	);

	const jwt = `${signingInput}.${base64UrlEncode(signature)}`;
	return {
		jwt,
		authorization: `vapid t=${jwt}, k=${pubStr}`,
		header: headerObj,
		payload: payloadObj
	};
}

/**
 * Verify a VAPID ES256 JWT against a raw base64url P-256 public key (useful for tests).
 */
export async function verifyVapidJwt(jwt, publicKey) {
	const parts = String(jwt || '').split('.');
	if (parts.length !== 3) return false;
	const [headerB64, payloadB64, sigB64] = parts;
	const pubBytes = base64UrlDecode(publicKey);
	if (pubBytes.byteLength !== 65 || pubBytes[0] !== 0x04) return false;

	const verifyKey = await crypto.subtle.importKey(
		'raw',
		pubBytes,
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify']
	);

	const sigBytes = base64UrlDecode(sigB64);
	return crypto.subtle.verify(
		{ name: 'ECDSA', hash: 'SHA-256' },
		verifyKey,
		sigBytes,
		textEncoder.encode(`${headerB64}.${payloadB64}`)
	);
}

/**
 * Send an encrypted Web Push notification to a subscriber endpoint.
 */
export async function sendWebPush({
	subscription,
	payload,
	vapid,
	ttl = 86400,
	urgency = 'normal',
	fetchImpl = fetch
}) {
	const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
	const [{ body }, { authorization }] = await Promise.all([
		encryptWebPushPayload({
			payload: payloadStr,
			p256dh: subscription.p256dh,
			auth: subscription.auth
		}),
		createVapidJwt({
			endpoint: subscription.endpoint,
			subject: vapid.subject,
			publicKey: vapid.publicKey,
			privateKey: vapid.privateKey
		})
	]);

	const res = await fetchImpl(subscription.endpoint, {
		method: 'POST',
		headers: {
			'TTL': String(ttl),
			'Urgency': urgency,
			'Content-Type': 'application/octet-stream',
			'Content-Encoding': 'aes128gcm',
			'Authorization': authorization
		},
		body
	});

	return {
		ok: res.ok,
		status: res.status,
		gone: res.status === 404 || res.status === 410
	};
}
