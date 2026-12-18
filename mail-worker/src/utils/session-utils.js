const encoder = new TextEncoder();

export const SESSION_LAST_ACTIVE_THROTTLE_MS = 10 * 60 * 1000;
export const MAX_SESSIONS = 10;

export function getEntryToken(item) {
	if (typeof item === 'string') return item;
	if (item && typeof item === 'object' && typeof item.token === 'string') return item.token;
	return '';
}

export function normalizeSessionEntry(item) {
	if (typeof item === 'string') {
		return {
			token: item,
			createTime: null,
			lastActive: null,
			ua: '',
			ip: '',
			country: '',
			legacy: true
		};
	}
	if (item && typeof item === 'object') {
		return {
			token: String(item.token || ''),
			createTime: item.createTime || null,
			lastActive: item.lastActive || null,
			ua: String(item.ua || ''),
			ip: String(item.ip || ''),
			country: String(item.country || ''),
			legacy: false
		};
	}
	return null;
}

export function getRequestCountry(c) {
	const cfCountry = c?.req?.raw?.cf?.country || c?.req?.header?.('cf-ipcountry') || '';
	const clean = String(cfCountry).trim().toUpperCase();
	if (!clean || clean === 'XX' || clean === 'T1') return '';
	return clean;
}

export function getRequestIp(c) {
	return c?.req?.header?.('cf-connecting-ip') || c?.req?.header?.('x-forwarded-for') || '';
}

export function parseUaSimple(uaString) {
	const ua = String(uaString || '');
	if (!ua) {
		return { browser: 'Unknown', os: 'Unknown', label: 'Unknown' };
	}

	let browser = 'Browser';
	if (/EdgA?\/|EdgiOS\//i.test(ua)) browser = 'Edge';
	else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
	else if (/SamsungBrowser\//i.test(ua)) browser = 'Samsung Internet';
	else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
	else if (/CriOS\/|Chrome\//i.test(ua)) browser = 'Chrome';
	else if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) browser = 'Safari';

	let os = 'Unknown OS';
	if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
	else if (/Android/i.test(ua)) os = 'Android';
	else if (/Windows NT/i.test(ua)) os = 'Windows';
	else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
	else if (/CrOS/i.test(ua)) os = 'ChromeOS';
	else if (/Linux/i.test(ua)) os = 'Linux';

	return {
		browser,
		os,
		label: `${browser} · ${os}`
	};
}

export async function hashSessionId(token) {
	const buf = await crypto.subtle.digest('SHA-256', encoder.encode(`sess:${token}`));
	return Array.from(new Uint8Array(buf))
		.slice(0, 12)
		.map(b => b.toString(16).padStart(2, '0'))
		.join('');
}

export default {
	SESSION_LAST_ACTIVE_THROTTLE_MS,
	MAX_SESSIONS,
	getEntryToken,
	normalizeSessionEntry,
	getRequestCountry,
	getRequestIp,
	parseUaSimple,
	hashSessionId
};
