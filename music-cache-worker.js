// Retire the obsolete virtual MP3 endpoint. Leave native HTTP range/cache handling intact.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  try { await caches.delete('birthday-verified-music-v1'); }
  finally { await self.registration.unregister(); }
})()));
