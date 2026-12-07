// Lightweight active Service Worker for Teacher Ivan PWA notifications & cache hygiene
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch {}
      await self.clients.claim();
    })()
  );
});

self.addEventListener('push', (event) => {
  let title = 'Teacher Ivan English';
  let body = 'Tienes una nueva notificación / You have a new update.';
  let url = '/';

  try {
    if (event.data) {
      const text = event.data.text();
      try {
        const parsed = JSON.parse(text);
        if (parsed.title) title = String(parsed.title);
        if (parsed.body) body = String(parsed.body);
        if (parsed.url) url = String(parsed.url);
      } catch {
        if (text && text.trim()) body = text.trim();
      }
    }
  } catch {}

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      renotify: true,
      tag: 'ti-push-alert',
      data: { url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus();
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
