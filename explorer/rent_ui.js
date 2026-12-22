"use strict";
/* Rents tab, visual upgrade (loaded after rent.js, wraps its draw and panel functions):
 *  - a smooth rent SURFACE (inverse-distance blend of nearby areas, faded where no data is near) under the dots, so patterns read at a glance;
 *  - colours by PERCENTILE of the city's areas instead of min to max, so one outlier does not wash out the rest;
 *  - fewer, calmer dots: no label collisions, societies only when zoomed in, hollow ring where an area rests on a single report;
 *  - a legend with the distribution (histogram plus median and quartiles), a searchable full ranking that flies to the area, and a Surface / Dots / Both switch.
 * Interpolation is for reading the map only: a cell far from any data point is left blank, and the surface is never used in scores. */
RT.view = (new URLSearchParams(location.search).get("rv") || "both");
const RU = { key: "", grid: null, q: "", off: null };
const rtVec = (t) => (RT.mode === "gap" ? t.gap : RT.mode === "change" ? t.chg : t.rent);
function ruPctRank(vals) {   // value -> percentile (0..1) among the given values
  const s = vals.slice().sort((a, b) => a - b), n = s.length;
  return (v) => { if (!n) return 0.5; let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < v) lo = m + 1; else hi = m; } return n > 1 ? Math.min(1, lo / (n - 1)) : 0.5; };
}
const ruRamp = (f) => {   // light to dark, perceptually even (yellow, orange, red, deep purple): reads on both themes and for most colour-blind viewers
  const st = [[255, 237, 160], [254, 178, 76], [240, 59, 32], [140, 20, 80], [60, 10, 70]], k = Math.min(3, Math.floor(f * 4)), u = f * 4 - k, a = st[k], b = st[k + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * u), Math.round(a[1] + (b[1] - a[1]) * u), Math.round(a[2] + (b[2] - a[2]) * u)];
};
function ruColourRGB(t, rank) {
  if (RT.mode === "gap" || RT.mode === "change") { const v = rtVec(t); if (v == null) return null; const c = rtDiv(v, RT.mode === "gap" ? 0.3 : 0.8).match(/\d+/g).map(Number); return c; }
  return ruRamp(rank(t.rent));
}
function ruState() {
  const A = RT.all ? RT.all.areas : []; const vals = A.map(rtVec).filter((v) => v != null && isFinite(v)); const rank = ruPctRank(RT.mode === "actual" ? A.map((t) => t.rent) : vals);
  return { A, vals, rank };
}
function ruSurface() {
  const key = [S.city || "", RT.year, RT.bhk, RT.mode, RT.xvar, RT.all ? RT.all.areas.length : 0].join("|"); if (RU.key === key && RU.grid) return RU.grid;
  const C = S.cells, n = C.x.length, { A, rank } = ruState(), pts = A.filter((t) => rtVec(t) != null && isFinite(rtVec(t))), val = new Float32Array(n).fill(NaN), alpha = new Float32Array(n);
  if (pts.length < 3) { RU.key = key; return (RU.grid = { val, alpha, n: 0 }); }
  const px = pts.map((t) => t.p.x), py = pts.map((t) => t.p.y), pv = pts.map((t) => (RT.mode === "actual" ? Math.log(t.rent) : rtVec(t)));
  for (let i = 0; i < n; i++) {
    if (!C.valid[i]) continue; let sw = 0, sv = 0, near = 1e9; const cand = [];
    for (let j = 0; j < pts.length; j++) { const d = Math.hypot(C.x[i] - px[j], C.y[i] - py[j]); if (d < near) near = d; if (d < 6) cand.push([d, j]); }
    if (near > 3.2 || !cand.length) continue; cand.sort((a, b) => a[0] - b[0]);
    for (const [d, j] of cand.slice(0, 7)) { const w = 1 / (d * d + 0.36); sw += w; sv += w * pv[j]; }
    val[i] = sv / sw; alpha[i] = 0.62 * Math.max(0, Math.min(1, (3.2 - near) / 2.0 + 0.05));
  }
  const sorted = pts.map((t, j) => pv[j]).sort((a, b) => a - b); RU.key = key; return (RU.grid = { val, alpha, n: pts.length, sorted });
}
const ruOrigCells = drawCells;
drawCells = function () {
  ruOrigCells();
  if (!S.deferTags) ruPaintSurface();   // when smoothing renders cells off-screen, the surface is painted afterwards on the real canvas (see drawCellsLayer below)
};
function ruPaintSurface() {
  if (!RT.on || !RT.tab || !S.cells || RT.view === "dots" || RT.view === "wards" || !RT.all || !RT.all.areas.length) return;
  const g = ruSurface(); if (!g.n) return; const C = S.cells, n = C.x.length, W = S.W, H = S.H, f = 4;
  const off = RU.off || (RU.off = document.createElement("canvas")); const ow = Math.ceil(W / f), oh = Math.ceil(H / f); if (off.width !== ow || off.height !== oh) { off.width = ow; off.height = oh; }
  const oc = off.getContext("2d"); oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, ow, oh);
  const cw = Math.max(3, S.view.k * C.w / f + 1), ch = Math.max(3, S.view.k * C.h / f + 1), sorted = g.sorted, rk = (v) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; } return sorted.length > 1 ? lo / (sorted.length - 1) : 0.5; };
  for (let i = 0; i < n; i++) {
    const v = g.val[i]; if (!(v === v)) continue; const sx = S.centres[2 * i] / f, sy = S.centres[2 * i + 1] / f; if (sx < -cw || sx > ow + cw || sy < -ch || sy > oh + ch) continue;
    let c; if (RT.mode === "actual") c = ruRamp(rk(v)); else c = rtDiv(v, RT.mode === "gap" ? 0.3 : 0.8).match(/\d+/g).map(Number);
    oc.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${g.alpha[i].toFixed(3)})`; oc.fillRect(sx - cw / 2, sy - ch / 2, cw, ch);
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.filter = "blur(7px)"; ctx.drawImage(off, 0, 0, ow, oh, 0, 0, ow * f * S.dpr, oh * f * S.dpr); ctx.restore(); ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
}
const ruOrigLayer = drawCellsLayer;
drawCellsLayer = function () { ruOrigLayer(); if (S.smooth && S.cells) ruPaintSurface(); };
rtColour = function (t) {
  if (RT.mode !== "actual") return rtVec(t) == null ? "#8892a6" : rtDiv(rtVec(t), RT.mode === "gap" ? 0.3 : 0.8);
  const { rank } = ruState(), c = ruRamp(rank(t.rent)); return `rgb(${c[0]},${c[1]},${c[2]})`;
};
rtDraw = function () {
  if (!RT.on || !RT.pts.length) return;
  const zoom = Math.min(1.6, Math.max(0.7, S.view.k / 40)), showSoc = S.view.k > 70, dotsOnly = RT.view !== "surface", placed = [], top = new Set(RT.rank.slice(0, 6).map((t) => t.p.name + t.kind).concat(RT.rank.slice(-3).map((t) => t.p.name + t.kind)));
  if (!dotsOnly) { for (const t of RT.pts) if (t.kind === "a") { warp(t.p.x, t.p.y); DP.hits.push([toSX(WX), toSY(WY), 9, "rent", 0, t.p.name, "Area rent", t]); } return; }
  const order = RT.pts.filter((t) => t.kind === "a" || showSoc).sort((a, b) => (a.kind === "a") - (b.kind === "a") || (a.p.pins || 0) - (b.p.pins || 0));
  const labelQ = [];
  for (const t of order) {
    warp(t.p.x, t.p.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue;
    const isA = t.kind === "a", sel = RT.sel === t.p.name + t.kind, noData = (RT.mode === "change" && t.chg == null) || (RT.mode === "gap" && t.gap == null), thin = isA && (t.p.pins || 1) < 2;
    const r = (isA ? 5 + Math.min(3.5, Math.sqrt(t.p.pins || 4) * 0.3) : 3) * zoom * (sel ? 1.4 : 1);
    ctx.globalAlpha = noData ? 0.35 : t.der ? 0.7 : 0.95; ctx.fillStyle = noData ? "#8892a6" : rtColour(t); ctx.strokeStyle = sel ? COL.text : "rgba(255,255,255,.85)"; ctx.lineWidth = sel ? 2.6 : isA ? 1.4 : 0.9;
    if (t.der) { ctx.setLineDash([2.5, 2]); ctx.strokeStyle = sel ? COL.text : COL.text; ctx.lineWidth = sel ? 2.4 : 1.3; }   // dashed ring: size not reported here, estimated from the area's other sizes
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (thin && !sel) { ctx.strokeStyle = COL.bg; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sx, sy, r * 0.45, 0, 6.283); ctx.stroke(); }
    if (isA && !noData && (sel || top.has(t.p.name + t.kind) || S.view.k > 90)) labelQ.push({ t, sx, sy, r, pri: sel ? 3 : top.has(t.p.name + t.kind) ? 2 : 1 });
    DP.hits.push([sx, sy, Math.max(r, 7), "rent", 0, t.p.name, t.kind === "a" ? "Area rent" : "Society rent", t]);
  }
  ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const q of labelQ.sort((a, b) => b.pri - a.pri)) {   // highest priority first; skip any label that would overlap one already placed
    const lab = q.t.p.name.split(" (")[0].slice(0, 22) + "  " + rtLabel(q.t), w = ctx.measureText(lab).width + 6, h = 15 * zoom, x = q.sx - w / 2, y = q.sy - q.r - 10 * zoom - h / 2;
    if (q.pri < 3 && placed.some((p) => x < p[0] + p[2] && x + w > p[0] && y < p[1] + p[3] && y + h > p[1])) continue; placed.push([x, y, w, h]);
    ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text; ctx.strokeText(lab, q.sx, q.sy - q.r - 10 * zoom); ctx.fillText(lab, q.sx, q.sy - q.r - 10 * zoom);
  }
};
rtLegendDraw = function () {
  const el = $("rtLegend"); if (!el || !RT.all) return; const { A, vals } = ruState(); if (!A.length) { el.innerHTML = ""; return; }
  const v = (RT.mode === "actual" ? A.map((t) => t.rent) : vals).slice().sort((a, b) => a - b), q = (p) => v[Math.min(v.length - 1, Math.floor(p * (v.length - 1)))], lo = v[0], hi = v[v.length - 1], bins = 14, hist = new Array(bins).fill(0);
  for (const x of v) hist[Math.min(bins - 1, Math.floor(((x - lo) / (hi - lo || 1)) * bins))]++; const mx = Math.max(...hist);
  const fmt = RT.mode === "actual" ? rtK : RT.mode === "change" ? (x) => rtPct(x) : (x) => rtPct(x);
  const ramp = RT.mode === "actual" ? "linear-gradient(90deg,#ffeda0,#feb24c,#f03b20,#8c1450,#3c0a46)" : "linear-gradient(90deg,#4aa88c,#8892a6,#f0465a)";
  const title = RT.mode === "actual" ? `${RT.bhk} BHK rent per month, ${RT.year}` : RT.mode === "change" ? `Rent change, ${RT.year} vs earliest year` : `Rent vs score-based expectation, ${RT.year}`;
  el.innerHTML = `<div class="hd">${title}</div><div class="rthist">${hist.map((h) => `<i style="height:${Math.max(2, Math.round((h / mx) * 26))}px"></i>`).join("")}</div><div class="rtbar" style="background:${ramp}"></div>
    <div class="ends"><span>${fmt(lo)}</span><span>median ${fmt(q(0.5))}</span><span>${fmt(hi)}</span></div><div class="rtq">${RT.mode === "actual" ? "Colours follow rank among areas: the middle colour is the median, so one outlier does not flatten the rest. " : ""}${A.length} areas${(RT.all.areas.filter((t) => (t.p.pins || 1) < 2).length) ? `; ringed dots rest on a single report` : ""}${A.some((t) => t.der) ? `; dashed outline = ${A.filter((t) => t.der).length} areas where ${RT.bhk} BHK was not reported and is estimated from the area's other sizes` : ""}.</div>`;
};
/* panel: view switch, search, longer ranking */
(function () {
  const old = rtRender;
  rtRender = function () {
    old();
    const sec = $("rentSec"); if (!sec || sec.hidden) return;
    if (!$("rtView")) {
      const d = document.createElement("div"); d.id = "rtView"; d.className = "seg3 rt-view"; d.innerHTML = `<button data-v="both" title="Smooth rent surface with dots">Both</button><button data-v="surface" title="Surface only">Surface</button><button data-v="dots" title="Dots only">Dots</button><button data-v="wards" title="Colour each ward by its median rent">Wards</button>`;
      $("rtMode").after(d); d.querySelectorAll("button").forEach((b) => b.onclick = () => { RT.view = b.dataset.v; RU.key = ""; rtRender(); requestDraw(); try { syncURL && syncURL(); } catch (e) { /* optional */ } });
    }
    $("rtView").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === RT.view));
    if (!$("rtFind")) { const s = document.createElement("input"); s.id = "rtFind"; s.type = "search"; s.placeholder = "Find an area"; s.className = "rt-find"; $("rtListTitle").parentElement.after(s); s.oninput = () => { RU.q = s.value.trim().toLowerCase(); rtRender(); }; }
    const rows = (RT.rankShown || []).filter((t) => !RU.q || t.p.name.toLowerCase().includes(RU.q)), val = (t) => rtVec(t), mx = rows.length ? Math.max(...rows.map((t) => Math.abs(val(t)))) || 1 : 1, lim = RU.q ? 60 : RU.more ? 60 : 12;
    $("rtList").innerHTML = rows.slice(0, lim).map((t, i) => `<li data-k="${t.p.name + t.kind}" class="${RT.sel === t.p.name + t.kind ? "sel" : ""}"><b><em>${i + 1}</em> ${t.p.name}</b><span>${RT.mode === "actual" ? rtV(t.rent) : rtPct(val(t))}</span><small>${RT.mode === "actual" ? (t.der ? "estimated from other sizes" : t.p.pins ? t.p.pins + " reports" : "") : (RT.mode === "gap" ? rtV(t.rent) + " vs " + rtV(t.exp) + " expected" : rtV(t.base) + " in " + t.by + " to " + rtV(t.rent))}</small><i style="width:${Math.round((Math.abs(val(t)) / mx) * 100)}%"></i></li>`).join("") + (rows.length > lim ? `<li class="more">Show more (${rows.length - lim})</li>` : "");
    $("rtList").querySelectorAll("li[data-k]").forEach((li) => li.onclick = () => { const t = rows.find((x) => x.p.name + x.kind === li.dataset.k); RT.sel = RT.sel === li.dataset.k ? null : li.dataset.k; if (RT.sel && t) flyTo(t.p.x, t.p.y, Math.max(S.view.k, 70)); rtRender(); requestDraw(); });
    const mo = $("rtList").querySelector("li.more"); if (mo) mo.onclick = () => { RU.more = true; rtRender(); };
  };
})();

/* Highlight areas passed from Ask ("hl" = names separated by |): ring + label them and fly to the group once the rent data is on screen. */
const RU_HL = new Set(((new URLSearchParams(location.search).get("hl")) || "").split("|").map((s) => s.trim().toLowerCase()).filter(Boolean));
let ruFlown = false;
if (RU_HL.size) {
  const drawBase = rtDraw;
  rtDraw = function () {
    drawBase();
    if (!RT.on) return;
    for (const t of RT.pts) {
      if (t.kind !== "a" || !RU_HL.has(String(t.p.name).toLowerCase())) continue;
      warp(t.p.x, t.p.y); const sx = toSX(WX), sy = toSY(WY);
      ctx.strokeStyle = COL.text; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(sx, sy, 13, 0, 6.283); ctx.stroke();
      ctx.font = "600 12px system-ui,sans-serif"; ctx.textBaseline = "middle"; const w = ctx.measureText(t.p.name).width;
      ctx.fillStyle = COL.bg; ctx.globalAlpha = 0.85; ctx.fillRect(sx + 16, sy - 9, w + 8, 18); ctx.globalAlpha = 1; ctx.fillStyle = COL.text; ctx.fillText(t.p.name, sx + 20, sy);
    }
    if (!ruFlown && RT.pts.length) {
      const hit = RT.pts.filter((t) => t.kind === "a" && RU_HL.has(String(t.p.name).toLowerCase()));
      if (hit.length) { ruFlown = true; const xs = hit.map((t) => t.p.x), ys = hit.map((t) => t.p.y), sp = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 2);
        setTimeout(() => flyTo((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, Math.max(40, Math.min(110, 220 / sp))), 50); }
    }
  };
}
