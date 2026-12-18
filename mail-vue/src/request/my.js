import http from '@/axios/index.js';

export function loginUserInfo() {
    return http.get('/my/loginUserInfo');
}

export function resetPassword(password, currentPassword = '') {
    return http.put('/my/resetPassword', { password, currentPassword });
}

export function twoFaSetup() {
    return http.post('/my/2fa/setup');
}

export function twoFaEnable(code, password) {
    return http.post('/my/2fa/enable', { code, password });
}

export function twoFaDisable(password, code) {
    return http.post('/my/2fa/disable', { password, code });
}

export function twoFaRegenerateRecovery(password, code) {
    return http.post('/my/2fa/recovery-codes', { password, code });
}

export function getSessions() {
    return http.get('/my/sessions');
}

export function revokeSession(id) {
    return http.delete(`/my/sessions/${encodeURIComponent(id)}`);
}

export function revokeOtherSessions() {
    return http.post('/my/sessions/revoke-others');
}

export function getMyAudit(params) {
    return http.get('/my/audit', { params });
}

export function getLoginAlerts() {
    return http.get('/my/login-alerts');
}

export function dismissLoginAlerts(id = null) {
    return http.post('/my/login-alerts/dismiss', id ? { id } : {});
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
