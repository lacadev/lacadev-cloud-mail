import http from '@/axios/index.js';

export function draftList() {
    return http.get('/draft/list');
}

export function draftDetail(draftId) {
    return http.get('/draft/detail', { params: { draftId } });
}

export function draftSave(payload) {
    return http.post('/draft/save', payload, { noMsg: true });
}

export function draftDelete(draftIds) {
    const ids = Array.isArray(draftIds) ? draftIds.join(',') : String(draftIds);
    return http.delete('/draft/delete', { params: { draftIds: ids } });
}

export function draftMigrate(drafts) {
    return http.post('/draft/migrate', { drafts }, { noMsg: true });
}
