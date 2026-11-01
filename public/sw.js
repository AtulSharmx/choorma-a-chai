// Service worker: only shows push notifications. No offline caching (the menu must always be fresh).

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'Choorma à Chai', {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      tag: data.tag,
      renotify: !!data.tag,
      data: { url: data.url || '/menu' },
    }),
  );
});

// Tapping the notification opens (or focuses) the order page.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => {
      const open = tabs.find((t) => new URL(t.url).pathname === url);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
