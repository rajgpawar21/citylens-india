"use strict";
/* Future tab: a year slider over developments. Past years come from OpenStreetMap history snapshots (2014-2026; see the disclaimer: mapped year, not build year) with
 * a satellite built-up growth layer (Google Open Buildings 2.5D Temporal, 2016-2023) as an independent check; years after 2026 show only what is already in the
 * pipeline (mapped as under construction or proposed) plus the official tender list where we have one (Pune Metro). It is NOT a forecast and there is no Future Score yet.
 * Data: web/data/<city>/future_history.json (scripts/build_future_history.py + future_ob_crosscheck.py), web/data/<city>/future_projects.json (scripts/build_future_projects.py). */
const FU = { major: true, playT: null, areas: null, tend: true, tg: null, tab: false, map: null, ready: false, doc: null, proj: null, city: null, base: { marks: [] }, vec: null, busy: false, year: 2026, plan: null, on: { work: true, living: true, transport: true, pipe: true, plan: true }, sat: false, ways: false, pop: null };
const FU_G = {
  work: ["Work and industry", "#5fa0ff", ["office_building", "it_park", "industrial_building", "industrial_land", "commercial_land", "retail_land"]],
  living: ["Living and services", "#f0a35e", ["apartments", "hospital", "university", "mall"]],
  transport: ["Transport", "#2ec4b6", ["metro_station", "metro_line", "rail_station", "flyover", "airport_terminal"]],
  pipe: ["Under construction or proposed (OpenStreetMap)", "#ff8fab", ["under_construction", "proposed"]],
  plan: ["Announced IT parks, SEZs and offices (news, Gazette)", "#ffd24a", []],
};
const FU_MAJOR = new Set(["office_building", "it_park", "hospital", "university", "mall", "metro_station", "rail_station", "airport_terminal", "flyover"]);   // shown by default; the rest (apartments, small buildings, land) on request
const FU_CONF = { official: "Official: tender or Gazette", news: "News or developer page", map: "Map only (OpenStreetMap)" };
const fuConf = (it) => (it.sources || []).some((q) => /\.gov\.in|nic\.in/.test(q.u)) ? FU_CONF.official : FU_CONF.news;
const FU_CAT = {}; Object.entries(FU_G).forEach(([g, v]) => v[2].forEach((c) => (FU_CAT[c] = g)));
const fuEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FU_CAPTION = { office_building: "office building", it_park: "IT park / business park", industrial_building: "industrial building", industrial_land: "industrial land", commercial_land: "commercial land", retail_land: "retail land", apartments: "apartments", hospital: "hospital", university: "university or college", mall: "mall", metro_station: "metro station", metro_line: "metro line", rail_station: "rail station", flyover: "flyover / bridge", airport_terminal: "airport", under_construction: "under construction", proposed: "proposed" };
async function fuLoad() {
  const key = S.meta.key; if (FU.city === key && (FU.doc || FU.doc === false)) return; FU.busy = true; if (typeof uiSync === "function") uiSync();
  try {
    FU.doc = await getJSON("data/" + key + "/future_history.json").catch(() => false); FU.proj = await getJSON("data/" + key + "/future_projects.json").catch(() => null);
    FU.plan = await getJSON("data/" + key + "/future_planned.json").catch(() => null); if (!FU.doc && FU.plan) FU.doc = { objects: [], snapshots: [2014], disclaimer: "The development timeline from map history is not built for this city yet; only announced developments are shown. Announced items are news and government notices, not verified on site, and their places are approximate.", planned_only: true };
    FU.tg = await getJSON("data/" + key + "/future_tenders_geo.json").catch(() => null); const rf = await getJSON("data/" + key + "/rent.full.json").catch(() => null); FU.areas = rf ? rf.areas.filter((a) => a.x != null).map((a) => ({ n: a.name, x: a.x, y: a.y })) : null; FU.vec = await getJSON("data/" + key + "/vector.json").catch(() => null); FU.city = key;
  } finally { FU.busy = false; }
}
function fuVisible(o, y) {
  const g = FU_CAT[o.c]; if (!g || !FU.on[g]) return null; if (FU.major && g !== "pipe" && !FU_MAJOR.has(o.c)) return null;
  if (y <= 2026) return o.y0 <= y && o.y1 >= y ? g : null;
  if (g === "pipe") return o.y1 >= 2026 ? g : null;   // still in the newest snapshot
  return o.y1 >= 2026 ? g : null;
}
function fuFeatures() {
  const y = FU.year, feats = [];
  for (const o of FU.doc.objects) { const g = fuVisible(o, y); if (!g) continue; if (!FU.ways && (o.c === "metro_line" || o.c === "expressway")) continue;
    const isNew = y <= 2026 && o.y0 === y && !o.before, future = y > 2026 && g === "pipe";
    feats.push({ type: "Feature", properties: { g, c: o.c, new: isNew ? 1 : 0, fut: future ? 1 : 0, tip: `<b>${fuEsc(o.n || FU_CAPTION[o.c])}</b><br>${fuEsc(FU_CAPTION[o.c])}<br>${o.before ? "already on the map in " + FU.doc.snapshots[0] : "first on the map in " + o.y0}${o.sd ? "<br>start date tag: " + fuEsc(o.sd) : ""}<br><small>Source: ${FU_CONF.map}</small>` }, geometry: { type: "Point", coordinates: [o.ln, o.la] } }); }
  if (FU.plan && FU.on.plan) for (const it of FU.plan.items) { if (y < it.year_from) continue;
    const links = it.sources.map((q) => `<a href="${fuEsc(q.u)}" target="_blank" rel="noopener">${fuEsc(q.t)}</a>`).join("<br>");
    for (const pt of it.points) feats.push({ type: "Feature", properties: { g: "plan", c: it.kind, new: it.year_from === y ? 1 : 0, fut: 1, plan: 1, tip: `<b>${fuEsc(it.name)}</b><br>${fuEsc(it.stage)}${it.completion ? "<br>advertised completion: " + it.completion : "<br>completion date not announced"}<br><small>${fuEsc(fuConf(it))}.</small><br><small>${fuEsc(pt.n)} · ${fuEsc(it.loc_quality)}</small><br>${fuEsc(it.summary)}<br>${links}` }, geometry: { type: "Point", coordinates: pt.ll } }); }
  return { type: "FeatureCollection", features: feats };
}
function fuSat() {
  const ob = FU.doc && FU.doc.ob; if (!FU.sat || !ob) return { type: "FeatureCollection", features: [] };
  const yi = Math.max(0, Math.min(ob.years.length - 1, FU.year - ob.years[0])), feats = [];
  for (const c of ob.cells) { const base = Math.max(c.n[0], 50), gr = (c.n[yi] - c.n[0]) / base, [lo, la] = c.c, h = 0.005;
    feats.push({ type: "Feature", properties: { gr: Math.max(0, Math.min(3, gr)), tip: `Built-up growth since ${ob.years[0]}: ${(gr * 100).toFixed(0)}%<br>${c.n[0]} to ${c.n[yi]} buildings in this 1 km cell` }, geometry: { type: "Polygon", coordinates: [[[lo - h, la - h], [lo + h, la - h], [lo + h, la + h], [lo - h, la + h], [lo - h, la - h]]] } }); }
  return { type: "FeatureCollection", features: feats };
}
function fuEnsureMap() {
  if (FU.map || !window.maplibregl) return; const light = document.documentElement.dataset.theme === "light";
  FU.map = new maplibregl.Map({ container: "fmap", center: S.meta.lonlat0, zoom: 10.3, attributionControl: false, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": light ? "#f2f0ea" : "#0e1116" } }] } });
  FU.map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "bottom-right"); FU.map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");
  FU.map.on("load", () => { FU.ready = true; fuDraw(true); }); FU.pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  FU.map.on("mousemove", (e) => { const ls = ["fu-pts", "fu-sat"].filter((l) => FU.map.getLayer(l)), f = FU.map.queryRenderedFeatures(e.point, { layers: ls })[0]; FU.map.getCanvas().style.cursor = f ? "pointer" : ""; if (FU.pinned) return; if (f) FU.pop.setLngLat(e.lngLat).setHTML(f.properties.tip).addTo(FU.map); else FU.pop.remove(); });
  FU.map.on("click", (e) => { const f = FU.map.queryRenderedFeatures(e.point, { layers: ["fu-tp", "fu-pts"].filter((l) => FU.map.getLayer(l)) })[0]; if (f && f.layer.id === "fu-tp") { const q = f.properties; FU.pinned = true; FU.pop.setLngLat(e.lngLat).setHTML(`<b>${fuEsc(q.no)}</b> · ${fuEsc(q.k)} · ${fuEsc(q.st)} · ${fuEsc(q.y)}<br>${fuEsc(q.w)}<br><small>Place: ${fuEsc(q.pl)} (found by name in the tender text; approximate). Source: ${FU_CONF.official}</small>`).addTo(FU.map); } else if (f) { FU.pinned = true; FU.pop.setLngLat(e.lngLat).setHTML(f.properties.tip).addTo(FU.map); } else { FU.pinned = false; FU.pop.remove(); } });
}
function fuTenders() {
  const pts = [], lines = []; if (FU.tg && FU.tend) for (const t of FU.tg.tenders) { if (t.year > FU.year) continue; const open = t.stage === "open" ? 1 : 0, p = { no: t.no, y: t.year, k: t.class, st: t.stage, open, w: t.work };
    if (t.line) lines.push({ type: "Feature", properties: p, geometry: { type: "LineString", coordinates: t.line } });
    t.places.forEach((q) => pts.push({ type: "Feature", properties: Object.assign({ pl: q.n }, p), geometry: { type: "Point", coordinates: [q.ln, q.la] } })); }
  return [{ type: "FeatureCollection", features: lines }, { type: "FeatureCollection", features: pts }];
}
function fuXY(la, ln) { const [lo0, la0] = S.meta.lonlat0; return [(ln - lo0) * 111.32 * Math.cos(la0 * Math.PI / 180), (la - la0) * 110.574]; }
function fuTop() {   // where is growth happening: new major developments per locality in the chosen year and the year before (map history), or the pipeline after 2026
  if (!FU.doc || !FU.areas || !FU.areas.length) return "";
  const y = FU.year, cnt = new Map(), types = new Map(), add = (x, y2, c) => { let b = null, bd = 9; for (const a of FU.areas) { const d = Math.hypot(a.x - x, a.y - y2); if (d < bd) { bd = d; b = a; } } if (!b || bd > 3) return; cnt.set(b, (cnt.get(b) || 0) + 1); const t = types.get(b) || {}; t[c] = (t[c] || 0) + 1; types.set(b, t); };
  for (const o of FU.doc.objects) { if (!FU_MAJOR.has(o.c) && FU_CAT[o.c] !== "pipe") continue; const ok = y <= 2026 ? (!o.before && o.y0 >= y - 1 && o.y0 <= y && FU_CAT[o.c] !== "pipe") : (FU_CAT[o.c] === "pipe" && o.y1 >= 2026); if (ok) { const [x, yy] = fuXY(o.la, o.ln); add(x, yy, o.c); } }
  if (y > 2026 && FU.plan) for (const it of FU.plan.items) for (const pt of it.points) { const [x, yy] = fuXY(pt.ll[1], pt.ll[0]); add(x, yy, "announced"); }
  const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); if (!top.length) return "";
  const cap = (c) => c === "announced" ? "announced project" : (FU_CAPTION[c] || c);
  return `<div class="dgrp">${y <= 2026 ? `Top 10 areas by new major developments, ${y - 1} to ${y}` : `Top 10 areas by what is in the pipeline for ${y}`}</div>` + `<ol style="margin:4px 0 8px 18px;padding:0">` + top.map(([a, n]) => { const t = Object.entries(types.get(a)).sort((p, q) => q[1] - p[1]).slice(0, 2).map(([c, k]) => `${k} ${cap(c)}`).join(", "); return `<li style="margin:2px 0"><a href="#" class="fuGo" data-x="${a.x}" data-y="${a.y}"><b>${fuEsc(a.n)}</b></a> <small>${n} (${fuEsc(t)})</small></li>`; }).join("") + `</ol><p class="note" style="margin:0 0 8px">Counts come from OpenStreetMap, so they partly show where people mapped more. Only major items count: offices, IT parks, hospitals, universities, malls, stations, flyovers.</p>`;
}
function fuBindTop() { document.querySelectorAll(".fuGo").forEach((a) => (a.onclick = (e) => { e.preventDefault(); const [lo0, la0] = S.meta.lonlat0, x = +a.dataset.x, y = +a.dataset.y; FU.map.flyTo({ center: [lo0 + x / (111.32 * Math.cos(la0 * Math.PI / 180)), la0 + y / 110.574], zoom: 13.5 }); })); }
function fuPlay() {
  if (FU.playT) { clearInterval(FU.playT); FU.playT = null; const b = $("fuPlay"); if (b) b.textContent = "Play"; return; }
  if (FU.year >= 2032) FU.year = 2014; const b = $("fuPlay"); if (b) b.textContent = "Pause";
  FU.playT = setInterval(() => { FU.year++; const sl = $("fuY"); if (sl) { sl.value = FU.year; $("fuYO").textContent = FU.year; } else { clearInterval(FU.playT); FU.playT = null; return; } fuDraw(false); fuStatus(); const t = $("fuTop"); if (t) { t.innerHTML = fuTop(); fuBindTop(); } if (FU.year >= 2032) { clearInterval(FU.playT); FU.playT = null; const pb = $("fuPlay"); if (pb) pb.textContent = "Play"; } }, 1100);
}
function fuDraw(fit) {
  const M = FU.map; if (!M || !FU.ready || !FU.doc) return; if (FU.vec) mlBase(M, FU.vec, FU.base, stLL, "fu-sat");
  const set = (id, data, layer) => { if (M.getSource(id)) M.getSource(id).setData(data); else { M.addSource(id, { type: "geojson", data }); M.addLayer(layer); } };
  const col = ["match", ["get", "g"], ...Object.entries(FU_G).flatMap(([g, v]) => [g, v[1]]), "#ccc"];
  set("fu-sat", fuSat(), { id: "fu-sat", type: "fill", source: "fu-sat", paint: { "fill-color": ["interpolate", ["linear"], ["get", "gr"], 0, "#1b2a3a", 0.5, "#2a7f8e", 1.5, "#f2c14e", 3, "#ff5a36"], "fill-opacity": 0.55 } });
  const tt = fuTenders();
  set("fu-tl", tt[0], { id: "fu-tl", type: "line", source: "fu-tl", paint: { "line-color": "#ff6b6b", "line-width": 2.5, "line-dasharray": [2, 1.5], "line-opacity": 0.85 } });
  set("fu-tp", tt[1], { id: "fu-tp", type: "circle", source: "fu-tp", paint: { "circle-color": ["case", ["==", ["get", "open"], 1], "#ffffff", "#ff6b6b"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 3, 14, 6], "circle-stroke-color": "#ff6b6b", "circle-stroke-width": 1.5, "circle-opacity": 0.95 } });
  set("fu-pts", fuFeatures(), { id: "fu-pts", type: "circle", source: "fu-pts", paint: { "circle-color": col, "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, ["case", ["==", ["get", "plan"], 1], 6, ["==", ["get", "new"], 1], 3.4, 1.8], 14, ["case", ["==", ["get", "plan"], 1], 12, ["==", ["get", "new"], 1], 7, 4]], "circle-opacity": ["case", ["==", ["get", "new"], 1], 1, ["==", ["get", "plan"], 1], 0.9, 0.5], "circle-stroke-color": ["case", ["==", ["get", "fut"], 1], "#fff", "#0e1116"], "circle-stroke-width": ["case", ["==", ["get", "fut"], 1], 1.6, ["==", ["get", "new"], 1], 1, 0.3] } });
  if (fit) { const pts = FU.doc.objects.length ? FU.doc.objects.map((o) => [o.ln, o.la]) : ((FU.plan && FU.plan.items) || []).flatMap((i) => i.points.map((q) => q.ll)), xs = pts.map((q) => q[0]).sort((a, b) => a - b), ys = pts.map((q) => q[1]).sort((a, b) => a - b), q = (a, f) => a[Math.floor(f * (a.length - 1))]; if (xs.length) M.fitBounds([[q(xs, 0.03) - 0.02, q(ys, 0.03) - 0.02], [q(xs, 0.97) + 0.02, q(ys, 0.97) + 0.02]], { padding: UI.mobile ? { top: 70, bottom: 300, left: 20, right: 20 } : { top: 60, bottom: 40, left: 380, right: 40 }, duration: 0 }); }
}
function fuShow(on) { document.body.classList.toggle("fu-on", on); if (!on) return; fuEnsureMap(); if (FU.map) { FU.map.resize(); if (FU.ready) fuDraw(false); } }
function fuPlanned() {
  const P = FU.plan; if (!P) return ""; const y = FU.year, vis = P.items.filter((i) => y >= i.year_from);
  return `<h3>Announced IT parks, SEZs and offices</h3><p class="note">${fuEsc(P.note)}</p>` + vis.map((i) => `<div style="margin:0 0 8px"><b>${fuEsc(i.name)}</b> <small>[${fuEsc(fuConf(i))}] ${fuEsc(i.stage)}${i.completion ? " · advertised " + i.completion : ""}</small><br>${fuEsc(i.summary)}<br>${i.sources.map((q) => `<a href="${fuEsc(q.u)}" target="_blank" rel="noopener">${fuEsc(q.t)}</a>`).join(" · ")}</div>`).join("") +
    ((P.market || []).length ? `<div class="dgrp">Office supply, market reports</div>` : "") + (P.market || []).map((m) => `<p class="note" style="margin:3px 0">${fuEsc(m.t)}. <a href="${fuEsc(m.u)}" target="_blank" rel="noopener">${fuEsc(m.s)}</a></p>`).join("");
}
function fuPipeline() {
  const P = FU.proj; if (!P) return ""; const rel = P.tenders.filter((t) => t.growth_relevant && t.class !== "operations" && (t.stage === "open" || (t.year >= 2025 && t.stage !== "archive"))).slice(0, 14);
  const byYear = {}; P.tenders.filter((t) => t.growth_relevant && t.year).forEach((t) => (byYear[t.year] = (byYear[t.year] || 0) + 1));
  return `<h3>Official pipeline: Pune Metro tenders</h3><p class="note">${P.n} tenders read from the Maha-Metro notices. Growth-relevant tenders by year: ${Object.keys(byYear).sort().map((y) => `${y}: ${byYear[y]}`).join(", ")}. Tenders are intent, not finished lines, and are not on the map yet (the notices do not carry coordinates).</p>` +
    `<div class="bd-ov" style="max-height:220px;overflow:auto">` + rel.map((t) => `<div style="margin:0 0 7px"><b>${fuEsc(t.no.split(" ")[0])}</b> <small>${fuEsc(t.class)} · ${fuEsc(t.stage)}${t.opening ? " · opens " + fuEsc(t.opening) : ""}</small><br>${fuEsc(t.work.slice(0, 170))}${t.work.length > 170 ? "…" : ""}</div>`).join("") + `</div>`;
}
function fuRender() {
  const p = $("futureSec"); if (!p || p.hidden) return;
  if (FU.busy) { p.innerHTML = `<p class="note">Loading…</p>`; return; }
  if (!FU.doc) { p.innerHTML = `<h3>Future</h3><p class="note">The development timeline is not built for this city yet. Pune and Bengaluru have it; the other cities follow.</p>`; return; }
  const y = FU.year, d = FU.doc, vis = fuFeatures().features, cnt = {}; vis.forEach((f) => (cnt[f.properties.g] = (cnt[f.properties.g] || 0) + 1));
  const nNew = vis.filter((f) => f.properties.new).length;
  const note = y <= 2026 ? `Showing what was on the map by ${y}; <b>bright dots appeared in ${y}</b>.` : `Year ${y} is after the data. The map shows only what is already in the pipeline (<b>white-ringed dots</b>: mapped as under construction or proposed). This is not a forecast.`;
  p.innerHTML = `<h3>Future</h3><div class="lab"><h3>Year</h3><output id="fuYO">${y}</output></div><input id="fuY" type="range" min="2014" max="2032" step="1" value="${y}" style="width:100%"><button id="fuPlay" class="btn" type="button" style="margin:4px 0">${FU.playT ? "Pause" : "Play"}</button><div class="lgends"><span>2014</span><span>map data to 2026</span><span>2032</span></div><p class="note" id="fuNote">${note}${nNew ? ` ${nNew} new this year.` : ""}</p>` +
    `<div id="fuTop">${fuTop()}</div><div class="dgrp">Show</div><label class="dtog"><input type="checkbox" id="fuMajor" ${FU.major ? "checked" : ""}> Major items only (offices, IT parks, hospitals, universities, malls, stations). Untick for every mapped building</label><p class="note" style="margin:2px 0 6px">How sure are we: <b>Official</b> = tender or Gazette. <b>News</b> = news or developer page. <b>Map only</b> = seen in OpenStreetMap, not confirmed.</p>` + Object.entries(FU_G).map(([g, v]) => `<label class="dtog"><input type="checkbox" data-g="${g}" ${FU.on[g] ? "checked" : ""}> <i style="background:${v[1]};width:10px;height:10px;border-radius:50%;display:inline-block"></i> ${v[0]} <small data-cnt="${g}">${cnt[g] || 0}</small></label>`).join("") +
    (FU.tg ? `<label class="dtog"><input type="checkbox" id="fuTend" ${FU.tend ? "checked" : ""}> <i style="background:#ff6b6b;width:10px;height:10px;border-radius:50%;display:inline-block"></i> Pune Metro tenders (${FU.tg.n}; red dashes join neighbouring named places)</label>` : "") +
    `<label class="dtog"><input type="checkbox" id="fuWays" ${FU.ways ? "checked" : ""}> Metro lines and expressways (many segments)</label>` +
    (d.ob ? `<label class="dtog"><input type="checkbox" id="fuSat" ${FU.sat ? "checked" : ""}> Satellite built-up growth since 2016 (colour map, to 2023)</label>${FU.sat ? `<div class="lgbar" style="height:9px;border-radius:5px;background:linear-gradient(90deg,#1b2a3a,#2a7f8e,#f2c14e,#ff5a36);margin:6px 0 2px"></div><div class="lgends"><span>no growth</span><span>+150%</span><span>+300% or more</span></div>` : ""}` : "") +
    `<div class="note" id="fuDisc" style="border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin:10px 0"><b>Read this first.</b> ${fuEsc(d.disclaimer || "")}</div>` +
    (d.crosscheck ? `<p class="note">Check against satellite: where OpenStreetMap shows new hospitals, apartments and offices, the satellite also shows building growth (rank correlation ${["hospital", "apartments", "office_building"].filter((c) => d.crosscheck[c]).map((c) => FU_CAPTION[c] + " " + d.crosscheck[c].spearman_vs_satellite_growth).join(", ")}), but it is a loose match.</p>` : "") +
    fuPlanned() + fuPipeline() + `<p class="note">Sources: OpenStreetMap contributors (ODbL), Google Open Buildings 2.5D Temporal (CC BY 4.0), Maha-Metro tender notices. Not yet built: the Future Score and colour-map of score growth.</p>`;
  $("fuY").oninput = (e) => { FU.year = +e.target.value; $("fuYO").textContent = FU.year; fuDraw(false); fuStatus(); const t = $("fuTop"); if (t) { t.innerHTML = fuTop(); fuBindTop(); } };
  $("fuPlay").onclick = fuPlay; const mj = $("fuMajor"); if (mj) mj.onchange = () => { FU.major = mj.checked; fuDraw(false); fuRender(); }; fuBindTop();
  p.querySelectorAll("input[data-g]").forEach((c) => (c.onchange = () => { FU.on[c.dataset.g] = c.checked; fuDraw(false); fuRender(); }));
  const tg = $("fuTend"); if (tg) tg.onchange = () => { FU.tend = tg.checked; fuDraw(false); };
  const w = $("fuWays"); if (w) w.onchange = () => { FU.ways = w.checked; fuDraw(false); fuRender(); };
  const s = $("fuSat"); if (s) s.onchange = () => { FU.sat = s.checked; fuDraw(false); fuRender(); };
}
function fuStatus() {
  const y = FU.year, vis = fuFeatures().features, cnt = {}; vis.forEach((f) => (cnt[f.properties.g] = (cnt[f.properties.g] || 0) + 1)); const nNew = vis.filter((f) => f.properties.new).length;
  document.querySelectorAll("#futureSec small[data-cnt]").forEach((e) => (e.textContent = cnt[e.dataset.cnt] || 0));
  const n = $("fuNote"); if (n) n.innerHTML = (y <= 2026 ? `Showing what was on the map by ${y}; <b>bright dots appeared in ${y}</b>.` : `Year ${y} is after the data. The map shows only what is already in the pipeline (<b>white-ringed dots</b>: mapped as under construction or proposed). This is not a forecast.`) + (nNew ? ` ${nNew} new this year.` : "");
}
const fuOrigLoad = loadCity;
loadCity = async function (key) { await fuOrigLoad(key); FU.doc = null; FU.city = null; FU.proj = null; FU.plan = null; FU.tg = null; if (FU.tab) { await fuOpen(); } };
async function fuOpen() { await fuLoad(); fuShow(true); if (typeof uiSync === "function") uiSync(); if (FU.ready) fuDraw(true); }
