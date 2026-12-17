import http from '@/axios/index.js';
import { useSettingStore } from '@/store/setting.js';

function getApiBase() {
    return String(import.meta.env.VITE_BASE_URL || '/api').replace(/\/+$/, '');
}

function parseFilename(disposition, fallback) {
    if (!disposition) return fallback;
    const utf8Match = disposition.match(/filename\*=UTF-8''([^;\r\n]+)/i);
    if (utf8Match?.[1]) {
        try {
            return decodeURIComponent(utf8Match[1].trim());
        } catch (_) {}
    }
    const asciiMatch = disposition.match(/filename="([^"]+)"/i);
    if (asciiMatch?.[1]) {
        return asciiMatch[1].trim();
    }
    return fallback;
}

function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchAndDownload(path, fallbackFilename) {
    const { lang } = useSettingStore();
    const res = await fetch(`${getApiBase()}${path}`, {
        method: 'GET',
        headers: {
            Authorization: localStorage.getItem('token') || '',
            'accept-language': lang || 'en'
        }
    });

    if (!res.ok) {
        let message = 'Download failed';
        try {
            const json = await res.json();
            if (json?.message) message = json.message;
        } catch (_) {}
        throw new Error(message);
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        const json = await res.json();
        throw new Error(json?.message || 'Download failed');
    }

    const blob = await res.blob();
    const filename = parseFilename(res.headers.get('content-disposition'), fallbackFilename);
    const nextAfterId = (res.headers.get('x-export-next-after') || '').trim();
    triggerBlobDownload(blob, filename);
    return { filename, nextAfterId };
}

export function exportCount({ folder = '', labelId = 0 } = {}) {
    const params = {};
    if (Number(labelId) > 0) {
        params.labelId = Number(labelId);
    } else if (folder) {
        params.folder = folder;
    }
    return http.get('/email/export/count', { params });
}

export function downloadEml(emailId) {
    const q = new URLSearchParams({ emailId: String(emailId) });
    return fetchAndDownload(`/email/export/eml?${q.toString()}`, `email-${emailId}.eml`);
}

export function downloadMbox({ folder = 'inbox', labelId = 0, afterId = 0, part = 1, size = 500 } = {}) {
    const q = new URLSearchParams({
        afterId: String(afterId || 0),
        part: String(part || 1),
        size: String(size || 500)
    });
    if (Number(labelId) > 0) {
        q.set('labelId', String(labelId));
    } else {
        q.set('folder', folder || 'inbox');
    }
    return fetchAndDownload(`/email/export/mbox?${q.toString()}`, `export-part${part || 1}.mbox`);
}
