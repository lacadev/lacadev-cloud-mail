import http from '@/axios/index.js';

export function emailList(accountId, allReceive, emailId, timeSort, size, type, threadMode, labelId) {
    const params = { accountId, allReceive, emailId, timeSort, size, type };
    if (threadMode !== undefined && threadMode !== null) {
        params.threadMode = threadMode;
    }
    if (labelId !== undefined && labelId !== null && Number(labelId) > 0) {
        params.labelId = Number(labelId);
    }
    return http.get('/email/list', { params });
}

export function emailDelete(emailIds, expandThread = false) {
    const ids = Array.isArray(emailIds) ? emailIds.join(',') : emailIds;
    const params = { emailIds: ids };
    if (expandThread) {
        params.expandThread = 1;
    }
    return http.delete('/email/delete', { params });
}

export function emailLatest(emailId, accountId, allReceive) {
    return http.get('/email/latest', { params: { emailId, accountId, allReceive }, noMsg: true, timeout: 35 * 1000 });
}

export function emailRead(emailIds, expandThread = false) {
    const body = { emailIds };
    if (expandThread) {
        body.expandThread = true;
    }
    return http.put('/email/read', body);
}

export function emailBatch(emailIds, action, expandThread = false) {
    const body = { emailIds, action };
    if (expandThread) {
        body.expandThread = true;
    }
    return http.post('/email/batch', body);
}

export function emailTrashList(emailId, size, timeSort = 0, labelId = 0) {
    const params = { emailId, size, timeSort };
    if (Number(labelId) > 0) params.labelId = Number(labelId);
    return http.get('/email/trash', { params });
}

export function emailRestore(emailIds) {
    return http.put('/email/restore', { emailIds });
}

export function emailPermanentDelete(emailIds) {
    const ids = Array.isArray(emailIds) ? emailIds.join(',') : emailIds;
    return http.delete('/email/permanent', { params: { emailIds: ids } });
}

export function emailSpamList(emailId, size, timeSort = 0, labelId = 0) {
    const params = { emailId, size, timeSort };
    if (Number(labelId) > 0) params.labelId = Number(labelId);
    return http.get('/email/spam', { params });
}

export function emailMarkSpam(emailIds, blockSender = false, expandThread = false) {
    const body = { emailIds, blockSender };
    if (expandThread) {
        body.expandThread = true;
    }
    return http.put('/email/spam', body);
}

export function emailMarkNotSpam(emailIds, unblockSender = false, expandThread = false) {
    const body = { emailIds, unblockSender };
    if (expandThread) {
        body.expandThread = true;
    }
    return http.put('/email/notSpam', body);
}

export function emailSearch(q, accountId, allReceive, cursor, size, labelId = 0, folder = '') {
    const params = { q, accountId, allReceive, cursor, size };
    if (Number(labelId) > 0) params.labelId = Number(labelId);
    if (folder) params.folder = folder;
    return http.get('/email/search', { params });
}

export function emailThread(threadId) {
    return http.get('/email/thread/' + threadId);
}

export function emailDetail(emailId) {
    return http.get('/email/detail', { params: { emailId } });
}

export function emailScheduledList(emailId, size) {
    return http.get('/email/scheduled', { params: { emailId, size } });
}

export function emailCancelScheduled(emailIds) {
    const ids = Array.isArray(emailIds) ? emailIds.join(',') : emailIds;
    return http.delete('/email/scheduled', { params: { emailIds: ids } });
}

export function emailCancelScheduledPost(emailId) {
    return http.post('/email/cancel-scheduled', { emailId });
}

export function emailArchiveList(emailId, size, timeSort, labelId = 0) {
    const params = { emailId, size, timeSort };
    if (Number(labelId) > 0) params.labelId = Number(labelId);
    return http.get('/email/archive', { params });
}

export function emailArchive(emailIds, expandThread = false) {
    return http.put('/email/archive', { emailIds, expandThread });
}

export function emailUnarchive(emailIds, expandThread = false) {
    return http.put('/email/unarchive', { emailIds, expandThread });
}

export function emailSnoozedList(size = 30) {
    return http.get('/email/snoozed', { params: { size } });
}

export function emailSnooze(emailIds, snoozeUntil, expandThread = false) {
    return http.put('/email/snooze', { emailIds, snoozeUntil, expandThread });
}

export function emailUnsnooze(emailIds, expandThread = false) {
    return http.put('/email/unsnooze', { emailIds, expandThread });
}

export function emailSend(form, progress) {
    return http.post('/email/send', form, {
        onUploadProgress: (e) => {
            progress(e);
        },
        noMsg: true
    });
}
