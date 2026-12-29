"use strict";
/* Proximity lens: an ADDITIONAL view on the same map. It never replaces the classic analysis.
 *
 * Loaded after app.js. It wraps a few of app.js's global functions (loadCity, rebuildField, drawCells,
 * drawLabels, hover, updateUI) and falls through to the originals whenever S.lens !== "prox".
 * Scores are recomputed here from the exported pillars, so weight/persona/category sliders are live.
 */
const P = {
  data: null, on: false, yf: 0, layer: "composite", persona: "buyer", rank: "score",
  w: { work: 0.4, lifestyle: 0.3, metro: 0.3, classic: 0 }, cw: {}, shape: "mm",
  comp: null, cl: null, list: [], maxDisp: 0, prices: null, dens: null,
};
S.lens = "classic";   // internal: "classic" while an Inflation / Activity x connectivity layer is shown, else "prox"
const CLASSIC_LAYERS = { inflation: "inflation", classic: "micro" };
const engMode = (l) => (l === "classic" && P.chg && P.data && P.data.classic_m ? null : CLASSIC_LAYERS[l]);   // Connected activity in change view is drawn by this file, from per-year values   // unified layer -> classic engine mode
const orig = { loadCity, rebuildField, drawCells, drawLabels, hover, updateUI };
const yIdx = () => Math.max(0, Math.min(P.data.years.length - 1, Math.round(P.yf)));
const pq = (q) => document.querySelector(q);

/* ---------- colours ---------- */
const RAMP = {
  work: [[12, 22, 50], [40, 90, 200], [140, 200, 255]],
  lifestyle: [[34, 10, 44], [175, 45, 150], [255, 150, 225]],
  metro: [[8, 30, 36], [30, 150, 140], [130, 255, 232]],
};
function ramp(stops, v) {
  v = Math.max(0, Math.min(1, v)); const t = v * (stops.length - 1), i = Math.min(Math.floor(t), stops.length - 2);
  return mix(stops[i], stops[i + 1], t - i);
}
const gradCss = (stops) => `linear-gradient(90deg,${stops.map((c) => rgb(c, 1)).join(",")})`;

/* ---------- scores (recomputed live) ---------- */
function lifestyleAt(y, i) {
  let num = 0, den = 0;
  for (const c of P.data.categories) { const w = P.cw[c] || 0; if (w > 0) { num += w * P.data.life[c][y][i]; den += w; } }
  return den ? num / den : 0;
}
function compositeAt(y, i) {
  const D = P.data, parts = [["work", D.work[y][i]], ["lifestyle", lifestyleAt(y, i)]];
  if (D.lines && D.lines.length) parts.push(["metro", D.metro[y][i]]);   // no metro in the city: the pillar drops out instead of scoring 0
  if (P.w.classic > 0 && S.cells && S.cells.M) parts.push(["classic", S.cells.M[S.cells.M.length - 1][i]]);   // original score, current snapshot
  let tw = 0, s = 0; const cut = D.metro_established_cut || 0;
  for (const [k, v] of parts) { let w = P.w[k]; if (k === "metro" && cut) w *= 1 - cut * Math.min(1, Math.max(0, parts[1][1])); if (w > 0) { tw += w; s += w * Math.log(Math.max(v, 0.02)); } }
  return tw ? Math.exp(s / tw) : 0;
}
function recompute() {
  const D = P.data, n = S.cells.x.length, N = D.years.length;
  P.comp = []; for (let y = 0; y < N; y++) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = compositeAt(y, i); P.comp.push(a); }
  buildClusters();
}
function buildClusters() {
  const D = P.data, y = yIdx(), a = P.comp[y], C = S.cells, n = C.x.length, nx = D.nx, ny = D.ny;
  const vals = []; for (let i = 0; i < n; i++) if (C.valid[i]) vals.push(a[i]);
  vals.sort((p, q) => p - q);
  const thr = vals[Math.floor(vals.length * (D.cluster_quantile ?? 0.92))] ?? 1;
  const lab = new Int32Array(n), groups = [];
  for (let s = 0; s < n; s++) {
    if (lab[s] || !C.valid[s] || a[s] < thr) continue;
    const id = groups.length + 1, stack = [s], idx = []; lab[s] = id;
    while (stack.length) {
      const c = stack.pop(); idx.push(c); const cx = c % nx, cy = (c / nx) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, yy = cy + dy; if (x < 0 || yy < 0 || x >= nx || yy >= ny) continue;
        const j = yy * nx + x; if (!lab[j] && C.valid[j] && a[j] >= thr) { lab[j] = id; stack.push(j); }
      }
    }
    groups.push(idx);
  }
  const rows = groups.filter((g) => g.length >= 3).map((idx) => {
    const m = (f) => idx.reduce((s, i) => s + f(i), 0) / idx.length, cx = m((i) => C.x[i]), cy = m((i) => C.y[i]);
    const names = S.vec.places.filter((p) => p.r >= 1 && p.r <= 2 && Math.hypot(p.x - cx, p.y - cy) < 3)
      .sort((p, q) => Math.hypot(p.x - cx, p.y - cy) - Math.hypot(q.x - cx, q.y - cy)).slice(0, 3).map((p) => p.n);
    return { idx, cx, cy, n: idx.length, score: m((i) => a[i]), rise: m((i) => a[i] - P.comp[0][i]), names: names.join(", ") || "unnamed" };
  });
  rows.sort((p, q) => (P.rank === "rise" ? q.rise - p.rise : q.score - p.score));
  rows.forEach((r, k) => { r.id = k + 1; });
  P.list = rows; P.cl = new Int32Array(n);
  for (const r of rows) for (const i of r.idx) P.cl[i] = r.id;
}

/* ---------- warp field source ---------- */
function proxField() {
  const F = S.F, n = F.nx * F.ny;
  if (!S.curDx || S.curDx.length !== n) { S.curDx = new Float32Array(n); S.curDy = new Float32Array(n); }
  let dxA, dyA, dxB, dyB, f = 0;
  if (P.shape === "free") { const k = F.dx.length - 1; dxA = dxB = F.dx[k]; dyA = dyB = F.dy[k]; }
  else if (P.shape === "peak") { dxA = dxB = P.f.dx[0]; dyA = dyB = P.f.dy[0]; }
  else {
    const N = P.data.years.length, y0 = Math.min(Math.floor(P.yf), N - 1), y1 = Math.min(y0 + 1, N - 1); f = P.yf - y0;
    dxA = P.f.dx[1 + y0]; dxB = P.f.dx[1 + y1]; dyA = P.f.dy[1 + y0]; dyB = P.f.dy[1 + y1];
  }
  for (let i = 0; i < n; i++) {
    S.curDx[i] = (dxA[i] * (1 - f) + dxB[i] * f) * S.t; S.curDy[i] = (dyA[i] * (1 - f) + dyB[i] * f) * S.t;
  }
}
rebuildField = function () { if (S.lens === "prox" && P.data) proxField(); else orig.rebuildField(); };

/* ---------- drawing ---------- */
/* ---------- density layers and the standard-of-living index ---------- */
const DENS_LAYERS = new Set(["sol", "pop", "cover", "height"]);
const q95 = (a) => { const v = a.filter((x) => x !== null && isFinite(x)).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length * 0.95)] : 1; };
const rampDown = (v, ok, bad) => Math.max(0, Math.min(1, (bad - v) / (bad - ok)));
const nz = (v) => v !== null && v !== undefined && isFinite(v);
function densComps(mode) {   // crowding / intensity / space scores (0-1) for one scoring basis; cached
  P.dcCache = P.dcCache || {}; if (P.dcCache[mode]) return P.dcCache[mode];
  const d = P.dens, a = d.anchors[mode], n = d.pop_km2.length, out = { crowding: new Array(n), intensity: new Array(n), space: new Array(n) };
  for (let i = 0; i < n; i++) {
    out.crowding[i] = nz(d.pop_km2[i]) ? rampDown(d.pop_km2[i], a.crowd_ok, a.crowd_bad) : null;
    out.intensity[i] = nz(d.fsi[i]) ? rampDown(d.fsi[i], a.fsi_ok, a.fsi_bad) : nz(d.cover[i]) ? rampDown(d.cover[i], a.cover_ok, a.cover_bad) : null;
    out.space[i] = nz(d.space_pp[i]) ? Math.max(0, Math.min(1, (d.space_pp[i] - a.space_lo) / (a.space_hi - a.space_lo))) : null;
  }
  return (P.dcCache[mode] = out);
}
function solAt(y, i) {   // weighted geometric mean over the components present; amenity follows the year slider
  const d = P.dens; if (!d.residential[i]) return null;
  const c = densComps(P.sMode);
  const parts = { amenity: lifestyleAt(y, i), activity: S.cells.M[S.cells.M.length - 1][i], crowding: c.crowding[i], intensity: c.intensity[i], space: c.space[i] };
  let num = 0, den = 0;
  for (const k in parts) { const v = parts[k], w = P.sw[k]; if (!nz(v) || !(w > 0)) continue; num += w * Math.log(Math.max(v, 0.02)); den += w; }
  return den > 0 ? Math.exp(num / den) : null;
}
const ABS_HEIGHT_FULL = 15;   // metres shown at full colour on the absolute scale
function densRaw(i) {   // the underlying quantity of the active density layer
  const d = P.dens; return P.layer === "pop" ? d.pop_km2[i] : P.layer === "cover" ? d.cover[i] : d.height_m[i];
}
function densFull() {   // value drawn at full colour
  const d = P.dens, abs = P.sMode === "absolute";
  return P.layer === "pop" ? (abs ? d.anchors.absolute.crowd_bad : d.p95.pop) : P.layer === "cover" ? 0.6 : (abs ? ABS_HEIGHT_FULL : d.p95.height);
}
function densValue(i, y) {
  if (P.layer === "sol") return solAt(y, i);
  const v = densRaw(i); if (!nz(v)) return null;
  const t = Math.min(1, v / densFull());
  return P.layer === "pop" ? Math.sqrt(t) : t;   // population: square-root stretch so sparse areas stay visible next to a dense core
}
function layerValue(i, y) {
  const D = P.data;
  switch (P.layer) {
    case "work": return D.work[y][i];
    case "lifestyle": return lifestyleAt(y, i);
    case "metro": return D.metro[y][i];
    case "premium": return Math.min(1, D.rel_gain[y][i] / 0.3);
    default: return P.comp[y][i];   // composite, and price (which shows the composite dimmed under the dots)
  }
}
const CHG_LAYERS = new Set(["composite", "work", "lifestyle", "metro", "premium", "sol", "classic", "cover", "pop"]);   // layers that have values per year
const cityName = () => { const o = $("city") && $("city").selectedOptions[0]; return o ? o.text.split(" · ")[0] : "this city"; };
const SER_KEY = { cover: "built_series", pop: "pop_series" };   // layers whose epochs come from the density file, not the year slider
const serOf = () => (SER_KEY[P.layer] && P.dens ? P.dens[SER_KEY[P.layer]] || null : null);
const isSer = () => !!SER_KEY[P.layer];
const hasSeries = () => !!serOf();
const chgOn = () => P.chg && CHG_LAYERS.has(P.layer) && (P.layer !== "classic" || !!(P.data && P.data.classic_m)) && (!isSer() || hasSeries());
const yrLabel = (k) => (isSer() ? serOf().years[k] : P.data.years[k].year);   // year shown for end-point k
const LAYER_NAME = { pop: "Population density", cover: "Built-up area", composite: "Composite", work: "Work", lifestyle: "Lifestyle", metro: "Metro", premium: "Metro premium", sol: "Standard of living", classic: "Connected activity" };
function yearVal(l, y, i) {   // 0-1 value of a layer in year index y (null = no value for that cell)
  const D = P.data;
  switch (l) {
    case "composite": return P.comp[y][i];
    case "work": return D.work[y][i];
    case "lifestyle": return lifestyleAt(y, i);
    case "metro": return D.metro[y][i];
    case "premium": return Math.min(1, D.rel_gain[y][i] / 0.3);
    case "sol": return P.dens ? solAt(y, i) : null;
    case "classic": return D.classic_m ? D.classic_m[y][i] : null;
    case "cover": { const v = P.dens.built_series.cover[y][i]; return v === null ? null : Math.min(1, v / 0.6); }
    case "pop": { const v = P.dens.pop_series.pop_km2[y][i]; return v === null ? null : Math.min(1, v / P.dens.pop_series.full); }
  }
  return null;
}
function changeEnds() {   // [start, middle, end] year indices; end = the year on the slider, capped at the last observed year
  if (isSer()) { const last = serOf().years.length - 1, st = Math.max(0, Math.min(P.chgFromS || 0, last - 1)); return [st, Math.floor((st + last) / 2), last]; }   // epochs, not slider years
  const ys = P.data.years; let lastObs = ys.length - 1; while (lastObs > 1 && ys[lastObs].scenario) lastObs--;
  const last = Math.max(1, Math.min(yIdx(), lastObs)), start = Math.max(0, Math.min(P.chgFrom, last - 1));
  return [start, Math.floor((start + last) / 2), last];
}
function changeColour(i) {
  const ys = changeEnds(), raw = ys.map((y) => yearVal(P.layer, y, i));
  if (raw.some((v) => v === null || v === undefined || !isFinite(v))) return null;
  if (isSer() && ys[0] === ys[1]) raw[1] = (raw[0] + raw[2]) / 2;   // two epochs only: the middle channel is their average
  const m = (raw[0] + raw[1] + raw[2]) / 3, g = CHANGE_GAIN;
  return { c: raw.map((v) => 255 * Math.max(0, Math.min(1, m + g * (v - m)))), a: Math.min(0.88, 0.1 + 0.8 * Math.max(...raw)) };
}
drawCells = function () {
  if (S.lens !== "prox" || !P.data) return orig.drawCells();
  const C = S.cells, n = C.x.length, hw = C.w / 2, hh = C.h / 2, y = yIdx();
  if (!S.centres || S.centres.length !== n * 2) S.centres = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { warp(C.x[i], C.y[i]); S.centres[2 * i] = toSX(WX); S.centres[2 * i + 1] = toSY(WY); }
  const lab = new Map();
  for (let i = 0; i < n; i++) {
    if (!C.valid[i]) continue;
    let fill;
    if (chgOn()) { const cc = changeColour(i); if (!cc) continue; fill = rgb(cc.c, cc.a); }
    else if (DENS_LAYERS.has(P.layer)) {
      const v = densValue(i, y); if (v === null || v === undefined || v < 0.02) continue;
      fill = rgb(ramp(SEQ, v), 0.2 + 0.65 * v);
    } else {
      const v = layerValue(i, y);
      if (P.layer === "price") {      // context only: the composite score, dimmed, under the price dots
        if (v < 0.3) continue; fill = rgb(ramp(SEQ, (v - 0.3) / 0.7), 0.12 + 0.28 * (v - 0.3) / 0.7);
      } else if (P.layer === "composite") {
        if (v < 0.3) continue; fill = rgb(ramp(SEQ, (v - 0.3) / 0.7), 0.25 + 0.6 * (v - 0.3) / 0.7);
      } else {
        const key = P.layer === "premium" ? "metro" : P.layer; if (v < 0.04) continue;
        fill = rgb(ramp(RAMP[key], v), 0.2 + 0.65 * v);
      }
    }
    const x = C.x[i], yy = C.y[i];
    ctx.beginPath();
    warp(x - hw, yy - hh); ctx.moveTo(toSX(WX), toSY(WY));
    warp(x + hw, yy - hh); ctx.lineTo(toSX(WX), toSY(WY));
    warp(x + hw, yy + hh); ctx.lineTo(toSX(WX), toSY(WY));
    warp(x - hw, yy + hh); ctx.lineTo(toSX(WX), toSY(WY));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    if (P.layer === "composite" && !chgOn() && P.cl[i]) { const e = lab.get(P.cl[i]) || { sx: 0, sy: 0, n: 0 }; e.sx += S.centres[2 * i]; e.sy += S.centres[2 * i + 1]; e.n++; lab.set(P.cl[i], e); }
  }
  if (P.layer === "composite" && !chgOn()) for (const [id, e] of lab) drawTag("#" + id, e.sx / e.n, e.sy / e.n);
};
drawLabels = function () {
  if (S.lens !== "prox" || !P.data) return orig.drawLabels();
  drawMetro();
  if (P.layer === "price") drawPrices();
  const keep = S.vec.stations; S.vec.stations = [];     // the classic OSM station dots would duplicate ours
  orig.drawLabels();
  S.vec.stations = keep;
};
function drawMetro() {
  const k = S.view.k, y = yIdx(), active = new Set(P.data.years[y].lines_active), z = Math.min(1.5, Math.max(0.8, k / 40));
  const stroke = (arr) => { ctx.beginPath(); for (let j = 0; j < arr.length; j += 2) { warp(arr[j], arr[j + 1]); const sx = toSX(WX), sy = toSY(WY); if (j === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); } ctx.stroke(); };
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  P.data.lines.forEach((ln, li) => {
    const on = active.has(li);
    ctx.strokeStyle = ln.color; ctx.globalAlpha = on ? 1 : 0.7; ctx.lineWidth = (on ? 3.6 : 2.6) * z; ctx.setLineDash(on ? [] : [7, 5]);
    for (const w of ln.ways) stroke(w);
  });
  ctx.setLineDash([]); ctx.globalAlpha = 1;
  const placed = [];
  P.data.lines.forEach((ln, li) => {
    const on = active.has(li);
    for (const st of ln.stations) {
      warp(st.x, st.y); const sx = toSX(WX), sy = toSY(WY);
      if (sx < -20 || sx > S.W + 20 || sy < -20 || sy > S.H + 20) continue;
      if (k >= 20) {
        ctx.beginPath(); ctx.arc(sx, sy, 3.6, 0, 6.3); ctx.fillStyle = on ? "#fff" : COL.bg; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = ln.color; ctx.stroke();
      }
      if (k >= 70) {
        ctx.font = "500 10.5px Inter,system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const w = ctx.measureText(st.n).width + 6, r = { x: sx - w / 2, y: sy - 19, w, h: 13 };
        if (placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y)) continue;
        placed.push(r); ctx.lineWidth = 3; ctx.strokeStyle = COL.halo; ctx.strokeText(st.n, sx, sy - 12); ctx.fillStyle = on ? "#dff" : "#9ab"; ctx.fillText(st.n, sx, sy - 12);
      }
    }
  });
}


/* ---------- quoted prices: a handful of dots, never interpolated ---------- */
const PRICE_RAMP = [[60, 90, 160], [240, 200, 90], [255, 120, 70]];
function priceBubbles() {
  const pts = (P.prices && P.prices.points) || [], inside = pts;   // all dots; only those inside the grid get a score
  const lo = Math.min(...pts.map((p) => p.price_psf)), hi = Math.max(...pts.map((p) => p.price_psf));
  return inside.map((p) => {
    warp(p.x, p.y); const t = hi > lo ? (p.price_psf - lo) / (hi - lo) : 0.5;
    return { p, sx: toSX(WX), sy: toSY(WY), r: 9 + 8 * t, col: rgb(ramp(PRICE_RAMP, t), 1) };
  });
}
function drawPrices() {
  if (!P.prices) return;
  for (const b of priceBubbles()) {
    ctx.beginPath(); ctx.arc(b.sx, b.sy, b.r, 0, 6.3); ctx.fillStyle = b.col; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 2; ctx.strokeStyle = COL.text; ctx.stroke();
    ctx.font = "700 11.5px Inter,system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const t1 = b.p.name, t2 = "₹" + (b.p.price_psf / 1000).toFixed(1) + "k/sf · " + b.p.yield_pct.toFixed(1) + "%";
    ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text;
    const W = ctx.canvas.clientWidth || 800, lx = Math.max(70, Math.min(W - 70, b.sx)), below = b.sy - b.r - 32 < 12;   // keep labels on screen: flip under the dot near the top edge
    const y1 = below ? b.sy + b.r + 14 : b.sy - b.r - 15, y2 = below ? b.sy + b.r + 27 : b.sy - b.r - 3;
    ctx.strokeText(t1, lx, y1); ctx.fillText(t1, lx, y1);
    ctx.font = "500 10.5px Inter,system-ui,sans-serif";
    ctx.strokeText(t2, lx, y2); ctx.fillStyle = "#ffe9b0"; ctx.fillText(t2, lx, y2);
  }
}
function nearestCell(x, y) {
  const C = S.cells; let best = -1, bd = Infinity;
  for (let i = 0; i < C.x.length; i++) { if (!C.valid[i]) continue; const d = (C.x[i] - x) ** 2 + (C.y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
function priceRows() {   // ranks are among the points that have a score (those inside the scored grid)
  const y = yIdx(), pts = (P.prices && P.prices.points) || [];
  const rows = pts.map((p) => { const i = p.inside ? nearestCell(p.x, p.y) : -1; return { p, score: i >= 0 ? P.comp[y][i] : null }; });
  const scored = rows.filter((r) => r.score !== null);
  const byPrice = [...scored].sort((a, b) => b.p.price_psf - a.p.price_psf), byScore = [...scored].sort((a, b) => b.score - a.score);
  rows.forEach((r) => { r.pr = r.score === null ? null : byPrice.indexOf(r) + 1; r.sr = r.score === null ? null : byScore.indexOf(r) + 1; r.n = scored.length; });
  return rows.sort((a, b) => b.p.price_psf - a.p.price_psf);
}

/* ---------- tooltip ---------- */
hover = function (mx, my) {
  if (S.lens !== "prox" || !P.data) return orig.hover(mx, my);
  if (!S.centres) { $("tip").hidden = true; return; }
  if (P.layer === "price" && P.prices) {
    const hit = priceBubbles().find((b) => Math.hypot(b.sx - mx, b.sy - my) <= b.r + 4);
    if (hit) {
      const p = hit.p, tip = $("tip");
      tip.innerHTML = `<b>${p.name}</b><br>₹${p.price_psf.toLocaleString()}/sf quoted (${p.as_of}), ${p.qoq_pct != null ? (p.qoq_pct >= 0 ? "+" : "") + p.qoq_pct + "% QoQ" : p.yoy_pct != null ? (p.yoy_pct >= 0 ? "+" : "") + p.yoy_pct + "% YoY" : ""}<br>Yield ${p.yield_pct}% (1,000 sf rent basis)<br><small>${p.basis}<br>Location: ${p.coord_source}</small>`;
      tip.hidden = false; tip.style.left = Math.min(mx + 14, S.W - 260) + "px"; tip.style.top = Math.min(my + 14, S.H - 150) + "px"; return;
    }
  }
  const C = S.cells; let best = -1, bd = (S.view.k * C.w * 0.7) ** 2;
  for (let i = 0; i < C.x.length; i++) {
    if (!C.valid[i]) continue;
    const dx = S.centres[2 * i] - mx, dy = S.centres[2 * i + 1] - my, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  }
  const tip = $("tip"); if (best < 0) { tip.hidden = true; return; }
  const D = P.data, y = yIdx(), N = D.years.length, i = best, pct = (v) => Math.round(v * 100);
  const ts = D.t_station[y][i], jobs = (v) => Math.round(v / 100) * 100;
  let html = `<b>Composite ${P.comp[y][i].toFixed(2)}</b><br>Work ${D.work[y][i].toFixed(2)} · Lifestyle ${lifestyleAt(y, i).toFixed(2)} · Metro ${D.metro[y][i].toFixed(2)}<br>` +
    (ts < 900 ? `Nearest station ${ts.toFixed(0)} min away · ${D.stn15[y][i]} within 15 min<br>` : `No metro in service this year<br>`) +
    `Jobs within ${D.job_horizon_min} min: ${jobs(D.jobs30_drive[y][i]).toLocaleString()} by road` +
    (D.jobs30[y][i] - D.jobs30_drive[y][i] > 50 ? `, ${jobs(D.jobs30[y][i]).toLocaleString()} with metro (+${pct(D.rel_gain[y][i])}%)` : "");
  if (P.dens) {
    const d = P.dens, f = (v, g) => (v === null || v === undefined ? "n/a" : g(v));
    html += `<br><small>Pop ${f(d.pop_km2[i], (v) => Math.round(v).toLocaleString() + "/km²")} · ground cover ${f(d.cover[i], (v) => Math.round(v * 100) + "%")} · ${f(d.floors[i], (v) => v.toFixed(1) + " storeys")} · ${f(d.space_pp[i], (v) => Math.round(v) + " m²/person")}` +
      `<br>Standard of living ${f(solAt(y, i), (v) => v.toFixed(2))}</small>`;
  }
  if (chgOn()) { const e = changeEnds(), a = yearVal(P.layer, e[0], i), b = yearVal(P.layer, e[2], i); if (nz(a) && nz(b)) html += `<br><b>${LAYER_NAME[P.layer]} ${yrLabel(e[0])} → ${yrLabel(e[2])}: ${P.layer === "pop" ? `${Math.round(a * serOf().full).toLocaleString()} → ${Math.round(b * serOf().full).toLocaleString()}/km²` : `${a.toFixed(2)} → ${b.toFixed(2)} (${b - a >= 0 ? "+" : ""}${(b - a).toFixed(2)})`}</b>`; }
  else if (N > 1) { const d = P.comp[y][i] - P.comp[0][i]; html += `<br>Since ${D.years[0].label}: ${d >= 0 ? "+" : ""}${d.toFixed(2)}`; }
  tip.innerHTML = html; tip.hidden = false;
  tip.style.left = Math.min(mx + 14, S.W - 250) + "px"; tip.style.top = Math.min(my + 14, S.H - 150) + "px";
};

/* ---------- UI ---------- */
function sliderRow(label, id, value, max, onInput) {
  const row = document.createElement("div"); row.className = "sl";
  row.innerHTML = `<span>${label}</span><input type="range" min="0" max="${max}" step="5" value="${value}" aria-label="${label} weight"><output>${value}</output>`;
  const inp = row.querySelector("input"), out = row.querySelector("output");
  inp.oninput = () => { out.textContent = inp.value; onInput(+inp.value); };
  row._set = (v) => { inp.value = v; out.textContent = v; };
  return row;
}
const pillarRows = {}, catRows = {};
function buildProxUI() {
  const D = P.data;
  $("persona").innerHTML = Object.entries(D.personas).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("") + `<option value="custom">Custom</option>`;
  $("pillars").innerHTML = ""; $("cats").innerHTML = "";
  for (const [k, label] of [["work", "Work"], ["lifestyle", "Lifestyle"], ["metro", "Metro"], ["classic", "Conn. activity"]]) {
    pillarRows[k] = sliderRow(label, k, Math.round(P.w[k] * 100), 100, (v) => { P.w[k] = v / 100; $("persona").value = "custom"; refresh(); });
    $("pillars").appendChild(pillarRows[k]);
  }
  for (const c of D.categories) {
    P.cw[c] = D.category_defaults[c] ?? 1;
    catRows[c] = sliderRow(c[0].toUpperCase() + c.slice(1), c, Math.round(P.cw[c] * 100), 200, (v) => { P.cw[c] = v / 100; refresh(); });
    $("cats").appendChild(catRows[c]);
  }
  const N = D.years.length, sl = $("pyear"); sl.max = N - 1; sl.value = P.yf = N > 1 ? D.years.findIndex((y) => !y.scenario && /current/i.test(y.label)) : 0;
  if (P.yf < 0) P.yf = N - 1; sl.value = P.yf;
  $("pyearTicks").innerHTML = D.years.map((y) => `<span class="${y.scenario ? "scn" : ""}" title="${y.label}">${y.scenario ? "'" + String(y.year).slice(2) + "*" : "'" + String(y.year).slice(2)}</span>`).join("");
  $("pyearSec").hidden = N < 2;
  P.f = D.fields;
  P.maxDisp = 0; for (const arr of [...P.f.dx, ...P.f.dy]) for (const v of arr) P.maxDisp = Math.max(P.maxDisp, Math.abs(v));
}
function applyPersona(k) {
  const pr = P.data.personas[k]; if (!pr) return;
  P.persona = k; for (const key of ["work", "lifestyle", "metro", "classic"]) { P.w[key] = pr[key] ?? 0; pillarRows[key]._set(Math.round(P.w[key] * 100)); }
}
const SRC = (p) => /anchored/.test(p) ? "WorldPop 2020 rescaled to the 2011 census grid" : /pop_2025/.test(p) ? "WorldPop R2025A, 2025" : /pop/.test(p) ? "WorldPop, 2020" : /ob2023/.test(p) ? "Google Open Buildings 2.5D Temporal, 2023"
  : /height/.test(p) ? "GHS-BUILT-H, 2018" : /built_s/.test(p) ? "GHS-BUILT-S, 2020" : p;
const pctw = (k) => { const t = Object.values(P.sw).reduce((a, b) => a + b, 0) || 1; return Math.round(100 * (P.sw[k] || 0) / t) + "%"; };
const provNote = () => { const p = P.dens.provenance, m = []; if (p.population === "missing") m.push("population"); if (p.coverage.startsWith("missing")) m.push("building coverage"); if (p.height === "missing") m.push("building height"); return m.length ? ` Missing data: ${m.join(", ")} (not yet downloaded).` : ""; };
const basisNote = () => P.sMode === "relative" ? `Relative: 1 = best tenth of ${cityName()}'s residential cells, 0 = worst tenth, so it ranks areas within ${cityName()} only.` : "Absolute: fixed cut-offs from assumed urban norms, so scores can be compared with other places and years once those are scored the same way.";
function proxLegend() {
  const D = P.data, y = yIdx(), parts = {
    composite: [SEQ, `Composite of Work, Lifestyle and Metro (the metro weight shrinks where daily life is already strong, because established areas are chosen for their standard of living and overall connectivity, not for the metro; plus the original Connected activity score if you give it a weight), as a weighted geometric mean: a place cannot score high with nothing in one pillar. Numbered blocks are contiguous clusters in the top ${Math.round((1 - (D.cluster_quantile ?? 0.92)) * 100)}% of cells.`],
    work: [RAMP.work, `Jobs reachable quickly at peak hour (offices + SEZ boost), ${D.half_life.work}-min half-life, by road or metro.`],
    lifestyle: [RAMP.lifestyle, `Restaurants, bars, malls, cinemas, parks reachable quickly (${D.half_life.lifestyle}-min half-life), weighted by the category sliders.`],
    metro: [RAMP.metro, "Closeness to a station in service that year (65%) plus how many more jobs metro adds within reach (35%)."],
    sol: [SEQ, () => `Standard of living, residential cells only (at least ${P.dens.min_pop_km2.toLocaleString()} people/km²): weighted geometric mean of amenities ${pctw("amenity")}, activity ${pctw("activity")}, low crowding ${pctw("crowding")}, low building intensity ${pctw("intensity")} and floor space per resident ${pctw("space")}. ${basisNote()} Weights and cut-offs are assumptions, not measured welfare.${provNote()}`],
    pop: [SEQ, () => `People per km² (${SRC(P.dens.provenance.population)}), full colour = ${Math.round(densFull()).toLocaleString()}; colour follows the square root of density so sparse outer areas stay visible, e.g. a quarter of full colour already means ${Math.round(densFull() / 16).toLocaleString()} people/km² (${P.sMode === "relative" ? `${cityName()}'s 95th percentile` : "fixed scale"}).`],
    cover: [SEQ, () => `Horizontal density: share of ground covered by buildings, full colour = 60% (${SRC(P.dens.provenance.coverage)}).`],
    height: [SEQ, () => `Vertical density: average building height (${SRC(P.dens.provenance.height)}), full colour = ${Math.round(densFull())} m (${P.sMode === "relative" ? `${cityName()}'s 95th percentile` : "fixed scale"}); about ${P.dens.storey_m} m per storey.`],
    price: [PRICE_RAMP, () => `Dots are quoted asking prices per sq ft (${((P.prices && P.prices.points[0] && P.prices.points[0].basis) || "area basis varies").replace(/^quoted asking price per sq ft /, "")}; Anarock, Q3 2026), colour and size = price, with the rental yield. Only a few localities exist, so nothing is interpolated: the shaded cells are the composite score for the selected persona and year, for context. Carpet-area and super-built-up prices are not comparable with each other, so do not compare cities by price.`],
    premium: [RAMP.metro, `Extra jobs reachable within ${D.job_horizon_min} min thanks to metro, relative to road only. Bright = large gain (saturates at +30%).`],
  };
  if (chgOn()) {
    const e = changeEnds().map(yrLabel);
    return `<div class="chips"><span class="chip"><i style="background:#fff"></i>stable</span><span class="chip"><i style="background:#3fa9ff"></i>rising</span><span class="chip"><i style="background:#ff4040"></i>fading</span><span class="chip"><i style="background:#ff4"></i>mid-period peak</span></div>` +
      `<p>${LAYER_NAME[P.layer]}, change over years as a night-time-lights style RGB composite: red = ${e[0]}, green = ${isSer() && e[0] === e[1] ? "their average" : e[1]}, blue = ${e[2]} ${P.layer === "cover" ? "(satellite epochs of one dataset, GHS-BUILT-S; the year slider does not apply)" : P.layer === "pop" ? "(the year slider does not apply)" : "(the slider year, capped at the last observed year, so planned scenarios are never blended in)"}. White = no change, blue = rose, red = faded. Differences amplified ×${CHANGE_GAIN}.${["composite", "work", "lifestyle", "sol", "classic"].includes(P.layer) ? " Part of any rise is OSM mapping getting more complete, so read early-year change as indicative." : ""}${P.layer === "pop" ? (serOf().mixed ? ` <b>Shown as is, not harmonised:</b> ${serOf().labels[0]} is a census count spread over 1 km squares, ${serOf().labels[serOf().labels.length - 1]} is a satellite model with a different method. The densest 1 km cell is ${Math.round(Math.max(...serOf().pop_km2[serOf().years.length - 1].filter((v) => v != null)) / 1000)}k/km² in the later source against ${Math.round(Math.max(...serOf().pop_km2[0].filter((v) => v != null)) / 1000)}k in the earlier one, and the two disagree most in the dense core, so some blue/red there is the method, not people moving. Full colour = ${serOf().full.toLocaleString()} people/km².` : ` One method across all epochs (${serOf().labels.join(", ")}), so differences are not a change of source. Satellite-modelled population still spreads people by built form, so read single cells as indicative. Full colour = ${serOf().full.toLocaleString()} people/km².`) : ""}${P.layer === "sol" ? " Only the amenity part of the standard of living varies by year; population and buildings are single snapshots." : ""}</p>`;
  }
  if (engMode(P.layer)) return $("legend").innerHTML;   // legend written by the classic engine for this layer
  let [stops, text] = parts[P.layer]; if (typeof text === "function") text = text();
  return `<div class="bar" style="background:${gradCss(stops)}"></div><div class="ends"><span>low</span><span>high</span></div><p>${text}</p>`;
}
function proxAbout() {
  const D = P.data;
  return `<p><b>Proximity lens</b> scores every cell on three things people actually move for: <b>Work</b> (offices), <b>Lifestyle</b> (dining, nightlife, malls, cinemas, parks) and <b>Metro</b>. It sits beside the classic analysis and does not replace it.</p>` +
    `<p><b>Times</b> are peak-hour: road speeds are ${Math.round(D.peak_speed_factor * 100)}% of free-flow (an assumption); metro is unaffected by traffic and includes waiting, dwell and transfer time. Switch <i>Stretch map shape</i> to see the city reshaped by drive-only vs drive+metro times.</p>` +
    `<p><b>Offices</b> come from OSM (area-weighted headcount proxy) plus ${D.assumptions.sez_count} nearby SEZs from the SEZ atlas, each spread over ~${D.assumptions.sez_sigma_km} km because the atlas positions are locality-level. OSM office coverage in India is incomplete.</p>` +
    `<p><b>Metro years</b> use the real staged station openings from press coverage (editable in config/metro/${$("city").value}.yaml); a few OSM-to-news station-name mappings are unverified. Years marked <b>*</b> are planned scenarios, not history.</p>` +
    `<p><b>Offices and lifestyle places</b> for 2019-2025 come from historical OSM snapshots, while roads stay current. OSM was less complete in earlier years, so part of the apparent growth in offices and malls is mapping growth, not real growth: read early-year change as indicative.</p>` +
    `<p><b>Inflation</b> and <b>Connected activity</b> are the original layers: how much each patch of ground grows or shrinks in the travel-time map (free-flow times), and the score of busy places that are also quickly reachable from other busy places (current OSM snapshot). The latter can also be mixed into the composite with its own slider (default 0).</p>` +
    `<p><b>Quoted prices</b> are a handful of Anarock asking prices, shown as dots only.</p>` +
    `<p>Ranking is a hypothesis generator, not a price signal: back-test against rents or prices before acting.</p>` + (P.aboutClassic || "");
}
function priceList() {
  $("pListTitle").textContent = "Quoted price vs proximity score"; $("pRank").hidden = true;
  const rows = priceRows(); if (!rows.length) { $("pList").innerHTML = "<li>No price data</li>"; return; }
  $("pList").innerHTML = rows.map((r) => {
    const gap = r.sr === null ? "outside the scored grid, so no score (widen the city box to include it)" : r.n < 2 ? "" : r.pr - r.sr > 0 ? "score ranks higher than price: relatively cheap for its proximity" : r.pr - r.sr < 0 ? "price ranks higher than score: relatively dear for its proximity" : "price and score rank alike";
    return `<li ${r.p.inside ? `data-x="${r.p.x}" data-y="${r.p.y}"` : ""}><b>${r.p.name}</b> ₹${r.p.price_psf.toLocaleString()}/sf · ${r.p.yield_pct}%<small>${r.score === null ? "" : "score " + r.score.toFixed(2) + " · price rank " + r.pr + ", score rank " + r.sr + " of " + r.n + "<br>"}${gap}</small></li>`;
  }).join("") + `<li style="cursor:default"><small>Illustrative only: ${rows.length} localities, one quarter, quoted (asking) prices. Not a valuation or a back-test.</small></li>`;
  $("pList").querySelectorAll("li[data-x]").forEach((li) => li.onclick = () => flyTo(+li.dataset.x, +li.dataset.y, 60));
}
const DENS_TITLE = { sol: "Highest standard of living", pop: "Most densely populated", cover: "Most built-up", height: "Tallest buildings" };
/* One locality vocabulary across Explore, Prices, Compare and Ask: the rent/Prices localities (when the city has them) come first, and OSM place names fill the gaps.
 * An OSM place is dropped if a Prices locality has the same name; Prices localities win ties (distance bias 1.35 against OSM places). Cities without Prices data use OSM names only. */
function placeList() {
  if (S._pl && S._plFor === S.vec && S._plRT === RT.data) return S._pl;
  const key = (n) => String(n).toLowerCase().replace(/[^a-z0-9]+/g, ""), out = [], have = new Set();
  if (RT.data && RT.data.areas) for (const a of RT.data.areas) { const n = String(a.name).split(" (")[0]; if (!have.has(key(n))) { have.add(key(n)); out.push({ n, x: a.x, y: a.y, w: 1 }); } }
  for (const q of S.vec.places) if (q.r >= 1 && q.r <= 2 && !have.has(key(q.n))) out.push({ n: q.n, x: q.x, y: q.y, w: RT.data ? 1.35 : 1 });
  S._pl = out; S._plFor = S.vec; S._plRT = RT.data; return out;
}
function nearName(x, y) {
  let best = null, bd = 1e9; for (const q of placeList()) { const d = Math.hypot(q.x - x, q.y - y) * q.w; if (d < 3 && d < bd) { bd = d; best = q; } }
  return best ? best.n : "unnamed area";
}
function densList() {
  const C = S.cells, y = yIdx(), d = P.dens, rows = [];
  for (let i = 0; i < C.x.length; i++) { if (!C.valid[i]) continue; const v = densValue(i, y); if (v !== null && v !== undefined) rows.push({ i, v }); }
  rows.sort((a, b) => b.v - a.v);
  const seen = new Set(), out = [];
  for (const r of rows) { const nm = nearName(C.x[r.i], C.y[r.i]); if (seen.has(nm)) continue; seen.add(nm); out.push({ ...r, nm }); if (out.length >= lmLimit("pList", 8)) break; }
  $("pListTitle").textContent = DENS_TITLE[P.layer]; $("pRank").hidden = true;
  const f = (v, g) => (nz(v) ? g(v) : "n/a");
  $("pList").innerHTML = out.map((r, k) => `<li data-x="${S.cells.x[r.i]}" data-y="${S.cells.y[r.i]}">${r.nm}<small>${P.layer === "sol" ? "score " + r.v.toFixed(2) + " · " : ""}${f(d.pop_km2[r.i], (v) => Math.round(v).toLocaleString() + "/km²")} · ${f(d.floors[r.i], (v) => v.toFixed(1) + " storeys")} · ${f(d.space_pp[r.i], (v) => Math.round(v) + " m²/person")}</small></li>`).join("") + `<li style="cursor:default"><small>Best-scoring 1 km² cell per named area.</small></li>`;
  $("pList").querySelectorAll("li[data-x]").forEach((li) => li.onclick = () => flyTo(+li.dataset.x, +li.dataset.y, 60));
}
function changeList() {
  const C = S.cells, ys = changeEnds(), rows = [];
  for (let i = 0; i < C.x.length; i++) {
    if (!C.valid[i]) continue; const a = yearVal(P.layer, ys[0], i), b = yearVal(P.layer, ys[2], i);
    if (nz(a) && nz(b)) rows.push({ i, d: b - a, a, b });
  }
  const pick = (arr) => { const seen = new Set(), out = []; for (const r of arr) { const nm = nearName(C.x[r.i], C.y[r.i]); if (seen.has(nm)) continue; seen.add(nm); out.push({ ...r, nm }); if (out.length >= lmLimit("pList", 5)) break; } return out; };
  const up = pick([...rows].sort((p, q) => q.d - p.d)), dn = pick([...rows].sort((p, q) => p.d - q.d)).filter((r) => r.d < 0);
  const li = (r) => `<li data-x="${C.x[r.i]}" data-y="${C.y[r.i]}">${r.nm}<small>${P.layer === "pop" ? `${Math.round(r.a * serOf().full).toLocaleString()} → ${Math.round(r.b * serOf().full).toLocaleString()}/km²` : `${r.a.toFixed(2)} → ${r.b.toFixed(2)} (${r.d >= 0 ? "+" : ""}${r.d.toFixed(2)})`}</small></li>`;
  $("pListTitle").textContent = `${LAYER_NAME[P.layer]}: biggest changes ${yrLabel(ys[0])}-${yrLabel(ys[2])}`; $("pRank").hidden = true;
  $("pList").innerHTML = up.map(li).join("") + (dn.length ? `<li style="cursor:default;list-style:none"><small><b>Fading</b></small></li>` + dn.map(li).join("") : "");
  $("pList").querySelectorAll("li[data-x]").forEach((li) => li.onclick = () => flyTo(+li.dataset.x, +li.dataset.y, 60));
}
function areaNames() { const C = S.cells; if (C._nmFor === S.vec && C._nmRT === RT.data) return C._nm; C._nmRT = RT.data; C._nm = Array.from(C.x, (_, i) => (C.valid[i] ? nearName(C.x[i], C.y[i]) : null)); C._nmFor = S.vec; return C._nm; }
function allAreaRows() {   // every named locality ranked by the value on screen (mean over its cells)
  const C = S.cells, nm = areaNames(), y = yIdx(), ys = chgOn() ? changeEnds() : null, g = new Map();
  for (let i = 0; i < C.x.length; i++) {
    if (!C.valid[i] || !nm[i]) continue; let v, a = null;
    if (ys) { a = yearVal(P.layer, ys[0], i); const b = yearVal(P.layer, ys[2], i); if (!nz(a) || !nz(b)) continue; v = b - a; }
    else { v = DENS_LAYERS.has(P.layer) && P.dens ? densValue(i, y) : layerValue(i, y); if (!nz(v)) continue; }
    const r = g.get(nm[i]) || { nm: nm[i], s: 0, n: 0, x: 0, y: 0, a: 0, d: 0 }; r.s += v; r.n++; r.x += C.x[i]; r.y += C.y[i]; if (a !== null) r.a += a;
    if (!ys && !(DENS_LAYERS.has(P.layer) && P.dens) && P.data.years.length > 1) { const v0 = layerValue(i, 0); if (nz(v0)) r.d += v - v0; }
    g.set(nm[i], r);
  }
  const byRise = !ys && P.rank === "rise" && P.data.years.length > 1 && !(DENS_LAYERS.has(P.layer) && P.dens);
  return [...g.values()].map((r) => ({ nm: r.nm, v: r.s / r.n, n: r.n, x: r.x / r.n, y: r.y / r.n, a: r.a / r.n, d: r.d / r.n })).sort((p, q) => (byRise ? q.d - p.d : q.v - p.v));
}
function allAreasList(rows) {
  const ys = chgOn() ? changeEnds() : null, N = P.data.years.length, canRise = !ys && N > 1 && !(DENS_LAYERS.has(P.layer) && P.dens);
  $("pListTitle").textContent = (ys ? `${LAYER_NAME[P.layer]}: change ${yrLabel(ys[0])}-${yrLabel(ys[2])}, all areas` : `${LAYER_NAME[P.layer] || "Score"}: all areas`); $("pRank").hidden = !canRise;
  $("pList").innerHTML = rows.map((r) => `<li data-x="${r.x}" data-y="${r.y}"><b>#${r.k}</b> ${r.nm}<small>${ys ? `${r.a.toFixed(2)} → ${(r.a + r.v).toFixed(2)} (${r.v >= 0 ? "+" : ""}${r.v.toFixed(2)})` : "score " + r.v.toFixed(2) + (canRise ? " · Δ " + (r.d >= 0 ? "+" : "") + r.d.toFixed(2) : "")} · ${r.n} km²</small></li>`).join("") || "<li>No area matches</li>";
  $("pList").querySelectorAll("li[data-x]").forEach((li) => li.onclick = () => flyTo(+li.dataset.x, +li.dataset.y, 60));
}
function proxList() {
  pFindInit(); $("pFind").hidden = P.layer === "price";
  if (P.layer === "price") return priceList();
  const q = (P.find || "").toLowerCase();
  if (LM.open.pList || q) { const all = allAreaRows(); all.forEach((r, k) => { r.k = k + 1; }); const rows = q ? all.filter((r) => r.nm.toLowerCase().includes(q)) : all; if (all.length) { allAreasList(rows); lmBar("pList", q ? 0 : rows.length, 0, () => updateUI(), "areas"); return; } }
  proxListTop(); const rows = (P.layer === "price") ? [] : allAreaRows(); lmBar("pList", rows.length, 8, () => updateUI(), "areas");
}
function pFindInit() {   // "Find an area" box above the Explore list; typing searches every locality
  if ($("pFind")) return; const s = document.createElement("input"); s.id = "pFind"; s.type = "search"; s.placeholder = "Find an area"; s.className = "rt-find"; s.autocomplete = "off";
  $("pListTitle").parentElement.after(s); s.oninput = () => { P.find = s.value.trim(); proxList(); };
}
function proxListTop() {
  if (chgOn()) return changeList();
  if (DENS_LAYERS.has(P.layer) && P.dens) return densList();
  const D = P.data, N = D.years.length;
  $("pListTitle").textContent = "Top areas";
  $("pRank").hidden = N < 2;
  $("pList").innerHTML = P.list.slice(0, 8).map((r) => `<li data-x="${r.cx}" data-y="${r.cy}"><b>#${r.id}</b> ${r.names}<small>${r.n} km² · score ${r.score.toFixed(2)}${N > 1 ? " · Δ " + (r.rise >= 0 ? "+" : "") + r.rise.toFixed(2) : ""}</small></li>`).join("") ||
    "<li>No clusters at these settings</li>";
  $("pList").querySelectorAll("li[data-x]").forEach((li) => li.onclick = () => flyTo(+li.dataset.x, +li.dataset.y, 60));
}
function refresh() {
  if (!P.data) return;
  recompute(); updateUI(); requestDraw();
}
function setLayer(l) {
  P.layer = l;
  const cm = engMode(l);
  S.lens = cm ? "classic" : "prox"; S.mode = cm || "map";
  const r = document.querySelector(`input[name=pmode][value=${l}]`); if (r) r.checked = true;
  if (!cm) { S.maxDisp = Math.max(S.maxDisp, P.maxDisp); recompute(); } else { S.snap = S.meta.snapshots.length - 1; }
  rebuildField(); updateUI(); requestDraw();
}
updateUI = function () {
  orig.updateUI();
  const uni = !!P.data;
  $("classicCtl").hidden = uni; $("proxCtl").hidden = !uni;
  if (!uni) return;
  const cm = !!engMode(P.layer);
  const y = yIdx(), sn = P.data.years[y];
  $("pyearOut").textContent = sn.label; $("pScenario").hidden = !sn.scenario;
  $("chgSec").hidden = !CHG_LAYERS.has(P.layer) || P.data.years.length < 2 || (P.layer === "classic" && !P.data.classic_m) || (isSer() && !hasSeries());
  fillChgFrom();
  document.querySelectorAll("#chgMode button").forEach((b) => b.classList.toggle("on", (b.dataset.m === "change") === !!P.chg));
  $("chgFromRow").hidden = !chgOn();
  if (chgOn()) { const e = changeEnds(); $("chgFrom").value = e[0]; }
  $("yNote").hidden = !cm; $("shape").disabled = cm; $("shapeNote").hidden = !cm;
  $("pLegend").innerHTML = proxLegend(); $("aboutBody").innerHTML = proxAbout(); proxList();
  const dl = !!P.dens && DENS_LAYERS.has(P.layer) && P.layer !== "cover";
  $("scaleSec").hidden = !dl; $("solW").hidden = !(dl && P.layer === "sol");
  if (dl) { document.querySelectorAll("#solMode button").forEach((b) => b.classList.toggle("on", b.dataset.m === P.sMode)); $("solModeNote").textContent = P.layer === "sol" ? basisNote() : (P.sMode === "relative" ? `Colour scale stretched to ${cityName()}'s own range.` : "Colour scale fixed, not stretched to Pune."); }
  $("persona").hidden = $("pillars").hidden = P.layer === "sol";   // persona/pillar weights do not enter the standard of living; the lifestyle categories do
  $("viewSec").hidden = ["pop", "cover", "height", "price", "inflation", "classic"].includes(P.layer);
  $("licBody").innerHTML = licenceHtml(); $("licLink").previousSibling.textContent = creditText();
  buildList(); $("listSec").hidden = P.layer !== "classic" || chgOn(); $("listTitle").textContent = "By connected activity (current snapshot)";
};

/* ---------- standard-of-living controls ---------- */
const SOL_LABELS = [["amenity", "Amenities", "Restaurants, malls, parks... reachable quickly"], ["activity", "Activity", "Original connected activity score"],
  ["crowding", "Low crowding", "Fewer people per km² is better"], ["intensity", "Low density", "Less built floor area per land area is better"], ["space", "Space/person", "More built floor area per resident is better"]];
const SOL_PRESETS = { default: ["Default balance", null], convenience: ["Convenience first", { amenity: .40, activity: .30, crowding: .10, intensity: .10, space: .10 }],
  spacious: ["Spacious and calm", { amenity: .15, activity: .05, crowding: .30, intensity: .20, space: .30 }] };
const solRows = {};
function solShares() {
  const t = Object.values(P.sw).reduce((a, b) => a + b, 0) || 1;
  for (const [k] of SOL_LABELS) solRows[k].querySelector("output").textContent = Math.round(100 * P.sw[k] / t) + "%";
}
function buildSolUI() {
  if (!P.dens) return;
  P.sw0 = { ...P.dens.weights }; P.sw = { ...P.sw0 };
  const box = $("solSliders"); box.innerHTML = "";
  for (const [k, label, tip] of SOL_LABELS) {
    const row = document.createElement("div"); row.className = "sl wide"; row.title = tip;
    row.innerHTML = `<span>${label}</span><input type="range" min="0" max="100" step="5" value="${Math.round(P.sw[k] * 100)}" aria-label="${label} weight"><output></output>`;
    row.querySelector("input").oninput = (e) => { P.sw[k] = +e.target.value / 100; $("solPreset").value = "custom"; solShares(); updateUI(); requestDraw(); };
    solRows[k] = row; box.appendChild(row);
  }
  $("solPreset").innerHTML = Object.entries(SOL_PRESETS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("") + `<option value="custom">Custom</option>`;
  $("solPreset").value = "default"; solShares();
}
function setSolWeights(w) {
  P.sw = { ...w }; for (const [k] of SOL_LABELS) solRows[k].querySelector("input").value = Math.round(P.sw[k] * 100); solShares();
}
function setSolMode(m) { P.sMode = m; updateUI(); requestDraw(); }
$("licLink").onclick = (e) => { e.preventDefault(); const d = $("licences"); d.open = true; $("panel").classList.remove("collapsed"); d.scrollIntoView({ block: "center" }); };
$("solMode").onclick = (e) => { const b = e.target.closest("button"); if (b) setSolMode(b.dataset.m); };
$("solPreset").onchange = (e) => { const pr = SOL_PRESETS[e.target.value]; if (pr) { setSolWeights(pr[1] || P.sw0); updateUI(); requestDraw(); } };

/* ---------- data licences (shown for what is actually in use) ---------- */
function licenceHtml() {
  const L = [`<li><b>Map and activity data:</b> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, ODbL 1.0. Yearly snapshots are cut from Geofabrik's OSM history extract. Anything derived from OSM here stays under ODbL: keep the credit when reusing it.</li>`,
    `<li><b>SEZ locations:</b> <a href="https://github.com/rajgpawar21/india-sez-atlas" target="_blank" rel="noopener">india-sez-atlas</a> (locality-level coordinates).</li>`];
  const p = P.dens && P.dens.provenance || {};
  if (/pop_2025/.test(p.population || "")) L.push(`<li><b>Population:</b> WorldPop, University of Southampton, Global2 R2025A 100 m constrained population counts, 2025, <a href="https://hub.worldpop.org/doi/10.5258/SOTON/WP00839" target="_blank" rel="noopener">doi:10.5258/SOTON/WP00839</a>, CC BY 4.0.</li>`);
  else if (/pop/.test(p.population || "")) L.push(`<li><b>Population:</b> WorldPop (<a href="https://www.worldpop.org" target="_blank" rel="noopener">worldpop.org</a>), University of Southampton, India 100 m constrained estimate, 2020, CC BY 4.0.</li>`);
  if (/built_s/.test(p.coverage || "") || /GHS-BUILT-H/.test(SRC(p.height || ""))) L.push(`<li><b>Building coverage${/GHS-BUILT-H/.test(SRC(p.height || "")) ? " and height" : ""}:</b> European Commission, Joint Research Centre, Global Human Settlement Layer (GHS-BUILT-S R2023A${/GHS-BUILT-H/.test(SRC(p.height || "")) ? ", GHS-BUILT-H R2023A" : ""}; Pesaresi and Politis, 2023), <a href="https://human-settlement.emergency.copernicus.eu/" target="_blank" rel="noopener">GHSL</a>, CC BY 4.0. Contains modified Copernicus Sentinel data.</li>`);
  if (/ob2023/.test(p.height || "")) L.push(`<li><b>Building height:</b> Google Research, <a href="https://sites.research.google/gr/open-buildings/temporal" target="_blank" rel="noopener">Open Buildings 2.5D Temporal Dataset</a>, 2023, CC BY 4.0; uses Copernicus Sentinel-2 data.</li>`);
  if (typeof FB !== "undefined" && FB.data) L.push(`<li><b>Surface mix (Buildings tab):</b> Overture Maps buildings and roads, plus <a href="https://esa-worldcover.org" target="_blank" rel="noopener">ESA WorldCover</a> 2021 v200, © ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium, CC BY 4.0.</li>`);
  if (P.prices && (P.prices.points || []).length) L.push(`<li><b>Quoted prices:</b> Anarock research, as cited in config/external/${$("city").value}_prices.csv; asking prices, shown for illustration.</li>`);
  return `<ul class="lic">${L.join("")}</ul><p class="note">Aggregated to 1 km² cells and resampled; the scores are this project's own and are not endorsed by any data provider.</p>`;
}

function creditText() {
  const p = (P.dens && P.dens.provenance) || {}, t = [], ok = (v) => v && v !== "missing" && !v.startsWith("missing");
  if (ok(p.population)) t.push("WorldPop");
  if (ok(p.coverage) || (ok(p.height) && !/ob2023/.test(p.height))) t.push("JRC GHSL");
  if (/ob2023/.test(p.height || "")) t.push("Google Open Buildings");
  return " contributors · " + t.map((x) => x + " · ").join("");
}

/* ---------- change-over-years switch (any layer with yearly values) ---------- */
let chgFromFor = null;
function fillChgFrom() {   // the start-year list belongs to the layer: slider years, or the built-up epochs
  const cov = isSer() && hasSeries() ? P.layer : false; if (chgFromFor === cov) return; chgFromFor = cov;
  const ys = P.data.years; let lastObs = ys.length - 1; while (lastObs > 1 && ys[lastObs].scenario) lastObs--;
  $("chgFrom").innerHTML = cov ? serOf().years.slice(0, -1).map((y, k) => `<option value="${k}">${y}</option>`).join("")
    : ys.slice(0, lastObs).map((y, k) => `<option value="${k}">${y.year}</option>`).join("");
}
function buildChgUI() {
  chgFromFor = null; fillChgFrom();
  P.chg = false; P.chgFrom = 0;
}
$("chgMode").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; P.chg = b.dataset.m === "change"; if (CLASSIC_LAYERS[P.layer]) setLayer(P.layer); else { updateUI(); requestDraw(); } };
$("chgFrom").onchange = (e) => { if (isSer()) P.chgFromS = +e.target.value; else P.chgFrom = +e.target.value; updateUI(); requestDraw(); };

/* ---------- wiring ---------- */
loadCity = async function (key) {
  P.data = null; S.lens = "classic";
  await orig.loadCity(key);
  $("classicCtl").hidden = false; $("proxCtl").hidden = true;
  if (!S.meta.has_proximity) return;
  try { P.data = await getJSON("data/" + key + "/proximity.json"); } catch (e) { return; }
  P.prices = null; $("priceLab").hidden = true;
  try { P.prices = await getJSON("data/" + key + "/prices.json"); $("priceLab").hidden = !(P.prices.points || []).length; } catch (e) { /* optional */ }
  P.dens = null; ["sol", "pop", "cover", "height"].forEach((k) => { $("dl_" + k).hidden = true; });
  try {
    const d = await getJSON("data/" + key + "/density.json"); d.p95 = { pop: q95(d.pop_km2), height: q95(d.height_m) }; P.dens = d;
    $("dl_cover").hidden = d.provenance.coverage.startsWith("missing"); $("dl_sol").hidden = d.provenance.population === "missing";   // without population the index would just echo amenity
    $("dl_pop").hidden = d.provenance.population === "missing"; $("dl_height").hidden = d.provenance.height === "missing";
    $("grpHood").hidden = ["sol", "pop", "cover", "height"].every((k) => $("dl_" + k).hidden) && $("priceLab").hidden;
  } catch (e) { /* optional */ }
  P.dcCache = null; P.sMode = P.dens ? P.dens.default_mode : "relative"; buildSolUI();
  buildProxUI(); buildChgUI(); applyPersona(P.persona); recompute();
  buildAbout(); P.aboutClassic = "<hr>" + $("aboutBody").innerHTML;
  const q = new URLSearchParams(location.search);
  if (P.dens && (q.get("scale") === "absolute" || q.get("scale") === "relative")) P.sMode = q.get("scale");
  if (q.get("shape")) { P.shape = q.get("shape"); $("shape").value = P.shape; }
  if (q.get("persona")) { $("persona").value = q.get("persona"); applyPersona(q.get("persona")); }
  if (q.get("y") !== null && q.get("y") !== "") { P.yf = +q.get("y"); $("pyear").value = P.yf; }
  // old links: ?lens=classic&mode=inflation|micro|change|map still land on the matching unified layer
  const oldMode = { inflation: "inflation", micro: "classic", change: "change", map: "composite" };
  let want = q.get("layer") || (q.get("lens") === "classic" ? oldMode[q.get("mode")] : null) || "composite";
  if (want === "change" || q.get("change") === "1") { P.chg = true; if (want === "change") want = "composite"; }   // old "Change over years" links
  setLayer(document.querySelector(`input[name=pmode][value=${want}]`) && !document.querySelector(`input[name=pmode][value=${want}]`).closest("label").hidden ? want : "composite");
};
$("persona").onchange = (e) => { if (e.target.value !== "custom") applyPersona(e.target.value); refresh(); };
$("shape").onchange = (e) => { P.shape = e.target.value; rebuildField(); requestDraw(); };
$("pyear").oninput = (e) => { P.yf = +e.target.value; rebuildField(); buildClusters(); updateUI(); requestDraw(); };
document.querySelectorAll("input[name=pmode]").forEach((r) => r.onchange = () => setLayer(r.value));
$("pRank").onchange = (e) => { P.rank = e.target.value; buildClusters(); updateUI(); requestDraw(); };
$("pyearPlay").onclick = () => {
  const N = P.data.years.length; if (N < 2) return;
  animate($("pyearPlay"), () => P.yf, (v) => { P.yf = v; $("pyear").value = v; rebuildField(); buildClusters(); updateUI(); draw(); }, 0, N - 1, 2200 * (N - 1));
};
