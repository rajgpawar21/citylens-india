"use strict";
/* Colour the 1 km cells by an area-level value (no dots). Used by the commercial Prices view and Insights.
 * cpAssign(areas): each valid cell takes the nearest area within CP_REACH km (cached per areas array); cpPaint(valueOf, rampFn, alpha): fills those cells. */
const CP_REACH = 2.5;
const CPX = { key: null, idx: null };
function cpAssign(areas) {
  const C = S.cells; if (!C || !areas) return null; if (CPX.key === areas && CPX.idx && CPX.idx.length === C.x.length) return CPX.idx;
  const n = C.x.length, idx = new Int16Array(n).fill(-1), r2 = CP_REACH * CP_REACH;
  for (let i = 0; i < n; i++) { if (!C.valid[i]) continue; let b = -1, bd = r2; for (let k = 0; k < areas.length; k++) { const dx = areas[k].x - C.x[i], dy = areas[k].y - C.y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; b = k; } } idx[i] = b; }
  CPX.key = areas; CPX.idx = idx; return idx;
}
function cpPaint(areas, valueOf, rampFn, alpha) {   // valueOf(areaIndex) -> 0..1 or null (cell stays unpainted)
  const idx = cpAssign(areas); if (!idx) return; const C = S.cells, hw = C.w / 2, hh = C.h / 2, cache = new Map();
  for (let i = 0; i < idx.length; i++) {
    const k = idx[i]; if (k < 0) continue; let v = cache.get(k); if (v === undefined) { v = valueOf(k); cache.set(k, v); } if (v == null) continue;
    ctx.beginPath(); warp(C.x[i] - hw, C.y[i] - hh); ctx.moveTo(toSX(WX), toSY(WY)); warp(C.x[i] + hw, C.y[i] - hh); ctx.lineTo(toSX(WX), toSY(WY)); warp(C.x[i] + hw, C.y[i] + hh); ctx.lineTo(toSX(WX), toSY(WY)); warp(C.x[i] - hw, C.y[i] + hh); ctx.lineTo(toSX(WX), toSY(WY));
    ctx.closePath(); ctx.fillStyle = rampFn(v); ctx.globalAlpha = alpha; ctx.fill(); ctx.globalAlpha = 1;
  }
}
/* One or two lines of explanation on the map itself (bottom centre). cpNote("") clears it. */
function cpNote(txt) {
  let el = document.getElementById("mapNote"); if (!el) { el = document.createElement("div"); el.id = "mapNote"; document.getElementById("map").parentNode.appendChild(el); }
  el.textContent = txt || ""; el.hidden = !txt;
}
