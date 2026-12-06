const endpoint = new URL('audio/verified-canon.mp3', self.registration.scope).href;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function localAudio(request) {
  const cache = await caches.open('birthday-verified-music-v1');
  const saved = await cache.match(endpoint);
  if (!saved) return new Response(null, { status:404 });
  const blob = await saved.blob();
  const headers = { 'Content-Type':'audio/mpeg', 'Accept-Ranges':'bytes' };
  const range = request.headers.get('Range');
  if (!range || request.method === 'HEAD') {
    headers['Content-Length'] = blob.size;
    return new Response(request.method === 'HEAD' ? null : blob, { headers });
  }
  const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
  const invalid = () => new Response(null, {
    status:416, headers:{ 'Content-Range':'bytes */' + blob.size }
  });
  if (!parts || (!parts[1] && !parts[2])) return invalid();
  const start = parts[1] ? Number(parts[1]) : Math.max(0, blob.size - Number(parts[2]));
  const end = parts[1] && parts[2] ? Math.min(blob.size - 1, Number(parts[2])) : blob.size - 1;
  if (start > end) return invalid();
  headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + blob.size;
  headers['Content-Length'] = end - start + 1;
  return new Response(blob.slice(start, end + 1, 'audio/mpeg'), { status:206, headers });
}

self.addEventListener('fetch', event => {
  if (event.request.url === endpoint && ['GET','HEAD'].includes(event.request.method)) {
    event.respondWith(localAudio(event.request));
  }
});
