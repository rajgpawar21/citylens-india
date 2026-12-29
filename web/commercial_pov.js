"use strict";
/* Explore: Residential POV | Commercial POV. Residential POV is the existing Overall score (unchanged).
 * Commercial POV swaps the Overall score for a commercial one built from fundamentals only (rent is NOT an input, to avoid circularity):
 *   Office : jobs access (demand), talent catchment (people living nearby), metro access, daily-life amenities
 *   Shop   : footfall (people living nearby), amenities (malls, dining), metro access, jobs access (daytime population)
 * Same weighted geometric mean and the same adaptive metro weight as the residential score. Everything that reads P.comp (map, clusters, lists,
 * change over years, Find an area) follows automatically. Warehouse and a momentum pillar (night lights, built-up growth) come later (docs/COMMERCIAL.md). */
const POV = { mode: "res", type: "office",
  w: { office: { work: 35, pop: 30, metro: 20, life: 15 }, shop: { pop: 35, life: 30, metro: 20, work: 15 } } };
const POV_LAB = { work: "Jobs access", pop: "People nearby", metro: "Metro", life: "Daily-life amenities" };
const POV_COPY = {
  office: ["Commercial · Office", "Where an office has demand behind it: jobs within reach, many people living nearby to hire from, metro, and amenities for staff. Built from fundamentals only; rent is not an input."],
  shop: ["Commercial · Shop", "Where a shop has customers: many people living nearby, malls and dining around, metro, and daytime workers. Built from fundamentals only; rent is not an input."],
};
const povPop = (i) => { const d = P.dens; if (!d || !d.pop_km2) return null; const v = d.pop_km2[i], f = d.p95 && d.p95.pop; return v == null || !f ? null : Math.sqrt(Math.min(1, v / f)); };
function povAt(y, i) {
  const D = P.data, W = POV.w[POV.type], life = lifestyleAt(y, i), parts = [["work", D.work[y][i]], ["life", life]];
  if (D.lines && D.lines.length) parts.push(["metro", D.metro[y][i]]);
  const pp = povPop(i); if (pp != null) parts.push(["pop", pp]);
  const cut = D.metro_established_cut || 0; let tw = 0, s = 0;
  for (const [k, v] of parts) { let w = W[k]; if (k === "metro" && cut) w *= 1 - cut * Math.min(1, Math.max(0, life)); if (w > 0) { tw += w; s += w * Math.log(Math.max(v, 0.02)); } }
  return tw ? Math.exp(s / tw) : 0;
}
const povOrigComp = compositeAt; compositeAt = function (y, i) { return POV.mode === "com" ? povAt(y, i) : povOrigComp(y, i); };
const povOrigCopy = COPY.composite.slice(), povOrigName = LAYER_NAME.composite;
function povApply() {
  const com = POV.mode === "com"; COPY.composite = com ? POV_COPY[POV.type].slice() : povOrigCopy.slice(); LAYER_NAME.composite = com ? POV_COPY[POV.type][0] : povOrigName;
  const t = (typeof TABS !== "undefined") && TABS.find((x) => x[0] === "composite"); if (t) t[1] = com ? "Overall" : "Overall";
  if (P.data && S.cells) { recompute(); rebuildField && rebuildField(); updateUI(); }
  povUI(); if (typeof uiSync === "function") uiSync(); requestDraw();
}
function povEnsure() {
  if ($("povRow")) return; const sub = $("subtabs"); if (!sub) return; const r = document.createElement("div"); r.id = "povRow"; r.hidden = true; sub.after(r);
  const b = document.createElement("div"); b.id = "comBox"; b.hidden = true; $("viewSec").prepend(b);
}
function povUI() {
  povEnsure(); const row = $("povRow"); if (!row) return; const g = typeof tgGroupOf === "function" ? tgGroupOf(activeTab()) : null, on = !!g && g.id === "explore" && !!P.data;
  row.hidden = !on; document.body.classList.toggle("pov-com", on && POV.mode === "com");
  row.innerHTML = `<div class="seg3" style="grid-template-columns:1fr 1fr"><button data-p="res" class="${POV.mode === "res" ? "on" : ""}" title="Where to live: the existing Overall score">Residential POV</button><button data-p="com" class="${POV.mode === "com" ? "on" : ""}" title="Where to put an office or shop: a commercial score from fundamentals">Commercial POV</button></div>`;
  row.querySelectorAll("button").forEach((b) => b.onclick = () => { POV.mode = b.dataset.p; povApply(); });
  const bx = $("comBox"), com = on && POV.mode === "com"; bx.hidden = !com; $("chips").hidden = com; $("customW").hidden = com;
  if (!com) return;
  const W = POV.w[POV.type], sum = Object.values(W).reduce((a, c) => a + c, 0) || 1;
  bx.innerHTML = `<div class="seg3" id="comType" style="grid-template-columns:1fr 1fr;margin-bottom:6px"><button data-t="office" class="${POV.type === "office" ? "on" : ""}">Office</button><button data-t="shop" class="${POV.type === "shop" ? "on" : ""}">Shop</button></div>
    <div class="sliders" id="comSl"></div><p class="note">Weights are relative; rent is deliberately not part of this score (see Insights for price against score).</p>`;
  bx.querySelectorAll("#comType button").forEach((b) => b.onclick = () => { POV.type = b.dataset.t; povApply(); });
  for (const k of Object.keys(W)) { const row2 = sliderRow(POV_LAB[k], k, W[k], 100, (v) => { W[k] = v; clearTimeout(POV.t); POV.t = setTimeout(() => refresh(), 60); }); $("comSl").appendChild(row2); }
}
const povOrigSync = uiSync; uiSync = function () { povOrigSync.apply(this, arguments); povUI(); };
const povOrigLoad = loadCity; loadCity = async function (key) { await povOrigLoad(key); POV.mode = "res"; if (P.data) povApply(); };
