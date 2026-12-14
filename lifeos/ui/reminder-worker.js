// No fetch interception or caching. A push contains no workspace data.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('LifeOS', {
      body: 'A scheduled reminder is due.',
      tag: 'lifeos-reminders',
      renotify: true,
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const target = new URL('/lifeos/#reminders', self.location.origin);
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => client.url === target.href);
      if (open) return open.focus();
      // Never navigate an unrelated editor away from an unsaved draft.
      return self.clients.openWindow(target.href);
    })(),
  );
});
