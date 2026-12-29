"use strict";
/* Explore appendix tabs that stand on their own (like Jobs, Metro and Living standard) and feed the commercial score:
 *   People nearby  = residents within reach of each 1 km cell: population density, square-root scaled to the city's 95th percentile cell (staff and customers for any business)
 *   Business hubs  = work mass in and around each cell: OSM offices, work land use, SEZ and curated hubs (the same mass the Corridors factor "Work concentration" uses), square-root scaled
 * Static (one value per cell, no year). Not tied to a point of view. */
const MT = { tab: null, q: "" };
const MT_DEF = {
  catch: { name: "People nearby", copy: "How many people live within reach of each 1 km cell. The customer and staff base for any shop or office. Brighter = more people.", note: "People nearby: population density per 1 km cell (square-root scaled). Feeds the Commercial score.", get: (i) => (typeof povPop === "function" ? povPop(i) : null) },
  hubs: { name: "Business hubs", copy: "Where work is concentrated: offices, work land use, SEZs and curated hubs. Brighter = a stronger hub.", note: "Business hubs: modelled work mass per 1 km cell (offices, work land use, SEZ, curated hubs), square-root scaled.", get: (i) => { const m = P.data && P.data.office_mass; if (!m) return null; if (!MT.hmax) MT.hmax = Math.max(...Array.from(m, (v) => v || 0), 1e-9); return Math.sqrt(Math.min(1, (m[i] || 0) / MT.hmax)); } },
};
COPY.catch = [MT_DEF.catch.name, MT_DEF.catch.copy]; COPY.hubs = [MT_DEF.hubs.name, MT_DEF.hubs.copy];
const mtEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function mtRows() {
  const d = MT_DEF[MT.tab]; if (!d || !S.cells) return []; const C = S.cells, nm = areaNames(), g = new Map();
  for (let i = 0; i < C.x.length; i++) { if (!C.valid[i] || !nm[i]) continue; const v = d.get(i); if (v == null || !isFinite(v)) continue; const r = g.get(nm[i]) || { nm: nm[i], s: 0, n: 0, x: 0, y: 0 }; r.s += v; r.n++; r.x += C.x[i]; r.y += C.y[i]; g.set(nm[i], r); }
  return [...g.values()].map((r) => ({ nm: r.nm, v: r.s / r.n, x: r.x / r.n, y: r.y / r.n })).sort((a, b) => b.v - a.v);
}
function mtPaint() {
  const d = MT_DEF[MT.tab]; if (!d || !S.cells) return; const C = S.cells, hw = C.w / 2, hh = C.h / 2;
  for (let i = 0; i < C.x.length; i++) {
    if (!C.valid[i]) continue; const v = d.get(i); if (v == null || v < 0.04) continue;
    ctx.beginPath(); warp(C.x[i] - hw, C.y[i] - hh); ctx.moveTo(toSX(WX), toSY(WY)); warp(C.x[i] + hw, C.y[i] - hh); ctx.lineTo(toSX(WX), toSY(WY)); warp(C.x[i] + hw, C.y[i] + hh); ctx.lineTo(toSX(WX), toSY(WY)); warp(C.x[i] - hw, C.y[i] + hh); ctx.lineTo(toSX(WX), toSY(WY));
    ctx.closePath(); ctx.fillStyle = rgb(ramp(SEQ, v), 0.2 + 0.65 * v); ctx.fill();
  }
}
const mtOrigCells = drawCells; drawCells = function () { if (MT.tab && P.data) { ctx.save(); ctx.globalAlpha = 1; mtPaint(); ctx.restore(); return; } mtOrigCells(); };
function mtRender() {
  const sec = $("mtSec"); if (!sec || !MT.tab) return; const d = MT_DEF[MT.tab], q = MT.q.toLowerCase(), rows = mtRows().filter((r) => !q || r.nm.toLowerCase().includes(q)), lim = q ? 9999 : lmLimit("mtList", 12);
  sec.innerHTML = `<p class="note">${d.copy}</p><div class="rtbar" style="background:linear-gradient(90deg,#12182e,#4a367c,#c84678,#ffd166);height:8px;border-radius:4px;margin:6px 0 2px"></div><div class="rt-sum"><small>fewer to more</small></div>
    <div class="lab"><h3>${d.name}: top areas</h3></div><input id="mtFind" type="search" class="rt-find" placeholder="Find an area" value="${mtEsc(MT.q)}"><ol id="mtList">${rows.slice(0, lim).map((r, i) => `<li data-x="${r.x}" data-y="${r.y}"><b><em>${i + 1}</em> ${mtEsc(r.nm)}</b><span>${Math.round(r.v * 100)}</span><i style="width:${Math.round(r.v * 100)}%"></i></li>`).join("")}</ol>`;
  const f = $("mtFind"); f.oninput = () => { MT.q = f.value.trim(); const pos = f.selectionStart; mtRender(); const g = $("mtFind"); g.focus(); try { g.setSelectionRange(pos, pos); } catch (e) { /* optional */ } };
  sec.querySelectorAll("#mtList li").forEach((li) => li.onclick = () => flyTo(+li.dataset.x, +li.dataset.y, 60));
  lmBar("mtList", q ? 0 : rows.length, 12, mtRender, "areas");
}
function mtSync() {
  let sec = $("mtSec"); if (!sec) { const a = $("rentSec"); if (!a) return; sec = document.createElement("section"); sec.id = "mtSec"; sec.hidden = true; a.parentNode.insertBefore(sec, a); }
  const ok = !!(P.data && P.dens); for (const k of ["catch", "hubs"]) { const b = $("tabs") && $("tabs").querySelector(`.tab.inner[data-k="${k}"]`), sb = document.querySelector(`#subtabs button[data-k="${k}"]`), dis = !ok || (k === "hubs" && !(P.data && P.data.office_mass)); if (b) b.disabled = dis; if (sb) sb.disabled = dis; }
  sec.hidden = !(MT.tab && ok);
  if (MT.tab && ok) { for (const id of ["viewSec", "pListSec", "scaleSec", "chgSec", "rentSec", "buySec", "cmSec", "insSec", "corrSec", "povRow", "comBox"]) if ($(id)) $(id).hidden = true; if ($("pLegend")) $("pLegend").hidden = true; if ($("timeDock")) $("timeDock").hidden = true; mtRender(); if (typeof cpNote === "function") cpNote(MT_DEF[MT.tab].note); }
}
const mtOrigSync = uiSync; uiSync = function () { mtOrigSync.apply(this, arguments); mtSync(); };
const mtOrigLoad = loadCity; loadCity = async function (key) { MT.tab = null; MT.hmax = 0; MT.q = ""; await mtOrigLoad(key); if (typeof uiSync === "function") uiSync(); };
