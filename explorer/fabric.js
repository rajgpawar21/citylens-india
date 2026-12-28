"use strict";
/* Surface mix: a second view inside the Buildings tab. Every 0.01 degree cell (about 1.1 km) is split into buildings, streets, other built ground, water, green, farmland and bare/open ground,
 * and every named locality gets the same split. Inspired by habibicode.org/urbanfabric (an OSM-only page); ours uses Overture buildings and roads plus ESA WorldCover 2021.
 * Data: data/<city>/fabric.json from scripts/build_fabric.py. It reuses the Buildings map; nothing else in that tab changes when the view is "Satellite buildings". */
const FB = { data: null, view: "sat", metric: "mix", sel: null, idx: null, gj: null, loc: "" };
const FB_SEG = [["bui", "Buildings", "#ff7a59"], ["str", "Streets", "#c9ccd6"], ["oth", "Other built", "#9a82db"], ["wat", "Water", "#3b82f6"], ["gre", "Green", "#3fae5a"], ["far", "Farmland", "#d9c75e"], ["ope", "Bare / open", "#a08968"]];
const FB_LONG = { bui: "buildings", str: "streets", oth: "other_built", wat: "water", gre: "green", far: "farmland", ope: "open" };
const fbEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fbPct = (v) => (v == null ? "n/a" : (+v).toFixed(v < 10 ? 1 : 0) + "%");
const fbOrigLoad = loadCity;
loadCity = async function (key) {
  FB.data = null; FB.view = "sat"; FB.sel = null; FB.idx = null; FB.gj = null; FB.loc = "";
  try { FB.data = await getJSON("data/" + key + "/fabric.json"); } catch (e) { FB.data = null; }
  if (FB.data) { FB.idx = new Map(); FB.data.cells.forEach((c, i) => FB.idx.set(c.cx + "," + c.cy, i)); }
  await fbOrigLoad(key);
};
function fbBuild() {
  const D = FB.data, d = D.cell_deg;
  FB.gj = { type: "FeatureCollection", features: D.cells.map((c, i) => {
    const p = { i }; let best = 0; FB_SEG.forEach(([k], j) => { p[k] = c[k] / 10; if (c[k] > c[FB_SEG[best][0]]) best = j; }); p.dom = best;
    const x0 = c.cx * d, y0 = c.cy * d; return { type: "Feature", id: i, properties: p, geometry: { type: "Polygon", coordinates: [[[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]]] } };
  }) };
}
const fbOrigProps = bdProps;
bdProps = function () { if (FB.view === "fab" && FB.data) { if (!FB.gj) fbBuild(); BD.gj = FB.gj; } else fbOrigProps(); };
const fbHi = (k) => { const v = FB.data.cells.map((c) => c[k] / 10).sort((a, b) => a - b); return Math.max(1, v[Math.floor((v.length - 1) * 0.98)]); };
const fbOrigCol = bdColourExpr, fbOrigOp = bdOpacityExpr;
bdColourExpr = function () {
  if (FB.view !== "fab" || !FB.data) return fbOrigCol();
  if (FB.metric === "mix") return ["match", ["get", "dom"]].concat(FB_SEG.flatMap(([, , c], j) => [j, c]), ["#888"]);
  const s = FB_SEG.find((x) => x[0] === FB.metric); return ["interpolate", ["linear"], ["coalesce", ["get", FB.metric], 0], 0, "#141a2e", fbHi(FB_LONG[FB.metric] ? FB.metric : "bui"), s[2]];
};
bdOpacityExpr = function () {
  if (FB.view !== "fab" || !FB.data) return fbOrigOp();
  return FB.metric === "mix" ? 0.78 : ["interpolate", ["linear"], ["coalesce", ["get", FB.metric], 0], 0, 0.3, fbHi(FB.metric), 0.9];
};
const fbOrigRender = bdRender;
bdRender = function () {
  const p = $("buildSec"); if (!p || p.hidden || !BD.data) return;
  if (FB.view === "fab" && FB.data) fbRender(p); else { fbOrigRender(); fbSwitch(p); }
};
function fbSwitchHtml() { return FB.data ? `<h3>View</h3><div id="fbView" class="seg3" style="grid-template-columns:1fr 1fr"><button data-v="sat" class="${FB.view === "sat" ? "on" : ""}" title="Built-up share, height and density from satellite models">Satellite buildings</button><button data-v="fab" class="${FB.view === "fab" ? "on" : ""}" title="What the ground is made of: buildings, streets, green, water, farmland">Surface mix</button></div>` : ""; }
function fbSwitch(p) {
  if (!FB.data) return; p.insertAdjacentHTML("afterbegin", fbSwitchHtml());
  p.querySelectorAll("#fbView button").forEach((b) => b.onclick = () => { if (b.dataset.v === FB.view) return; FB.view = b.dataset.v; BD.sel = null; FB.sel = null; if (FB.view === "fab") BD.mode = "2d"; bdApply(); });
}
const fbStack = (o, h) => `<div class="fbstack" style="height:${h || 8}px">${FB_SEG.map(([k, t, c]) => (o[k] > 0.3 ? `<i style="width:${o[k]}%;background:${c}" title="${t} ${fbPct(o[k])}"></i>` : "")).join("")}</div>`;
function fbCityMean() { const D = FB.data, m = D.city_mean_pct || {}, o = {}; FB_SEG.forEach(([k]) => o[k] = m[FB_LONG[k]] || 0); return o; }
function fbLocs() { return (FB.data.localities || []).filter((l) => l.cells > 0); }
function fbLocRow(l) { const o = {}; FB_SEG.forEach(([k]) => o[k] = l[FB_LONG[k]]); return o; }
function fbRender(p) {
  const D = FB.data, M = FB.metric, city = fbCityMean(), locs = fbLocs(), keyL = M === "mix" ? "buildings" : FB_LONG[M];
  const metrics = [["mix", "Dominant surface"]].concat(FB_SEG.map(([k, t]) => [k, t]));
  const sorted = locs.slice().sort((a, b) => b[keyL] - a[keyL]), top = sorted.slice(0, lmLimit("fbList", 10)), low = LM.open.fbList ? [] : sorted.slice(-5).reverse();
  const legend = M === "mix" ? `<div class="fbleg">${FB_SEG.map(([k, t, c]) => `<span><i style="background:${c}"></i>${t} <b>${fbPct(city[k])}</b></span>`).join("")}</div><p class="note">Each cell is coloured by what covers most of its ground. The number is the city average.</p>`
    : `<div class="lgbar" style="height:10px;border-radius:5px;background:linear-gradient(90deg,#141a2e,${FB_SEG.find((x) => x[0] === M)[2]});margin:8px 0 2px"></div><div class="lgends"><span>0%</span><span>${fbPct(fbHi(M) / 2)}</span><span>${fbPct(fbHi(M))}</span></div><p class="note">Share of each cell that is ${FB_SEG.find((x) => x[0] === M)[1].toLowerCase()}. Scale runs to the 98th percentile of this city's cells; the city average is ${fbPct(city[M])}.</p>`;
  let sel = "";
  if (BD.sel != null && D.cells[BD.sel]) {
    const c = D.cells[BD.sel], o = {}; FB_SEG.forEach(([k]) => o[k] = c[k] / 10);
    sel = `<div class="bd-sel"><div class="lab"><h3>Selected cell</h3><button id="fbClear" class="mini" title="Clear">×</button></div>${fbStack(o, 10)}${FB_SEG.map(([k, t, col]) => `<div class="bd-row"><span><i class="fbdot" style="background:${col}"></i>${t}</span><b>${fbPct(o[k])}</b><small>city ${fbPct(city[k])}</small></div>`).join("")}<p class="note">A 0.01° cell (about 1.1 km) near ${((c.cy + .5) * D.cell_deg).toFixed(3)}°N, ${((c.cx + .5) * D.cell_deg).toFixed(3)}°E.</p></div>`;
  }
  const row = (l) => `<button class="fbloc" data-n="${fbEsc(l.locality)}"><span>${fbEsc(l.locality)}</span>${fbStack(fbLocRow(l), 6)}<b>${fbPct(l[keyL])}</b></button>`;
  const locHtml = locs.length ? `<div class="lab"><h3>Localities by ${M === "mix" ? "buildings" : FB_SEG.find((x) => x[0] === M)[1].toLowerCase()}</h3></div><p class="note">Average over cells within 1.2 km of each locality centre. Tap one to zoom.</p><div class="fblist" id="fbList">${top.map(row).join("")}</div><div class="lab"><h3>Lowest</h3></div><div class="fblist">${low.map(row).join("")}</div>` : `<p class="note">No locality list for this city.</p>`;
  p.innerHTML = `${fbSwitchHtml()}<h3>Show</h3><div id="fbMetric" class="seg3" style="grid-template-columns:1fr 1fr">${metrics.map(([k, t]) => `<button data-v="${k}" class="${k === M ? "on" : ""}">${t}</button>`).join("")}</div>
    ${legend}<h3>City mix</h3>${fbStack(city, 14)}<p class="note">Share of the whole mapped area. "Other built" is paved or built ground that is neither a building nor a street (yards, plots, car parks, industrial yards).</p>
    ${sel}${locHtml}
    <details class="rt-about"><summary>About this data</summary><p class="note">Buildings: Overture Maps building footprints (release 2026-11-18), area per cell. Streets: Overture road centrelines times an assumed width per road class (motorway 20 m, primary 14 m, residential 6 m, footpath 2 m). Green, water, farmland, bare and built ground: ESA WorldCover 2021 (10 m, CC BY 4.0). Where layers overlap the ground is given once, in the order buildings, streets, other built, water, green, farmland, so the seven shares add to 100%. Street widths are assumptions, so streets are indicative, not surveyed. Prepared by scripts/build_fabric.py. Idea: habibicode.org/urbanfabric.</p></details>`;
  p.querySelectorAll("#fbView button").forEach((b) => b.onclick = () => { FB.view = b.dataset.v; BD.sel = null; bdApply(); });
  p.querySelectorAll("#fbMetric button").forEach((b) => b.onclick = () => { FB.metric = b.dataset.v; bdApply(); });
  const cl = $("fbClear"); if (cl) cl.onclick = () => { BD.sel = null; bdSelLayer(); bdRender(); };
  p.querySelectorAll(".fbloc").forEach((b) => b.onclick = () => {
    const l = locs.find((x) => x.locality === b.dataset.n); if (!l) return; const i = FB.idx.get(Math.floor(l.lon * 100) + "," + Math.floor(l.lat * 100));
    if (BD.map) BD.map.flyTo({ center: [l.lon, l.lat], zoom: 13.2, duration: 600 }); if (i != null) { BD.sel = i; bdSelLayer(); } bdRender();
  });
  lmBar("fbList", locs.length, 10, () => fbRender(p), "localities");
}
