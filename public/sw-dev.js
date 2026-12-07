// Dev only: caches media so `next dev` does not download large videos and images again on each reload.
// components/dev-service-worker.tsx registers it on localhost and removes it on every other host.
// To clear the cache, raise the version. Activate deletes the old caches.
const CACHE = "emuly-dev-media-v3";
const MEDIA = /\.(png|jpe?g|webp|avif|gif|svg|ico|mp4|webm|mp3|wav|ogg|m4a)$/i;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Only known static places. A route that makes images (such as /app/phones/<id>/screen.png, the
// live phone screen) is never cached, so a new one cannot show a stale picture by mistake.
// A new folder of media in public/ must be added here to be cached.
const STATIC = ["/_next/static/", "/_next/image", "/agents/", "/cursors/"];
const isMedia = url =>
  url.hostname.endsWith(".public.blob.vercel-storage.com") ||
  (url.origin === self.location.origin && STATIC.some(prefix => url.pathname.startsWith(prefix))
    && (url.pathname.startsWith("/_next/image") || MEDIA.test(url.pathname)));

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!isMedia(url)) return;
  event.respondWith(respond(request, url));
});

async function respond(request, url) {
  const cache = await caches.open(CACHE);
  // /_next/image puts the size in the query, so keep it. Other files ignore cache-busting queries.
  const ignoreSearch = !url.pathname.startsWith("/_next/image");
  let cached = await cache.match(request.url, { ignoreSearch });
  if (!cached) {
    let response;
    // Download the full file without the Range header, so the cache holds the whole file.
    try { response = await fetch(request.url, { mode: request.mode === "no-cors" ? "no-cors" : "cors", credentials: "same-origin" }); }
    catch { return fetch(request); }
    if (response.status !== 200) return response;
    await cache.put(request.url, response.clone());
    cached = response;
  }
  const range = request.headers.get("range");
  if (!range) return cached;
  return slice(cached, range);
}

// Video playback and seeking ask for byte ranges. Answer them from the cached full file.
async function slice(response, range) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  const blob = await response.blob();
  const size = blob.size;
  if (!m || (!m[1] && !m[2])) return response;
  let start, end;
  if (m[1]) { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
  else { start = Math.max(size - Number(m[2]), 0); end = size - 1; }
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const part = blob.slice(start, end + 1);
  return new Response(part, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": response.headers.get("Content-Type") || "application/octet-stream",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(part.size),
      "Accept-Ranges": "bytes",
    },
  });
}
