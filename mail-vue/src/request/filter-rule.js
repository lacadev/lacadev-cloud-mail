import http from '@/axios/index.js';

export function filterRuleList() {
    return http.get('/filterRule/list');
}

export function filterRuleAdd(params) {
    return http.post('/filterRule/add', params);
}

export function filterRuleSet(params) {
    return http.put('/filterRule/set', params);
}

export function filterRuleReorder(ruleIds) {
    return http.put('/filterRule/reorder', { ruleIds });
}

export function filterRuleDelete(ruleId) {
    return http.delete('/filterRule/delete', { params: { ruleId } });
}

export function filterRuleTest(match) {
    return http.post('/filterRule/test', { match });
}
