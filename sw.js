// Offline-Betrieb und die Kopfzeilen, die mehrere Rechenkerne erlauben.
const LAGER = "sticker-v1", FEST = "sticker-modelle-v2";
const DESIGNS = ["feen", "funken", "sakura", "candy", "wolf", "wald", "weihnacht"].flatMap((d) => [`theme/${d}-a.jpg`, `theme/${d}-ic.png`]);
const APP = [...DESIGNS, "theme/funken-mond.jpg", "./", "index.html", "stil.css", "design.js", "app.js", "kern.js", "arbeiter.js", "manifest.webmanifest", "fee-180.png", "fee-512.png"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(LAGER).then((c) => c.addAll(APP.map((p) => new Request(p, { cache: "reload" }))))); });
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (![LAGER, FEST].includes(k)) await caches.delete(k);
  // abgelöste Modelle vom Handy räumen, die anderen bleiben
  const fest = await caches.open(FEST);
  for (const r of await fest.keys()) if (/\/(ormbg_u8|prompt_encoder_mask)/.test(r.url)) await fest.delete(r);
  await self.clients.claim();
})()));
function mit(r) {
  if (!r || r.type === "opaque") return r;
  const k = new Headers(r.headers);
  k.set("Cross-Origin-Opener-Policy", "same-origin");
  k.set("Cross-Origin-Embedder-Policy", "require-corp");
  k.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: k });
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const gross = /\/(modelle|vendor)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(gross ? FEST : LAGER);
    if (gross) {                                             // ändern sich nie: aus dem Lager
      const da = await c.match(e.request);
      if (da) return mit(da);
    }
    try {
      const r = await fetch(e.request, gross ? {} : { cache: "no-cache" });   // sonst kämen Updates verspätet an
      if (r.ok && r.status === 200) e.waitUntil(c.put(e.request, r.clone()).catch(() => {}));
      return mit(r);
    } catch (f) {
      const da = await c.match(e.request, { ignoreSearch: true });
      if (da) return mit(da);
      throw f;
    }
  })());
});
