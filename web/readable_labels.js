"use strict";
/* Price views paint dark, saturated colours under the map's place names. After everything else is drawn, the base place names are drawn once more on top with a
 * heavier halo and a slightly larger size, so they stay readable on phones and on the dark end of the ramps. rlTop() is called from the outermost drawLabels wrapper at the end of mobile.js, so it runs after every tab's own painting. */
function rlActive() { if (typeof activeTab === "function" && ["rents", "buy", "insights", "catch", "hubs", "commercial"].includes(activeTab())) return true; return (typeof RT !== "undefined" && RT.on) || (typeof BY !== "undefined" && BY.on) || (typeof cmActive === "function" && cmActive()); }
function rlTop() {
  if (!rlActive() || !S.vec || !S.vec.places) return;
  const k = S.view.k, minK = [0, 12, 30, 60], size = S.W < 700 ? 13.5 : 12.5, placed = [];
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const p of S.vec.places) {
    if (k < minK[p.r]) continue; warp(p.x, p.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -50 || sx > S.W + 50 || sy < -20 || sy > S.H + 20) continue;
    ctx.font = `${p.r === 0 ? 800 : 600} ${size + (p.r === 0 ? 1.5 : 0)}px Inter,system-ui,sans-serif`;
    const w = ctx.measureText(p.n).width + 8, h = size + 6, r = { x: sx - w / 2, y: sy - h / 2, w, h };
    if (placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y)) continue; placed.push(r);
    ctx.lineJoin = "round"; ctx.lineWidth = 5; ctx.strokeStyle = COL.halo; ctx.strokeText(p.n, sx, sy); ctx.fillStyle = COL.text; ctx.fillText(p.n, sx, sy);
  }
}
