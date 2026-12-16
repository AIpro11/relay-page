self.addEventListener('push', (e) => e.waitUntil(
  self.registration.showNotification('Private chat', {
    body: 'You have a new message. Open the app to receive it.', tag: 'new-message', renotify: true,
  })));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then((list) =>
    list[0] ? list[0].focus() : clients.openWindow('./')));
});
