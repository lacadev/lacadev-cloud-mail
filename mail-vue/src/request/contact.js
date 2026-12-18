import http from '@/axios/index.js';

export function contactList(params) {
    return http.get('/contact/list', { params });
}

export function contactSuggest(q = '', limit = 10) {
    return http.get('/contact/suggest', { params: { q, limit }, noMsg: true });
}

export function contactAdd(payload) {
    return http.post('/contact/add', payload);
}

export function contactSet(payload) {
    return http.put('/contact/set', payload);
}

export function contactDelete(contactIds) {
    const ids = Array.isArray(contactIds) ? contactIds.join(',') : String(contactIds);
    return http.delete('/contact/delete', { params: { contactIds: ids } });
}

export function contactImportCsv(csv) {
    return http.post('/contact/import-csv', { csv });
}

export function contactMigrateRecent(emails) {
    return http.post('/contact/migrate-recent', { emails }, { noMsg: true });
}

async function downloadContactFile(path, filename) {
    const token = localStorage.getItem('token') || '';
    const base = import.meta.env.VITE_API_URL || '/api';
    const res = await fetch(`${base}${path}`, {
        headers: { Authorization: token }
    });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

export function contactExportCsv() {
    return downloadContactFile('/contact/export-csv', 'contacts.csv');
}

export function contactExportVcf() {
    return downloadContactFile('/contact/export-vcf', 'contacts.vcf');
}
