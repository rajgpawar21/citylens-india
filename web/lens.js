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
const CLASSIC_LAYERS = { inflation: "inflation", classic: "micro" };   // unified layer -> classic engine mode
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
  const D = P.data, parts = [["work", D.work[y][i]], ["lifestyle", lifestyleAt(y, i)], ["metro", D.metro[y][i]]];
  if (P.w.classic > 0 && S.cells && S.cells.M) parts.push(["classic", S.cells.M[S.cells.M.length - 1][i]]);   // original score, current snapshot
  let tw = 0, s = 0;
  for (const [k, v] of parts) { const w = P.w[k]; if (w > 0) { tw += w; s += w * Math.log(Math.max(v, 0.02)); } }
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
function solAt(y, i) {   // weighted geometric mean over the components present; amenity follows the year slider
  const d = P.dens; if (!d.residential[i]) return null;
  const parts = { amenity: lifestyleAt(y, i), activity: S.cells.M[S.cells.M.length - 1][i], crowding: d.crowding[i], intensity: d.intensity[i], space: d.space[i] };
  let num = 0, den = 0;
  for (const k in parts) { const v = parts[k], w = d.weights[k]; if (v === null || v === undefined || !isFinite(v) || !(w > 0)) continue; num += w * Math.log(Math.max(v, 0.02)); den += w; }
  return den > 0 ? Math.exp(num / den) : null;
}
function densValue(i, y) {
  const d = P.dens;
  switch (P.layer) {
    case "sol": return solAt(y, i);
    case "pop": return d.pop_km2[i] === null ? null : Math.min(1, d.pop_km2[i] / d.p95.pop);
    case "cover": return d.cover[i] === null ? null : Math.min(1, d.cover[i] / 0.6);
    default: return d.height_m[i] === null ? null : Math.min(1, d.height_m[i] / d.p95.height);
  }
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
function changeEnds() {   // [earliest, middle, latest] year indices; latest = the selected year, capped at the last observed year
  const ys = P.data.years; let lastObs = ys.length - 1; while (lastObs > 1 && ys[lastObs].scenario) lastObs--;
  const last = Math.max(1, Math.min(yIdx(), lastObs)), mid = Math.floor(last / 2);
  return [0, mid, last];
}
function changeColour(i) {
  const ys = changeEnds(), raw = ys.map((y) => P.comp[y][i]), m = (raw[0] + raw[1] + raw[2]) / 3, g = CHANGE_GAIN;
  return { c: raw.map((v) => 255 * Math.max(0, Math.min(1, m + g * (v - m) * 1))), a: Math.min(0.88, 0.1 + 0.8 * Math.max(...raw)) };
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
    if (P.layer === "change") { const { c, a } = changeColour(i); fill = rgb(c, a); }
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
    if (P.layer === "composite" && P.cl[i]) { const e = lab.get(P.cl[i]) || { sx: 0, sy: 0, n: 0 }; e.sx += S.centres[2 * i]; e.sy += S.centres[2 * i + 1]; e.n++; lab.set(P.cl[i], e); }
  }
  if (P.layer === "composite") for (const [id, e] of lab) drawTag("#" + id, e.sx / e.n, e.sy / e.n);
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
    ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.font = "700 11.5px Inter,system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const t1 = b.p.name, t2 = "₹" + (b.p.price_psf / 1000).toFixed(1) + "k/sf · " + b.p.yield_pct.toFixed(1) + "%";
    ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = "#fff";
    ctx.strokeText(t1, b.sx, b.sy - b.r - 15); ctx.fillText(t1, b.sx, b.sy - b.r - 15);
    ctx.font = "500 10.5px Inter,system-ui,sans-serif";
    ctx.strokeText(t2, b.sx, b.sy - b.r - 3); ctx.fillStyle = "#ffe9b0"; ctx.fillText(t2, b.sx, b.sy - b.r - 3);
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
      tip.innerHTML = `<b>${p.name}</b><br>₹${p.price_psf.toLocaleString()}/sf quoted (${p.as_of}), ${p.qoq_pct >= 0 ? "+" : ""}${p.qoq_pct}% QoQ<br>Yield ${p.yield_pct}% (1,000 sf rent basis)<br><small>${p.basis}<br>Location: ${p.coord_source}</small>`;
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
  if (N > 1) { const d = P.comp[y][i] - P.comp[0][i]; html += `<br>Since ${D.years[0].label}: ${d >= 0 ? "+" : ""}${d.toFixed(2)}`; }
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
  for (const [k, label] of [["work", "Work"], ["lifestyle", "Lifestyle"], ["metro", "Metro"], ["classic", "Act.×conn."]]) {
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
const pctw = (k) => Math.round(100 * (P.dens.weights[k] || 0)) + "%";
const provNote = () => { const p = P.dens.provenance, m = []; if (p.population === "missing") m.push("population"); if (p.coverage.startsWith("missing")) m.push("building coverage"); if (p.height === "missing") m.push("building height"); return (m.length ? ` Missing data: ${m.join(", ")} (not yet downloaded); ` : " ") + `Coverage source: ${p.coverage}.`; };
function proxLegend() {
  const D = P.data, y = yIdx(), parts = {
    composite: [SEQ, `Composite of Work, Lifestyle and Metro (plus the original Activity × connectivity score if you give it a weight), as a weighted geometric mean: a place cannot score high with nothing in one pillar. Numbered blocks are contiguous clusters in the top ${Math.round((1 - (D.cluster_quantile ?? 0.92)) * 100)}% of cells.`],
    work: [RAMP.work, `Jobs reachable quickly at peak hour (offices + SEZ boost), ${D.half_life.work}-min half-life, by road or metro.`],
    lifestyle: [RAMP.lifestyle, `Restaurants, bars, malls, cinemas, parks reachable quickly (${D.half_life.lifestyle}-min half-life), weighted by the category sliders.`],
    metro: [RAMP.metro, "Closeness to a station in service that year (65%) plus how many more jobs metro adds within reach (35%)."],
    sol: [SEQ, () => `Standard of living (residential cells only): weighted geometric mean of amenity access ${pctw("amenity")}, activity ${pctw("activity")}, comfortable crowding ${pctw("crowding")}, building intensity ${pctw("intensity")} and floor space per resident ${pctw("space")}. Components without data are left out, not counted as zero. ${P.dens.anchor_mode === "quantile" ? "Cut-offs are Pune's own 10th and 90th percentiles, so this ranks areas within the city; it is not an absolute standard." : ""} Weights and cut-offs are assumptions (config density), not measured welfare.${provNote()}`],
    pop: [SEQ, () => `People per km² (WorldPop 100 m, 2020), shaded up to ${Math.round(P.dens.p95.pop).toLocaleString()} (95th percentile).`],
    cover: [SEQ, () => `Horizontal density: share of ground covered by buildings (full colour = 60%). ${P.dens.provenance.coverage}.`],
    height: [SEQ, () => `Vertical density: average building height (GHS-BUILT-H, 2018), full colour = ${Math.round(P.dens.p95.height)} m (95th percentile); about ${P.dens.storey_m} m per storey.`],
    price: [PRICE_RAMP, "Dots are quoted asking prices per sq ft of CARPET area (Anarock, Q3 2026), colour and size = price, with the rental yield. Only a few localities exist, so nothing is interpolated: the shaded cells are the composite score for the selected persona and year, for context. Not comparable with super-built-up prices in other cities."],
    premium: [RAMP.metro, `Extra jobs reachable within ${D.job_horizon_min} min thanks to metro, relative to road only. Bright = large gain (saturates at +30%).`],
  };
  if (P.layer === "change") {
    return `<div class="chips"><span class="chip"><i style="background:#fff"></i>stable</span><span class="chip"><i style="background:#3fa9ff"></i>rising</span><span class="chip"><i style="background:#ff4040"></i>fading</span></div>` +
      `<p>Temporal RGB composite as in night-time-lights: red = ${D.years[changeEnds()[0]].year}, green = ${D.years[changeEnds()[1]].year}, blue = ${D.years[changeEnds()[2]].year} (the year on the slider, capped at the last observed year: planned scenarios are never blended in). White = no change, blue = rose by the end year, red = faded after the start. Composite score, differences amplified ×${CHANGE_GAIN}.</p>`;
  }
  if (CLASSIC_LAYERS[P.layer]) return $("legend").innerHTML;   // legend written by the classic engine for this layer
  let [stops, text] = parts[P.layer]; if (typeof text === "function") text = text();
  return `<div class="bar" style="background:${gradCss(stops)}"></div><div class="ends"><span>low</span><span>high</span></div><p>${text}</p>`;
}
function proxAbout() {
  const D = P.data;
  return `<p><b>Proximity lens</b> scores every cell on three things people actually move for: <b>Work</b> (offices), <b>Lifestyle</b> (dining, nightlife, malls, cinemas, parks) and <b>Metro</b>. It sits beside the classic analysis and does not replace it.</p>` +
    `<p><b>Times</b> are peak-hour: road speeds are ${Math.round(D.peak_speed_factor * 100)}% of free-flow (an assumption); metro is unaffected by traffic and includes waiting, dwell and transfer time. Switch <i>Stretch map shape</i> to see the city reshaped by drive-only vs drive+metro times.</p>` +
    `<p><b>Offices</b> come from OSM (area-weighted headcount proxy) plus ${D.assumptions.sez_count} nearby SEZs from the SEZ atlas, each spread over ~${D.assumptions.sez_sigma_km} km because the atlas positions are locality-level. OSM office coverage in India is incomplete.</p>` +
    `<p><b>Metro years</b> use the real staged station openings from press coverage (editable in config/metro/pune.yaml); a few OSM-to-news station-name mappings are unverified. Years marked <b>*</b> are planned scenarios, not history.</p>` +
    `<p><b>Offices and lifestyle places</b> for 2019-2025 come from historical OSM snapshots, while roads stay current. OSM was less complete in earlier years, so part of the apparent growth in offices and malls is mapping growth, not real growth: read early-year change as indicative.</p>` +
    `<p><b>Inflation</b> and <b>Activity × connectivity</b> are the original layers: how much each patch of ground grows or shrinks in the travel-time map (free-flow times), and the score of busy places that are also quickly reachable from other busy places (current OSM snapshot). The latter can also be mixed into the composite with its own slider (default 0).</p>` +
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
function proxList() {
  if (P.layer === "price") return priceList();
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
  const cm = CLASSIC_LAYERS[l];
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
  const cm = !!CLASSIC_LAYERS[P.layer];
  const y = yIdx(), sn = P.data.years[y];
  $("pyearOut").textContent = sn.label; $("pScenario").hidden = !sn.scenario;
  $("yNote").hidden = !cm; $("shape").disabled = cm; $("shapeNote").hidden = !cm;
  $("pLegend").innerHTML = proxLegend(); $("aboutBody").innerHTML = proxAbout(); proxList();
  buildList(); $("listSec").hidden = false; $("listTitle").textContent = "By activity × connectivity (current snapshot)";
};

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
  } catch (e) { /* optional */ }
  buildProxUI(); applyPersona(P.persona); recompute();
  buildAbout(); P.aboutClassic = "<hr>" + $("aboutBody").innerHTML;
  const q = new URLSearchParams(location.search);
  if (q.get("shape")) { P.shape = q.get("shape"); $("shape").value = P.shape; }
  if (q.get("persona")) { $("persona").value = q.get("persona"); applyPersona(q.get("persona")); }
  if (q.get("y") !== null && q.get("y") !== "") { P.yf = +q.get("y"); $("pyear").value = P.yf; }
  // old links: ?lens=classic&mode=inflation|micro|change|map still land on the matching unified layer
  const oldMode = { inflation: "inflation", micro: "classic", change: "change", map: "composite" };
  const want = q.get("layer") || (q.get("lens") === "classic" ? oldMode[q.get("mode")] : null) || "composite";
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
