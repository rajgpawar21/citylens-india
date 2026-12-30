"use strict";
/* Phone behaviour (width <= 720px). See mobile.css for the layout. Nothing here runs on larger screens.
 *  - the five top-level tabs move to a bottom tab bar (thumb reach)
 *  - the side panel becomes a bottom sheet with four snap heights: hidden (map only), peek, half, full; drag the grip or header, or tap the grip
 *  - Search / Ask / Data points stay in a slim header; News, More layers, Share, Help and map options sit behind a "more" menu
 *  - the Data points menu gets a filter box and a close button; Coverage folds away */
const MB = { on: false, st: "peek", startH: 0, snapsCache: null };
const mbQ = window.matchMedia("(max-width:720px)");
const mbRoot = document.documentElement;
const mbPx = (v) => { const d = document.createElement("div"); d.style.cssText = `position:fixed;visibility:hidden;height:${v}`; document.body.appendChild(d); const h = d.getBoundingClientRect().height; d.remove(); return h; };
const mbTop = () => $("top").getBoundingClientRect().height;
const mbNav = () => mbPx("var(--nav-h)");
function mbPeek() {
  const p = $("panel"), kids = ["sheetGrip", "subtabs", "lensHead", "slotHead"].map((id) => $(id)).filter((e) => e && !e.hidden && e.offsetParent !== null);
  const h = kids.reduce((s, e) => s + e.getBoundingClientRect().height, 0) + 10;
  return Math.max(120, Math.min(h, window.innerHeight * 0.34));
}
function mbSnaps() { const full = window.innerHeight - mbTop() - mbNav() - 8; return { hidden: 30, peek: mbPeek(), half: Math.round(window.innerHeight * 0.5), full }; }
function mbSet(px, anim) { $("panel").classList.toggle("dragging", !anim); mbRoot.style.setProperty("--sheet-h", Math.round(px) + "px"); }
function mbGo(state, anim = true) {
  MB.st = state; const s = mbSnaps(); mbSet(s[state], anim);
  ["hidden", "peek", "half", "full"].forEach((k) => document.body.classList.toggle("sheet-" + k, k === state));
}
const mbCur = () => $("panel").getBoundingClientRect().height;
function mbNearest(px, v) {   // pick the snap nearest to where the finger would land
  const s = mbSnaps(), t = px + v * 160, order = ["hidden", "peek", "half", "full"];
  return order.reduce((b, k) => (Math.abs(s[k] - t) < Math.abs(s[b] - t) ? k : b), "peek");
}
function mbDrag(el, opt = {}) {
  let y0 = 0, h0 = 0, last = 0, t0 = 0, v = 0, mode = "", moved = false, sy = 0;
  el.addEventListener("touchstart", (e) => {
    if (!MB.on || e.touches.length !== 1) return; y0 = sy = last = e.touches[0].clientY; t0 = e.timeStamp; h0 = mbCur(); v = 0; mode = opt.body ? "" : "sheet"; moved = false;
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (!MB.on) return; const y = e.touches[0].clientY, dy = y0 - y;
    if (!mode) {   // body: decide between scrolling the content and dragging the sheet
      if (Math.abs(dy) < 6) return; const b = $("panelScroll");
      mode = (MB.st !== "full" && dy > 0) || (dy < 0 && b.scrollTop <= 0) ? "sheet" : "scroll"; if (mode === "sheet") h0 = mbCur(), y0 = y;
    }
    if (mode !== "sheet") return; moved = true; e.preventDefault();
    const s = mbSnaps(), nh = Math.max(s.hidden, Math.min(s.full, h0 + (y0 - y))); mbSet(nh, false);
    const dt = Math.max(1, e.timeStamp - t0); v = (last - y) / Math.max(1, e.timeStamp - (MB.lastT || t0)); MB.lastT = e.timeStamp; last = y;
  }, { passive: false });
  el.addEventListener("touchend", () => {
    if (!MB.on || mode !== "sheet") return;
    if (!moved) { if (opt.tap) opt.tap(); return; }
    mbGo(mbNearest(mbCur(), v));
  });
}
function mbBuildGrip() {
  if ($("sheetGrip")) return; const g = document.createElement("div"); g.id = "sheetGrip"; g.setAttribute("role", "button"); g.setAttribute("aria-label", "Drag to resize the panel; tap to step through sizes");
  $("panel").insertBefore(g, $("panel").firstChild);
  const next = { hidden: "peek", peek: "half", half: "full", full: "peek" };
  g.addEventListener("click", () => { if (MB.on && !MB.dragged) mbGo(next[MB.st]); });
  mbDrag(g); mbDrag($("lensHead")); mbDrag($("panelScroll"), { body: true });
}
function mbPlaceTabs() {
  const tabs = $("tabs"); if (!tabs) return;
  if (MB.on) { if (tabs.parentElement !== document.body) document.body.appendChild(tabs); }
  else if (tabs.parentElement === document.body) $("top").insertBefore(tabs, document.querySelector("#top .topr"));
}
function mbMore() {
  if ($("moreBtn")) return;
  const b = document.createElement("button"); b.id = "moreBtn"; b.className = "tbtn round"; b.type = "button"; b.setAttribute("aria-label", "More"); b.setAttribute("aria-haspopup", "true"); b.textContent = "\u22EF";
  document.querySelector("#top .topr").appendChild(b);
  const shade = document.createElement("div"); shade.id = "moreShade"; shade.hidden = true; const menu = document.createElement("div"); menu.id = "moreMenu"; menu.hidden = true;
  const items = [["\u25A4", "More layers", "layersBtn"], ["\uD83D\uDCF0", "News and developments", "newsBtn"], ["\u2699", "Map options", "optsBtn"], ["\uD83D\uDD17", "Copy link to this view", "shareBtn"], ["?", "How to read this map", "helpBtn"], ["\u00A9", "Data sources and licences", "licLink"]];
  items.forEach(([ic, label, id]) => { if (!$(id)) return; const x = document.createElement("button"); x.type = "button"; x.innerHTML = `<span>${ic}</span>${label}`; x.onclick = () => { close(); setTimeout(() => $(id).click(), 30); }; menu.appendChild(x); });
  const bl = document.createElement("div"); bl.className = "note"; bl.style.cssText = "padding:8px 16px;font-size:11px;opacity:.6"; bl.textContent = "Version " + (document.body.dataset.build || "?"); menu.append(bl);
  const th = document.createElement("button"); th.type = "button"; th.innerHTML = `<span>\u263E</span>Light / dark theme`; th.onclick = () => { close(); const c = $("lightTheme"); if (c) { c.checked = !c.checked; c.dispatchEvent(new Event("change", { bubbles: true })); } }; menu.appendChild(th);
  document.body.append(shade, menu);
  function close() { menu.hidden = shade.hidden = true; b.setAttribute("aria-expanded", "false"); }
  b.onclick = () => { const open = menu.hidden; closePops(); menu.hidden = shade.hidden = !open; b.setAttribute("aria-expanded", String(open)); };
  shade.onclick = close;
}
function mbDataMenu() {
  [["dataMenu", "dataDone"], ["layersMenu", null]].forEach(([id, done]) => {
    const m = $(id); if (!m || m.querySelector(".pop-x")) return; const x = document.createElement("button"); x.type = "button"; x.className = "pop-x"; x.setAttribute("aria-label", "Close"); x.textContent = "\u2715";
    x.onclick = () => closePops(); m.insertBefore(x, m.firstChild);
  });
  const m = $("dataMenu"); if (m && !$("dataFilter")) { const f = document.createElement("input"); f.id = "dataFilter"; f.type = "search"; f.placeholder = "Filter data points (metro, bars, IT parks...)"; f.setAttribute("autocomplete", "off"); m.insertBefore(f, $("dataList")); f.oninput = mbFilter; }
  const cv = document.getElementById("dataMenu"); if (cv && !cv.dataset.cvwired) { cv.dataset.cvwired = 1; cv.addEventListener("click", (e) => { const h = e.target.closest && e.target.closest(".cvb>.pop-h"); if (h) h.parentElement.classList.toggle("open"); }); }
}
function mbFilter() {
  const q = ($("dataFilter").value || "").trim().toLowerCase(), box = $("dataList"); if (!box) return;
  let grp = null, any = false; const kids = [...box.children];
  kids.forEach((el) => { if (el.classList.contains("dgrp")) { el.hidden = false; return; } const hit = !q || el.textContent.toLowerCase().includes(q); el.hidden = !hit; });
  kids.forEach((el, i) => { if (!el.classList.contains("dgrp")) return; let n = 0; for (let j = i + 1; j < kids.length && !kids[j].classList.contains("dgrp"); j++) if (!kids[j].hidden) n++; el.hidden = n === 0; });
}
function mbHint() {
  let seen = false; try { seen = localStorage.getItem("cl_mob_hint") === "1"; } catch (e) { }
  if (seen || $("mobHint")) return; const h = document.createElement("div"); h.id = "mobHint";
  h.innerHTML = `<span>Drag the panel up for options and down to see the map. Tap the map for details. Switch views with the bar below.</span><button type="button">Got it</button>`;
  h.querySelector("button").onclick = () => { h.hidden = true; try { localStorage.setItem("cl_mob_hint", "1"); } catch (e) { } };
  document.body.appendChild(h); setTimeout(() => { h.hidden = true; }, 14000);
  const gone = () => { h.hidden = true; try { localStorage.setItem("cl_mob_hint", "1"); } catch (e) { } };
  ["touchstart"].forEach((ev) => { $("panel").addEventListener(ev, gone, { once: true, passive: true }); $("tabs").addEventListener(ev, gone, { once: true, passive: true }); });
}
function mbApply() {
  MB.on = mbQ.matches; document.body.classList.toggle("mob", MB.on); mbPlaceTabs();
  if (!MB.on) { mbRoot.style.removeProperty("--sheet-h"); ["hidden", "peek", "half", "full"].forEach((k) => document.body.classList.remove("sheet-" + k)); return; }
  mbBuildGrip(); mbMore(); mbDataMenu(); mbGo(MB.st, false);
}
mbQ.addEventListener ? mbQ.addEventListener("change", mbApply) : mbQ.addListener(mbApply);
window.addEventListener("resize", () => { if (MB.on) mbGo(MB.st, false); });
window.addEventListener("orientationchange", () => setTimeout(() => MB.on && mbGo(MB.st, false), 250));
/* each top-level tab picks a sensible sheet height: views with controls open half way, the map views stay low */
const mbOrigSelect = selectTab;
selectTab = function (k) {
  mbOrigSelect.apply(this, arguments); if (!MB.on) return;
  document.body.classList.toggle("m-compare", k === "compare");
  const ctrl = !["composite", "work", "metro", "sol", "corridors", "compare", "premium"].includes(k) && !["inflation", "classic", "cover", "height", "pop", "price"].includes(k);
  if (MB.ready) setTimeout(() => mbGo(ctrl ? "half" : "peek"), 60);
};
const mbOrigSync = uiSync;
uiSync = function () { mbOrigSync.apply(this, arguments); if (MB.on) { mbDataMenu(); if (MB.st === "peek") setTimeout(() => mbGo("peek", false), 50); } };
const mbOrigDP = dpBuildMenu;
dpBuildMenu = function () { mbOrigDP.apply(this, arguments); if (MB.on && $("dataFilter") && $("dataFilter").value) mbFilter(); };
document.addEventListener("click", (e) => { if (!MB.on) return; if (e.target.closest && e.target.closest("#dataBtn,#layersBtn")) { const f = $("dataFilter"); if (f) f.value = ""; mbFilter(); } });
mbApply(); setTimeout(() => { MB.ready = true; if (MB.on) { mbGo("peek", false); mbHint(); } }, 1500);

/* Outermost city-load wrapper (this file loads last): once every tab's data for the new city has arrived, a Studio that was opened early is rebuilt so it sees the purchase / building / fabric data too. */
{ const mbOrigLoad = loadCity; loadCity = async function (key) { await mbOrigLoad(key); if (typeof ST !== "undefined" && ST.tab && ST.reg && typeof stOpen === "function") { ST.reg = null; ST.loadedCity = null; await stOpen(); } }; }

/* Outermost drawLabels wrapper: the readable place names go on top of every tab's colour painting (several tabs paint inside drawLabels). */
{ const mbOrigLabels = drawLabels; drawLabels = function () { mbOrigLabels(); if (typeof rlTop === "function") rlTop(); }; }
