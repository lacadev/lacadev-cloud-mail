import http from '@/axios/index.js';

export function labelList() {
    return http.get('/label/list');
}

export function labelAdd(params) {
    return http.post('/label/add', params);
}

export function labelSet(params) {
    return http.put('/label/set', params);
}

export function labelDelete(labelId) {
    return http.delete('/label/delete', { params: { labelId } });
}

export function labelAssign(params) {
    return http.post('/label/assign', params);
}
