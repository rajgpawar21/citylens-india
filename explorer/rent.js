"use strict";
/* Rents layer: rents by area, by year, for every city that has data (web/data/<city>/rent.json, built by
 * scripts/export_rent.py from the master table; a git-ignored rent.full.json with restricted-licence years is preferred when present locally).
 * Modes: actual rent, rent vs the rent a CityLens score would predict, and change since the earliest year a place has data.
 * The "expected" rent is a weighted log-linear fit across the dots of that year, so it means "relative to the other places",
 * and its R² is always shown. Different years can come from different sources, so change is indicative only (shown on the card). Loaded after layers.js. */
const RT = { der: true, data: null, on: false, tab: false, sel: null, flip: false, rank: [], hid: false, mode: "actual", bhk: 2, xvar: "comp", showSoc: true, fit: null, pts: [], year: null, timer: null };
const RT_X = { model: "Fitted price model", comp: "Overall score", work: "Jobs access", life: "Daily-life access", jobs: "Jobs within reach" };

function rtYear() { const ys = P.data.years; for (let i = ys.length - 1; i >= 0; i--) if (!ys[i].scenario) return i; return ys.length - 1; }
function rtNearest(x, y) {
  let bi = -1, bd = 1e9; const c = S.cells;
  for (let i = 0; i < c.x.length; i++) { if (c.valid && !c.valid[i]) continue; const d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2; if (d < bd) { bd = d; bi = i; } }
  return bi;
}
function rtX(i) {
  const y = rtYear(), D = P.data;
  if (RT.xvar === "comp") return P.comp[y][i];
  if (RT.xvar === "work") return D.work[y][i];
  if (RT.xvar === "life") return lifestyleAt(y, i);
  return Math.log(1 + (D.jobs30[y][i] || 0));
}
function rtFit(pts) {   // weighted least squares: ln(rent) = a + b·x
  let W = 0, sx = 0, sy = 0; for (const p of pts) { W += p.w; sx += p.w * p.x; sy += p.w * p.ly; }
  const mx = sx / W, my = sy / W; let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { sxx += p.w * (p.x - mx) ** 2; sxy += p.w * (p.x - mx) * (p.ly - my); syy += p.w * (p.ly - my) ** 2; }
  const b = sxx > 0 ? sxy / sxx : 0; return { a: my - b * mx, b, r2: sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0, n: pts.length };
}
/* One model for all sizes (scripts/price_model.py, price_model_sizes.py): a size nobody reported in an area-year is estimated from that area's other sizes
 * plus its location (field d1/d2/d3). rtObs = reported only; rtVal = reported, else estimated (when the "estimate" switch is on). */
const rtObs = (t, y, bh) => { const e = t.s[y]; return e && e["r" + bh] > 0 ? e["r" + bh] : 0; };
const rtVal = (t, y, bh) => { const e = t.s[y]; return rtObs(t, y, bh) || (RT.der && e && e["d" + bh] > 0 ? e["d" + bh] : 0); };
function rtCompute() {
  if (!RT.data || !P.data || !S.cells) { RT.pts = []; return; }
  RT.cache = RT.cache || {};
  const Y = String(RT.year), ys = RT.data.years.map(String).filter((y) => +y < +Y), bh = RT.bhk;
  const mk = (p, kind, w) => {
    const rent = rtVal(p, Y, kind === "a" ? bh : 2); if (!rent) return null;
    const i = RT.cache[kind + p.name] ?? (RT.cache[kind + p.name] = rtNearest(p.x, p.y));
    const der = !rtObs(p, Y, kind === "a" ? bh : 2);   // estimated, not reported
    let base = 0, by = null; for (const y of ys) { const v = rtObs(p, y, kind === "a" ? bh : 2); if (v) { base = v; by = y; break; } }   // change is measured between reported rents only
    return { p, kind, i, x: rtX(i), rent, ly: Math.log(rent), w, base, by, der, chg: base && !der && by ? Math.pow(rent / base, 1 / Math.max(1, +Y - +by)) - 1 : null };
  };
  const areas = RT.data.areas.map((a) => mk(a, "a", Math.max(1, a.pins || 1))).filter(Boolean);
  const socs = [];   // societies are not shown: too little data to be useful (see docs/RENT_LAYER.md)
  const M = RT.data.model, useM = RT.xvar === "model" && M && M.years.includes(Y);
  RT.usedModel = useM;
  if (useM) {   // expected rent of each size comes from the per-city model fitted on all sizes at once (x1/x2/x3 = location only)
    for (const t of areas.concat(socs)) { const e = t.p.s[Y]; t.exp = e ? (t.kind === "a" ? e["x" + bh] || (bh === 2 ? e.ex : 0) : e.ex) || null : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
    const ok = areas.filter((t) => t.exp), z = M.sizes && M.sizes.cv_r2_unweighted_out_of_area; RT.fit = { areas: { r2: (z && z[bh + "bhk"] != null ? z[bh + "bhk"] : M.cv_r2), n: ok.length, model: true }, socs: null };
  } else {
    const fa = areas.filter((t) => !t.der).length > 2 ? rtFit(areas.filter((t) => !t.der)) : null, fs = socs.length > 2 ? rtFit(socs) : null;
    for (const t of areas) { t.exp = fa ? Math.exp(fa.a + fa.b * t.x) : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
    for (const t of socs) { t.exp = fs ? Math.exp(fs.a + fs.b * t.x) : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
    RT.fit = { areas: fa, socs: fs };
  }
  RT.pts = areas; RT.all = { areas, socs };
}
const rtK = (v) => "₹" + (v >= 1e5 ? (v / 1e5).toFixed(1) + "L" : Math.round(v / 1000) + "k");
const rtPct = (g) => (g > 0 ? "+" : "") + Math.round(g * 100) + "%";
const GROW_POS = [[232, 228, 214], [253, 174, 97], [215, 75, 31], [127, 20, 10]], GROW_NEG = [[232, 228, 214], [145, 191, 219], [69, 117, 180], [20, 50, 110]];
function growRGB(g, span) {   // growth per year -> colour: blue = falling, pale = flat, orange to deep red = rising (colour-blind safe; same idea as the night-lights change map)
  const z = Math.max(-1, Math.min(1, g / span)), st = z < 0 ? GROW_NEG : GROW_POS, f = Math.abs(z) * 3, k = Math.min(2, Math.floor(f)), u = f - k, a = st[k], b = st[k + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * u), Math.round(a[1] + (b[1] - a[1]) * u), Math.round(a[2] + (b[2] - a[2]) * u)];
}
const GROW_CSS = "linear-gradient(90deg,#14326e,#4575b4,#91bfdb,#e8e4d6,#fdae61,#d74b1f,#7f140a)";
function rtDiv(g, span) { const c = growRGB(g, span); return `rgb(${c[0]},${c[1]},${c[2]})`; }
function rtRamp(f) {   // pale yellow -> orange -> deep red
  const st = [[254, 227, 145], [254, 153, 41], [204, 76, 2], [127, 0, 0]], k = Math.min(2, Math.floor(f * 3)), u = f * 3 - k, a = st[k], b = st[k + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * u)},${Math.round(a[1] + (b[1] - a[1]) * u)},${Math.round(a[2] + (b[2] - a[2]) * u)})`;
}
function rtColour(t) {
  if (RT.mode === "gap") return t.gap == null ? "#8892a6" : rtDiv(t.gap, 0.3);
  if (RT.mode === "change") return t.chg == null ? "#8892a6" : rtDiv(t.chg, 0.12);
  const a = RT.all.areas.map((x) => x.rent), lo = Math.min(...a), hi = Math.max(...a), f = hi > lo ? Math.max(0, Math.min(1, (t.rent - lo) / (hi - lo))) : 0.5;
  return rtRamp(f);
}
function rtLabel(t) {
  if (RT.mode === "gap") return t.gap != null ? rtPct(t.gap) : rtK(t.rent);
  if (RT.mode === "change") return t.chg != null ? rtPct(t.chg) : rtK(t.rent);
  return rtK(t.rent);
}
function rtDraw() {
  if (!RT.on || !RT.pts.length) return;
  const zoom = Math.min(1.7, Math.max(0.75, S.view.k / 40)), top = new Set(RT.rank.slice(0, 5).map((t) => t.p.name + t.kind).concat(RT.rank.slice(-3).map((t) => t.p.name + t.kind)));
  const order = RT.pts.slice().sort((a, b) => (a.kind === "a") - (b.kind === "a"));   // societies underneath, areas on top
  for (const t of order) {
    warp(t.p.x, t.p.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue;
    const isA = t.kind === "a", sel = RT.sel === t.p.name + t.kind, noData = RT.mode === "change" && t.chg == null;
    const r = (isA ? 6.5 + Math.min(5, Math.sqrt(t.p.pins || 9) * 0.35) : 3.6) * zoom * (sel ? 1.35 : 1);
    ctx.globalAlpha = noData ? 0.4 : t.der ? 0.62 : isA ? 0.92 : 0.8; ctx.fillStyle = rtColour(t); ctx.strokeStyle = sel ? COL.text : COL.bg; ctx.lineWidth = sel ? 2.4 : isA ? 1.6 : 1;
    if (t.der) { ctx.setLineDash([3, 2]); ctx.strokeStyle = sel ? COL.text : COL.mute || COL.text; ctx.lineWidth = sel ? 2.4 : 1.4; }   // dashed ring = estimated from the area's other sizes, not reported
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (isA && !noData && (sel || top.has(t.p.name + t.kind) || S.view.k > 90)) {
      ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text;
      const lab = t.p.name.split(" (")[0] + "  " + rtLabel(t); ctx.strokeText(lab, sx, sy - r - 8 * zoom); ctx.fillText(lab, sx, sy - r - 8 * zoom);
    }
    DP.hits.push([sx, sy, Math.max(r, 7), "rent", 0, t.p.name, t.kind === "a" ? "Area rent" : "Society rent", t]);
  }
}
// dim the base map behind the rent dots so they read clearly
const rtOrigCells = drawCells;
drawCells = function () { rtOrigCells(); if (RT.on && RT.tab) { ctx.save(); ctx.globalAlpha = 0.86; ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, S.W, S.H); ctx.restore(); } };
const rtOrigLabels = drawLabels;
drawLabels = function () { rtOrigLabels(); if (RT.on) { rtCompute(); rtDraw(); } };
const rtOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] !== "rent") return rtOrigDescribe(h);
  const t = h[7], bh = t.kind === "a" ? RT.bhk : 2, v = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const est = t.der ? `<br><i>Estimated from this area's other sizes and its location, not reported</i>` : "", line2 = RT.mode === "change" && t.chg != null ? `${rtPct(t.chg)} a year since ${t.by}` : RT.mode === "gap" && t.gap != null ? `${rtPct(t.gap)} vs score-based expectation` : t.kind === "s" ? t.p.area : t.p.pins ? `${t.p.pins} reports` : "";
  return `<b>${t.p.name}</b><br><small>${bh} BHK · ${RT.year}: <b>${v(t.rent)}</b>/month${line2 ? "<br>" + line2 : ""}${est}<br>Click for the trend</small>`;
};
cv.addEventListener("click", (e) => {
  if (!RT.on) return; const r = cv.getBoundingClientRect(), h = DP.hitAt && DP.hitAt(e.clientX - r.left, e.clientY - r.top);
  if (h && h[3] === "rent") { RT.sel = h[7].p.name + h[7].kind; rtRender(); requestDraw(); }
});

/* ---------- panel (the Rents tab) ---------- */
const rtV = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
function rtMedian(a) { const v = a.slice().sort((x, y) => x - y), n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : 0; }
function rtStop() { if (RT.timer) { clearInterval(RT.timer); RT.timer = null; } }
function rtLegendDraw() {
  const el = $("rtLegend"); if (!el || !RT.all) return; const A = RT.all.areas;
  const lo = A.length ? Math.min(...A.map((t) => t.rent)) : 0, hi = A.length ? Math.max(...A.map((t) => t.rent)) : 0;
  const ramp = RT.mode === "actual" ? "linear-gradient(90deg,#fee391,#fe9929,#cc4c02,#7f0000)" : "linear-gradient(90deg,#4aa88c,#8892a6,#f0465a)";
  const ends = RT.mode === "actual" ? [rtK(lo), rtK(hi)] : RT.mode === "change" ? ["fell / flat", "rose +80%"] : ["cheaper than expected", "pricier"];
  el.innerHTML = `<div class="hd">${RT.mode === "actual" ? `${RT.bhk} BHK rent per month, ${RT.year}` : RT.mode === "change" ? `Rent change, ${RT.year} vs earliest year` : `Rent vs score-based expectation, ${RT.year}`}</div><div class="rtbar" style="background:${ramp}"></div><div class="ends"><span>${ends[0]}</span><span>${ends[1]}</span></div>`;
}
function rtRender() {
  if (!RT.on || !RT.data || !$("rentSec") || $("rentSec").hidden) return;
  rtCompute(); const ys = RT.data.years, A = RT.all.areas, bh = RT.bhk;
  $("rtMode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === RT.mode); b.disabled = b.dataset.m === "change" && ys.length < 2; });
  const rtN = {}; for (const a of RT.data.areas) for (const y in a.s) if (rtVal(a, y, bh)) rtN[y] = (rtN[y] || 0) + 1; const rtBest = Math.max(1, ...Object.values(rtN)); const rtThin = (y) => (rtN[y] || 0) < Math.max(12, rtBest * 0.2);
  $("rtYears").innerHTML = ys.map((y) => `<button data-y="${y}" class="${y === RT.year ? "on" : ""}${rtThin(y) ? " thin" : ""}" title="${rtN[y] || 0} areas with ${bh} BHK rent${RT.der ? " (reported or estimated)" : ""}${rtThin(y) ? " (sparse year: the map will be mostly empty)" : ""}">${y}${rtThin(y) ? "*" : ""}</button>`).join("") + (ys.length > 1 ? `<button id="rtPlay" title="Play through the years">${RT.timer ? "❚❚" : "▶"}</button>` : "");
  $("rtYears").querySelectorAll("button[data-y]").forEach((b) => b.onclick = () => { rtStop(); RT.year = +b.dataset.y; rtRender(); requestDraw(); });
  if ($("rtPlay")) $("rtPlay").onclick = () => {
    if (RT.timer) { rtStop(); return rtRender(); }
    let i = ys.indexOf(RT.year); if (i >= ys.length - 1) i = -1;
    RT.timer = setInterval(() => { i++; if (i >= ys.length) { rtStop(); return rtRender(); } RT.year = ys[i]; rtRender(); requestDraw(); }, 1300); rtRender();
  };
  $("rtBhk").innerHTML = [1, 2, 3].map((b) => `<button data-b="${b}" class="${b === bh ? "on" : ""}">${b} BHK</button>`).join("");
  $("rtBhk").querySelectorAll("button").forEach((b) => b.onclick = () => { RT.bhk = +b.dataset.b; rtRender(); requestDraw(); });
  const xs = $("rtX"); xs.closest("div").hidden = RT.mode !== "gap";
  if (RT.mode === "gap") { const o = Object.entries(RT_X).filter(([k]) => k !== "model" || (RT.data.model && RT.data.model.years.includes(String(RT.year)))); if (!o.some(([k]) => k === RT.xvar)) RT.xvar = o[0][0]; xs.innerHTML = o.map(([k, v]) => `<option value="${k}" ${k === RT.xvar ? "selected" : ""}>${v}</option>`).join(""); }
  const dc = $("rtDer"); if (dc) dc.checked = RT.der;
  const val = (t) => (RT.mode === "change" ? t.chg : RT.mode === "gap" ? t.gap : t.rent);
  const withBase = A.filter((t) => t.chg != null);
  const sum = RT.mode === "change" ? (withBase.length ? `<b>${rtPct(rtMedian(withBase.map((t) => t.chg)))}</b> median change across ${withBase.length} areas, ${rtMinYear(withBase)}–${RT.year}` : "No area has an earlier year to compare with in this city.")
    : RT.mode === "gap" ? (RT.usedModel ? `Fitted model for this city (one model for 1, 2 and 3 BHK together) explains <b>${Math.round(RT.fit.areas.r2 * 100)}%</b> of ${bh} BHK rent differences on areas it was not trained on (equal-weight score: ${Math.round(RT.data.model.equal_weight_r2 * 100)}% in sample). Places priced above it are where the market pays a premium the pillars do not explain.` : RT.fit.areas ? `Score explains <b>${Math.round(RT.fit.areas.r2 * 100)}%</b> of rent differences across ${RT.fit.areas.n} areas${RT.fit.areas.r2 < 0.3 ? ". Low, so read the gaps as differences from a weak trend, not as bargains." : "."}` : "Too few areas for a fit.")
    : A.length ? `${rtThin(RT.year) ? `<b style="color:#b45309">Sparse year:</b> only ${A.length} areas have a ${bh} BHK rent for ${RT.year}, so most of the map is empty. Pick a year without * for full coverage. ` : ""}<b>${rtV(rtMedian(A.map((t) => t.rent)))}</b> median ${bh} BHK rent per month, ${A.length} areas${A.some((t) => t.der) ? ` (${A.filter((t) => t.der).length} estimated from other sizes, dashed ring)` : ""}${RT.all.socs.length && RT.showSoc ? ` and ${RT.all.socs.length} societies` : ""}, ${RT.year}` : `No ${bh} BHK rents for ${RT.year}.`;
  $("rtSum").innerHTML = sum; rtWarn(A, bh);
  let rows = A.filter((t) => val(t) != null && isFinite(val(t))).sort((a, b) => val(b) - val(a)); RT.rank = rows.slice();
  if (RT.flip) rows = rows.slice().reverse(); RT.rankShown = rows;
  $("rtListTitle").textContent = RT.mode === "actual" ? (RT.flip ? "Cheapest areas" : "Most expensive areas") : RT.mode === "change" ? (RT.flip ? "Rose least" : "Rose most") : (RT.flip ? "Cheaper than expected" : "Pricier than expected");
  const mx = rows.length ? Math.max(...rows.map((t) => Math.abs(val(t)))) || 1 : 1;
  $("rtList").innerHTML = rows.slice(0, lmLimit("rtList", 8)).map((t) => `<li data-k="${t.p.name + t.kind}" class="${RT.sel === t.p.name + t.kind ? "sel" : ""}"><b>${t.p.name}</b><span>${RT.mode === "actual" ? rtV(t.rent) : rtPct(val(t))}</span><small>${RT.mode === "actual" ? (t.p.pins ? t.p.pins + " reports" : "") : RT.mode === "change" ? `${rtV(t.base)} in ${t.by} → ${rtV(t.rent)}` : `${rtV(t.rent)} vs ${rtV(t.exp)} expected`}</small><i style="width:${Math.round((Math.abs(val(t)) / mx) * 100)}%"></i></li>`).join("");
  lmBar("rtList", rows.length, 8, () => { rtRender(); }, "areas");
  $("rtList").querySelectorAll("li").forEach((li) => li.onclick = () => { RT.sel = RT.sel === li.dataset.k ? null : li.dataset.k; rtRender(); requestDraw(); });
  rtDetail(); rtLegendDraw(); rtAbout();
}
/* Plain-language warnings for the chosen city, year and size: thin data, no fitted expectation, weak prediction, years with no data at all. */
function rtWarn(A, bh) {
  const el = $("rtWarn"); if (!el) return; const M = RT.data.model, Y = String(RT.year), w = [];
  const z = M && M.sizes && M.sizes.cv_r2_unweighted_out_of_area, r2 = z && z[bh + "bhk"], n = A.length, est = A.filter((t) => t.der).length;
  const best = Math.max(1, ...RT.data.years.map((y) => RT.data.areas.filter((a) => rtVal(a, String(y), bh)).length));
  if (n < Math.max(12, best * 0.2)) w.push(`<b>Very little data for ${Y}:</b> only ${n} area${n === 1 ? "" : "s"} with a ${bh} BHK rent. The map is mostly empty and any pattern or ranking here is weak. A year without * has fuller coverage.`);
  if (M && !M.years.includes(Y)) w.push(`<b>No price-model expectation for ${Y}</b> (too few observations to fit that year), so "vs score" falls back to a single-score trend and sizes nobody reported cannot be estimated.`);
  if (n >= 12 && est > n / 2) w.push(`<b>Most dots are estimates:</b> ${est} of ${n} areas have no reported ${bh} BHK rent in ${Y}; they are inferred from other sizes in the same area, so treat them as indicative.`);
  if (r2 != null && r2 < 0.2) w.push(`<b>Weak prediction for ${bh} BHK here:</b> the model explains only ${Math.round(Math.max(r2, 0) * 100)}% of ${bh} BHK rent differences between areas it has not seen in this city. Read "vs score" gaps as noise, not bargains.`);
  const ys = RT.data.years.map(Number), miss = []; for (let y = 2016; y <= Math.max(...ys); y++) if (!ys.includes(y)) miss.push(y);
  const lo = ys.filter((y) => RT.data.areas.filter((a) => rtVal(a, String(y), bh)).length >= Math.max(12, best * 0.2));
  if (miss.length) w.push(`<span class="mute">No rent data at all for ${miss.join(", ")}. There is no public rent series for those years; the only route is archived listing pages (Internet Archive), still being collected. Years before ${lo.length ? Math.min(...lo) : ys[0]} in this city are too thin to read.</span>`);
  el.hidden = !w.length; el.innerHTML = w.map((x) => `<div>${x}</div>`).join("");
}
function rtMinYear(ts) { return Math.min(...ts.map((t) => +t.by)); }
function rtSizes(t) {   // what is reported and what is estimated for this place in the selected year
  if (t.kind !== "a") return ""; const e = t.p.s[String(RT.year)]; if (!e) return "";
  const c = [1, 2, 3].map((b) => e["r" + b] ? `${b} BHK <b>${rtV(e["r" + b])}</b>` : e["d" + b] ? `${b} BHK <i>${rtV(e["d" + b])} est.</i>` : `${b} BHK <span class="mute">n/a</span>`);
  return `<div class="mute" style="font-size:12px;margin:2px 0 4px">${RT.year}: ${c.join(" · ")}${e.x2 ? ` · location alone predicts ${rtV(e.x2)} for 2 BHK` : ""}</div>`;
}
function rtDetail() {
  const el = $("rtDetail"), all = RT.all.areas.concat(RT.all.socs), t = all.find((x) => x.p.name + x.kind === RT.sel); el.hidden = !t; if (!t) return;
  const bh = t.kind === "a" ? RT.bhk : 2, pts = RT.data.years.map((y) => [y, rtVal(t.p, String(y), bh), !rtObs(t.p, String(y), bh)]).filter((q) => q[1] > 0);
  let svg = "";
  if (pts.length > 1) {
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0], lo = Math.min(...pts.map((q) => q[1])) * 0.9, hi = Math.max(...pts.map((q) => q[1])) * 1.05, X = (y) => 24 + ((y - x0) / (x1 - x0)) * 252, Y = (v) => 66 - ((v - lo) / (hi - lo)) * 52;
    svg = `<svg viewBox="0 0 300 84"><polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${pts.map((q) => X(q[0]) + "," + Y(q[1])).join(" ")}"/>${pts.map((q) => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="3.5" fill="${q[2] ? "none" : "var(--accent)"}" stroke="var(--accent)" stroke-width="1.5"/><text x="${X(q[0])}" y="80" text-anchor="middle" font-size="9" fill="var(--mute)">${q[0]}</text><text x="${X(q[0])}" y="${Y(q[1]) - 7}" text-anchor="middle" font-size="9" fill="var(--text)">${rtK(q[1])}</text>`).join("")}</svg>`;
  }
  const src = (y) => { const e = t.p.s[y], d = e && RT.data.sources[e.src]; return d ? d.title : ""; };
  el.innerHTML = `<h4>${t.p.name}</h4><div class="mute">${t.kind === "s" ? "Society in " + t.p.area : "Area"} · ${bh} BHK</div>${rtSizes(t)}${svg}<table>${pts.map((q) => `<tr><td>${q[0]}</td><td class="mute">${src(String(q[0])).slice(0, 38)}${t.p.s[q[0]] && t.p.s[q[0]].implied ? " (implied)" : ""}${q[2] ? " (estimated)" : ""}</td><td><b>${rtV(q[1])}</b></td></tr>`).join("")}</table>` + (pts.length < 2 ? `<p class="mute">Only one year of data for this place.</p>` : "");
}
function rtAbout() {
  const d = RT.data, used = Object.values(d.sources);
  const z = d.model && d.model.sizes, zc = z && z.cv_r2_unweighted_out_of_area, lo = z && z.leave_one_size_out, pc = (v) => (v == null ? "n/a" : Math.round(v * 100) + "%");
  const sz = z ? `<p><b>One model for all sizes.</b> Every 1, 2 and 3 BHK rent in this city trains the same model, on a common scale (a 1 BHK costs about ${Math.round(Math.exp(z.offsets.global["1"]) * 100)}% and a 3 BHK about ${Math.round(Math.exp(z.offsets.global["3"]) * 100)}% of a 2 BHK in the same place), each size weighted by how reliable it is. Accuracy on areas it never saw, from location alone: 1 BHK ${pc(zc["1bhk"])}, 2 BHK ${pc(zc["2bhk"])}, 3 BHK ${pc(zc["3bhk"])}. A size nobody reported in an area is estimated from the sizes that were reported there plus the location (dashed rings; ${lo ? `tested by hiding one size of ${lo.n_held_out} area-years: R² ${pc(lo.r2_location_only)} from location alone, ${pc(lo.r2_location_plus_other_sizes)} with the area's other sizes, typical error ${lo.median_abs_error_with_other_sizes_pct}%` : "not yet tested"}). Society-level medians are neither shown nor used: they were too few and lowered accuracy on unseen areas.</p>` : "";
  const mm = sz + (d.model ? `<p><b>Fitted price model</b> (${d.model.n_obs} area-years, out-of-sample R² ${Math.round(d.model.cv_r2 * 100)}%). Feature set "${d.model.feature_set}" (${d.model.n_features} features, chosen by cross-validation). Honest (nested) cross-validated R² ${d.model.nested_cv_r2 != null ? Math.round(d.model.nested_cv_r2 * 100) + "%" : "n/a"}. Largest weights whose sign held in at least 90% of bootstrap resamples (others overlap too much to read individually), negative = a penalty: ${Object.entries(d.model.weights).filter(([k]) => !d.model.stable || !d.model.stable.length || d.model.stable.includes(k)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8).map(([k, v]) => `${k} ${v > 0 ? "+" : ""}${v.toFixed(2)}`).join(", ")}.${d.model.growth_test ? ` Growth test: residual vs later growth rho ${d.model.growth_test.spearman_residual_vs_later_growth} (p ${d.model.growth_test.p}), so ${d.model.growth_test.p < 0.05 && d.model.growth_test.spearman_residual_vs_later_growth < 0 ? "no sign that high-priced areas grew faster; more consistent with mean reversion and noisy base-year rents" : "no reliable link between the model's residual and later growth"}.` : ""}</p>` : "");
  $("rtAbout").innerHTML = mm + `<p>Rents are monthly medians in ₹, unverified and not an index. Different years come from different sources, so changes are indicative. Dots are placed from OpenStreetMap names; places that could not be matched are left out.</p><ul>${used.map((s) => `<li>${s.url && s.url.startsWith("http") ? `<a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>` : s.title}</li>`).join("")}</ul>${d.full ? `<p><b>Data notice:</b> this view includes figures from listing-site dumps (c. 2021, unknown provenance, no licence) and broker research (Anarock, private-research-use terms). They are shown as area medians for research and review only, are not endorsed by those sources, and will be removed on request.</p>` : ""}`;
}
$("rtMode").querySelectorAll("button").forEach((b) => b.onclick = () => { RT.mode = b.dataset.m; RT.flip = false; rtRender(); requestDraw(); });
$("rtX").onchange = (e) => { RT.xvar = e.target.value; rtRender(); requestDraw(); };
if ($("rtDer")) $("rtDer").onchange = (e) => { RT.der = e.target.checked; rtRender(); requestDraw(); };
$("rtFlip").onclick = () => { RT.flip = !RT.flip; rtRender(); };

const rtOrigLoad = loadCity;
loadCity = async function (key) {
  rtStop(); RT.data = null; RT.cache = {}; RT.on = false; RT.tab = false; RT.sel = null;
  for (const f of ["rent.full.json", "rent.json"]) { try { RT.data = await getJSON("data/" + key + "/" + f); break; } catch (e) { RT.data = null; } }
  await rtOrigLoad(key);
  if (RT.data) { { const n = {}; for (const a of RT.data.areas) for (const y in a.s) n[y] = (n[y] || 0) + 1; const best = Math.max(...Object.values(n)); RT.year = [...RT.data.years].reverse().find((y) => (n[y] || 0) >= best * 0.35) || RT.data.years[RT.data.years.length - 1]; } RT.xvar = RT.data.model ? "model" : "comp"; const q = new URLSearchParams(location.search).get("rent"); if (q) { RT.tab = true; RT.on = true; RT.mode = ["gap", "change"].includes(q) ? q : "actual"; { const u = new URLSearchParams(location.search), ry = +u.get("ry"), rb = +u.get("rb"); if (RT.data.years.includes(ry)) RT.year = ry; if ([1, 2, 3].includes(rb)) RT.bhk = rb; RT.flip = u.get("rf") === "1"; } if (typeof uiSync === "function") uiSync(); } }
  requestDraw();
};

/* ---------- individual rent listings (Data menu) ---------- */
const RL = { data: null, on: false, bhk: 0, rng: {} };
function rlDraw() {
  if (!RL.on || !RL.data) return;
  const zoom = Math.min(1.6, Math.max(0.8, S.view.k / 40));
  for (const r of RL.data.rows) {
    if (RL.bhk && r[2] !== RL.bhk) continue;
    warp(r[0], r[1]); const sx = toSX(WX), sy = toSY(WY); if (sx < -10 || sx > S.W + 10 || sy < -10 || sy > S.H + 10) continue;
    const g = RL.rng[r[2]] || [0, 1], f = Math.max(0, Math.min(1, (r[3] - g[0]) / (g[1] - g[0] || 1)));
    ctx.globalAlpha = 0.85; ctx.fillStyle = rtRamp(f); ctx.strokeStyle = COL.bg; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(sx, sy, 3.2 * zoom, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    DP.hits.push([sx, sy, 6, "rentl", 0, r[5], "Rent listing", r]);
  }
}
const rlOrigLabels = drawLabels;
drawLabels = function () { rlOrigLabels(); rlDraw(); };
const rlOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] !== "rentl") return rlOrigDescribe(h);
  const r = h[7], src = RL.data.sources[r[6]] || "";
  return `<b>${r[5]}</b><br><small>${r[2]} BHK · <b>₹${r[3].toLocaleString("en-IN")}</b>/month<br>${r[4] ? "Posted: " + r[4] : "Posted: date not recorded in the source"}<br>${src}</small>`;
};
function rlBuild() {
  const box = $("dataList"); if (!box) return; const old = $("rlGroup"); if (old) old.remove(); if (!RL.data) return;
  const g = document.createElement("div"); g.id = "rlGroup";
  g.innerHTML = `<div class="dgrp">Rent listings</div><label class="dtog"><input type="checkbox" id="rlOn" ${RL.on ? "checked" : ""}><i style="background:#e08a3c"></i><span>Individual listings <small>(${RL.data.rows.length.toLocaleString("en-IN")} with coordinates)</small></span></label>
  <div class="rlsub" ${RL.on ? "" : "hidden"}><select id="rlBhk"><option value="0">All sizes</option><option value="1">1 BHK</option><option value="2">2 BHK</option><option value="3">3 BHK</option></select><small>Colour = rent within its size band. Hover or tap a dot for the posting month, size and rent.</small></div>`;
  box.appendChild(g);
  $("rlOn").onchange = (e) => { RL.on = e.target.checked; g.querySelector(".rlsub").hidden = !RL.on; requestDraw(); };
  $("rlBhk").value = String(RL.bhk); $("rlBhk").onchange = (e) => { RL.bhk = +e.target.value; requestDraw(); };
}
const rlOrigMenu = dpBuildMenu;
dpBuildMenu = function () { rlOrigMenu(); rlBuild(); };
const rlOrigLoad = loadCity;
loadCity = async function (key) {
  RL.data = null; RL.on = false;
  try { RL.data = await getJSON("data/" + key + "/rent_listings.json"); } catch (e) { RL.data = null; }
  if (RL.data) for (const b of [1, 2, 3]) { const v = RL.data.rows.filter((r) => r[2] === b).map((r) => r[3]).sort((a, c) => a - c); if (v.length) RL.rng[b] = [v[Math.floor(v.length * 0.05)], v[Math.floor(v.length * 0.95)]]; }
  await rlOrigLoad(key); { const u = new URLSearchParams(location.search); if (RL.data && u.get("rl") === "1") { RL.on = true; RL.bhk = [1, 2, 3].includes(+u.get("rlb")) ? +u.get("rlb") : 0; } } rlBuild();
};
