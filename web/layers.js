"use strict";
/* Data points: every named thing the scores are built from can be switched on as dots on the map, with a hover
 * label and a search box. Points come from web/data/<city>/points.json (scripts/export_points.py); metro lines and
 * railway stations come from the vector/proximity files. Loaded after corridors.js. */
const DP = {
  data: null, on: new Set(), hits: [], focus: null, items: [], metroOn: true,
  builtin: [
    { id: "metro", label: "Metro lines and stations", group: "Transport", color: "#2ec4b6", builtin: true },
    { id: "rail", label: "Railway stations", group: "Transport", color: "#b39ddb", builtin: true },
    { id: "corridors", label: "Corridor bands", group: "Boundaries", color: "#ffd166", builtin: true },
  ],
};
const DP_SHAPE = { sez: "diamond", hubs: "ring", airports: "plane", hospitals: "plus", education: "square", malls: "circle" };
const DP_SIZE = { sez: 6.5, hubs: 8, airports: 9, malls: 4.2, cinemas: 3.6, hospitals: 3.6, education: 3, workland: 4, offices: 2.6, dining: 1.9, nightlife: 2.6, parks: 3 };

function dpLayers() {   // layers present in this city, built-ins first
  const out = []; const hasMetro = !!(P.data && P.data.lines && P.data.lines.length);
  for (const b of DP.builtin) {
    if (b.id === "metro" && !hasMetro) continue;
    if (b.id === "rail" && !(S.vec && S.vec.stations.some((s) => !s.m))) continue;
    if (b.id === "corridors" && !CR.data) continue;
    out.push(b);
  }
  if (DP.data) for (const l of DP.data.layers) out.push(l);
  return out;
}
function dpCount(l) { return l.builtin ? (l.id === "metro" ? S.vec.stations.filter((s) => s.m).length : l.id === "rail" ? S.vec.stations.filter((s) => !s.m).length : CR.data.corridors.length) : l.items.length; }
function dpIsOn(id) { return id === "metro" ? DP.metroOn : id === "corridors" ? CR.on : DP.on.has(id); }
function dpSet(id, v) {
  if (id === "metro") DP.metroOn = v; else if (id === "corridors") { CR.on = v; if (v) crRender(); } else if (v) DP.on.add(id); else DP.on.delete(id);
  dpLegend(); requestDraw(); if (typeof uiSync === "function") uiSync();
}
function dpBuildMenu() {
  const box = $("dataList"); if (!box) return;
  const layers = dpLayers(), groups = [...new Set(layers.map((l) => l.group))];
  box.innerHTML = groups.map((g) => `<div class="dgrp">${g}</div>` + layers.filter((l) => l.group === g).map((l) =>
    `<label class="dtog" title="${(l.note || "").replace(/"/g, "&quot;")}"><input type="checkbox" data-id="${l.id}" ${dpIsOn(l.id) ? "checked" : ""}><i style="background:${l.color}"></i><span>${l.label}</span><small>${dpCount(l).toLocaleString()}</small></label>`).join("")).join("");
  box.querySelectorAll("input").forEach((c) => c.onchange = () => dpSet(c.dataset.id, c.checked));
}
function dpLegend() {
  const on = dpLayers().filter((l) => dpIsOn(l.id) && l.id !== "metro" && l.id !== "corridors");
  const el = $("ptLegend"); if (!el) return;
  el.hidden = !on.length;
  el.innerHTML = on.map((l) => `<span><i style="background:${l.color}"></i>${l.label}</span>`).join("");
  const n = DP.on.size; const b = $("dataBtn"); if (b) b.firstChild.textContent = n ? `Data points (${n}) ` : "Data points ";
}
function dpIndex() {   // search index: named points, places, stations, corridors
  const it = [];
  if (DP.data) for (const l of DP.data.layers) l.items.forEach((p, k) => { if (p[2]) it.push({ n: p[2], x: p[0], y: p[1], kind: l.label, layer: l.id, k }); });
  for (const p of S.vec.places) if (p.r <= 2) it.push({ n: p.n, x: p.x, y: p.y, kind: "Place" });
  for (const s of S.vec.stations) it.push({ n: s.n, x: s.x, y: s.y, kind: s.m ? "Metro station" : "Railway station", layer: s.m ? "metro" : "rail" });
  if (CR.data) for (const c of CR.data.corridors) { const m = c.spine[(c.spine.length / 2) | 0]; it.push({ n: c.name, x: m[0], y: m[1], kind: "Corridor", layer: "corridors" }); }
  DP.items = it;
}
function dpSearch(q) {
  q = q.trim().toLowerCase(); if (q.length < 2) return [];
  const hit = [];
  for (const it of DP.items) { const i = it.n.toLowerCase().indexOf(q); if (i >= 0) hit.push({ it, s: (i === 0 ? 0 : 1) + (it.kind === "Place" || it.kind === "Corridor" ? -0.5 : 0) + it.n.length / 200 }); }
  hit.sort((a, b) => a.s - b.s);
  const seen = new Set(), out = [];
  for (const h of hit) { const key = h.it.n + h.it.kind; if (seen.has(key)) continue; seen.add(key); out.push(h.it); if (out.length >= 8) break; }
  return out;
}
function dpGoto(it) {
  if (it.layer && dpLayers().some((l) => l.id === it.layer) && it.layer !== "corridors") { dpSet(it.layer, true); dpBuildMenu(); }
  if (it.layer === "corridors") { CR.sel = CR.data.corridors.find((c) => c.name === it.n).id; dpSet("corridors", true); crRender(); }
  DP.focus = { x: it.x, y: it.y, t: performance.now() }; flyTo(it.x, it.y, Math.max(S.view.k, 70));
  const pulse = () => { requestDraw(); if (performance.now() - DP.focus.t < 5000) requestAnimationFrame(pulse); }; pulse();
}

/* ---------- drawing ---------- */
function dpShape(shape, sx, sy, r) {
  ctx.beginPath();
  if (shape === "diamond") { ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r, sy); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r, sy); ctx.closePath(); }
  else if (shape === "square") ctx.rect(sx - r, sy - r, 2 * r, 2 * r);
  else if (shape === "plus") { const t = r * 0.38; ctx.rect(sx - t, sy - r, 2 * t, 2 * r); ctx.rect(sx - r, sy - t, 2 * r, 2 * t); }
  else ctx.arc(sx, sy, r, 0, 6.283);
}
function dpDraw() {
  DP.hits = [];
  const zoom = Math.min(1.8, Math.max(0.8, S.view.k / 40));
  const view = { x0: -40, y0: -40, x1: S.W + 40, y1: S.H + 40 };
  if (DP.on.has("rail") && S.vec) {
    ctx.fillStyle = "#b39ddb"; ctx.strokeStyle = COL.bg; ctx.lineWidth = 1.2;
    S.vec.stations.forEach((s, k) => {
      if (s.m) return; warp(s.x, s.y); const sx = toSX(WX), sy = toSY(WY);
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) return;
      dpShape("square", sx, sy, 4 * zoom); ctx.fill(); ctx.stroke(); DP.hits.push([sx, sy, 6, "rail", k, s.n, "Railway station", ""]);
    });
  }
  if (!DP.data) return;
  for (const l of DP.data.layers) {
    if (!DP.on.has(l.id)) continue;
    const shape = DP_SHAPE[l.id] || "circle", base = (DP_SIZE[l.id] || 3) * zoom, dense = l.items.length > 1500;
    ctx.fillStyle = l.color; ctx.strokeStyle = "rgba(10,15,28,.9)"; ctx.lineWidth = shape === "circle" && base < 3 ? 0 : 1.1;
    ctx.globalAlpha = dense ? 0.72 : 0.92;
    const items = l.items;
    for (let k = 0; k < items.length; k++) {
      const p = items[k]; warp(p[0], p[1]); const sx = toSX(WX), sy = toSY(WY);
      if (sx < view.x0 || sx > view.x1 || sy < view.y0 || sy > view.y1) continue;
      let r = base;
      if (l.id === "offices") r = base * Math.min(2.6, 0.8 + Math.sqrt(p[3] / 150));
      else if (l.id === "workland") r = base * Math.min(3, 0.8 + Math.sqrt(p[3]) / 5);
      else if (l.id === "hubs") r = base * Math.min(1.8, 0.9 + p[3] / 90000);
      if (l.id === "airports") { ctx.globalAlpha = 1; ctx.font = `${Math.round(18 * zoom)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3; ctx.strokeStyle = "#0a0f1c"; ctx.strokeText("✈", sx, sy); ctx.fillText("✈", sx, sy); ctx.globalAlpha = dense ? 0.72 : 0.92; }
      else if (shape === "ring") { dpShape("circle", sx, sy, r); ctx.fill(); ctx.stroke(); ctx.save(); ctx.strokeStyle = l.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, r + 4, 0, 6.283); ctx.stroke(); ctx.restore(); }
      else { dpShape(shape, sx, sy, r); ctx.fill(); if (ctx.lineWidth) ctx.stroke(); }
      DP.hits.push([sx, sy, Math.max(r, 6), l.id, k, p[2], l.label, p[3]]);
    }
    ctx.globalAlpha = 1;
  }
  if (DP.focus) {
    const age = performance.now() - DP.focus.t; if (age < 5000) { warp(DP.focus.x, DP.focus.y); const sx = toSX(WX), sy = toSY(WY), r = 10 + 8 * ((age % 900) / 900);
      ctx.strokeStyle = COL.text; ctx.lineWidth = 2.2; ctx.globalAlpha = 1 - (age % 900) / 1200; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.stroke(); ctx.globalAlpha = 1; }
  }
}
const dpOrigMetro = drawMetro;
drawMetro = function () { if (DP.metroOn) dpOrigMetro(); };
const dpOrigLabels = drawLabels;
drawLabels = function () { dpOrigLabels(); if (S.lens === "prox" && P.data) dpDraw(); else if (DP.on.size && S.cells) dpDraw(); };

/* ---------- hover over a point wins over hover over a cell ---------- */
function dpDescribe(h) {
  const [, , , id, k, name, label, val] = h;
  let extra = "";
  if (id === "offices") extra = `about ${Number(val).toLocaleString()} people (floor-area proxy)`;
  else if (id === "hubs") extra = `${Number(val).toLocaleString()} people (curated)`;
  else if (id === "workland") extra = `${val} ha of work land`;
  else if (id === "sez") extra = val;
  else if (id === "education") extra = val;
  else if (id === "airports" && val) extra = val;
  return `<b>${name || "(unnamed)"}</b><br><small>${label}${extra ? " · " + extra : ""}</small>`;
}
const dpOrigHover = hover;
hover = function (mx, my) {
  let best = null, bd = Infinity;
  for (const h of DP.hits) { const d = Math.hypot(h[0] - mx, h[1] - my); if (d <= h[2] + 4 && d < bd) { bd = d; best = h; } }
  if (best) {
    const tip = $("tip"); tip.innerHTML = dpDescribe(best); tip.hidden = false; cv.style.cursor = "pointer";
    tip.style.left = Math.min(mx + 14, S.W - 270) + "px"; tip.style.top = Math.min(my + 14, S.H - 90) + "px"; return;
  }
  cv.style.cursor = ""; dpOrigHover(mx, my);
};
DP.hitAt = (mx, my) => { let best = null, bd = Infinity; for (const h of DP.hits) { const d = Math.hypot(h[0] - mx, h[1] - my); if (d <= h[2] + 6 && d < bd) { bd = d; best = h; } } return best; };

/* ---------- wiring ---------- */
const dpOrigLoad = loadCity;
loadCity = async function (key) {
  DP.data = null; DP.hits = []; DP.focus = null; DP.on = new Set();
  try { DP.data = await getJSON("data/" + key + "/points.json"); } catch (e) { DP.data = null; }
  try { const r = await fetch("data/" + key + "/restricted/points.json"); if (r.ok && DP.data) { const x = await r.json(); for (const l of x.layers) { l.restricted = true; DP.data.layers.push(l); } } } catch (e) { /* restricted layers exist only in local builds */ }
  await dpOrigLoad(key);
  const want = (new URLSearchParams(location.search).get("pts") || "").split(",").filter(Boolean);
  for (const id of want) if (dpLayers().some((l) => l.id === id && l.id !== "metro" && l.id !== "corridors")) DP.on.add(id);
  dpIndex(); dpBuildMenu(); dpLegend(); requestDraw();
};
