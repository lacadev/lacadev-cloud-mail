import { parseHTML } from 'linkedom';

const FORBIDDEN_TAGS = new Set([
	'script',
	'iframe',
	'object',
	'embed',
	'form',
	'style',
	'link',
	'meta',
	'base',
	'svg',
	'math',
	'template',
	'noscript',
	'input',
	'button',
	'textarea',
	'select',
	'option',
	'applet',
	'frame',
	'frameset',
	'audio',
	'video',
	'source'
]);

const FORBIDDEN_ATTRS = new Set([
	'srcdoc',
	'formaction',
	'xlink:href',
	'action',
	'background',
	'dynsrc',
	'lowsrc'
]);

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i;
const DANGEROUS_STYLE_REGEX = /(expression\s*\(|javascript\s*:|vbscript\s*:|url\s*\(|@import|-moz-binding|behavior\s*:)/i;

function normalizeProtocol(val) {
	return String(val || '').replace(/[\u0000-\u0020]+/g, '').toLowerCase();
}

function isSafeLinkUrl(val) {
	const raw = String(val || '').trim();
	if (!raw) return false;
	const norm = normalizeProtocol(raw);
	if (norm.startsWith('javascript:') || norm.startsWith('vbscript:') || norm.startsWith('data:')) {
		return false;
	}
	return (
		norm.startsWith('https://') ||
		norm.startsWith('http://') ||
		norm.startsWith('mailto:') ||
		norm.startsWith('tel:')
	);
}

function isSafeImgSrc(val) {
	const raw = String(val || '').trim();
	if (!raw) return false;
	const norm = normalizeProtocol(raw);
	if (norm.startsWith('javascript:') || norm.startsWith('vbscript:')) {
		return false;
	}
	if (norm.startsWith('data:')) {
		return SAFE_DATA_IMAGE_REGEX.test(raw);
	}
	return (
		norm.startsWith('https://') ||
		norm.startsWith('http://') ||
		norm.startsWith('/attachments/') ||
		norm.startsWith('attachments/')
	);
}

// CSS-wide keywords (initial, inherit, unset, revert) are only valid as a whole value.
// Chrome copies Gmail signatures as "border-style: initial solid initial initial",
// which browsers reject, losing the divider. Replace each keyword with the
// property's initial value so the declaration is valid in every mail client.
const WIDE_KEYWORD = /^(initial|inherit|unset|revert|revert-layer)$/i;

function initialValueFor(prop) {
	if (/^border(-(top|right|bottom|left))?-style$/.test(prop)) return 'none';
	if (/^border(-(top|right|bottom|left))?-color$/.test(prop)) return 'currentcolor';
	if (/^border(-(top|right|bottom|left))?-width$/.test(prop)) return 'medium';
	if (/^border-radius$/.test(prop)) return '0';
	if (/^(margin|padding)$/.test(prop)) return '0';
	return null;
}

export function fixCssWideKeywords(decl) {
	const i = decl.indexOf(':');
	if (i < 0) return decl;
	const prop = decl.slice(0, i).trim().toLowerCase();
	const tokens = decl.slice(i + 1).trim().split(/\s+/);
	if (tokens.length < 2 || !tokens.some(t => WIDE_KEYWORD.test(t))) return decl;
	const def = initialValueFor(prop);
	if (!def) return decl;
	return `${decl.slice(0, i)}: ${tokens.map(t => (WIDE_KEYWORD.test(t) ? def : t)).join(' ')}`;
}

function sanitizeStyle(styleVal) {
	if (!styleVal) return '';
	const parts = String(styleVal).split(';');
	const kept = [];
	for (const part of parts) {
		const trimmed = part.trim();
		if (!trimmed) continue;
		if (DANGEROUS_STYLE_REGEX.test(trimmed)) {
			continue;
		}
		kept.push(fixCssWideKeywords(trimmed));
	}
	return kept.join('; ');
}

export function escapePlainTextToHtml(text) {
	return String(text || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/\r?\n/g, '<br>');
}

/**
 * Server-side HTML sanitizer for rich email signatures (zero external deps beyond linkedom).
 * Removes dangerous elements, all on* handlers, javascript:/vbscript: URLs, non-image data: URIs,
 * and dangerous CSS values while preserving formatting and base64 raster logo images.
 */
export function sanitizeSignatureHtml(html) {
	const raw = String(html || '');
	if (!raw.trim()) {
		return '';
	}

	const { document } = parseHTML(`<div id="__sig_root__">${raw}</div>`);
	const root = document.getElementById('__sig_root__');
	if (!root) {
		return '';
	}

	// Remove forbidden tags first (collecting into array to avoid live mutation issues)
	const allNodes = Array.from(root.querySelectorAll('*'));
	for (const el of allNodes) {
		const tag = String(el.tagName || '').toLowerCase();
		if (FORBIDDEN_TAGS.has(tag)) {
			el.remove();
		}
	}

	// Sanitize attributes on remaining elements
	const remaining = Array.from(root.querySelectorAll('*'));
	for (const el of remaining) {
		const tag = String(el.tagName || '').toLowerCase();
		const attrs = Array.from(el.attributes || []);

		for (const attr of attrs) {
			const name = String(attr.name || '').toLowerCase();
			const val = String(attr.value || '');

			if (name.startsWith('on') || FORBIDDEN_ATTRS.has(name)) {
				el.removeAttribute(attr.name);
				continue;
			}

			if (name === 'href') {
				if (tag === 'a' && isSafeLinkUrl(val)) {
					el.setAttribute('href', val.trim());
				} else {
					el.removeAttribute(attr.name);
				}
				continue;
			}

			if (name === 'src') {
				if (tag === 'img' && isSafeImgSrc(val)) {
					el.setAttribute('src', val.trim());
				} else {
					el.removeAttribute(attr.name);
				}
				continue;
			}

			if (name === 'cite' || name === 'poster') {
				if (!isSafeLinkUrl(val)) {
					el.removeAttribute(attr.name);
				}
				continue;
			}

			if (name === 'style') {
				const cleanStyle = sanitizeStyle(val);
				if (cleanStyle) {
					el.setAttribute('style', cleanStyle);
				} else {
					el.removeAttribute(attr.name);
				}
				continue;
			}

			// Catch any javascript:/vbscript: stuffed into other attributes
			const normVal = normalizeProtocol(val);
			if (normVal.startsWith('javascript:') || normVal.startsWith('vbscript:')) {
				el.removeAttribute(attr.name);
			}
		}
	}

	return root.innerHTML;
}

export default {
	sanitizeSignatureHtml,
	escapePlainTextToHtml
};
