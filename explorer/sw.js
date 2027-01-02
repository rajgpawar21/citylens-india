"use strict";
/* CityLens service worker. BUILD and SHELL are stamped by scripts/build_sw.py when the site is published, so every push to main gives a new worker and the app updates itself.
 * App files: cached on install (works offline). Data files: always asked for with a cheap "has it changed?" request first, the saved copy is used when offline or slow.
 * Nothing here ever blocks the page: any failure falls back to the network. */
const BUILD = "dev";
const SHELL = [];
const SH = "shell-" + BUILD, DT = "data-v1";
self.addEventListener("install", (e) => {
  e.waitUntil((async () => { const c = await caches.open(SH); await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => null))); await self.skipWaiting(); })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== SH && k !== DT) await caches.delete(k); await self.clients.claim(); })());
});
const timeout = (ms) => new Promise((_, r) => setTimeout(() => r(new Error("slow")), ms));
async function fresh(req, cacheName, ms) {   // network first (revalidating), saved copy as fallback
  const cache = await caches.open(cacheName);
  try { const res = await Promise.race([fetch(req, { cache: "no-cache" }), timeout(ms)]); if (res && res.ok) cache.put(req, res.clone()); return res; }
  catch (err) { const hit = await cache.match(req, { ignoreSearch: false }); if (hit) return hit; throw err; }
}
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  const path = url.pathname;
  if (req.mode === "navigate" || path.endsWith("/") || path.endsWith("/index.html")) { e.respondWith(fresh(req, SH, 4000).catch(async () => (await caches.match("index.html", { ignoreSearch: true })) || (await caches.match("./", { ignoreSearch: true })) || Response.error())); return; }
  if (path.includes("/data/")) { e.respondWith(fresh(req, DT, 8000)); return; }
  if (path.endsWith("/sw.js")) return;
  e.respondWith((async () => { const hit = await caches.match(req, { ignoreSearch: true }); if (hit) return hit; const res = await fetch(req); if (res && res.ok) (await caches.open(SH)).put(req, res.clone()); return res; })());
});
