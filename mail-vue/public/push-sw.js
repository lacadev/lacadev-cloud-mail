function getLocalizedNewMailTitle() {
  const lang = String((self.navigator && self.navigator.language) || 'en').toLowerCase();
  if (lang.startsWith('vi')) return 'Thư mới';
  if (lang.startsWith('zh')) return '新邮件';
  return 'New email';
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch (_) {
      try {
        payload = { body: event.data.text() };
      } catch (_) {
        payload = {};
      }
    }
  }

  const emailId = Number(payload.emailId || 0);
  const isTest = Boolean(payload.isTest);
  const isHidden = Boolean(payload.hidden);

  let title;
  let body = '';

  if (isTest) {
    title = payload.title || getLocalizedNewMailTitle();
    body = payload.body || '';
  } else if (isHidden) {
    title = getLocalizedNewMailTitle();
    body = '';
  } else {
    title = payload.sender || payload.title || getLocalizedNewMailTitle();
    body = payload.subject || payload.body || '';
  }

  const url = isTest
    ? '/settings'
    : (emailId > 0 ? `/message?emailId=${emailId}` : '/inbox');

  const options = {
    body,
    icon: '/mail-pwa.png',
    badge: '/mail-pwa.png',
    tag: isTest ? 'cloudmail-push-test' : (emailId > 0 ? `cloudmail-email-${emailId}` : 'cloudmail-new-email'),
    data: { url, emailId, isTest }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = (event.notification.data && event.notification.data.url) || '/inbox';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        try {
          if (new URL(client.url).origin === self.location.origin) {
            if (typeof client.navigate === 'function') {
              await client.navigate(targetUrl);
            }
            if (typeof client.focus === 'function') {
              return client.focus();
            }
          }
        } catch (_) {}
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
