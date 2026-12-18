const OFFLINE_CACHE = 'cloudmail-offline-v2';
const OFFLINE_CACHE_KEY = '/offline';
const OFFLINE_FETCH_URLS = ['/offline', '/offline.html'];

function getLocalizedNewMailTitle() {
  const lang = String((self.navigator && self.navigator.language) || 'en').toLowerCase();
  if (lang.startsWith('vi')) return 'Thư mới';
  if (lang.startsWith('zh')) return '新邮件';
  return 'New email';
}

async function fetchCleanOfflineResponse() {
  for (const url of OFFLINE_FETCH_URLS) {
    try {
      const res = await fetch(new Request(url, { cache: 'reload', redirect: 'follow' }));
      if (res && res.ok) {
        const body = await res.arrayBuffer();
        return new Response(body, {
          status: 200,
          statusText: 'OK',
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }
    } catch (_) {}
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cleanRes = await fetchCleanOfflineResponse();
        if (cleanRes) {
          const cache = await caches.open(OFFLINE_CACHE);
          await cache.put(OFFLINE_CACHE_KEY, cleanRes);
        }
      } catch (_) {}
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('cloudmail-offline-') && k !== OFFLINE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Only provide offline fallback for top-level page navigations; never cache API or email content.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      const cached = await cache.match(OFFLINE_CACHE_KEY);
      if (cached) {
        const body = await cached.arrayBuffer();
        return new Response(body, {
          status: 200,
          statusText: 'OK',
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })
  );
});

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
  const isSecurityAlert = payload.type === 'security-alert';

  let title;
  let body = '';

  if (isSecurityAlert || isTest) {
    title = payload.title || getLocalizedNewMailTitle();
    body = payload.body || '';
  } else if (isHidden) {
    title = getLocalizedNewMailTitle();
    body = '';
  } else {
    title = payload.sender || payload.title || getLocalizedNewMailTitle();
    body = payload.subject || payload.body || '';
  }

  const url = payload.url || (isTest
    ? '/settings'
    : (emailId > 0 ? `/message?emailId=${emailId}` : '/inbox'));

  const tag = payload.tag || (isTest
    ? 'cloudmail-push-test'
    : (emailId > 0 ? `cloudmail-email-${emailId}` : 'cloudmail-new-email'));

  const options = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag,
    data: { url, emailId, isTest }
  };

  const tasks = [self.registration.showNotification(title, options)];

  if (typeof payload.unreadCount === 'number' && self.navigator && typeof self.navigator.setAppBadge === 'function') {
    tasks.push(
      (payload.unreadCount > 0
        ? self.navigator.setAppBadge(payload.unreadCount)
        : self.navigator.clearAppBadge?.()
      ).catch?.(() => {}) || Promise.resolve()
    );
  }

  event.waitUntil(Promise.all(tasks));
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
