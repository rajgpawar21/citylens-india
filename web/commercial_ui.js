"use strict";
/* Commercial prices in the Prices tab (Rent and Buy sub-tabs): a property row (Residential | Office | Shop | Warehouse) above the residential controls.
 * Residential keeps its own panels untouched. Any other type takes over the panel and the map dots with data/<city>/commercial.json
 * (scripts/commercial_intake.py; asking prices from listings, see docs/COMMERCIAL.md). Rent tab = rent per sq ft per month, Buy tab = sale price per sq ft. */
const CM = { data: null, type: "res", year: "now", sel: null, q: "", flip: false };
const CM_TYPES = [["res", "Residential"], ["office", "Office"], ["shop", "Shop"], ["warehouse", "Warehouse"]];
const cmTab = () => (typeof activeTab === "function" ? activeTab() : null);
const cmKind = () => (cmTab() === "buy" ? "sale" : "rent");
const cmKey = (t) => (t || CM.type) + ":" + cmKind();
const cmOn = () => !!CM.data && (cmTab() === "rents" || cmTab() === "buy");
const cmActive = () => cmOn() && CM.type !== "res";
const cmHas = (t) => { const c = CM.data && CM.data.city_stats && CM.data.city_stats[cmKey(t)]; return !!(c && c.now && c.now.n >= 3); };
const cmStat = (a) => { const e = a.s && a.s[cmKey()]; if (!e) return null; const s = CM.year === "now" ? e.now : (e.vint || {})[CM.year]; return s && s.n >= 3 ? s : null; };
const cmFmt = (v) => (v == null ? "–" : "₹" + (v >= 1000 ? Math.round(v).toLocaleString("en-IN") : v >= 100 ? Math.round(v) : v.toFixed(1)));
const cmUnit = () => (cmKind() === "rent" ? "/sq ft/month" : "/sq ft");
const cmEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function cmRows() { return CM.data ? CM.data.areas.map((a) => ({ a, s: cmStat(a) })).filter((r) => r.s) : []; }
function cmRange(rows) { const v = rows.map((r) => r.s.med).sort((x, y) => x - y); return v.length ? [v[Math.floor(v.length * 0.05)], v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]] : [0, 1]; }
const cmCol = (v, rg) => rtRamp(Math.max(0, Math.min(1, (v - rg[0]) / ((rg[1] - rg[0]) || 1))));
function cmYears() { const k = cmKey(), n = {}; if (!CM.data) return []; for (const a of CM.data.areas) { const e = a.s && a.s[k]; if (e) for (const y in e.vint || {}) if (e.vint[y].n >= 3) n[y] = (n[y] || 0) + 1; } return Object.keys(n).filter((y) => n[y] >= 8).sort(); }

function cmDraw() {
  const rows = cmRows(); if (!rows.length) return; const rg = cmRange(rows), zoom = Math.min(1.7, Math.max(0.75, S.view.k / 40));
  const top = new Set(rows.slice().sort((a, b) => b.s.med - a.s.med).slice(0, 5).map((r) => r.a.name));
  for (const r of rows) {
    warp(r.a.x, r.a.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue;
    const sel = CM.sel === r.a.name, rad = (5.5 + Math.min(5, Math.sqrt(r.s.n) * 0.7)) * zoom * (sel ? 1.35 : 1), thin = r.s.n < 10;
    ctx.globalAlpha = thin ? 0.6 : 0.92; ctx.fillStyle = cmCol(r.s.med, rg); ctx.strokeStyle = sel ? COL.text : COL.bg; ctx.lineWidth = sel ? 2.4 : 1.6;
    if (thin) { ctx.setLineDash([3, 2]); ctx.strokeStyle = sel ? COL.text : COL.mute || COL.text; ctx.lineWidth = sel ? 2.4 : 1.4; }
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (sel || top.has(r.a.name) || S.view.k > 90) {
      ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text;
      const lab = r.a.name.split(" (")[0] + "  " + cmFmt(r.s.med); ctx.strokeText(lab, sx, sy - rad - 8 * zoom); ctx.fillText(lab, sx, sy - rad - 8 * zoom);
    }
    DP.hits.push([sx, sy, Math.max(rad, 7), "comm", 0, r.a.name, "Commercial", r]);
  }
}
const cmOrigRt = rtDraw; rtDraw = function () { if (cmActive()) return; cmOrigRt(); };
const cmOrigBy = byDraw; byDraw = function () { if (cmActive()) return; cmOrigBy(); };
const cmOrigLabels = drawLabels; drawLabels = function () { cmOrigLabels(); if (cmActive()) cmDraw(); };
const cmOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] !== "comm") return cmOrigDescribe(h);
  const r = h[7], s = r.s, tl = CM_TYPES.find((t) => t[0] === CM.type)[1].toLowerCase();
  return `<b>${cmEsc(r.a.name)}</b><br><small>${tl} ${cmKind()}, ${CM.year === "now" ? "listings now" : "listed in " + CM.year}: <b>${cmFmt(s.med)}</b>${cmUnit()}<br>middle half ${cmFmt(s.p25)} to ${cmFmt(s.p75)} · ${s.n} listings${s.n < 10 ? " (thin)" : ""}<br>Click for details</small>`;
};
cv.addEventListener("click", (e) => { if (!cmActive()) return; const q = cv.getBoundingClientRect(), h = DP.hitAt && DP.hitAt(e.clientX - q.left, e.clientY - q.top); if (h && h[3] === "comm") { CM.sel = h[5]; cmRender(); requestDraw(); } });

function cmEnsure() {
  if ($("cmType")) return; const anchor = $("rentSec"); if (!anchor) return;
  const row = document.createElement("div"); row.id = "cmType"; row.hidden = true; anchor.parentNode.insertBefore(row, anchor);
  const sec = document.createElement("section"); sec.id = "cmSec"; sec.hidden = true; anchor.parentNode.insertBefore(sec, anchor);
}
function cmTypeRow() {
  const row = $("cmType"); row.hidden = !cmOn(); if (!cmOn()) return;
  row.innerHTML = `<h3>Property</h3><div class="seg3" style="grid-template-columns:repeat(4,1fr)">${CM_TYPES.map(([k, l]) => `<button data-t="${k}" class="${CM.type === k ? "on" : ""}" ${k !== "res" && !cmHas(k) ? "disabled" : ""} title="${k === "res" ? "Homes: rent and purchase prices" : cmHas(k) ? "Asking prices from listings, per sq ft" : "Not enough listings for this city yet"}">${l}</button>`).join("")}</div>`;
  row.querySelectorAll("button").forEach((b) => b.onclick = () => { CM.type = b.dataset.t; CM.sel = null; CM.q = ""; if (CM.year !== "now" && !cmYears().includes(CM.year)) CM.year = "now"; uiSync(); requestDraw(); });
}
function cmRender() {
  const sec = $("cmSec"); if (!sec || !cmActive()) return; const rows = cmRows(), rg = cmRange(rows), tl = CM_TYPES.find((t) => t[0] === CM.type)[1], cs = CM.data.city_stats[cmKey()];
  const q = CM.q.toLowerCase(), list = rows.filter((r) => !q || r.a.name.toLowerCase().includes(q)).sort((a, b) => ((a.s.n < 10) - (b.s.n < 10)) || (CM.flip ? a.s.med - b.s.med : b.s.med - a.s.med));   // areas with under 10 listings rank after the rest
  const lim = q ? 9999 : lmLimit("cmList", 12), mx = list.length ? Math.max(...list.map((r) => r.s.med)) || 1 : 1, ys = cmYears(), sel = rows.find((r) => r.a.name === CM.sel);
  const det = sel ? `<div class="rt-sum"><b>${cmEsc(sel.a.name)}</b><br>${cmFmt(sel.s.med)}${cmUnit()} · middle half ${cmFmt(sel.s.p25)} to ${cmFmt(sel.s.p75)}<br>${sel.s.n} listings${sel.s.n < 10 ? " (thin: treat as indicative)" : ""}${CM.year === "now" ? "" : " listed in " + CM.year}</div>` : "";
  sec.innerHTML = `<p class="note">${tl} ${cmKind() === "rent" ? "rent per sq ft per month" : "sale price per sq ft"}. Asking prices from online listings, not registered deals.</p>
    <div class="lab"><h3>Listings</h3></div><div id="cmYears" class="chips-row"><button data-y="now" class="${CM.year === "now" ? "on" : ""}" title="Listings live when last collected (Dec 2026)">Now</button>${ys.map((y) => `<button data-y="${y}" class="${CM.year === y ? "on" : ""}" title="Listings first posted in ${y} that were still live: older years are biased towards listings that did not sell or rent out">${y}</button>`).join("")}</div>
    ${CM.year === "now" ? "" : `<div class="rt-warn"><div>Older years only include listings still live at collection time, so this trend is indicative only.</div></div>`}
    <div class="rt-sum">City median <b>${cmFmt(cs && cs.now ? cs.now.med : null)}</b>${cmUnit()} · ${cs && cs.now ? cs.now.n.toLocaleString("en-IN") : 0} listings in ${rows.length} areas</div>
    <div class="rtbar" style="background:linear-gradient(90deg,#fee391,#fe9929,#cc4c02,#7f0000);height:8px;border-radius:4px;margin:6px 0 2px"></div><div class="rt-sum" style="display:flex;justify-content:space-between"><small>${cmFmt(rg[0])}</small><small>${cmFmt(rg[1])}${cmUnit()} · dashed ring = under 10 listings</small></div>
    ${det}<div class="lab"><h3>${CM.flip ? "Cheapest areas" : "Most expensive areas"}</h3><button id="cmFlip" class="ghost" title="Reverse the ranking">↕</button></div>
    <input id="cmFind" type="search" class="rt-find" placeholder="Find an area" value="${cmEsc(CM.q)}"><ol id="cmList">${list.slice(0, lim).map((r, i) => `<li data-n="${cmEsc(r.a.name)}" class="${CM.sel === r.a.name ? "sel" : ""}"><b><em>${i + 1}</em> ${cmEsc(r.a.name)}</b><span>${cmFmt(r.s.med)}</span><small>${r.s.n} listings · ${cmFmt(r.s.p25)} to ${cmFmt(r.s.p75)}${r.s.n < 10 ? " · thin" : ""}</small><i style="width:${Math.round((r.s.med / mx) * 100)}%"></i></li>`).join("")}</ol>
    <details class="rt-about"><summary>About this data</summary><div><p>${cmEsc(CM.data.notes || "")}</p><p>Sources: ${(CM.data.sources || []).map(cmEsc).join(", ")}. Listings are assigned to the nearest locality within 2.5 km; an area needs 3 or more listings to show a figure.</p></div></details>`;
  sec.querySelectorAll("#cmYears button").forEach((b) => b.onclick = () => { CM.year = b.dataset.y; cmRender(); requestDraw(); });
  $("cmFlip").onclick = () => { CM.flip = !CM.flip; cmRender(); };
  const f = $("cmFind"); f.oninput = () => { CM.q = f.value.trim(); const pos = f.selectionStart; cmRender(); const g = $("cmFind"); g.focus(); try { g.setSelectionRange(pos, pos); } catch (e) { /* optional */ } };
  sec.querySelectorAll("#cmList li").forEach((li) => li.onclick = () => { const r = rows.find((x) => x.a.name === li.dataset.n); CM.sel = CM.sel === li.dataset.n ? null : li.dataset.n; if (CM.sel && r) flyTo(r.a.x, r.a.y, Math.max(S.view.k, 70)); cmRender(); requestDraw(); });
  lmBar("cmList", q ? 0 : list.length, 12, cmRender, "areas");
}
function cmSync() {
  cmEnsure(); if (!$("cmType")) return; if (CM.type !== "res" && CM.data && !cmHas(CM.type)) CM.type = "res";
  cmTypeRow(); const act = cmActive(); $("cmSec").hidden = !act;
  if (act) { $("rentSec").hidden = true; $("buySec").hidden = true; if ($("rtLegend")) $("rtLegend").hidden = true; cmRender(); }
}
const cmOrigSync = uiSync; uiSync = function () { cmOrigSync.apply(this, arguments); cmSync(); };
const cmOrigBuyRender = byRender; byRender = function () { cmOrigBuyRender.apply(this, arguments); if (cmActive()) $("buySec").hidden = true; };
const cmOrigRtRender = rtRender; rtRender = function () { cmOrigRtRender.apply(this, arguments); if (cmActive()) $("rentSec").hidden = true; };
const cmOrigLoad = loadCity;
loadCity = async function (key) {
  CM.data = null; CM.type = "res"; CM.year = "now"; CM.sel = null; CM.q = "";
  try { CM.data = await getJSON("data/" + key + "/commercial.json"); } catch (e) { CM.data = null; }
  await cmOrigLoad(key); if (typeof uiSync === "function") uiSync(); requestDraw();
};
