"use strict";
/* Explore: Residential POV | Commercial POV. Residential POV is the existing Overall score (unchanged).
 * Commercial POV swaps the Overall score for ONE commercial score that mixes two categories, office and shop, built from fundamentals only
 * (rent is NOT an input, to avoid circularity). Each category has its own pillar weights:
 *   Office: jobs access 35, people nearby 30, metro 20, daily-life amenities 15      Shop: people nearby 35, amenities 30, metro 20, jobs access 15
 * The commercial score uses the blend of the two (office share slider, default 50/50) as its pillar weights; the four pillar sliders can then be fine-tuned.
 * Same weighted geometric mean and adaptive metro weight as the residential score. Everything that reads P.comp (map, clusters, lists, change over years,
 * Find an area, Corridors "inside"/"surroundings") follows. Warehouse is intentionally not part of this (owner decision 2026-12-29). */
const POV = { mode: "res", mix: 50, w: null, src: "hand", learned: null,
  hand: { office: { work: 35, pop: 30, metro: 20, life: 15 }, shop: { pop: 35, life: 30, metro: 20, work: 15 } },
  cat: { office: { work: 35, pop: 30, metro: 20, life: 15 }, shop: { pop: 35, life: 30, metro: 20, work: 15 } } };
const POV_LAB = { work: "Jobs access", pop: "People nearby", metro: "Metro", life: "Daily-life amenities" };
const POV_COPY = ["Commercial score", "Where a business has demand behind it, scored as a mix of office and shop: jobs within reach, people living nearby (staff and customers), metro, and amenities. Rent is not an input."];
const povBlend = () => { const o = POV.mix / 100, w = {}, c = POV.cat; for (const k of ["work", "pop", "metro", "life"]) w[k] = Math.round((o * (c.office[k] || 0) + (1 - o) * (c.shop[k] || 0)) * 10) / 10; return w; };
function povSource(src) { POV.src = src; const L = POV.learned; POV.cat = src === "learned" && L ? { office: L.office, shop: L.shop } : { office: { ...POV.hand.office }, shop: { ...POV.hand.shop } }; POV.w = povBlend(); }
POV.w = povBlend();
const povPop = (i) => { const d = P.dens; if (!d || !d.pop_km2) return null; const v = d.pop_km2[i], f = d.p95 && d.p95.pop; return v == null || !f ? null : Math.sqrt(Math.min(1, v / f)); };
function povAt(y, i) {
  const D = P.data, W = POV.w, life = lifestyleAt(y, i), parts = [["work", D.work[y][i]], ["life", life]];
  if (D.lines && D.lines.length) parts.push(["metro", D.metro[y][i]]);
  const pp = povPop(i); if (pp != null) parts.push(["pop", pp]);
  const cut = D.metro_established_cut || 0; let tw = 0, s = 0;
  for (const [k, v] of parts) { let w = W[k]; if (k === "metro" && cut) w *= 1 - cut * Math.min(1, Math.max(0, life)); if (w > 0) { tw += w; s += w * Math.log(Math.max(v, 0.02)); } }
  return tw ? Math.exp(s / tw) : 0;
}
const povOrigComp = compositeAt; compositeAt = function (y, i) { return POV.mode === "com" ? povAt(y, i) : povOrigComp(y, i); };
const povOrigCopy = COPY.composite.slice(), povOrigName = LAYER_NAME.composite;
const povCom = () => POV.mode === "com";
function povApply() {
  const com = povCom(); COPY.composite = com ? POV_COPY.slice() : povOrigCopy.slice(); LAYER_NAME.composite = com ? POV_COPY[0] : povOrigName;
  if (typeof crSetPov === "function") crSetPov(com);
  if (P.data && S.cells) { recompute(); rebuildField && rebuildField(); updateUI(); }
  povUI(); if (typeof uiSync === "function") uiSync(); requestDraw();
}
const POV_TABS = ["composite", "corridors", "insights"];   // the tabs that depend on the point of view; Jobs, Metro, Living standard and the commercial appendix tabs do not
const POV_NOTE = {
  "composite:res": "", "composite:com": "Commercial score: office and shop demand from jobs access, people nearby, metro and amenities. Rent is not part of it. Brighter = stronger.",
  "corridors:res": "Corridors are named belts (metro lines, work clusters, places) ranked on the factors in the panel; they are not a re-cut of Overall.", "corridors:com": "Corridors are named belts ranked on commercial factors (work concentration, people nearby, metro); not a re-cut of the commercial score.",
};
function povNote() {
  if (typeof cpNote !== "function") return; const t = typeof activeTab === "function" ? activeTab() : null; if (t === "insights" || t === "catch" || t === "hubs") return;   // these tabs set their own
  cpNote(POV_NOTE[t + ":" + (povCom() ? "com" : "res")] || "");
}
function povEnsure() {
  if ($("povRow")) return; const sub = $("subtabs"); if (!sub) return; const r = document.createElement("div"); r.id = "povRow"; r.hidden = true; sub.after(r);
  const b = document.createElement("div"); b.id = "comBox"; b.hidden = true; $("viewSec").prepend(b);
}
function povUI() {
  povEnsure(); const row = $("povRow"); if (!row) return; const t = typeof activeTab === "function" ? activeTab() : null, g = typeof tgGroupOf === "function" ? tgGroupOf(t) : null, on = !!g && g.id === "explore" && POV_TABS.includes(t) && !!P.data;
  row.hidden = !on; document.body.classList.toggle("pov-com", on && povCom());
  row.innerHTML = `<div class="seg3" style="grid-template-columns:1fr 1fr"><button data-p="res" class="${POV.mode === "res" ? "on" : ""}" title="Where to live: the residential Overall score">Residential POV</button><button data-p="com" class="${povCom() ? "on" : ""}" title="Where to put an office or shop: one commercial score mixing both">Commercial POV</button></div>`;
  row.querySelectorAll("button").forEach((b) => b.onclick = () => { POV.mode = b.dataset.p; povApply(); });
  const h3 = document.querySelector("#viewSec h3"); if (h3) h3.textContent = povCom() ? "What matters for a business?" : "What matters to you?";
  const bx = $("comBox"), com = on && povCom() && t === "composite"; bx.hidden = !com; $("customW").hidden = povCom() && t === "composite";
  povNote(); if (!com) return;
  const L = POV.learned, srcRow = L ? `<div class="seg3" id="comSrc" style="grid-template-columns:1fr 1fr;margin-bottom:6px"><button data-s="hand" class="${POV.src === "hand" ? "on" : ""}" title="Weights set from first principles">Hand-set weights</button><button data-s="learned" class="${POV.src === "learned" ? "on" : ""}" title="Weights fitted to asking rents in this city">Learned from rents</button></div>${POV.src === "learned" ? `<p class="note">Fitted to asking rents in this city (cross-validated R² ${L.r2.office != null ? "office " + L.r2.office : ""}${L.r2.shop != null ? ", shop " + L.r2.shop : ""}). Rents already reflect established hubs, so this favours them; a pillar at 0 did not help explain rents.</p>` : ""}` : "";
  bx.innerHTML = srcRow + `<div class="sliders" id="comSl"></div><p class="note">The commercial score mixes two categories, office and shop. The first slider sets how much each counts; the four below are the pillar weights it produces, which you can fine-tune.</p>`;
  const mix = sliderRow("Office share (rest is shop)", "pov_mix", POV.mix, 100, (v) => { POV.mix = v; POV.w = povBlend(); for (const k of Object.keys(POV.w)) if (rows2[k]) rows2[k]._set(POV.w[k]); clearTimeout(POV.t); POV.t = setTimeout(() => refresh(), 60); });
  bx.querySelectorAll("#comSrc button").forEach((b) => b.onclick = () => { povSource(b.dataset.s); povApply(); });
  $("comSl").appendChild(mix); const rows2 = {};
  for (const k of Object.keys(POV.w)) { rows2[k] = sliderRow(POV_LAB[k], "pov_" + k, POV.w[k], 100, (v) => { POV.w[k] = v; clearTimeout(POV.t); POV.t = setTimeout(() => refresh(), 60); }); $("comSl").appendChild(rows2[k]); }
}
const povOrigSync = uiSync; uiSync = function () { povOrigSync.apply(this, arguments); povUI(); };
const povOrigLoad = loadCity; loadCity = async function (key) {
  POV.learned = null; try { const j = await getJSON("data/" + key + "/commercial_weights.json"), c = j.categories || {}; if (c.office && c.shop) POV.learned = { office: c.office.weights, shop: c.shop.weights, r2: { office: c.office.cv_r2, shop: c.shop.cv_r2 } }; } catch (e) { POV.learned = null; }
  await povOrigLoad(key); POV.mode = "res"; POV.mix = 50; povSource("hand"); if (P.data) povApply(); };
