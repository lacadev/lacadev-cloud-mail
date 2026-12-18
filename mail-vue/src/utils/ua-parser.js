export function parseUserAgent(uaString) {
	const ua = String(uaString || '');
	if (!ua) {
		return { browser: '', os: '', isMobile: false };
	}

	let browser = 'Browser';
	if (/EdgA?\/|EdgiOS\//i.test(ua)) browser = 'Edge';
	else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
	else if (/SamsungBrowser\//i.test(ua)) browser = 'Samsung Internet';
	else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
	else if (/CriOS\/|Chrome\//i.test(ua)) browser = 'Chrome';
	else if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) browser = 'Safari';

	let os = '';
	let isMobile = false;
	if (/iPhone|iPod/i.test(ua)) {
		os = 'iOS';
		isMobile = true;
	} else if (/iPad/i.test(ua)) {
		os = 'iPadOS';
		isMobile = true;
	} else if (/Android/i.test(ua)) {
		os = 'Android';
		isMobile = true;
	} else if (/Windows NT/i.test(ua)) {
		os = 'Windows';
	} else if (/Mac OS X|Macintosh/i.test(ua)) {
		os = 'macOS';
	} else if (/CrOS/i.test(ua)) {
		os = 'ChromeOS';
	} else if (/Linux/i.test(ua)) {
		os = 'Linux';
	}

	return { browser, os, isMobile };
}
