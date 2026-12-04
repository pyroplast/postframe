// PostFrame service worker: keeps the editor shell usable offline.
// - Pages: network first, falling back to the cached copy (or the cached editor at the scope root).
// - Build assets, fonts and wasm: cache first (their URLs are content-hashed or versioned by the release).
// - API calls and other origins are never cached, so posts, keys and AI requests always go to the network.
const VERSION = "pf-v4";
const SCOPE = new URL(self.registration.scope);
const ROOT = SCOPE.pathname;
const SHELL = [
  ROOT,
  ROOT + "manifest.webmanifest",
  ROOT + "icon.svg",
  ROOT + "wasm/resvg.wasm",
  ...["latin", "latin-ext"].flatMap((s) => [400, 600, 700].map((w) => `${ROOT}fonts/inter-${s}-${w}.ttf`)),
];

const ASSET_RE = /static\/(?:chunks|media)\/[A-Za-z0-9._~-]+\.(?:js|css|woff2)/g;

/**
 * Caches the shell, the editor page's build assets, and the chunks those load lazily
 * (e.g. the renderer's worker), found by scanning the cached JS two levels deep.
 */
async function precache() {
  const c = await caches.open(VERSION);
  await Promise.all(SHELL.map((u) => c.add(u).catch(() => undefined)));
  const page = await c.match(ROOT);
  if (!page) return;
  const seen = new Set();
  let next = [await page.text()];
  for (let depth = 0; depth < 3 && next.length; depth++) {
    const found = [];
    for (const text of next) for (const m of text.matchAll(ASSET_RE)) found.push(ROOT + "_next/" + m[0]);
    const fresh = [...new Set(found)].filter((u) => !seen.has(u));
    fresh.forEach((u) => seen.add(u));
    next = (
      await Promise.all(
        fresh.map(async (u) => {
          try {
            const res = await fetch(u);
            if (!res.ok) return "";
            await c.put(u, res.clone());
            return u.endsWith(".js") ? await res.text() : "";
          } catch {
            return "";
          }
        }),
      )
    ).filter(Boolean);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  const p = url.pathname.slice(ROOT.length - 1);
  return p.startsWith("/_next/static/") || p.startsWith("/fonts/") || p.startsWith("/wasm/") || p.startsWith("/icons/") || p.startsWith("/vendor/");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(ROOT)) return;
  if (url.pathname.startsWith(ROOT + "api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req, { ignoreSearch: true })) || (await caches.match(ROOT)) || Response.error()),
    );
    return;
  }

  if (isStaticAsset(url)) {
    // Assets are content-hashed, so the query never changes the bytes, but scripts can read it
    // (Turbopack's worker takes its config from its own URL). Match without the query and serve a
    // fresh Response, so the worker's location stays the requested URL, query included.
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => {
        if (hit) return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers });
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            url.search = "";
            caches.open(VERSION).then((c) => c.put(url.href, copy));
          }
          return res;
        });
      }),
    );
  }
});
