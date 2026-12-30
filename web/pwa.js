"use strict";
/* Installable, offline-capable, self-updating app shell. See docs/APP.md. */
const PWA = { reg: null, evt: null, standalone: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true };
const pwaIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function pwaToast(msg, ms) {
  let t = document.getElementById("pwaToast"); if (!t) { t = document.createElement("div"); t.id = "pwaToast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("on"); clearTimeout(t._h); if (ms) t._h = setTimeout(() => t.classList.remove("on"), ms);
}
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((r) => {
    PWA.reg = r;
    const check = () => r.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); }); setInterval(check, 30 * 60 * 1000);
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!had || reloading) return;   // first install: nothing to refresh
    reloading = true; pwaToast("Updated to the newest version \u2014 refreshing\u2026", 2500); setTimeout(() => location.reload(), 1500);
  });
}
/* The first page load happens before the worker controls the page, so its data files were not saved. Once the worker is in charge, ask for the current city's files again
 * (answered mostly from the browser's own cache, so it costs little) so the app opens offline after the very first visit. Once per city and build. */
async function pwaWarm() {
  try {
    if (!navigator.serviceWorker.controller) return;
    const key = (typeof S !== "undefined" && S.meta && S.meta.key) || new URLSearchParams(location.search).get("city") || "pune", tag = "pwaWarm_" + key;
    if (sessionStorage.getItem(tag)) return; sessionStorage.setItem(tag, "1");
    const list = (await (await fetch("offline.json")).json())[key]; if (!list) return;
    for (const u of list) { try { await fetch(u); } catch (e) { /* offline or missing: skip */ } }
  } catch (e) { /* never disturb the page */ }
}
if ("serviceWorker" in navigator) navigator.serviceWorker.ready.then(() => setTimeout(pwaWarm, 3000));
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); PWA.evt = e; pwaMenu(); });
window.addEventListener("appinstalled", () => { PWA.evt = null; PWA.standalone = true; pwaToast("Installed. Open CityLens from your home screen.", 4000); pwaMenu(); });
async function pwaInstall() {
  if (PWA.evt) { PWA.evt.prompt(); await PWA.evt.userChoice.catch(() => null); PWA.evt = null; pwaMenu(); }
  else alert(pwaIOS ? "On iPhone / iPad: tap the Share button (square with an arrow) in Safari, then \u201CAdd to Home Screen\u201D." : "In your browser menu choose \u201CInstall app\u201D or \u201CAdd to Home screen\u201D.");
}
async function pwaSaveOffline() {
  const key = (typeof S !== "undefined" && S.meta && S.meta.key) || new URLSearchParams(location.search).get("city") || "pune";
  let list; try { list = (await (await fetch("offline.json", { cache: "no-cache" })).json())[key]; } catch (e) { list = null; }
  if (!list) { pwaToast("Offline saving is not available yet for this city.", 3000); return; }
  const cache = await caches.open("data-v1"); let n = 0;
  for (const u of list) { try { const r = await fetch(u, { cache: "no-cache" }); if (r.ok) await cache.put(new Request(u), r); } catch (e) { /* keep going */ } n++; pwaToast(`Saving ${key.replace("_", " ")} for offline\u2026 ${Math.round(100 * n / list.length)}%`); }
  pwaToast(`${key.replace("_", " ")} saved. It now works without internet.`, 4000);
}
function pwaMenu() {
  const menu = document.getElementById("moreMenu"); if (!menu) return;
  menu.querySelectorAll(".pwaItem").forEach((x) => x.remove());
  const add = (ic, label, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "pwaItem"; b.innerHTML = `<span>${ic}</span>${label}`; b.onclick = () => { menu.hidden = true; const s = document.getElementById("moreShade"); if (s) s.hidden = true; setTimeout(fn, 30); }; menu.insertBefore(b, menu.firstChild); };
  add("\u2B07", "Save this city for offline use", pwaSaveOffline);
  if (!PWA.standalone) add("\uD83D\uDCF2", "Install as an app", pwaInstall);
}
let pwaTries = 0; const pwaT = setInterval(() => { if (document.getElementById("moreMenu")) { pwaMenu(); clearInterval(pwaT); } else if (++pwaTries > 40) clearInterval(pwaT); }, 250);
/* iPhone/iPad Safari never offers an install prompt: show a one-time, plain hint. */
if (pwaIOS && !PWA.standalone && !localStorage.getItem("pwaHintSeen")) setTimeout(() => { pwaToast("Tip: tap Share, then \u201CAdd to Home Screen\u201D to use this as an app.", 9000); try { localStorage.setItem("pwaHintSeen", "1"); } catch (e) { /* private mode */ } }, 6000);
