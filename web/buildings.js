"use strict";
/* Buildings tab: how much is built, how tall, how dense, drawn as true-geography cells (MapLibre) and optionally extruded to height.
 * Data: data/<city>/building_intelligence.json from scripts/export_building_intelligence.py (GHS-BUILT-S footprint + GHS-BUILT-H height, 250-500 m cells),
 * context: points.json (SEZs, work land) and vector.json (metro). Lives in the same side panel as every other tab; the MapLibre map replaces the canvas while the tab is open. */
const BD = { tab: false, data: null, ctx: null, map: null, metric: "coverage", epoch: "2020", mode: "2d", exag: 10, sel: null, ov: { sez: true, work: !(typeof UI !== "undefined" && UI.mobile), metro: true }, city: null, ready: false, gj: null };
const BD_METRICS = {
  coverage: { key: "coverage", label: "Built-up share", unit: "%", f: 100, d: 0, tip: "Share of each cell covered by buildings (GHS-BUILT-S)." },
  height: { key: "height_m", label: "Mean height", unit: " m", f: 1, d: 1, tip: "Average building height in the cell, weighted by built surface (GHS-BUILT-H, 2018)." },
  floors: { key: "floors", label: "Floors", unit: "", f: 1, d: 1, tip: "Height divided by a 3 m storey: a modelled estimate." },
  fsi: { key: "fsi", label: "Density (FSI)", unit: "", f: 1, d: 2, tip: "Built share times floors: floor area per unit of land. An area-level estimate, not plot FSI." },
  volume: { key: "volume_m3", label: "Built volume", unit: " m³", f: 1, d: 0, tip: "Built surface times height in the cell: a proxy for total building bulk." },
  growth: { key: "growth", label: "New built-up", unit: " pts", f: 100, d: 1, tip: "Built-up share gained since 2010, in percentage points." },
};
const bdEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bdFin = (v) => v !== null && v !== undefined && Number.isFinite(+v);
const bdFmt = (m, v) => (bdFin(v) ? (+v * m.f).toLocaleString("en-IN", { maximumFractionDigits: m.d, minimumFractionDigits: 0 }) + m.unit : "n/a");
const bdLL = (xkm, ykm) => { const [lo, la] = BD.meta.lonlat0; return [lo + xkm / (111.32 * Math.cos(la * Math.PI / 180)), la + ykm / 110.574]; };
const bdQ = (a, p) => { const v = a.filter(bdFin).sort((x, y) => x - y); return v.length ? v[Math.min(v.length - 1, Math.floor((v.length - 1) * p))] : 0; };

async function bdLoad(key) {
  BD.data = null; BD.meta = null; BD.ctx = null; BD.gj = null; BD.sel = null; BD.city = key;
  try {
    BD.data = await getJSON("data/" + key + "/building_intelligence.json");
    BD.meta = await getJSON("data/" + key + "/meta.json");
    const [pts, vec] = await Promise.all([getJSON("data/" + key + "/points.json").catch(() => null), getJSON("data/" + key + "/vector.json").catch(() => null)]);
    BD.ctx = { pts, vec }; bdPrepare();
  } catch (e) { BD.data = null; }
  if (BDT.on && BD.data) bdShow(true);
  if (typeof uiSync === "function") uiSync();
}
const bdOrigLoad = loadCity;
loadCity = async function (key) { await bdOrigLoad(key); await bdLoad(key); };

function bdPrepare() {
  const D = BD.data, n = D.n, cell = D.resolution_m / 1000; D.floors = D.floors || []; D.cellKm2 = cell * cell;
  const e10 = D.coverage_epochs && D.coverage_epochs["2010"]; D.growth = D.coverage.map((c, i) => (e10 && bdFin(e10[i]) && bdFin(c) ? Math.max(0, c - e10[i]) : null));
  D.hasGrowth = !!e10;
  const feats = new Array(n), h = D.resolution_m / 2;
  for (let i = 0; i < n; i++) {
    const sw = bdLL((D.x_m[i] - h) / 1000, (D.y_m[i] - h) / 1000), ne = bdLL((D.x_m[i] + h) / 1000, (D.y_m[i] + h) / 1000);
    feats[i] = { type: "Feature", id: i, properties: { i }, geometry: { type: "Polygon", coordinates: [[sw, [ne[0], sw[1]], ne, [sw[0], ne[1]], sw]] } };
  }
  BD.feats = feats; bdProps();
}
function bdProps() {
  const D = BD.data, ep = D.coverage_epochs && D.coverage_epochs[BD.epoch];
  const cov = BD.epoch === "2020" || !ep ? D.coverage : ep;
  BD.cov = cov;
  BD.feats.forEach((f, i) => { const p = f.properties; p.coverage = cov[i]; p.height_m = D.height_m[i]; p.floors = D.floors[i]; p.fsi = D.fsi[i]; p.volume_m3 = D.volume_m3[i]; p.growth = D.growth[i]; });
  BD.gj = { type: "FeatureCollection", features: BD.feats };
}
const bdVals = (m) => BD.feats.map((f) => f.properties[m.key]);
function bdStops() {
  const m = BD_METRICS[BD.metric], v = bdVals(m).filter(bdFin), cols = ["#10183a", "#2a3f9a", "#1fa6c4", "#ffd166", "#fff4d2"];
  let st = [0, 0.25, 0.5, 0.75, 0.98].map((p) => bdQ(v, p)); const lo = st[0]; for (let i = 1; i < st.length; i++) if (st[i] <= st[i - 1]) st[i] = st[i - 1] + 1e-6 * (i + 1) + 1e-9;
  return { lo, st, cols, m, hi: st[4], mid: st[2] };
}
function bdOpacityExpr() { const s = bdStops(), e = ["interpolate", ["linear"], ["coalesce", ["get", s.m.key], s.st[0]]]; s.st.forEach((t, i) => e.push(t, [0.4, 0.62, 0.8, 0.9, 0.95][i])); return e; }   // faint where there is little, so the street map stays readable
function bdColourExpr() { const s = bdStops(), e = ["interpolate", ["linear"], ["coalesce", ["get", s.m.key], s.st[0]]]; s.st.forEach((t, i) => e.push(t, s.cols[i])); return e; }

function bdEnsureMap() {
  if (BD.map || !window.maplibregl) return;
  const light = document.documentElement.dataset.theme === "light";
  BD.map = new maplibregl.Map({
    container: "bmap", center: BD.meta.lonlat0, zoom: 10, pitch: 0, attributionControl: false, dragRotate: true, maxPitch: 75,
    style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": light ? "#f4f1ea" : "#0a0f1c" } }] },
  });
  BD.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
  BD.map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");
  BD.map.on("load", () => { BD.ready = true; bdBase(); bdLayers(); bdFit(); });
  BD.map.on("click", (e) => { const f = BD.map.queryRenderedFeatures(e.point, { layers: ["bd-fill", "bd-ext"] })[0]; if (f) { BD.sel = f.properties.i; bdSelLayer(); bdRender(); } });
  BD.map.on("mousemove", (e) => { BD.map.getCanvas().style.cursor = BD.map.queryRenderedFeatures(e.point, { layers: ["bd-fill", "bd-ext"] }).length ? "pointer" : ""; });
}
/* Base map drawn from the same vector.json as the main explorer (roads, rail, water, parks, place names): no tile server, works offline, matches the theme. */
function mlBase(M, v, st, LL, before) {   // st: { marks, zoomBound }; shared by the Buildings and Studio maps
  if (!M || !v) return;
  const th = THEMES[document.documentElement.dataset.theme] || THEMES.dark, fc = (f) => ({ type: "FeatureCollection", features: f });
  const lines = (arr) => fc((arr || []).filter((l) => l.length >= 4).map((l) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.reduce((a, _, i) => (i % 2 ? a : (a.push(LL(+l[i], +l[i + 1])), a)), []) } })));
  const polys = (arr) => fc((arr || []).filter((l) => l.length >= 6).map((l) => { const r = l.reduce((a, _, i) => (i % 2 ? a : (a.push(LL(+l[i], +l[i + 1])), a)), []); r.push(r[0]); return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [r] } }; }));
  M.setPaintProperty("bg", "background-color", th.bg);
  const set = (id, data, layer) => { if (M.getSource(id)) { M.getSource(id).setData(data); } else { M.addSource(id, { type: "geojson", data }); M.addLayer(layer); } };
  set("b-green", polys(v.green), { id: "b-green", type: "fill", source: "b-green", paint: { "fill-color": th.green, "fill-opacity": 0.9 } });
  set("b-water", polys(v.water), { id: "b-water", type: "fill", source: "b-water", paint: { "fill-color": th.water } });
  set("b-ww", lines(v.waterways), { id: "b-ww", type: "line", source: "b-ww", paint: { "line-color": th.waterway, "line-width": 1.2 } });
  const r = v.roads || {};
  [["minor", th.minor, 0.5, 12], ["tertiary", th.tertiary, 0.8, 11], ["secondary", th.secondary, 1.1, 9], ["major", th.major, 1.6, 0]].forEach(([k, c, w, z]) => set("b-" + k, lines(r[k]), { id: "b-" + k, type: "line", source: "b-" + k, minzoom: z, paint: { "line-color": c, "line-width": w, "line-opacity": 0.85 } }));
  set("b-rail", lines(v.rail && v.rail.rail), { id: "b-rail", type: "line", source: "b-rail", paint: { "line-color": th.rail, "line-width": 1.1, "line-dasharray": [3, 2] } });
  (st.marks || []).forEach((m) => m.remove()); st.marks = [];
  (v.places || []).filter((q) => q.r <= 2).forEach((q) => { const el = document.createElement("div"); el.className = "bd-place"; el.dataset.r = q.r; el.textContent = q.n; el.style.color = th.text; el.style.textShadow = `0 0 3px ${th.halo},0 0 3px ${th.halo},0 0 6px ${th.halo}`; st.marks.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(LL(+q.x, +q.y)).addTo(M)); });
  mlMarks(M, st); if (!st.zoomBound) { st.zoomBound = true; M.on("zoom", () => mlMarks(M, st)); }
  ["b-green", "b-water", "b-ww", "b-minor", "b-tertiary", "b-secondary", "b-major", "b-rail"].forEach((id) => { if (M.getLayer(before)) M.moveLayer(id, before); });
}
function mlMarks(M, st) { const z = M.getZoom(); (st.marks || []).forEach((m) => { const e = m.getElement(), r = +e.dataset.r; e.style.display = r === 0 || (r === 1 && z >= 11.2) || z >= 12.6 ? "" : "none"; }); }
function bdBase() { if (BD.map && BD.ready) mlBase(BD.map, BD.ctx && BD.ctx.vec, BD, bdLL, "bd-fill"); }
function bdLayers() {
  const M = BD.map; if (!M || !BD.ready || !BD.gj) return;
  const col = bdColourExpr(), d3 = BD.mode === "3d";
  if (M.getSource("bd")) M.getSource("bd").setData(BD.gj); else M.addSource("bd", { type: "geojson", data: BD.gj });
  const add = (l) => { if (!M.getLayer(l.id)) M.addLayer(l); };
  add({ id: "bd-fill", type: "fill", source: "bd", paint: { "fill-color": col, "fill-opacity": bdOpacityExpr(), "fill-antialias": false } });
  add({ id: "bd-ext", type: "fill-extrusion", source: "bd", paint: { "fill-extrusion-color": col, "fill-extrusion-height": 0, "fill-extrusion-opacity": 0.92, "fill-extrusion-vertical-gradient": true } });
  add({ id: "bd-sel", type: "line", source: "bd", filter: ["==", ["get", "i"], -1], paint: { "line-color": "#ffffff", "line-width": 2.2 } });
  M.setPaintProperty("bd-fill", "fill-color", col); M.setPaintProperty("bd-fill", "fill-opacity", bdOpacityExpr()); M.setPaintProperty("bd-ext", "fill-extrusion-color", col);
  M.setPaintProperty("bd-ext", "fill-extrusion-height", ["*", ["coalesce", ["get", "height_m"], 0], BD.exag]);
  M.setLayoutProperty("bd-fill", "visibility", d3 ? "none" : "visible"); M.setLayoutProperty("bd-ext", "visibility", d3 ? "visible" : "none");
  bdSelLayer(); bdContext();
}
function bdSelLayer() { const M = BD.map; if (M && M.getLayer("bd-sel")) M.setFilter("bd-sel", ["==", ["get", "i"], BD.sel == null ? -1 : BD.sel]); }
function bdContext() {
  const M = BD.map, c = BD.ctx; if (!M || !c) return; const fc = (f) => ({ type: "FeatureCollection", features: f });
  const pts = []; (c.pts && c.pts.layers || []).forEach((L) => { const g = L.id === "sez" ? "sez" : ["workland", "industrial"].includes(L.id) ? "work" : null; if (!g || !BD.ov[g]) return; (L.items || []).forEach((p) => pts.push({ type: "Feature", properties: { n: p[2] || L.label, g, k: L.label }, geometry: { type: "Point", coordinates: bdLL(+p[0], +p[1]) } })); });
  const st = BD.ov.metro && c.vec ? (c.vec.stations || []).filter((s) => s.m).map((s) => ({ type: "Feature", properties: { n: s.n || "Metro station", g: "metro", k: "Metro station" }, geometry: { type: "Point", coordinates: bdLL(+s.x, +s.y) } })) : [];
  const lines = BD.ov.metro && c.vec && c.vec.rail ? (c.vec.rail.metro || []).filter((l) => l.length >= 4).map((l) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.reduce((a, _, i) => (i % 2 ? a : (a.push(bdLL(+l[i], +l[i + 1])), a)), []) } })) : [];
  const set = (id, data, layer) => { if (M.getSource(id)) M.getSource(id).setData(data); else { M.addSource(id, { type: "geojson", data }); M.addLayer(layer); } };
  set("bd-lines", fc(lines), { id: "bd-lines", type: "line", source: "bd-lines", paint: { "line-color": "#2ec4b6", "line-width": 2.4, "line-opacity": 0.9 } });
  set("bd-pts", fc(pts.concat(st)), { id: "bd-pts", type: "circle", source: "bd-pts", paint: { "circle-radius": ["match", ["get", "g"], "sez", 5.5, "metro", 4, 2.8], "circle-color": ["match", ["get", "g"], "sez", "#f0a35e", "work", "#5fa0ff", "#2ec4b6"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.2 } });
  if (!BD.popBound) { BD.popBound = true; M.on("click", "bd-pts", (e) => { const f = e.features[0]; new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setHTML(`<b>${bdEsc(f.properties.n)}</b><br><small>${bdEsc(f.properties.k)}</small>`).addTo(M); }); }
}
function bdFit() {
  const D = BD.data, M = BD.map; if (!M || !D || !D.n) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < D.n; i++) { x0 = Math.min(x0, D.x_m[i]); x1 = Math.max(x1, D.x_m[i]); y0 = Math.min(y0, D.y_m[i]); y1 = Math.max(y1, D.y_m[i]); }
  const a = bdLL(x0 / 1000, y0 / 1000), b = bdLL(x1 / 1000, y1 / 1000), pad = UI.mobile ? { top: 70, bottom: 260, left: 20, right: 20 } : { top: 80, bottom: 40, left: 380, right: 40 };
  M.fitBounds([a, b], { padding: pad, duration: 0, pitch: BD.mode === "3d" ? 58 : 0, bearing: BD.mode === "3d" ? -18 : 0 }); if (BD.mode === "3d") M.setZoom(M.getZoom() - 0.5);
}
function bdApply() { bdProps(); bdLayers(); bdRender(); }
function bdSetMode(m) { BD.mode = m; bdLayers(); if (BD.map) BD.map.easeTo({ pitch: m === "3d" ? 58 : 0, bearing: m === "3d" ? -18 : 0, duration: 700 }); bdRender(); }
function bdShow(on) {
  document.body.classList.toggle("bd-on", on);
  if (on && BD.data && BD.meta) { bdEnsureMap(); if (BD.map) { BD.map.resize(); if (BD.ready) { bdBase(); bdProps(); bdLayers(); bdFit(); } } }
}

function bdLegend() {
  const s = bdStops(), m = s.m, g = `linear-gradient(90deg,${s.cols.join(",")})`;
  return `<div class="lgbar" style="height:10px;border-radius:5px;background:${g};margin:8px 0 2px"></div><div class="lgends"><span>${bdFmt(m, s.lo)}</span><span>${bdFmt(m, s.mid)}</span><span>${bdFmt(m, s.hi)}</span></div><p class="note">Colours spread over the city's own range: lowest to the 98th percentile${BD.mode === "3d" ? `. Height of each block is the real mean building height times ${BD.exag}` : ""}.</p>`;
}
function bdStats() {
  const D = BD.data, a = D.cellKm2; let built = 0, hw = 0, hs = 0, fw = 0, fs = 0, tall = 0, vol = 0; const bands = [0, 0, 0, 0, 0];
  for (let i = 0; i < D.n; i++) { const c = BD.cov[i]; if (!bdFin(c)) continue; const b = c * a; built += b; const h = D.height_m[i]; if (bdFin(h)) { hw += b; hs += b * h; bands[h < 3 ? 0 : h < 6 ? 1 : h < 12 ? 2 : h < 24 ? 3 : 4] += b; if (h >= 24) tall += b; } if (bdFin(D.fsi[i])) { fw += a; fs += D.fsi[i] * a; } if (bdFin(D.volume_m3[i])) vol += D.volume_m3[i]; }
  return { built, h: hw ? hs / hw : null, fsi: fw ? fs / fw : null, tall: hw ? tall / hw : null, bands, vol };
}
function bdDetail() {
  const D = BD.data, i = BD.sel; if (i == null) return "";
  const rows = ["coverage", "height", "floors", "fsi", "volume"].concat(D.hasGrowth ? ["growth"] : []).map((k) => { const m = BD_METRICS[k], all = bdVals(m).filter(bdFin).sort((x, y) => x - y), v = BD.feats[i].properties[m.key]; const pr = bdFin(v) && all.length ? Math.round(100 * all.filter((t) => t <= v).length / all.length) : null; return `<div class="bd-row"><span>${m.label}</span><b>${bdFmt(m, v)}</b><small>${pr == null ? "" : "higher than " + pr + "% of cells"}</small></div>`; }).join("");
  const ll = bdLL(D.x_m[i] / 1000, D.y_m[i] / 1000);
  return `<div class="bd-sel"><div class="lab"><h3>Selected cell</h3><button id="bdClear" class="mini" title="Clear">×</button></div>${rows}<p class="note">${D.resolution_m} m square near ${ll[1].toFixed(3)}°N, ${ll[0].toFixed(3)}°E. A grid-cell average, not one building.</p></div>`;
}
function bdRender() {
  const p = $("buildSec"); if (!p || p.hidden || !BD.data) return; try { document.querySelector(".tab.on")?.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {} const D = BD.data, st = bdStats(), mt = BD_METRICS, seg = (id, arr, cur, cols) => `<div id="${id}" class="seg3" style="grid-template-columns:${cols || "repeat(" + arr.length + ",1fr)"}">${arr.map(([v, t, tip]) => `<button data-v="${v}" class="${cur === v ? "on" : ""}" title="${bdEsc(tip || "")}">${t}</button>`).join("")}</div>`;
  const keys = ["coverage", "height", "fsi"].concat(D.hasGrowth ? ["growth"] : []), eps = Object.keys(D.coverage_epochs || {}).concat(["2020"]).sort(), max = Math.max(1e-9, ...st.bands);
  p.innerHTML = `<h3>Show</h3>${seg("bdMetric", keys.map((k) => [k, mt[k].label, mt[k].tip]), BD.metric, keys.length > 3 ? "1fr 1fr" : "1fr 1fr 1fr")}
    <p class="note">${mt[BD.metric].tip}</p>
    ${BD.metric === "coverage" && eps.length > 1 ? `<div class="lab"><h3>Year</h3><select id="bdEpoch">${eps.map((y) => `<option ${y === BD.epoch ? "selected" : ""}>${y}</option>`).join("")}</select></div>` : ""}
    <h3>Map</h3>${seg("bdMode", [["2d", "Flat"], ["3d", "3D heights"]], BD.mode, "1fr 1fr")}
    ${BD.mode === "3d" ? `<div class="lab"><h3>Height exaggeration</h3><output id="bdExO">${BD.exag}×</output></div><input id="bdEx" type="range" min="1" max="40" value="${BD.exag}" aria-label="Height exaggeration"><p class="note">Drag to rotate and tilt. Cells are ${D.resolution_m} m wide, so real heights are exaggerated to be visible.</p>` : ""}
    ${bdLegend()}
    ${bdDetail()}
    <h3>City at a glance</h3>
    <div class="bd-kpis"><div><b>${st.built.toLocaleString("en-IN", { maximumFractionDigits: 0 })} km²</b><small>built-up surface</small></div><div><b>${st.h == null ? "n/a" : st.h.toFixed(1) + " m"}</b><small>mean height of built-up</small></div><div><b>${st.fsi == null ? "n/a" : st.fsi.toFixed(2)}</b><small>mean density (FSI)</small></div><div><b>${st.tall == null ? "n/a" : (st.tall * 100).toFixed(1) + "%"}</b><small>of built-up in 24 m+ cells</small></div></div>
    <div class="lab"><h3>Built-up surface by height</h3></div><div class="bd-bars">${st.bands.map((v, i) => `<div><i style="height:${Math.max(2, 56 * v / max)}px"></i><span>${["<3", "3–6", "6–12", "12–24", "24+"][i]} m</span><small>${(100 * v / Math.max(1e-9, st.bands.reduce((a, b) => a + b, 0))).toFixed(0)}%</small></div>`).join("")}</div>
    <h3>Also show</h3><div class="bd-ov">${[["sez", "SEZs"], ["work", "IT parks and industrial areas"], ["metro", "Metro lines and stations"]].map(([k, t]) => `<label class="dtog"><input type="checkbox" data-ov="${k}" ${BD.ov[k] ? "checked" : ""}> ${t}</label>`).join("")}</div>
    <details class="rt-about"><summary>About this data</summary><p class="note">Footprint: GHS-BUILT-S (JRC GHSL), 100 m, epochs ${bdEsc((D.provenance.epochs_footprint || []).join(", "))}. Height: GHS-BUILT-H 2018, 100 m, averaged weighted by built surface. Both are satellite-derived models with errors, largest for small buildings and informal areas. Shown at ${D.resolution_m} m so the browser stays fast. Floors assume 3 m per storey. FSI and volume are area-level proxies, not plot records or surveyed 3D models. Cells with no height data are drawn flat, never as zero.</p></details>`;
  p.querySelectorAll("#bdMetric button").forEach((b) => b.onclick = () => { BD.metric = b.dataset.v; bdApply(); });
  p.querySelectorAll("#bdMode button").forEach((b) => b.onclick = () => bdSetMode(b.dataset.v));
  const e = $("bdEpoch"); if (e) e.onchange = () => { BD.epoch = e.value; bdApply(); };
  const x = $("bdEx"); if (x) x.oninput = () => { BD.exag = +x.value; $("bdExO").textContent = BD.exag + "×"; if (BD.map && BD.map.getLayer("bd-ext")) BD.map.setPaintProperty("bd-ext", "fill-extrusion-height", ["*", ["coalesce", ["get", "height_m"], 0], BD.exag]); };
  p.querySelectorAll("[data-ov]").forEach((c) => c.onchange = () => { BD.ov[c.dataset.ov] = c.checked; bdContext(); });
  const cl = $("bdClear"); if (cl) cl.onclick = () => { BD.sel = null; bdSelLayer(); bdRender(); };
}
