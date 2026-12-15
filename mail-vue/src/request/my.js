import http from '@/axios/index.js';

export function loginUserInfo() {
    return http.get('/my/loginUserInfo');
}

export function resetPassword(password) {
    return http.put('/my/resetPassword', { password });
}

export function updatePreferences(params) {
    return http.put('/my/preferences', params);
}

export function getAutoReply() {
    return http.get('/my/autoReply');
}

export function setAutoReply(params) {
    return http.put('/my/autoReply', params);
}

export function blockList() {
    return http.get('/block/list');
}

export function blockAdd(pattern) {
    return http.post('/block/add', { pattern });
}

export function blockDelete(id) {
    return http.delete('/block/delete', { params: { id } });
}

export function userDelete() {
    return http.delete('/my/delete');
}
