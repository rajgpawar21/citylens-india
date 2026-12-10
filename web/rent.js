"use strict";
/* Rents layer: rents by area and society, by year, for every city that has data (web/data/<city>/rent.json, built by
 * scripts/export_rent.py from the master table; a git-ignored rent.full.json with restricted-licence years is preferred when present locally).
 * Modes: actual rent, rent vs the rent a CityLens score would predict, and change since the earliest year a place has data.
 * The "expected" rent is a weighted log-linear fit across the dots of that year, so it means "relative to the other places",
 * and its R² is always shown. Different years can come from different sources, so change is indicative only (shown on the card). Loaded after layers.js. */
const RT = { data: null, on: false, tab: false, sel: null, flip: false, rank: [], hid: false, mode: "actual", bhk: 2, xvar: "comp", showSoc: true, fit: null, pts: [], year: null, timer: null };
const RT_X = { comp: "Overall score", work: "Jobs access", life: "Daily-life access", jobs: "Jobs within reach" };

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
const rtVal = (t, y, bh) => { const e = t.s[y]; return e && e["r" + bh] > 0 ? e["r" + bh] : 0; };
function rtCompute() {
  if (!RT.data || !P.data || !S.cells) { RT.pts = []; return; }
  RT.cache = RT.cache || {};
  const Y = String(RT.year), ys = RT.data.years.map(String).filter((y) => +y < +Y), bh = RT.bhk;
  const mk = (p, kind, w) => {
    const rent = rtVal(p, Y, kind === "a" ? bh : 2); if (!rent) return null;
    const i = RT.cache[kind + p.name] ?? (RT.cache[kind + p.name] = rtNearest(p.x, p.y));
    let base = 0, by = null; for (const y of ys) { const v = rtVal(p, y, kind === "a" ? bh : 2); if (v) { base = v; by = y; break; } }
    return { p, kind, i, x: rtX(i), rent, ly: Math.log(rent), w, base, by, chg: base ? rent / base - 1 : null };
  };
  const areas = RT.data.areas.map((a) => mk(a, "a", Math.max(1, a.pins || 1))).filter(Boolean);
  const socs = bh === 2 ? RT.data.societies.map((a) => mk(a, "s", 1)).filter(Boolean) : [];
  const fa = areas.length > 2 ? rtFit(areas) : null, fs = socs.length > 2 ? rtFit(socs) : null;
  for (const t of areas) { t.exp = fa ? Math.exp(fa.a + fa.b * t.x) : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
  for (const t of socs) { t.exp = fs ? Math.exp(fs.a + fs.b * t.x) : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
  RT.fit = { areas: fa, socs: fs }; RT.pts = areas.concat(RT.showSoc ? socs : []); RT.all = { areas, socs };
}
const rtK = (v) => "₹" + (v >= 1e5 ? (v / 1e5).toFixed(1) + "L" : Math.round(v / 1000) + "k");
const rtPct = (g) => (g > 0 ? "+" : "") + Math.round(g * 100) + "%";
function rtDiv(g, span) {   // -1 … +1 diverging ramp (green low, red high)
  g = Math.max(-1, Math.min(1, g / span));
  return g < 0 ? `rgb(${Math.round(120 - 80 * -g)},${Math.round(190 - 20 * -g)},${Math.round(150 - 10 * -g)})` : `rgb(${Math.round(150 + 90 * g)},${Math.round(150 - 80 * g)},${Math.round(130 - 60 * g)})`;
}
function rtRamp(f) {   // pale yellow -> orange -> deep red
  const st = [[254, 227, 145], [254, 153, 41], [204, 76, 2], [127, 0, 0]], k = Math.min(2, Math.floor(f * 3)), u = f * 3 - k, a = st[k], b = st[k + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * u)},${Math.round(a[1] + (b[1] - a[1]) * u)},${Math.round(a[2] + (b[2] - a[2]) * u)})`;
}
function rtColour(t) {
  if (RT.mode === "gap") return t.gap == null ? "#8892a6" : rtDiv(t.gap, 0.3);
  if (RT.mode === "change") return t.chg == null ? "#8892a6" : rtDiv(t.chg, 0.8);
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
    ctx.globalAlpha = noData ? 0.4 : isA ? 0.92 : 0.8; ctx.fillStyle = rtColour(t); ctx.strokeStyle = sel ? COL.text : COL.bg; ctx.lineWidth = sel ? 2.4 : isA ? 1.6 : 1;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    if (isA && !noData && (sel || top.has(t.p.name + t.kind) || S.view.k > 90)) {
      ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text;
      const lab = t.p.name.split(" (")[0] + "  " + rtLabel(t); ctx.strokeText(lab, sx, sy - r - 8 * zoom); ctx.fillText(lab, sx, sy - r - 8 * zoom);
    }
    DP.hits.push([sx, sy, Math.max(r, 7), "rent", 0, t.p.name, t.kind === "a" ? "Area rent" : "Society rent", t]);
  }
}
// dim the base map behind the rent dots so they read clearly
const rtOrigCells = drawCells;
drawCells = function () { rtOrigCells(); if (RT.on && RT.tab) { ctx.save(); ctx.globalAlpha = 0.62; ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, S.W, S.H); ctx.restore(); } };
const rtOrigLabels = drawLabels;
drawLabels = function () { rtOrigLabels(); if (RT.on) { rtCompute(); rtDraw(); } };
const rtOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] !== "rent") return rtOrigDescribe(h);
  const t = h[7], bh = t.kind === "a" ? RT.bhk : 2, v = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const line2 = RT.mode === "change" && t.chg != null ? `${rtPct(t.chg)} since ${t.by}` : RT.mode === "gap" && t.gap != null ? `${rtPct(t.gap)} vs score-based expectation` : t.kind === "s" ? t.p.area : t.p.pins ? `${t.p.pins} reports` : "";
  return `<b>${t.p.name}</b><br><small>${bh} BHK · ${RT.year}: <b>${v(t.rent)}</b>/month${line2 ? "<br>" + line2 : ""}<br>Click for the trend</small>`;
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
  $("rtYears").innerHTML = ys.map((y) => `<button data-y="${y}" class="${y === RT.year ? "on" : ""}">${y}</button>`).join("") + (ys.length > 1 ? `<button id="rtPlay" title="Play through the years">${RT.timer ? "❚❚" : "▶"}</button>` : "");
  $("rtYears").querySelectorAll("button[data-y]").forEach((b) => b.onclick = () => { rtStop(); RT.year = +b.dataset.y; rtRender(); requestDraw(); });
  if ($("rtPlay")) $("rtPlay").onclick = () => {
    if (RT.timer) { rtStop(); return rtRender(); }
    let i = ys.indexOf(RT.year); if (i >= ys.length - 1) i = -1;
    RT.timer = setInterval(() => { i++; if (i >= ys.length) { rtStop(); return rtRender(); } RT.year = ys[i]; rtRender(); requestDraw(); }, 1300); rtRender();
  };
  $("rtBhk").innerHTML = [1, 2, 3].map((b) => `<button data-b="${b}" class="${b === bh ? "on" : ""}">${b} BHK</button>`).join("");
  $("rtBhk").querySelectorAll("button").forEach((b) => b.onclick = () => { RT.bhk = +b.dataset.b; rtRender(); requestDraw(); });
  const sc = $("rtSoc"); sc.checked = RT.showSoc; sc.disabled = bh !== 2 || !RT.data.societies.length; sc.closest("label").hidden = !RT.data.societies.length;
  const val = (t) => (RT.mode === "change" ? t.chg : RT.mode === "gap" ? t.gap : t.rent);
  const withBase = A.filter((t) => t.chg != null);
  const sum = RT.mode === "change" ? (withBase.length ? `<b>${rtPct(rtMedian(withBase.map((t) => t.chg)))}</b> median change across ${withBase.length} areas, ${rtMinYear(withBase)}–${RT.year}` : "No area has an earlier year to compare with in this city.")
    : RT.mode === "gap" ? (RT.fit.areas ? `Score explains <b>${Math.round(RT.fit.areas.r2 * 100)}%</b> of rent differences across ${RT.fit.areas.n} areas${RT.fit.areas.r2 < 0.3 ? ". Low, so read the gaps as differences from a weak trend, not as bargains." : "."}` : "Too few areas for a fit.")
    : A.length ? `<b>${rtV(rtMedian(A.map((t) => t.rent)))}</b> median ${bh} BHK rent per month, ${A.length} areas${RT.all.socs.length && RT.showSoc ? ` and ${RT.all.socs.length} societies` : ""}, ${RT.year}` : `No ${bh} BHK rents for ${RT.year}.`;
  $("rtSum").innerHTML = sum;
  let rows = A.filter((t) => val(t) != null && isFinite(val(t))).sort((a, b) => val(b) - val(a)); RT.rank = rows.slice();
  if (RT.flip) rows = rows.slice().reverse(); RT.rankShown = rows;
  $("rtListTitle").textContent = RT.mode === "actual" ? (RT.flip ? "Cheapest areas" : "Most expensive areas") : RT.mode === "change" ? (RT.flip ? "Rose least" : "Rose most") : (RT.flip ? "Cheaper than expected" : "Pricier than expected");
  const mx = rows.length ? Math.max(...rows.map((t) => Math.abs(val(t)))) || 1 : 1;
  $("rtList").innerHTML = rows.slice(0, 8).map((t) => `<li data-k="${t.p.name + t.kind}" class="${RT.sel === t.p.name + t.kind ? "sel" : ""}"><b>${t.p.name}</b><span>${RT.mode === "actual" ? rtV(t.rent) : rtPct(val(t))}</span><small>${RT.mode === "actual" ? (t.p.pins ? t.p.pins + " reports" : "") : RT.mode === "change" ? `${rtV(t.base)} in ${t.by} → ${rtV(t.rent)}` : `${rtV(t.rent)} vs ${rtV(t.exp)} expected`}</small><i style="width:${Math.round((Math.abs(val(t)) / mx) * 100)}%"></i></li>`).join("");
  $("rtList").querySelectorAll("li").forEach((li) => li.onclick = () => { RT.sel = RT.sel === li.dataset.k ? null : li.dataset.k; rtRender(); requestDraw(); });
  rtDetail(); rtLegendDraw(); rtAbout();
}
function rtMinYear(ts) { return Math.min(...ts.map((t) => +t.by)); }
function rtDetail() {
  const el = $("rtDetail"), all = RT.all.areas.concat(RT.all.socs), t = all.find((x) => x.p.name + x.kind === RT.sel); el.hidden = !t; if (!t) return;
  const bh = t.kind === "a" ? RT.bhk : 2, pts = RT.data.years.map((y) => [y, rtVal(t.p, String(y), bh)]).filter((q) => q[1] > 0);
  let svg = "";
  if (pts.length > 1) {
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0], lo = Math.min(...pts.map((q) => q[1])) * 0.9, hi = Math.max(...pts.map((q) => q[1])) * 1.05, X = (y) => 24 + ((y - x0) / (x1 - x0)) * 252, Y = (v) => 66 - ((v - lo) / (hi - lo)) * 52;
    svg = `<svg viewBox="0 0 300 84"><polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${pts.map((q) => X(q[0]) + "," + Y(q[1])).join(" ")}"/>${pts.map((q) => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="3.5" fill="var(--accent)"/><text x="${X(q[0])}" y="80" text-anchor="middle" font-size="9" fill="var(--mute)">${q[0]}</text><text x="${X(q[0])}" y="${Y(q[1]) - 7}" text-anchor="middle" font-size="9" fill="var(--text)">${rtK(q[1])}</text>`).join("")}</svg>`;
  }
  const src = (y) => { const e = t.p.s[y], d = e && RT.data.sources[e.src]; return d ? d.title : ""; };
  el.innerHTML = `<h4>${t.p.name}</h4><div class="mute">${t.kind === "s" ? "Society in " + t.p.area : "Area"} · ${bh} BHK</div>${svg}<table>${pts.map((q) => `<tr><td>${q[0]}</td><td class="mute">${src(String(q[0])).slice(0, 38)}${t.p.s[q[0]] && t.p.s[q[0]].implied ? " (implied)" : ""}</td><td><b>${rtV(q[1])}</b></td></tr>`).join("")}</table>` + (pts.length < 2 ? `<p class="mute">Only one year of data for this place.</p>` : "");
}
function rtAbout() {
  const d = RT.data, used = Object.values(d.sources);
  $("rtAbout").innerHTML = `<p>Rents are monthly medians in ₹, unverified and not an index. Different years come from different sources, so changes are indicative. Dots are placed from OpenStreetMap names; places that could not be matched are left out.</p><ul>${used.map((s) => `<li>${s.url && s.url.startsWith("http") ? `<a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>` : s.title}</li>`).join("")}</ul>${d.full ? `<p><b>Data notice:</b> this view includes figures from listing-site dumps (c. 2021, unknown provenance, no licence) and broker research (Anarock, private-research-use terms). They are shown as area medians for research and review only, are not endorsed by those sources, and will be removed on request.</p>` : ""}`;
}
$("rtMode").querySelectorAll("button").forEach((b) => b.onclick = () => { RT.mode = b.dataset.m; RT.flip = false; rtRender(); requestDraw(); });
$("rtSoc").onchange = (e) => { RT.showSoc = e.target.checked; rtRender(); requestDraw(); };
$("rtFlip").onclick = () => { RT.flip = !RT.flip; rtRender(); };

const rtOrigLoad = loadCity;
loadCity = async function (key) {
  rtStop(); RT.data = null; RT.cache = {}; RT.on = false; RT.tab = false; RT.sel = null;
  for (const f of ["rent.full.json", "rent.json"]) { try { RT.data = await getJSON("data/" + key + "/" + f); break; } catch (e) { RT.data = null; } }
  await rtOrigLoad(key);
  if (RT.data) { RT.year = RT.data.years[RT.data.years.length - 1]; const q = new URLSearchParams(location.search).get("rent"); if (q) { RT.tab = true; RT.on = true; RT.mode = ["gap", "change"].includes(q) ? q : "actual"; if (typeof uiSync === "function") uiSync(); } }
  requestDraw();
};
