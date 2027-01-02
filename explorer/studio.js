"use strict";
/* Studio tab: build your own map. Pick what to colour, what to raise, which places to highlight, and see it on one map.
 *
 * Nothing here is a fixed list of layers. At load the Studio asks the rest of the explorer what it has:
 *   - colour / height measures: every score in LAYER_NAME (yearVal), every numeric array in the loaded grid (P.data, P.dens), the building export (BD.data),
 *     the night-lights pixels (lights_px.json), rent areas (rent.full.json) and purchase areas (BY.data);
 *   - highlight layers: whatever the Data points menu shows (dpLayers(): every points.json layer, metro, rail, corridors) plus ward and slum boundaries.
 * So new data in those places, or a new layer added to LAYER_NAME or points.json, appears here by itself. A new TAB with its own data format needs one small
 * adapter (a family, see stFamilies) or an explicit entry in ST_NO_MAP; the panel lists tabs the Studio does not cover yet, and a browser test fails until that is empty. */
const ST = { tab: false, map: null, ready: false, reg: null, rec: null, marks: [], base: { marks: [] }, pop: null, loadedCity: null, busy: false };
const ST_NO_MAP = { studio: "this tab", future: "its own map (developments by year)", compare: "side-by-side table across cities, not a map", insights: "price ratios from listings (Prices data), shown on the explorer map", catch: "population density: already in the Studio as Residents per km2", hubs: "work mass: derived from layers the Studio already offers" };   // tabs that deliberately have nothing to map
const ST_PAL = { deep: ["#10183a", "#2a3f9a", "#1fa6c4", "#ffd166", "#fff4d2"], heat: ["#2b0a3d", "#8b1d6b", "#e0475b", "#ff9a3c", "#ffe9a8"], green: ["#0d2a24", "#146356", "#2aa876", "#9ad17a", "#f3f7c9"], blues: ["#0b1c3a", "#1e4f9c", "#3d8fd8", "#8cc7f0", "#e8f5ff"], diverging: ["#d1495b", "#e9a2a8", "#d5d9e6", "#8ccfae", "#2a9d6b"] };
const ST_PAL_NAME = { deep: "Deep blue to yellow", heat: "Purple to yellow", green: "Dark to light green", blues: "Blues", diverging: "Red to green (two-sided)" };
const ST_LABEL = { pop_km2: ["Population density", "people per km²"], cover: ["Built-up share", ""], height_m: ["Building height", "m"], floors: ["Floors", ""], fsi: ["Floor space index", ""], space_pp: ["Floor space per person", "m²"], crowding: ["Crowding", ""], intensity: ["Built intensity", ""], space: ["Space", ""], sol: ["Standard of living", ""], sol_relative: ["Standard of living (relative)", ""], sol_absolute: ["Standard of living (absolute)", ""], volume_m3: ["Built volume", "m³"], coverage: ["Built-up share", ""], t_station: ["Minutes to a metro station", "min"], stn15: ["Metro stations within 15 min", ""], jobs30: ["Jobs within 30 min", ""], jobs30_drive: ["Jobs within 30 min by road", ""], office_mass: ["Office mass", ""], rel_gain: ["Metro time saving (relative)", ""], gain: ["Metro time saving", "min"], classic_m: ["Connected activity", ""], act: ["Activity", ""], acc: ["Access", ""], M: ["Micro-market score", ""], J: ["Jobs reachable", ""], fric: ["Travel friction", ""] };
const stPretty = (k) => String(k).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const stEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stNum = (v) => v !== null && v !== undefined && typeof v !== "boolean" && v !== "" && Number.isFinite(+v);
const stLL = (xkm, ykm) => { const [lo, la] = S.meta.lonlat0; return [lo + xkm / (111.32 * Math.cos(la * Math.PI / 180)), la + ykm / 110.574]; };
const stQ = (a, p) => { const v = a.filter(stNum).map(Number).sort((x, y) => x - y); return v.length ? v[Math.min(v.length - 1, Math.floor((v.length - 1) * p))] : 0; };
function stFmt(v, unit) { if (!stNum(v)) return "n/a"; const a = Math.abs(+v), d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3; return (+v).toLocaleString("en-IN", { maximumFractionDigits: d }) + (unit ? " " + unit : ""); }

/* ---------- families: a geometry plus the measures that live on it ---------- */
async function stFamilies() {
  const F = [], city = S.meta.key;
  const share = (arr) => arr.filter(stNum).length / Math.max(1, arr.length);
  // 1. the neighbourhood grid the whole explorer is built on
  if (P.data && S.cells && S.cells.x) {
    const C = S.cells, n = C.x.length, hw = (C.w || 1) / 2, hh = (C.h || 1) / 2;
    const fam = { id: "grid", label: "Neighbourhood grid (about 1 km)", geo: "poly", n, tabs: ["composite", "work", "lifestyle", "metro", "sol", "pop", "cover", "premium", "classic"], cell_m: (C.w || 1) * 1000, measures: [], poly: (i) => { const x = C.x[i], y = C.y[i]; return [stLL(x - hw, y - hh), stLL(x + hw, y - hh), stLL(x + hw, y + hh), stLL(x - hw, y + hh)]; }, has: (i) => C.valid === undefined || !!C.valid[i] };
    const yrs = (P.data.years || []).map((y) => String(y.year) + (y.scenario ? " (scenario)" : "")), seen = new Set();
    for (const k of Object.keys(LAYER_NAME)) {   // the explorer's own named layers, in its own 0-1 scale
      const ser = typeof SER_KEY !== "undefined" && SER_KEY[k] && P.dens ? P.dens[SER_KEY[k]] : null, ys = ser && ser.years ? ser.years.map(String) : yrs;
      let any = false; try { for (let i = 0; i < n && !any; i += 7) any = stNum(yearVal(k, ys.length - 1, i)); } catch (e) { any = false; }
      if (!any) continue; seen.add(k);
      fam.measures.push({ key: "score:" + k, group: "Scores (0 to 1)", label: LAYER_NAME[k], years: ys, unit: "score", values: (yi) => { const o = new Array(n); for (let i = 0; i < n; i++) { let v = null; try { v = yearVal(k, yi, i); } catch (e) {} o[i] = stNum(v) ? +v : null; } return o; }, note: "The explorer's own 0 to 1 score for this layer." });
    }
    const add = (src, name, group) => { for (const [k, v] of Object.entries(src || {})) { if (seen.has(k) || !Array.isArray(v) || !v.length) continue;
      const flat = v.length === n && !Array.isArray(v[0]) && typeof v[0] !== "boolean", per = Array.isArray(v[0]) && v[0].length === n && typeof v[0][0] !== "boolean"; if (!flat && !per) continue;
      if (flat && share(v) < 0.05) continue; if (per && share(v[v.length - 1]) < 0.05) continue; const lab = ST_LABEL[k] || [stPretty(k), ""];
      fam.measures.push({ key: name + ":" + k, group, label: lab[0], years: per ? (v.length === yrs.length ? yrs : v.map((_, j) => String(j + 1))) : null, unit: lab[1], values: per ? (yi) => v[yi].map((t) => (stNum(t) ? +t : null)) : () => v.map((t) => (stNum(t) ? +t : null)) }); } };
    add(P.dens, "dens", "Density and built form (raw)"); add(P.data, "data", "Access and model inputs (raw)");
    if (fam.measures.length) F.push(fam);
  }
  // 2. the 250-500 m building grid
  if (typeof BD !== "undefined" && BD.data) {
    const D = BD.data, n = D.n, r = D.resolution_m / 2000, fam = { id: "bld", label: `Building grid (${D.resolution_m} m)`, geo: "poly", n, tabs: ["buildings"], cell_m: D.resolution_m, measures: [], poly: (i) => { const x = D.x_m[i] / 1000, y = D.y_m[i] / 1000; return [stLL(x - r, y - r), stLL(x + r, y - r), stLL(x + r, y + r), stLL(x - r, y + r)]; } };
    for (const [k, v] of Object.entries(D)) { if (!Array.isArray(v) || v.length !== n || ["x_m", "y_m"].includes(k) || !v.some(stNum)) continue; const lab = ST_LABEL[k] || [stPretty(k), ""], ep = k === "coverage" && D.coverage_epochs ? Object.keys(D.coverage_epochs).sort() : null;
      fam.measures.push({ key: "bld:" + k, group: "Buildings", label: lab[0], years: ep ? ep.concat(["latest"]) : null, unit: lab[1], values: ep ? (yi) => (ep[yi] ? D.coverage_epochs[ep[yi]] : D.coverage).map((t) => (stNum(t) ? +t : null)) : () => v.map((t) => (stNum(t) ? +t : null)), note: k === "coverage" ? "Share of each cell covered by buildings (GHSL), 0 to 1." : undefined }); }
    F.push(fam);
  }
  // 2b. surface mix (buildings / streets / green / water / farmland shares on the 0.01 degree grid)
  if (typeof FB !== "undefined" && FB.data && FB.data.cells.length) {
    const FD = FB.data, d = FD.cell_deg, fam = { id: "fab", label: "Surface mix (about 1 km)", geo: "poly", n: FD.cells.length, tabs: ["buildings"], cell_m: 1100, measures: [],
      poly: (i) => { const c = FD.cells[i], x = c.cx * d, y = c.cy * d; return [[x, y], [x + d, y], [x + d, y + d], [x, y + d]]; } };
    FB_SEG.forEach(([k, t]) => fam.measures.push({ key: "fab:" + k, group: "Surface mix", label: t + " share", years: null, unit: "%", values: () => FD.cells.map((c) => c[k] / 10), note: "Share of the ground in the cell, from Overture footprints and roads plus ESA WorldCover; the seven shares add to 100%." }));
    F.push(fam);
  }
  // 3. night-light pixels (~500 m)
  try {
    const L = await getJSON("data/" + city + "/lights_px.json"), n = L.x.length, r = L.px_km / 2, ep = L.epochs || L.v.map((_, i) => "Period " + (i + 1)), rad = L.v.map((a) => a.map((t) => t / 10));
    const fam = { id: "lights", label: "Night-light pixels (about 500 m)", geo: "poly", n, tabs: ["lights"], cell_m: L.px_km * 1000, measures: [], poly: (i) => [stLL(L.x[i] - r, L.y[i] - r), stLL(L.x[i] + r, L.y[i] - r), stLL(L.x[i] + r, L.y[i] + r), stLL(L.x[i] - r, L.y[i] + r)] };
    fam.measures.push({ key: "lights:rad", group: "Night lights", label: "Night-time brightness", years: ep, unit: "nW/cm²/sr", values: (yi) => rad[yi], note: "VIIRS radiance: lit activity (streets, buildings, industry), not income." });
    if (rad.length > 1) fam.measures.push({ key: "lights:chg", group: "Night lights", label: "Change in brightness, first to last period", years: null, unit: "log ratio", diverging: true, values: () => rad[0].map((v, i) => Math.log((rad[rad.length - 1][i] + 0.1) / (v + 0.1))), note: "Positive = brighter now. Log of last over first period." });
    F.push(fam);
  } catch (e) { /* city without a lights export */ }
  // 4. rent per area
  try {
    const R = (typeof RL !== "undefined" && RL.data && RL.data.areas) ? RL.data : await getJSON("data/" + city + "/rent.full.json"), A = R.areas || [], ys = (R.years || []).map(String).filter((y) => A.filter((a) => a.s && a.s[y]).length >= 8);
    if (A.length && ys.length) {
      const fam = { id: "rent", label: "Rent areas (dots)", geo: "pts", n: A.length, tabs: ["rents"], measures: [], pt: (i) => stLL(A[i].x, A[i].y), name: (i) => A[i].name };
      const pick = (a, y, f) => { const s = a.s && a.s[y]; const v = s && f(s); return stNum(v) ? +v : null; };
      for (const b of [1, 2, 3]) {
        fam.measures.push({ key: "rent:" + b, group: "Rent per month", label: `${b} BHK rent (reported or derived)`, years: ys, unit: "₹/month", values: (yi) => A.map((a) => pick(a, ys[yi], (s) => s["r" + b] || s["d" + b])) });
        fam.measures.push({ key: "rentx:" + b, group: "Rent per month", label: `${b} BHK rent (model estimate)`, years: ys, unit: "₹/month", values: (yi) => A.map((a) => pick(a, ys[yi], (s) => s["x" + b])), note: "What the rent model expects from location alone." });
      }
      fam.measures.push({ key: "rent:u", group: "Rent per month", label: "Rent against the model (above / below)", years: ys, unit: "log gap", diverging: true, values: (yi) => A.map((a) => pick(a, ys[yi], (s) => s.u)), note: "Positive = rent above what location alone predicts." });
      F.push(fam);
    }
  } catch (e) {}
  // 5. purchase price per area
  if (typeof BY !== "undefined" && BY.data && BY.data.areas) {
    const A = BY.data.areas, ys = (BY.data.years || []).map(String).filter((y) => A.filter((a) => a.p && a.p[y]).length >= 8);
    if (ys.length) {
      const fam = { id: "buy", label: "Purchase areas (dots)", geo: "pts", n: A.length, tabs: ["buy"], measures: [], pt: (i) => stLL(A[i].x, A[i].y), name: (i) => A[i].name };
      const ent = (a, y) => (a.p && a.p[y]) || null;
      fam.measures.push({ key: "buy:a", group: "Purchase", label: "Asking price per sq ft", years: ys, unit: "₹/sq ft", values: (yi) => A.map((a) => { const e = ent(a, ys[yi]); const v = e && (e.a != null ? e.a : e["2"]); return stNum(v) ? +v : null; }) });
      fam.measures.push({ key: "buy:yl", group: "Purchase", label: "Gross rental yield", years: ys, unit: "%", values: (yi) => A.map((a) => { const e = ent(a, ys[yi]); return e && stNum(e.yl) ? +e.yl : null; }) });
      F.push(fam);
    }
  }
  return F;
}
async function stOverlays() {
  const out = [];
  const pt = (items, k) => ({ type: "FeatureCollection", features: items.map((p) => ({ type: "Feature", properties: { n: p[2] || k, k, d: typeof p[3] === "string" ? p[3] : "" }, geometry: { type: "Point", coordinates: stLL(+p[0], +p[1]) } })) });
  const line = (arrs) => ({ type: "FeatureCollection", features: (arrs || []).filter((l) => l.length >= 4).map((l) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.reduce((a, _, i) => (i % 2 ? a : (a.push(stLL(+l[i], +l[i + 1])), a)), []) } })) });
  const layers = typeof dpLayers === "function" ? dpLayers() : [];
  for (const l of layers) {
    const o = { id: l.id, label: l.label, group: l.group || "Other", color: l.color || "#ffffff", note: l.note || "", count: 0 };
    if (Array.isArray(l.items)) { o.points = pt(l.items, l.label); o.count = l.items.length; }
    else if (l.id === "corridors" && typeof CR !== "undefined" && CR.data) { const cs = CR.data.corridors || []; o.lines = { type: "FeatureCollection", features: cs.map((c) => ({ type: "Feature", properties: { n: c.name, k: "Corridor", d: c.type || "" }, geometry: { type: "LineString", coordinates: (c.spine || []).map((q) => stLL(q[0], q[1])) } })) }; o.count = cs.length; }
    else if (l.id === "metro" || l.id === "rail") { const v = ST.vec || {}, st = (v.stations || []).filter((s) => (l.id === "metro") === !!s.m); o.points = pt(st.map((s) => [s.x, s.y, s.n]), l.label); o.count = st.length; if (l.id === "metro" && v.rail && v.rail.metro) o.lines = line(v.rail.metro); }
    else continue;
    if (o.count) out.push(o);
  }
  if (typeof GE !== "undefined") {
    const ring = (w) => (w.r || []).map((q) => [+q[0], +q[1]]);
    if (GE.wards && GE.wards.length) out.push({ id: "wards", label: "Ward boundaries", group: "Boundaries", color: "#9aa7c7", count: GE.wards.length, note: "Municipal wards.", lines: { type: "FeatureCollection", features: GE.wards.map((w) => ({ type: "Feature", properties: { n: w.n || w.name || "Ward", k: "Ward", d: "" }, geometry: { type: "LineString", coordinates: ring(w) } })) } });
    if (GE.slums && GE.slums.length) out.push({ id: "slums", label: "Informal settlements (OSM, lower bound)", group: "Boundaries", color: "#e0475b", count: GE.slums.length, note: "Polygons tagged informal or slum in OpenStreetMap; incomplete.", polys: { type: "FeatureCollection", features: GE.slums.map((w) => ({ type: "Feature", properties: { n: w.n || w.name || "Informal settlement", k: "Informal settlement", d: "" }, geometry: { type: "Polygon", coordinates: [ring(w)] } })) } });
  }
  return out;
}
async function stBuild() {
  ST.busy = true;
  try {
    ST.vec = await getJSON("data/" + S.meta.key + "/vector.json").catch(() => null);
    const [fams, ovs] = await Promise.all([stFamilies(), stOverlays()]);
    ST.reg = { fams, ovs, tabsCovered: new Set(fams.flatMap((f) => f.tabs).concat(ovs.some((o) => o.id === "corridors") ? ["corridors"] : [], Object.keys(ST_NO_MAP))) };
    ST.loadedCity = S.meta.key; if (!ST.rec || !stMeasure(ST.rec.f)) ST.rec = stDefault(); stFromHash();
  } finally { ST.busy = false; }
}
/* the measure and year with the most data in a family: what a person most likely wants to see first */
function stPick(f, prefer) {
  let best = null;
  for (const m of f.measures) {
    const n = m.years ? m.years.length : 1; let by = 0, bc = -1, mx = 0; const cnt = [];
    for (let yi = 0; yi < n; yi++) { cnt.push(m.values(yi).filter(stNum).length); mx = Math.max(mx, cnt[yi]); }
    for (let yi = n - 1; yi >= 0; yi--) if (cnt[yi] >= 0.6 * mx) { by = yi; bc = cnt[yi]; break; }
    const sc = bc + (prefer && m.key === prefer ? 1e9 : 0); if (!best || sc > best.sc) best = { m, yi: by, sc };
  }
  return best;
}
const stFam = (id) => ST.reg && ST.reg.fams.find((f) => f.id === id);
function stMeasure(sel) { if (!sel || !ST.reg) return null; const f = stFam(sel.fam); const m = f && f.measures.find((q) => q.key === sel.key); return m ? { f, m } : null; }
function stDefault() { const f = ST.reg.fams[0], m = f.measures.find((q) => q.key === "score:composite") || f.measures[0]; return { f: { fam: f.id, key: m.key, yi: m.years ? m.years.length - 1 : 0 }, r: null, pal: m.diverging ? "diverging" : "deep", rev: false, mode: "2d", exag: 4, ov: [], emph: false, names: false, op: 0.85, rng: "fit" }; }
const stUnc = () => (typeof TABS !== "undefined" && ST.reg ? TABS.map((t) => t[0]).filter((k) => !ST.reg.tabsCovered.has(k)) : []);

/* ---------- recipes: ready-made starting points, shown only when the data they need exists ---------- */
const ST_RECIPES = [
  { name: "Where the city is lit, with the metro", f: ["lights:rad", -1], ov: ["metro"], mode: "2d" },
  { name: "SEZs and IT parks over building density", f: ["bld:fsi", 0], ov: ["sez", "workland"], mode: "3d", r: "bld:height_m" },
  { name: "Metro against rent", f: ["rent:2", -1], ov: ["metro"], mode: "2d" },
  { name: "Built-up change with job hubs", f: ["bld:coverage", -1], ov: ["sez", "hubs"], mode: "2d" },
  { name: "Standard of living, raised by population", f: ["score:sol", -1], r: "dens:pop_km2", ov: [], mode: "3d" },
  { name: "Purchase price against metro and SEZs", f: ["buy:a", -1], ov: ["metro", "sez"], mode: "2d" },
];
const stFind = (key) => { for (const f of ST.reg.fams) { const m = f.measures.find((q) => q.key === key); if (m) return { f, m }; } return null; };
const stRecipeOk = (R) => !!stFind(R.f[0]);
function stApplyRecipe(i) {
  const R = ST_RECIPES[i], fm = R && stFind(R.f[0]); if (!fm) return;
  ST.rec = { ...stDefault(), f: { fam: fm.f.id, key: fm.m.key, yi: R.f[1] < 0 ? stPick({ measures: [fm.m] }).yi : Math.max(0, R.f[1]) }, r: R.r && fm.f.measures.some((m) => m.key === R.r) ? R.r : null, ov: R.ov.filter((id) => ST.reg.ovs.some((o) => o.id === id)), mode: R.mode, pal: fm.m.diverging ? "diverging" : "deep" };
  if (ST.rec.mode === "3d" && !ST.rec.r) ST.rec.mode = "2d";
  stRefresh(true);
}

/* ---------- shareable link ---------- */
const stHash = () => { try { return "#studio=" + btoa(unescape(encodeURIComponent(JSON.stringify(ST.rec)))); } catch (e) { return ""; } };
function stFromHash() { const m = /studio=([^&]+)/.exec(location.hash || ""); if (!m) return; try { const r = JSON.parse(decodeURIComponent(escape(atob(m[1])))); if (r && r.f && stMeasure(r.f)) ST.rec = { ...stDefault(), ...r }; } catch (e) {} }

/* ---------- drawing ---------- */
function stScale(vals, rec, m) {
  const fin = vals.filter(stNum).map(Number); if (!fin.length) return null;
  let lo = rec.rng === "full" ? Math.min(...fin) : stQ(fin, 0.02), hi = rec.rng === "full" ? Math.max(...fin) : stQ(fin, 0.98);
  if (m.diverging || rec.pal === "diverging") { const a = Math.max(Math.abs(lo), Math.abs(hi)) || 1; lo = -a; hi = a; }
  if (!(hi > lo)) hi = lo + 1e-6;
  return { lo, hi, mid: m.diverging || rec.pal === "diverging" ? 0 : stQ(fin, 0.5) };
}
function stColExpr(sc, rec) { const cols = (ST_PAL[rec.pal] || ST_PAL.deep).slice(); if (rec.rev) cols.reverse(); const e = ["interpolate", ["linear"], ["coalesce", ["get", "v"], sc.lo]]; cols.forEach((c, i) => e.push(sc.lo + (sc.hi - sc.lo) * i / 4, c)); return e; }
function stEnsureMap() {
  if (ST.map || !window.maplibregl) return; const light = document.documentElement.dataset.theme === "light";
  ST.map = new maplibregl.Map({ container: "smap", center: S.meta.lonlat0, zoom: 10, attributionControl: false, maxPitch: 75, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": light ? "#f4f1ea" : "#0a0f1c" } }] } });
  ST.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right"); ST.map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");
  ST.map.on("load", () => { ST.ready = true; stDraw(true); });
  ST.pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
  ST.map.on("mousemove", (e) => { const ls = ["st-ext", "st-fill", "st-pts", "st-ov-pts", "st-ov-lines", "st-ov-poly"].filter((l) => ST.map.getLayer(l)); const f = ST.map.queryRenderedFeatures(e.point, { layers: ls }).find((q) => q.properties.tip); ST.map.getCanvas().style.cursor = f ? "pointer" : ""; if (!f) { ST.pop.remove(); return; } ST.pop.setLngLat(e.lngLat).setHTML(f.properties.tip).addTo(ST.map); });
  ST.map.on("mouseout", () => ST.pop.remove());
}
function stFit() {
  const M = ST.map; if (!M) return; const C = S.cells; let a = [1e9, 1e9], b = [-1e9, -1e9];
  for (let i = 0; i < C.x.length; i += 3) if (C.valid === undefined || C.valid[i]) { const p = stLL(C.x[i], C.y[i]); a = [Math.min(a[0], p[0]), Math.min(a[1], p[1])]; b = [Math.max(b[0], p[0]), Math.max(b[1], p[1])]; }
  const d3 = ST.rec.mode === "3d"; M.fitBounds([a, b], { padding: UI.mobile ? { top: 70, bottom: 260, left: 20, right: 20 } : { top: 80, bottom: 40, left: 380, right: 40 }, duration: 0, pitch: d3 ? 55 : 0, bearing: d3 ? -15 : 0 });
}
function stFeatures(F, mf, mr) {
  const vals = mf.m.values(ST.rec.f.yi), ryi = mr && mr.m.years ? mr.m.years.length - 1 : 0, rv = mr ? mr.m.values(ryi) : null, feats = [];
  const sc = stScale(vals, ST.rec, mf.m), rs = rv ? stScale(rv, { rng: ST.rec.rng, pal: "deep" }, mr.m) : null;
  for (let i = 0; i < F.n; i++) {
    const v = vals[i]; if (!stNum(v) || (F.has && !F.has(i))) continue;
    const p = { v: +v, tip: `<b>${stEsc(F.name ? F.name(i) : mf.m.label)}</b><br>${stEsc(mf.m.label)}: ${stFmt(v, mf.m.unit)}` };
    if (rv) { const r = rv[i]; p.h = stNum(r) && rs ? Math.max(0, Math.min(1, (+r - rs.lo) / (rs.hi - rs.lo))) : 0; p.tip += `<br>${stEsc(mr.m.label)}: ${stFmt(r, mr.m.unit)}`; }
    const g = F.geo === "poly" ? (() => { const q = F.poly(i); return { type: "Polygon", coordinates: [q.concat([q[0]])] }; })() : { type: "Point", coordinates: F.pt(i) };
    feats.push({ type: "Feature", properties: p, geometry: g });
  }
  return { fc: { type: "FeatureCollection", features: feats }, sc };
}
function stDraw(fit) {
  const M = ST.map; if (!M || !ST.ready || !ST.reg || !ST.vec) return; const rec = ST.rec, mf = stMeasure(rec.f); if (!mf) return; const F = mf.f;
  mlBase(M, ST.vec, ST.base, stLL, "st-fill");
  const mr = rec.r && F.geo === "poly" ? stMeasure({ fam: F.id, key: rec.r }) : null, { fc, sc } = stFeatures(F, mf, mr); ST.sc = sc;
  const rm = (id) => { if (M.getLayer(id)) M.removeLayer(id); }, rmS = (id) => { if (M.getSource(id)) M.removeSource(id); };
  ["st-ext", "st-fill", "st-pts", "st-ov-poly", "st-ov-lines", "st-ov-halo", "st-ov-pts"].forEach(rm); ["st-d", "st-ov-l", "st-ov-p", "st-ov-g"].forEach(rmS);
  M.addSource("st-d", { type: "geojson", data: fc });
  const col = sc ? stColExpr(sc, rec) : "#888";
  if (F.geo === "poly") {
    const d3 = rec.mode === "3d" && mr;
    M.addLayer({ id: "st-fill", type: "fill", source: "st-d", layout: { visibility: d3 ? "none" : "visible" }, paint: { "fill-color": col, "fill-opacity": rec.op, "fill-antialias": false } });
    M.addLayer({ id: "st-ext", type: "fill-extrusion", source: "st-d", layout: { visibility: d3 ? "visible" : "none" }, paint: { "fill-extrusion-color": col, "fill-extrusion-opacity": Math.min(0.95, rec.op + 0.07), "fill-extrusion-vertical-gradient": true, "fill-extrusion-height": ["*", ["coalesce", ["get", "h"], 0], F.cell_m * rec.exag * 0.6] } });
  } else {
    M.addLayer({ id: "st-pts", type: "circle", source: "st-d", paint: { "circle-color": col, "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 4, 13, 9], "circle-opacity": rec.op, "circle-stroke-color": "#ffffff", "circle-stroke-width": 0.8 } });
  }
  const on = ST.reg.ovs.filter((o) => rec.ov.includes(o.id)), polys = on.filter((o) => o.polys), lines = on.filter((o) => o.lines), pts = on.filter((o) => o.points && o.points.features.length);
  const tag = (fc2, o) => ({ type: "FeatureCollection", features: fc2.features.map((f) => ({ ...f, properties: { ...f.properties, c: o.color, sz: (typeof DP_SIZE !== "undefined" && DP_SIZE[o.id]) || 3.6, tip: `<b>${stEsc(f.properties.n || o.label)}</b><br><small>${stEsc(f.properties.k || o.label)}${f.properties.d ? " · " + stEsc(f.properties.d) : ""}</small>` } })) });
  const join = (arr, key) => ({ type: "FeatureCollection", features: arr.flatMap((o) => tag(o[key], o).features) });
  if (polys.length) { M.addSource("st-ov-g", { type: "geojson", data: join(polys, "polys") }); M.addLayer({ id: "st-ov-poly", type: "fill", source: "st-ov-g", paint: { "fill-color": ["get", "c"], "fill-opacity": 0.5, "fill-outline-color": "#ffffff" } }); }
  if (lines.length) { M.addSource("st-ov-l", { type: "geojson", data: join(lines, "lines") }); M.addLayer({ id: "st-ov-lines", type: "line", source: "st-ov-l", paint: { "line-color": ["get", "c"], "line-width": rec.emph ? 4 : 2.2, "line-opacity": 0.95 } }); }
  if (pts.length) {
    M.addSource("st-ov-p", { type: "geojson", data: join(pts, "points") });
    if (rec.emph) M.addLayer({ id: "st-ov-halo", type: "circle", source: "st-ov-p", paint: { "circle-color": "#ffffff", "circle-opacity": 0.28, "circle-radius": ["*", ["get", "sz"], 3.4] } });
    M.addLayer({ id: "st-ov-pts", type: "circle", source: "st-ov-p", paint: { "circle-color": ["get", "c"], "circle-radius": ["*", ["get", "sz"], rec.emph ? 1.9 : 1.15], "circle-stroke-color": "#ffffff", "circle-stroke-width": rec.emph ? 2.4 : 1.1 } });
  }
  ST.marks.forEach((m) => m.remove()); ST.marks = [];
  if (rec.names) on.forEach((o) => { const items = o.points ? o.points.features : []; if (items.length > 90) return; items.forEach((f) => { const el = document.createElement("div"); el.className = "bd-place st-name"; el.textContent = f.properties.n; el.style.color = o.color; el.style.textShadow = "0 0 3px #000,0 0 3px #000"; ST.marks.push(new maplibregl.Marker({ element: el, anchor: "top", offset: [0, 8] }).setLngLat(f.geometry.coordinates).addTo(M)); }); });
  if (fit) stFit();
}
function stShow(on) {
  document.body.classList.toggle("st-on", on); if (!on) return;
  stEnsureMap(); if (ST.map) { ST.map.resize(); if (ST.ready) stDraw(false); }
}

/* ---------- panel ---------- */
function stWords() {
  const rec = ST.rec, mf = stMeasure(rec.f); if (!mf) return ""; const mr = rec.r ? stMeasure({ fam: mf.f.id, key: rec.r }) : null, yr = mf.m.years ? mf.m.years[rec.f.yi] : null;
  const on = ST.reg.ovs.filter((o) => rec.ov.includes(o.id)).map((o) => `${o.label.toLowerCase()} (${o.count})`);
  return `${mf.f.geo === "poly" ? "Each square" : "Each dot"} is coloured by <b>${stEsc(mf.m.label.toLowerCase())}</b>${yr ? ` for <b>${stEsc(yr)}</b>` : ""}${mf.m.unit ? ` (${stEsc(mf.m.unit)})` : ""}, from the ${stEsc(mf.f.label.toLowerCase())}.` + (mr && rec.mode === "3d" ? ` Squares are raised by <b>${stEsc(mr.m.label.toLowerCase())}</b>.` : mr ? ` Raise by ${stEsc(mr.m.label.toLowerCase())} is set; tilt the map to see it.` : "") + (on.length ? ` On top: <b>${on.join(", ")}</b>${rec.emph ? ", emphasised" : ""}.` : " No places are highlighted yet.") + (mf.m.note ? ` <i>${stEsc(mf.m.note)}</i>` : "");
}
function stLegend() {
  const sc = ST.sc, rec = ST.rec, mf = stMeasure(rec.f); if (!sc || !mf) return `<p class="note">No values for this choice.</p>`;
  const cols = (ST_PAL[rec.pal] || ST_PAL.deep).slice(); if (rec.rev) cols.reverse();
  return `<div class="lgbar" style="height:10px;border-radius:5px;background:linear-gradient(90deg,${cols.join(",")});margin:8px 0 2px"></div><div class="lgends"><span>${stFmt(sc.lo, "")}</span><span>${stFmt(sc.mid, "")}</span><span>${stFmt(sc.hi, mf.m.unit)}</span></div><p class="note">${rec.rng === "full" ? "Full range." : "Colours span the 2nd to 98th percentile, so a few extremes do not wash out the rest."}${rec.mode === "3d" && rec.r ? " Heights are relative: the tallest squares are in the top 2% of the raise measure." : ""}</p>`;
}
function stRender() {
  const p = $("studioSec"); if (!p || p.hidden) return;
  if (ST.busy || !ST.reg) { p.innerHTML = `<p class="note">Loading what this city has…</p>`; return; }
  const rec = ST.rec, mf = stMeasure(rec.f); if (!mf) { ST.rec = stDefault(); return stRender(); } const F = mf.f, unc = stUnc(), nM = ST.reg.fams.reduce((a, f) => a + f.measures.length, 0);
  const famOpts = ST.reg.fams.map((f) => `<option value="${f.id}" ${f.id === F.id ? "selected" : ""}>${stEsc(f.label)}</option>`).join("");
  const groups = [...new Set(F.measures.map((m) => m.group))], meaOpts = (cur) => groups.map((g) => `<optgroup label="${stEsc(g)}">${F.measures.filter((m) => m.group === g).map((m) => `<option value="${stEsc(m.key)}" ${m.key === cur ? "selected" : ""}>${stEsc(m.label)}</option>`).join("")}</optgroup>`).join("");
  const raise = F.geo === "poly" ? `<h3>2 · Raise by (optional)</h3><select id="stRaise"><option value="">Flat: nothing raised</option>${meaOpts(rec.r)}</select>${rec.r ? `<div class="lab"><h3>Height</h3><output id="stExO">${rec.exag}×</output></div><input id="stEx" type="range" min="1" max="12" value="${rec.exag}" aria-label="Height scale">` : ""}<p class="note">Choose a measure to turn on 3D blocks. Tilt with two fingers, or right-click and drag.</p>` : `<h3>2 · Raise by</h3><p class="note">Dots cannot be raised. Choose a grid, building or night-light family to build 3D blocks.</p>`;
  const ovGroups = [...new Set(ST.reg.ovs.map((o) => o.group))], ovHtml = ovGroups.map((g) => `<div class="dgrp">${stEsc(g)}</div>` + ST.reg.ovs.filter((o) => o.group === g).map((o) => `<label class="dtog" title="${stEsc(o.note)}"><input type="checkbox" data-ov="${stEsc(o.id)}" ${rec.ov.includes(o.id) ? "checked" : ""}><i style="background:${o.color}"></i><span>${stEsc(o.label)}</span><small>${o.count.toLocaleString()}</small></label>`).join("")).join("");
  const okR = ST_RECIPES.map((R, i) => [R, i]).filter(([R]) => stRecipeOk(R));
  p.innerHTML = `<h3>Start from a recipe</h3><select id="stRecipe"><option value="">Choose a recipe…</option>${okR.map(([R, i]) => `<option value="${i}">${stEsc(R.name)}</option>`).join("")}</select>
    <h3>1 · Colour by</h3><select id="stFam">${famOpts}</select><select id="stMea" style="margin-top:6px">${meaOpts(rec.f.key)}</select>
    ${mf.m.years ? `<div class="lab"><h3>${mf.m.years.length > 1 ? "Year" : "Period"}</h3></div><select id="stYr">${mf.m.years.map((y, i) => `<option value="${i}" ${i === rec.f.yi ? "selected" : ""}>${stEsc(y)}</option>`).join("")}</select>` : ""}
    <div class="lab"><h3>Colours</h3></div><select id="stPal">${Object.keys(ST_PAL).map((k) => `<option value="${k}" ${k === rec.pal ? "selected" : ""}>${ST_PAL_NAME[k]}</option>`).join("")}</select>
    <label class="dtog"><input type="checkbox" id="stRev" ${rec.rev ? "checked" : ""}><span>Reverse colours</span></label><label class="dtog"><input type="checkbox" id="stFull" ${rec.rng === "full" ? "checked" : ""}><span>Use the full range, not 2nd to 98th percentile</span></label>
    <div id="stLeg">${stLegend()}</div>${raise}
    <h3>3 · Highlight places</h3><div class="bd-ov">${ovHtml}</div>
    <label class="dtog"><input type="checkbox" id="stEmph" ${rec.emph ? "checked" : ""}><span>Emphasise: bigger dots with a white ring</span></label><label class="dtog"><input type="checkbox" id="stNames" ${rec.names ? "checked" : ""}><span>Write names on the map (sets of up to 90 places)</span></label>
    <h3>4 · Map</h3><div class="lab"><h3>Fill opacity</h3><output id="stOpO">${Math.round(rec.op * 100)}%</output></div><input id="stOp" type="range" min="25" max="100" value="${Math.round(rec.op * 100)}"><label class="dtog"><input type="checkbox" id="stTilt" ${rec.mode === "3d" ? "checked" : ""}><span>Tilt the map (3D)</span></label>
    <h3>Your map in words</h3><p class="note" id="stWords">${stWords()}</p>
    <div style="display:flex;gap:8px;margin:8px 0"><button id="stCopy" class="mini" style="width:auto;padding:0 12px">Copy link to this map</button><button id="stReset" class="mini" style="width:auto;padding:0 12px">Reset</button></div>
    <details class="rt-about" id="stHelp" open><summary>How to use the Studio</summary><div class="note">
      <p><b>What it is.</b> A blank map you set up yourself. Every choice here comes from the data loaded for ${stEsc(S.meta.name || S.meta.key)}; nothing is a fixed list, so new data or layers appear on their own. Right now there are ${nM} things to colour or raise by and ${ST.reg.ovs.length} sets of places to highlight.</p>
      <p><b>1 · Colour by.</b> Pick a data family (the 1 km grid, the building grid, night-light pixels, or rent and purchase areas), then a measure and, where it has them, a year. Colours span the middle 96% of values so a few extremes do not wash out the rest.</p>
      <p><b>2 · Raise by.</b> Optional: pick a second measure from the same family and the squares become 3D blocks of that height, for example colour by density and raise by building height. Heights are relative, not metres.</p>
      <p><b>3 · Highlight places.</b> Tick SEZs, IT parks, metro, hospitals, malls, wards and more. Emphasise makes them large with a white ring; names writes labels for small sets. Hover or tap anything for its name and value.</p>
      <p><b>4 · Map.</b> Opacity lets the streets show through; Tilt turns the map to 3D. <b>Copy link</b> saves the whole recipe in the address so you can send or bookmark it.</p>
      <p><b>Reading it honestly.</b> Families have different cell sizes and years, so compare patterns, not exact numbers across families. Asking prices and rents are listings, night lights are not income, building heights are satellite estimates. Each measure's own caveat appears under "Your map in words".</p>
      <p><b>Not covered yet:</b> ${unc.length ? unc.map(stEsc).join(", ") + ". These tabs have no Studio adapter; see the top of web/studio.js." : "every tab in the explorer has something here."}</p></div></details>`;
  const on = (id, ev, fn) => { const e = $(id); if (e) e[ev] = fn; };
  on("stRecipe", "onchange", (e) => { if (e.target.value !== "") stApplyRecipe(+e.target.value); });
  on("stFam", "onchange", (e) => { const f = stFam(e.target.value), pk = stPick(f, f.id === "grid" ? "score:composite" : null), m = pk.m; ST.rec = { ...rec, f: { fam: f.id, key: m.key, yi: pk.yi }, r: null, mode: "2d", pal: m.diverging ? "diverging" : rec.pal === "diverging" ? "deep" : rec.pal }; stRefresh(true); });
  on("stMea", "onchange", (e) => { const m = F.measures.find((q) => q.key === e.target.value); ST.rec = { ...rec, f: { fam: F.id, key: m.key, yi: m.years ? Math.min(rec.f.yi, m.years.length - 1) : 0 }, pal: m.diverging ? "diverging" : rec.pal === "diverging" ? "deep" : rec.pal }; stRefresh(false); });
  on("stYr", "onchange", (e) => { ST.rec.f.yi = +e.target.value; stRefresh(false); });
  on("stPal", "onchange", (e) => { ST.rec.pal = e.target.value; stRefresh(false); }); on("stRev", "onchange", (e) => { ST.rec.rev = e.target.checked; stRefresh(false); }); on("stFull", "onchange", (e) => { ST.rec.rng = e.target.checked ? "full" : "fit"; stRefresh(false); });
  on("stRaise", "onchange", (e) => { ST.rec.r = e.target.value || null; ST.rec.mode = ST.rec.r ? "3d" : "2d"; stRefresh(true); });
  on("stEx", "oninput", (e) => { ST.rec.exag = +e.target.value; $("stExO").textContent = ST.rec.exag + "×"; stDraw(false); });
  on("stOp", "oninput", (e) => { ST.rec.op = +e.target.value / 100; $("stOpO").textContent = e.target.value + "%"; stDraw(false); });
  on("stTilt", "onchange", (e) => { ST.rec.mode = e.target.checked ? "3d" : "2d"; if (ST.map) ST.map.easeTo({ pitch: e.target.checked ? 55 : 0, bearing: e.target.checked ? -15 : 0, duration: 600 }); stDraw(false); });
  on("stEmph", "onchange", (e) => { ST.rec.emph = e.target.checked; stDraw(false); $("stWords").innerHTML = stWords(); }); on("stNames", "onchange", (e) => { ST.rec.names = e.target.checked; stDraw(false); });
  p.querySelectorAll("[data-ov]").forEach((c) => c.onchange = () => { const s = new Set(ST.rec.ov); c.checked ? s.add(c.dataset.ov) : s.delete(c.dataset.ov); ST.rec.ov = [...s]; stDraw(false); $("stWords").innerHTML = stWords(); });
  on("stCopy", "onclick", () => { history.replaceState(null, "", stHash()); const url = location.href; (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast("Link copied: it opens this exact map"), () => toast("The link is in the address bar")); });
  on("stReset", "onclick", () => { ST.rec = stDefault(); history.replaceState(null, "", location.pathname + location.search); stRefresh(true); });
}
function stRefresh(fit) { stDraw(!!fit); stRender(); }
const stOrigLoad = loadCity;
loadCity = async function (key) { await stOrigLoad(key); ST.reg = null; ST.loadedCity = null; if (ST.tab) { await stOpen(); } };
async function stOpen() {
  if (!ST.reg || ST.loadedCity !== S.meta.key) { ST.busy = true; if (typeof uiSync === "function") uiSync(); await stBuild(); }
  stShow(true); if (typeof uiSync === "function") uiSync(); if (ST.ready) stDraw(true);
}
