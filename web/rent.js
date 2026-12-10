"use strict";
/* Rents layer: rents by area and society, by year, for every city that has data (web/data/<city>/rent.json, built by
 * scripts/export_rent.py from the master table; a git-ignored rent.full.json with restricted-licence years is preferred when present locally).
 * Modes: actual rent, rent vs the rent a CityLens score would predict, and change since the earliest year a place has data.
 * The "expected" rent is a weighted log-linear fit across the dots of that year, so it means "relative to the other places",
 * and its R² is always shown. Different years can come from different sources, so change is indicative only (shown on the card). Loaded after layers.js. */
const RT = { data: null, on: false, mode: "actual", bhk: 2, xvar: "comp", showSoc: true, fit: null, pts: [], year: null, timer: null };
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
function rtColour(t) {
  if (RT.mode === "gap") return t.gap == null ? "#8892a6" : rtDiv(t.gap, 0.3);
  if (RT.mode === "change") return t.chg == null ? "#8892a6" : rtDiv(t.chg, 0.8);
  const a = RT.all.areas.map((x) => x.rent), lo = Math.min(...a), hi = Math.max(...a), f = hi > lo ? Math.max(0, Math.min(1, (t.rent - lo) / (hi - lo))) : 0.5;
  return `rgb(${Math.round(250 - 70 * f)},${Math.round(215 - 130 * f)},${Math.round(120 - 60 * f)})`;
}
function rtLabel(t) {
  if (RT.mode === "gap") return t.gap != null ? rtPct(t.gap) : rtK(t.rent);
  if (RT.mode === "change") return t.chg != null ? rtPct(t.chg) : rtK(t.rent);
  return rtK(t.rent);
}
function rtDraw() {
  if (!RT.on || !RT.pts.length) return;
  const zoom = Math.min(1.8, Math.max(0.8, S.view.k / 40));
  for (const t of RT.pts) {
    warp(t.p.x, t.p.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue;
    const isA = t.kind === "a", r = (isA ? 8 + Math.sqrt(t.p.pins || 12) * 0.6 : 4) * zoom, noData = RT.mode === "change" && t.chg == null;
    ctx.globalAlpha = noData ? 0.45 : isA ? 0.85 : 0.95; ctx.fillStyle = rtColour(t); ctx.strokeStyle = isA ? COL.text : COL.bg; ctx.lineWidth = isA ? 1.6 : 1;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    if (isA && !noData) {
      ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text;
      const lab = rtLabel(t); ctx.strokeText(lab, sx, sy + r + 9 * zoom); ctx.fillText(lab, sx, sy + r + 9 * zoom);
    }
    DP.hits.push([sx, sy, Math.max(r, 6), "rent", 0, t.p.name, t.kind === "a" ? "Area rent" : "Society rent", t]);
  }
}
const rtOrigLabels = drawLabels;
drawLabels = function () { rtOrigLabels(); if (RT.on) { rtCompute(); rtDraw(); } };
const rtOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] !== "rent") return rtOrigDescribe(h);
  const t = h[7], bh = t.kind === "a" ? RT.bhk : 2, src = (y) => { const e = t.p.s[y], d = e && RT.data.sources[e.src]; return d ? d.title : ""; };
  const gap = t.gap == null ? "" : `<br>${t.gap > 0 ? "pricier" : "cheaper"} than the fit by ${Math.abs(Math.round(t.gap * 100))}% (expected ₹${Math.round(t.exp / 100) * 100})`;
  const hist = Object.keys(t.p.s).map((y) => `${y}: ₹${(t.p.s[y]["r" + bh] || t.p.s[y].r2 || 0).toLocaleString("en-IN")}${t.p.s[y].implied ? "*" : ""}`).join(" · ");
  const chg = t.chg == null ? "" : `<br>${rtPct(t.chg)} since ${t.by} (₹${t.base.toLocaleString("en-IN")})`;
  const pins = t.kind === "a" && t.p.pins ? ` · ${t.p.pins} reports` : t.kind === "s" ? ` · ${t.p.area}` : "";
  return `<b>${t.p.name}</b><br><small>${bh} BHK ${RT.year}: ₹${t.rent.toLocaleString("en-IN")}/mo${pins}${chg}${gap}<br>All years (2 BHK unless noted): ${hist}<br>Source ${RT.year}: ${src(String(RT.year))}</small>`;
};

/* ---------- menu and card ---------- */
function rtBuild() {
  const box = $("dataList"); if (!box || !RT.data) return;
  const old = $("rtGroup"); if (old) old.remove();
  const g = document.createElement("div"); g.id = "rtGroup"; const ys = RT.data.years;
  g.innerHTML = `<div class="dgrp">Rents by year</div>
  <label class="dtog"><input type="checkbox" id="rtOn" ${RT.on ? "checked" : ""}><i style="background:#e08a3c"></i><span>Rents · areas and societies <small>(${RT.data.areas.length} areas, ${RT.data.societies.length} societies · ${ys[0]}${ys.length > 1 ? "–" + ys[ys.length - 1] : ""})</small></span></label>`;
  box.appendChild(g); $("rtOn").onchange = (e) => rtSet(e.target.checked);
}
function rtSet(v) { RT.on = v; if (!v) rtStop(); rtCard(); requestDraw(); if (typeof uiSync === "function") uiSync(); }
function rtStop() { if (RT.timer) { clearInterval(RT.timer); RT.timer = null; } const b = $("rtPlay"); if (b) b.textContent = "▶"; }
function rtMedian(a) { const v = a.slice().sort((x, y) => x - y), n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : 0; }
function rtCard() {
  let el = $("rtCard");
  if (!RT.on || !RT.data) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement("div"); el.id = "rtCard"; el.className = "rtcard"; $("legendDock").insertBefore(el, $("scale")); }
  el.hidden = false; rtCompute();
  const ys = RT.data.years, many = ys.length > 1, f = RT.fit.areas, fs = RT.fit.socs;
  const ranked = RT.all.areas.filter((t) => (RT.mode === "change" ? t.chg : t.gap) != null).sort((a, b) => (RT.mode === "change" ? a.chg - b.chg : a.gap - b.gap));
  const val = (t) => (RT.mode === "change" ? t.chg : t.gap), li = (t) => `<li>${t.p.name} <b>${rtPct(val(t))}</b></li>`;
  const weak = RT.mode === "gap" && f && f.r2 < 0.3, bh = RT.bhk;
  const withBase = RT.all.areas.filter((t) => t.chg != null), mixed = withBase.some((t) => (t.p.s[RT.year] || {}).src !== (t.p.s[t.by] || {}).src);
  const srcs = [...new Set(RT.all.areas.concat(RT.all.socs).map((t) => (t.p.s[RT.year] || {}).src).filter(Boolean))].map((id) => RT.data.sources[id]).filter(Boolean);
  el.innerHTML = `${many ? `<div class="rtrow rtyear"><button id="rtPlay" title="Play through the years">▶</button><input type="range" id="rtYr" min="0" max="${ys.length - 1}" value="${ys.indexOf(RT.year)}"><b id="rtYl">${RT.year}</b></div><div class="rtticks">${ys.map((y) => `<span>${y}</span>`).join("")}</div>` : `<div class="rtrow"><b>${RT.year}</b><small> · only year with data for this city</small></div>`}
  <div class="rtrow"><label>Show <select id="rtMode"><option value="actual" ${RT.mode === "actual" ? "selected" : ""}>Actual rent</option>${many ? `<option value="change" ${RT.mode === "change" ? "selected" : ""}>Change since earliest year</option>` : ""}<option value="gap" ${RT.mode === "gap" ? "selected" : ""}>Rent vs expected</option></select></label>
    <label>Flat <select id="rtBhk">${[1, 2, 3].map((b) => `<option ${b === bh ? "selected" : ""} value="${b}">${b} BHK</option>`).join("")}</select></label></div>
  <div class="rtrow">${RT.mode === "gap" ? `<label>Expected from <select id="rtX">${Object.entries(RT_X).map(([k, v]) => `<option value="${k}" ${k === RT.xvar ? "selected" : ""}>${v}</option>`).join("")}</select></label>` : ""}
    <label class="rtchk"><input type="checkbox" id="rtSoc" ${RT.showSoc ? "checked" : ""} ${bh !== 2 || !RT.data.societies.length ? "disabled" : ""}> societies (2 BHK)</label></div>
  ${RT.mode === "actual" ? `<div class="rtramp rtseq"><span>lower rent</span><i></i><span>higher rent</span></div>` : `<div class="rtramp"><span>${RT.mode === "change" ? "fell / rose least" : "cheaper"}</span><i></i><span>${RT.mode === "change" ? "rose most" : "pricier"}</span></div>`}
  <div class="rtfit">${RT.all.areas.length} areas${RT.all.socs.length ? ` · ${RT.all.socs.length} societies` : ""} with ${bh} BHK data in ${RT.year}${RT.all.areas.length ? ` · median ₹${Math.round(rtMedian(RT.all.areas.map((t) => t.rent)) / 100) * 100}/mo` : ""}.
    ${RT.mode === "change" ? (withBase.length ? `Median change across ${withBase.length} places that also have an earlier year: <b>${rtPct(rtMedian(withBase.map((t) => t.chg)))}</b>.` : "No place has an earlier year to compare with.") : ""}
    ${RT.mode === "gap" ? `Fit across ${f ? f.n : 0} areas: R² = ${f ? f.r2.toFixed(2) : "–"}${fs ? ` · societies R² = ${fs.r2.toFixed(2)}` : ""}.${weak ? " The score explains little of the rent differences, so gaps are differences from a weak trend, not bargains." : ""}` : ""}</div>
  ${RT.mode !== "actual" && ranked.length > 5 ? `<div class="rtlists"><div><b>${RT.mode === "change" ? "Rose least" : "Cheaper than expected"}</b><ul>${ranked.slice(0, 3).map(li).join("")}</ul></div><div><b>${RT.mode === "change" ? "Rose most" : "Pricier than expected"}</b><ul>${ranked.slice(-3).reverse().map(li).join("")}</ul></div></div>` : ""}
  ${mixed && RT.mode === "change" ? `<div class="rtfit weak">Years come from different sources (listing dumps, broker research, tenant-reported medians), so these changes are indicative, not a like-for-like index.</div>` : ""}
  <div class="rtsrc">Unverified rents, not an index · ${srcs.map((d) => d.url && d.url.startsWith("http") ? `<a href="${d.url}" target="_blank" rel="noopener">${d.title}</a>` : d.title).join(" · ") || "see docs"}${RT.data.full ? " · <b>local build with restricted-licence data: do not publish</b>" : ""}</div>`;
  $("rtMode").onchange = (e) => { RT.mode = e.target.value; rtCard(); requestDraw(); };
  $("rtBhk").onchange = (e) => { RT.bhk = +e.target.value; rtCard(); requestDraw(); };
  if ($("rtX")) $("rtX").onchange = (e) => { RT.xvar = e.target.value; rtCard(); requestDraw(); };
  $("rtSoc").onchange = (e) => { RT.showSoc = e.target.checked; rtCard(); requestDraw(); };
  if ($("rtYr")) {
    $("rtYr").oninput = (e) => { rtStop(); RT.year = ys[+e.target.value]; rtCard(); requestDraw(); };
    $("rtPlay").onclick = () => {
      if (RT.timer) return rtStop();
      $("rtPlay").textContent = "❚❚"; let i = ys.indexOf(RT.year); if (i >= ys.length - 1) i = -1;
      RT.timer = setInterval(() => { i++; if (i >= ys.length) return rtStop(); RT.year = ys[i]; rtCard(); requestDraw(); $("rtPlay").textContent = "❚❚"; }, 1200);
    };
  }
}
const rtOrigLoad = loadCity;
loadCity = async function (key) {
  rtStop(); RT.data = null; RT.cache = {}; RT.on = false;
  for (const f of ["rent.full.json", "rent.json"]) { try { RT.data = await getJSON("data/" + key + "/" + f); break; } catch (e) { RT.data = null; } }
  await rtOrigLoad(key);
  if (RT.data) { RT.year = RT.data.years[RT.data.years.length - 1]; const q = new URLSearchParams(location.search).get("rent"); if (q) { RT.on = true; RT.mode = ["gap", "change"].includes(q) ? q : "actual"; } }
  rtBuild(); rtCard(); requestDraw();
};
const rtOrigMenu = dpBuildMenu;
dpBuildMenu = function () { rtOrigMenu(); rtBuild(); };
