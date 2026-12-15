export function buildFtsQuery(rawQuery) {
	if (!rawQuery || typeof rawQuery !== 'string') {
		return '';
	}
	const tokens = rawQuery
		.trim()
		.split(/\s+/)
		.map(tok => tok.replace(/"/g, '').trim())
		.filter(Boolean);
	if (tokens.length === 0) {
		return '';
	}
	return tokens.map(tok => `"${tok}"*`).join(' ');
}

export function escapeLike(str) {
	return String(str || '').replace(/([%_\\])/g, '\\$1');
}

export default {
	buildFtsQuery,
	escapeLike
};
