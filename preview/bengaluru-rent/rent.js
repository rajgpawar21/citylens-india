"use strict";
/* Rents layer (Bengaluru): tenant-reported medians from bengaluru.rent, shown as dots on the map and compared with the
 * rent a CityLens score would predict. Data: web/data/<city>/rent.json (scripts/export_rent.py). Loaded after layers.js.
 * The "expected" rent is a weighted log-linear fit across the dots themselves, so it says "relative to the other
 * places", not "what rent should be". The fit's R² is always shown, because it is often low. */
const RT = { data: null, on: false, mode: "actual", bhk: 2, xvar: "comp", showSoc: true, fit: null, pts: [] };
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
function rtCompute() {
  if (!RT.data || !P.data || !S.cells) { RT.pts = []; return; }
  const key = "r" + RT.bhk, mk = (p, rent, w, kind) => { const i = RT.cache[kind + p.name] ?? (RT.cache[kind + p.name] = rtNearest(p.x, p.y)); return { p, kind, i, x: rtX(i), rent, ly: Math.log(rent), w }; };
  RT.cache = RT.cache || {};
  const areas = RT.data.areas.filter((a) => a[key] > 0).map((a) => mk(a, a[key], a.pins, "a"));
  const socs = RT.bhk === 2 ? RT.data.societies.map((s) => mk(s, s.r2, 1, "s")) : [];
  const fa = areas.length > 2 ? rtFit(areas) : null, fs = socs.length > 2 ? rtFit(socs) : null;
  for (const t of areas) { t.exp = fa ? Math.exp(fa.a + fa.b * t.x) : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
  for (const t of socs) { t.exp = fs ? Math.exp(fs.a + fs.b * t.x) : null; t.gap = t.exp ? t.rent / t.exp - 1 : null; }
  RT.fit = { areas: fa, socs: fs }; RT.pts = areas.concat(RT.showSoc ? socs : []); RT.all = { areas, socs };
}
const rtK = (v) => "₹" + (v >= 1e5 ? (v / 1e5).toFixed(1) + "L" : Math.round(v / 1000) + "k");
function rtColour(t) {
  if (RT.mode === "gap") {
    if (t.gap == null) return "#8892a6"; const g = Math.max(-0.3, Math.min(0.3, t.gap)) / 0.3;   // -1 cheaper … +1 pricier
    return g < 0 ? `rgb(${Math.round(120 - 80 * -g)},${Math.round(190 - 20 * -g)},${Math.round(150 - 10 * -g)})` : `rgb(${Math.round(150 + 90 * g)},${Math.round(150 - 80 * g)},${Math.round(130 - 60 * g)})`;
  }
  const a = RT.data.areas.map((x) => x["r" + RT.bhk]).filter(Boolean), lo = Math.min(...a), hi = Math.max(...a), f = Math.max(0, Math.min(1, (t.rent - lo) / (hi - lo)));
  return `rgb(${Math.round(250 - 70 * f)},${Math.round(215 - 130 * f)},${Math.round(120 - 60 * f)})`;
}
function rtDraw() {
  if (!RT.on || !RT.pts.length) return;
  const zoom = Math.min(1.8, Math.max(0.8, S.view.k / 40));
  for (const t of RT.pts) {
    warp(t.p.x, t.p.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue;
    const isA = t.kind === "a", r = (isA ? 8 + Math.sqrt(t.p.pins) * 0.6 : 4) * zoom;
    ctx.globalAlpha = isA ? 0.85 : 0.95; ctx.fillStyle = rtColour(t); ctx.strokeStyle = isA ? COL.text : COL.bg; ctx.lineWidth = isA ? 1.6 : 1;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    if (isA) {
      ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text;
      const lab = RT.mode === "gap" && t.gap != null ? (t.gap > 0 ? "+" : "") + Math.round(t.gap * 100) + "%" : rtK(t.rent);
      ctx.strokeText(lab, sx, sy + r + 9 * zoom); ctx.fillText(lab, sx, sy + r + 9 * zoom);
    }
    DP.hits.push([sx, sy, Math.max(r, 6), "rent", 0, t.p.name, t.kind === "a" ? "Area rent" : "Society rent", t]);
  }
}
const rtOrigLabels = drawLabels;
drawLabels = function () { rtOrigLabels(); if (RT.on) { rtCompute(); rtDraw(); } };
const rtOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] !== "rent") return rtOrigDescribe(h);
  const t = h[7], bh = t.kind === "a" ? RT.bhk : 2;
  const gap = t.gap == null ? "" : `<br>${t.gap > 0 ? "pricier" : "cheaper"} than the fit by ${Math.abs(Math.round(t.gap * 100))}% (expected ₹${Math.round(t.exp / 100) * 100})`;
  const sub = t.kind === "a" ? `${t.p.pins} reports · 1 BHK ₹${t.p.r1.toLocaleString("en-IN")} · 2 BHK ₹${t.p.r2.toLocaleString("en-IN")} · 3 BHK ₹${t.p.r3.toLocaleString("en-IN")}` : `${t.p.area} · matched by OSM name (${t.p.how.replace(/_/g, " ")})`;
  return `<b>${t.p.name}</b><br><small>${bh} BHK median ₹${t.rent.toLocaleString("en-IN")}/mo · ${sub}${gap}</small>`;
};

/* ---------- menu and card ---------- */
function rtBuild() {
  const box = $("dataList"); if (!box || !RT.data) return;
  const old = $("rtGroup"); if (old) old.remove();
  const g = document.createElement("div"); g.id = "rtGroup";
  g.innerHTML = `<div class="dgrp">Rents (bengaluru.rent)</div>
  <label class="dtog"><input type="checkbox" id="rtOn" ${RT.on ? "checked" : ""}><i style="background:#e08a3c"></i><span>Rents · areas and societies <small>(${RT.data.areas.length} areas, ${RT.data.societies.length} societies)</small></span></label>`;
  box.appendChild(g); $("rtOn").onchange = (e) => rtSet(e.target.checked);
}
function rtSet(v) { RT.on = v; rtCard(); requestDraw(); if (typeof uiSync === "function") uiSync(); }
function rtCard() {
  let el = $("rtCard");
  if (!RT.on || !RT.data) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement("div"); el.id = "rtCard"; el.className = "rtcard"; $("legendDock").insertBefore(el, $("scale")); }
  el.hidden = false; rtCompute();
  const f = RT.fit.areas, fs = RT.fit.socs, all = RT.all.areas.filter((t) => t.gap != null).sort((a, b) => a.gap - b.gap);
  const li = (t) => `<li>${t.p.name} <b>${t.gap > 0 ? "+" : ""}${Math.round(t.gap * 100)}%</b></li>`;
  const weak = f && f.r2 < 0.3;
  el.innerHTML = `<div class="rtrow"><label>Show <select id="rtMode"><option value="actual" ${RT.mode === "actual" ? "selected" : ""}>Actual rent</option><option value="gap" ${RT.mode === "gap" ? "selected" : ""}>Rent vs expected</option></select></label>
    <label>Flat <select id="rtBhk">${[1, 2, 3].map((b) => `<option ${b === RT.bhk ? "selected" : ""} value="${b}">${b} BHK</option>`).join("")}</select></label></div>
  <div class="rtrow"><label>Expected from <select id="rtX">${Object.entries(RT_X).map(([k, v]) => `<option value="${k}" ${k === RT.xvar ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <label class="rtchk"><input type="checkbox" id="rtSoc" ${RT.showSoc ? "checked" : ""} ${RT.bhk !== 2 ? "disabled" : ""}> societies (2 BHK)</label></div>
  ${RT.mode === "gap" ? `<div class="rtramp"><span>cheaper</span><i></i><span>pricier</span></div>` : `<div class="rtramp rtseq"><span>lower rent</span><i></i><span>higher rent</span></div>`}
  <div class="rtfit ${weak ? "weak" : ""}">Fit across ${f ? f.n : 0} areas: R² = ${f ? f.r2.toFixed(2) : "–"}${fs ? ` · across ${fs.n} societies: R² = ${fs.r2.toFixed(2)}` : ""}. ${weak ? "The score explains little of the rent differences here, so gaps are not bargains or overpricing, only differences from a weak trend." : ""}</div>
  ${all.length > 3 ? `<div class="rtlists"><div><b>Cheaper than expected</b><ul>${all.slice(0, 3).map(li).join("")}</ul></div><div><b>Pricier than expected</b><ul>${all.slice(-3).reverse().map(li).join("")}</ul></div></div>` : ""}
  <div class="rtsrc">Tenant-reported medians, unverified · <a href="${RT.data.source}" target="_blank" rel="noopener">bengaluru.rent</a> · ${RT.data.asof.split(";")[0]}</div>`;
  $("rtMode").onchange = (e) => { RT.mode = e.target.value; rtCard(); requestDraw(); };
  $("rtBhk").onchange = (e) => { RT.bhk = +e.target.value; rtCard(); requestDraw(); };
  $("rtX").onchange = (e) => { RT.xvar = e.target.value; rtCard(); requestDraw(); };
  $("rtSoc").onchange = (e) => { RT.showSoc = e.target.checked; rtCard(); requestDraw(); };
}
const rtOrigLoad = loadCity;
loadCity = async function (key) {
  RT.data = null; RT.cache = {}; RT.on = false;
  try { RT.data = await getJSON("data/" + key + "/rent.json"); } catch (e) { RT.data = null; }
  await rtOrigLoad(key);
  if (RT.data && new URLSearchParams(location.search).get("rent")) { RT.on = true; RT.mode = new URLSearchParams(location.search).get("rent") === "gap" ? "gap" : "actual"; }
  rtBuild(); rtCard(); requestDraw();
};
const rtOrigMenu = dpBuildMenu;
dpBuildMenu = function () { rtOrigMenu(); rtBuild(); };
