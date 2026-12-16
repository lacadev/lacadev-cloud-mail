import http from '@/axios/index.js';

export function signatureList() {
    return http.get('/signature/list');
}

export function signatureAdd(params) {
    return http.post('/signature/add', params);
}

export function signatureSet(params) {
    return http.put('/signature/set', params);
}

export function signatureDelete(signatureId) {
    return http.delete('/signature/delete', { params: { signatureId } });
}
