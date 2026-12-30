"use strict";
/* Area colouring shared by Rents and Buy: instead of one bubble per locality, every ~1 km grid cell takes the colour of its nearest locality, so the map reads
 * as coloured ground. Cells farther than AR.NEAR km from any locality fade out and are left blank rather than guessing. Display only; never used in scores.
 * A tab registers a painter: AR.painters.push(() => arPaint(points, colourFn, key)); the painters run after the cells are drawn. */
const AR = { mode: new URLSearchParams(location.search).get("ar") === "cut" ? "cut" : "fill", NEAR: 1.8, FAR: 2.8, painters: [], cache: { key: "", idx: null, dist: null } };
function arNearest(pts, key) {
  const k = [S.city || "", key, S.cells.x.length, pts.length].join("|"); if (AR.cache.key === k) return AR.cache;
  const C = S.cells, n = C.x.length, idx = new Int32Array(n).fill(-1), dist = new Float32Array(n).fill(1e9);
  for (let i = 0; i < n; i++) { if (!C.valid[i]) continue; let b = -1, bd = 1e9; for (let j = 0; j < pts.length; j++) { const d = Math.hypot(C.x[i] - pts[j].x, C.y[i] - pts[j].y); if (d < bd) { bd = d; b = j; } } idx[i] = b; dist[i] = bd; }
  return (AR.cache = { key: k, idx, dist });
}
/* pts: [{x, y, name}] in map km; col(j) -> [r,g,b,alpha 0..1] or null (no colour for that locality).
 * mode "fill": every cell takes its nearest locality's colour and fades out far from any locality.
 * mode "cut": the same regions as locality cut-outs: crisp edges, an outline wherever two localities meet, and the locality name inside. */
function arPaint(pts, col, key, sel) {
  if (!S.cells || !pts.length) return; const C = S.cells, n = C.x.length, g = arNearest(pts, key), cw = Math.max(2, S.view.k * C.w + 1), ch = Math.max(2, S.view.k * C.h + 1), cols = new Array(pts.length), cut = AR.mode === "cut";
  const reg = new Int32Array(n).fill(-1), lim = cut ? AR.NEAR : AR.FAR;
  ctx.save(); ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  for (let i = 0; i < n; i++) {
    const j = g.idx[i]; if (j < 0 || g.dist[i] > lim) continue; const sx = S.centres[2 * i], sy = S.centres[2 * i + 1]; if (sx < -cw || sx > S.W + cw || sy < -ch || sy > S.H + ch) continue;
    const c = cols[j] === undefined ? (cols[j] = col(j)) : cols[j]; if (!c) continue; reg[i] = j;
    const fade = cut || g.dist[i] <= AR.NEAR ? 1 : Math.max(0, (AR.FAR - g.dist[i]) / (AR.FAR - AR.NEAR));
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${((cut ? Math.max(c[3], 0.85) : c[3]) * fade).toFixed(3)})`; ctx.fillRect(sx - cw / 2, sy - ch / 2, cw, ch);
  }
  if (cut) {
    if (!AR.grid || AR.grid.n !== n || AR.grid.city !== S.city) { const m = new Map(); for (let i = 0; i < n; i++) m.set(Math.round(C.x[i] / C.w) + "," + Math.round(C.y[i] / C.h), i); AR.grid = { n, city: S.city, m }; }
    const m = AR.grid.m, at = (i, dx, dy) => { const v = m.get((Math.round(C.x[i] / C.w) + dx) + "," + (Math.round(C.y[i] / C.h) + dy)); return v === undefined ? -1 : reg[v]; };
    ctx.strokeStyle = COL.bg; ctx.lineWidth = 1.6; ctx.lineCap = "square"; ctx.beginPath();
    const acc = new Map();
    for (let i = 0; i < n; i++) {
      const j = reg[i]; if (j < 0) continue; const sx = S.centres[2 * i], sy = S.centres[2 * i + 1], a = acc.get(j) || (acc.set(j, [0, 0, 0]), acc.get(j)); a[0] += sx; a[1] += sy; a[2]++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (at(i, dx, dy) === j) continue;   // edge of this region: draw on this cell's side
        if (dx) { const x = sx + dx * cw / 2; ctx.moveTo(x, sy - ch / 2); ctx.lineTo(x, sy + ch / 2); } else { const y = sy - dy * ch / 2; ctx.moveTo(sx - cw / 2, y); ctx.lineTo(sx + cw / 2, y); } }
    }
    ctx.stroke();
    if (S.view.k > 22) {   // names, biggest regions first, skipping any that would collide
      ctx.font = "600 11px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; const placed = [];
      for (const [j, a] of [...acc.entries()].sort((p, q) => (sel === pts[q[0]].name) - (sel === pts[p[0]].name) || q[1][2] - p[1][2])) {
        const lab = String(pts[j].name || "").split(" (")[0].slice(0, 20); if (!lab || (a[2] < 2 && sel !== pts[j].name)) continue; const x = a[0] / a[2], y = a[1] / a[2], w = ctx.measureText(lab).width + 6, h = 14;
        if (placed.some((p) => x - w / 2 < p[0] + p[2] && x + w / 2 > p[0] && y - h / 2 < p[1] + p[3] && y + h / 2 > p[1])) continue; placed.push([x - w / 2, y - h / 2, w, h]);
        ctx.lineWidth = 3.2; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text; ctx.strokeText(lab, x, y); ctx.fillText(lab, x, y);
      }
    }
  }
  ctx.restore();
}
/* the Fill / Cut-outs switch, shared by every tab that paints areas; call arToggleBind(panel) after writing the panel */
const arToggleHtml = () => `<div class="lab"><h3>Area style</h3></div><div id="arMode" class="seg3" style="grid-template-columns:1fr 1fr"><button data-a="fill" class="${AR.mode === "fill" ? "on" : ""}" title="Colour the ground, fading out far from any locality">Colour fill</button><button data-a="cut" class="${AR.mode === "cut" ? "on" : ""}" title="Locality cut-outs with outlines and names, so areas are easy to tell apart">Locality cut-outs</button></div>`;
function arToggleBind(root) { const e = root.querySelector("#arMode"); if (e) e.querySelectorAll("button").forEach((b) => b.onclick = () => { AR.mode = b.dataset.a; e.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); requestDraw(); }); }
const arOrigCells = drawCells, arOrigLayer = drawCellsLayer;
/* Price and Insight views paint coloured areas over the cells. The cell-cluster name tags used to be drawn first and then covered by that paint (dim, hard to read), and they crowd the
 * map's own place names. So while an area painter is active the tags are held back and not drawn at all; the place names are drawn on top by readable_labels.js. */
drawCells = function () {
  if (S.deferTags) { arOrigCells(); return; }
  const hold = typeof activeTab === "function" && ["rents", "buy", "insights", "catch", "hubs"].includes(activeTab()); if (hold) { S.deferTags = true; S.tagQueue = []; }
  try { arOrigCells(); } finally { if (hold) S.deferTags = false; }
  AR.painters.forEach((p) => p());
};
drawCellsLayer = function () { arOrigLayer(); if (S.smooth && S.cells) AR.painters.forEach((p) => p()); };
