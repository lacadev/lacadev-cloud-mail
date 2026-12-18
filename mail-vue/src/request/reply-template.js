import http from '@/axios/index.js';

export function replyTemplateList() {
    return http.get('/replyTemplate/list');
}

export function replyTemplateAdd(payload) {
    return http.post('/replyTemplate/add', payload);
}

export function replyTemplateSet(payload) {
    return http.put('/replyTemplate/set', payload);
}

export function replyTemplateReorder(templateIds) {
    return http.put('/replyTemplate/reorder', { templateIds });
}

export function replyTemplateDelete(templateId) {
    return http.delete('/replyTemplate/delete', { params: { templateId } });
}
