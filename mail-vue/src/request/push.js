import http from '@/axios/index.js';

export function pushConfig() {
    return http.get('/push/config', { noMsg: true });
}

export function pushSubscribe(subscription) {
    return http.post('/push/subscribe', subscription);
}

export function pushUnsubscribe(payload, config = {}) {
    return http.post('/push/unsubscribe', payload, config);
}

export function pushSendTest(payload = {}) {
    return http.post('/push/test', payload);
}
