// sw.js — installs instantly; shows gamenight alerts.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', () => self.clients.claim());

self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(msg.title || 'EM Wiki', {
    body: msg.body || '',
    icon: '/imgs/app.png',
    badge: '/imgs/favicon.png',
    tag: msg.tag || 'emwiki',
    renotify: true,
    requireInteraction: true,
    data: { link: msg.link || '/', page: msg.page || '/' }
  }));
});

// Tapping a gamenight alert goes straight to the Roblox server.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { link, page } = event.notification.data || {};
  event.waitUntil(self.clients.openWindow(link || page || '/'));
});
