"use strict";
/* Corridor view: our own corridors (config/corridors/<city>.yaml, built by scripts/build_corridors.py) scored
 * live from the same arrays as the map, so every weight slider (here and in the Viewpoint panel) moves the ranking.
 * Loaded after lens.js; wraps loadCity, drawLabels and updateUI. */
const CR = {
  data: null, on: false, sel: null, agg: "add", rows: [],
  w: { work: 25, lifestyle: 15, metro: 15, jobs: 10, hubs: 10, sol: 10, growth: 5, hood: 10, inside: 0, pop: 0 }, pov: "res",
};
const CR_FACTORS = [
  ["work", "Jobs access", "How easily jobs can be reached at peak hour"],
  ["lifestyle", "Daily life", "Restaurants, malls, cinemas and parks within reach (uses your daily-life category weights)"],
  ["metro", "Metro access", "Closeness to open metro stations"],
  ["jobs", "Jobs within reach", "Jobs reachable in the job horizon, with metro, scaled to the city's 95th percentile cell"],
  ["hubs", "Work concentration", "Modelled work mass inside the corridor (OSM offices, work land use, SEZ and curated hubs; industrial land counts), square-root scaled to the largest corridor in the city"],
  ["sol", "Standard of living", "Standard of living on the Standard of living layer's weights (residential cells only)"],
  ["growth", "Growth", "Rise in composite from the earliest year to the year on the slider, scaled between the slowest and fastest corridor in the city (part of any rise is OSM mapping getting more complete)"],
  ["pop", "People nearby", "Residents within reach: population density, square-root scaled to the city's 95th percentile cell (used in Commercial POV)"],
  ["hood", "Strength of surroundings", "Overall score of the ring of areas 0 to 3.5 km outside the corridor: a corridor next to strong areas scores higher"],
  ["inside", "Overall score inside", "The Overall score inside the corridor itself, with your viewpoint weights"],
];
const CR_PRESETS_RES = {
  balanced: ["Balanced", { work: 25, lifestyle: 15, metro: 15, jobs: 10, hubs: 10, sol: 10, growth: 5, hood: 10, inside: 0 }],
  commute: ["Jobs and commute", { work: 35, lifestyle: 5, metro: 20, jobs: 20, hubs: 10, sol: 0, growth: 0, hood: 10, inside: 0 }],
  living: ["Livability", { work: 10, lifestyle: 30, metro: 10, jobs: 0, hubs: 0, sol: 30, growth: 0, hood: 20, inside: 0 }],
  growth: ["Momentum", { work: 10, lifestyle: 10, metro: 15, jobs: 10, hubs: 10, sol: 0, growth: 35, hood: 10, inside: 0 }],
  surround: ["Neighbourhood first", { work: 10, lifestyle: 10, metro: 10, jobs: 0, hubs: 0, sol: 10, growth: 0, hood: 50, inside: 10 }],
};
const CR_PRESETS_COM = {
  balanced: ["Balanced", { work: 15, lifestyle: 15, metro: 15, jobs: 10, hubs: 15, sol: 0, growth: 5, hood: 5, inside: 5, pop: 15 }],
  office: ["Office belts", { work: 20, lifestyle: 10, metro: 15, jobs: 15, hubs: 30, sol: 0, growth: 0, hood: 5, inside: 5, pop: 0 }],
  retail: ["Retail catchments", { work: 10, lifestyle: 25, metro: 15, jobs: 0, hubs: 5, sol: 0, growth: 5, hood: 5, inside: 0, pop: 35 }],
  growth: ["Momentum", { work: 10, lifestyle: 10, metro: 15, jobs: 10, hubs: 10, sol: 0, growth: 35, hood: 5, inside: 0, pop: 5 }],
};
const crPresets = () => (CR.pov === "com" ? CR_PRESETS_COM : CR_PRESETS_RES);
const crRows = {};
const crWmean = (pairs, f) => { let n = 0, d = 0; for (const [i, w] of pairs) { const v = f(i); if (v === null || v === undefined || !isFinite(v)) continue; n += w * v; d += w; } return d ? n / d : null; };
const crClamp = (v) => Math.max(0, Math.min(1, v));

function crCompute() {
  if (!CR.data || !P.data || !P.comp) return;
  const D = P.data, y = yIdx(), comp = P.comp[y], N = D.years.length;
  const lastObs = (() => { let k = N - 1; while (k > 0 && D.years[k].scenario) k--; return k; })();
  const endY = Math.min(y, lastObs), jq = (() => { const v = Array.from(D.jobs30[y]).filter((x) => x > 0).sort((a, b) => a - b); return v[Math.floor(v.length * 0.95)] || 1; })();
  const rows = CR.data.corridors.map((c) => {
    const f = {};
    f.work = crWmean(c.cells, (i) => D.work[y][i]);
    f.lifestyle = crWmean(c.cells, (i) => lifestyleAt(y, i));
    f.metro = crWmean(c.cells, (i) => D.metro[y][i]);
    f.jobs = crWmean(c.cells, (i) => crClamp(D.jobs30[y][i] / jq));
    f.hubsRaw = c.cells.reduce((s, [i, w]) => s + w * (D.office_mass[i] || 0), 0);
    f.sol = P.dens && P.sw ? crWmean(c.cells, (i) => solAt(y, i)) : null;
    f.growth = endY > 0 ? crWmean(c.cells, (i) => P.comp[endY][i] - P.comp[0][i]) : null;
    f.growthRaw = f.growth;
    f.pop = typeof povPop === "function" ? crWmean(c.cells, (i) => povPop(i)) : null;
    f.hood = crWmean(c.ring, (i) => comp[i]);
    f.inside = crWmean(c.cells, (i) => comp[i]);
    return { c, f };
  });
  const hmax = Math.max(...rows.map((r) => r.f.hubsRaw), 1e-9);
  rows.forEach((r) => { r.f.hubs = Math.sqrt(crClamp(r.f.hubsRaw / hmax)); });   // square root so one huge cell or SEZ does not flatten every other corridor
  const gv = rows.map((r) => r.f.growth).filter((v) => v !== null), g0 = Math.min(...gv), g1 = Math.max(...gv);   // growth is relative: the early years have very sparse OSM, so absolute rises are not comparable between cities
  rows.forEach((r) => { if (r.f.growth !== null) r.f.growth = g1 > g0 ? (r.f.growth - g0) / (g1 - g0) : 0.5; });
  rows.forEach((r) => {
    let num = 0, den = 0;
    for (const [k] of CR_FACTORS) {
      const w = CR.w[k], v = r.f[k]; if (!(w > 0) || v === null || v === undefined) continue;
      num += w * (CR.agg === "geo" ? Math.log(Math.max(v, 0.02)) : v); den += w;
    }
    r.score = den ? (CR.agg === "geo" ? Math.exp(num / den) : num / den) : 0;
  });
  rows.sort((a, b) => b.score - a.score); rows.forEach((r, k) => { r.rank = k + 1; });
  CR.rows = rows;
}

function crBuildUI() {
  const has = !!CR.data && !!P.data;
  if (!has) return;
  $("corrSliders").innerHTML = "";
  for (const [k, label, tip] of CR_FACTORS) {
    crRows[k] = sliderRow(label, "cr_" + k, CR.w[k], 100, (v) => { CR.w[k] = v; $("corrPreset").value = "custom"; crRefresh(); });
    crRows[k].classList.add("wide"); crRows[k].title = tip; $("corrSliders").appendChild(crRows[k]);
  }
  crPresetUI(); crVis();
}
function crPresetUI() {
  const P_ = crPresets();
  $("corrPreset").innerHTML = Object.entries(P_).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("") + `<option value="custom">Custom</option>`;
  $("corrPreset").value = "balanced";
  $("corrPresets").innerHTML = Object.entries(P_).map(([k, v]) => `<button data-k="${k}" class="${k === "balanced" ? "on" : ""}">${v[0]}</button>`).join("");
  $("corrPresets").querySelectorAll("button").forEach((b) => b.onclick = () => { $("corrPreset").value = b.dataset.k; crPreset(b.dataset.k); });
}
const crHidden = () => (CR.pov === "com" ? ["sol"] : ["pop"]);   // standard of living is a residential factor, people nearby a commercial one
function crVis() { for (const [k] of CR_FACTORS) if (crRows[k]) crRows[k].hidden = crHidden().includes(k); }
function crSetPov(com) { CR.pov = com ? "com" : "res"; if (CR.built) { crPresetUI(); crVis(); crPreset("balanced"); } }
function crChipSync() { const v = $("corrPreset").value; $("corrPresets").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.k === v)); }
function crPreset(k) { const p = crPresets()[k]; if (!p) return; CR.w = { sol: 0, pop: 0, ...p[1] }; for (const [f] of CR_FACTORS) crRows[f]._set(CR.w[f]); crRefresh(); }

const pct100 = (v) => v === null || v === undefined ? "n/a" : Math.round(v * 100);
function crRender() {
  if (!CR.data || !P.data) return;
  crCompute();
  $("corrOn").checked = CR.on;
  $("corrAgg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === CR.agg));
  $("corrList").innerHTML = CR.rows.map((r) => `<li data-id="${r.c.id}" class="${CR.sel === r.c.id ? "sel" : ""}"><b>${r.c.name}</b><small>${r.c.type} · score ${pct100(r.score)}</small><i style="width:${pct100(r.score)}%"></i></li>`).join("");
  $("corrList").querySelectorAll("li").forEach((li) => li.onclick = () => crSelect(li.dataset.id));
  const r = CR.rows.find((x) => x.c.id === CR.sel);
  $("corrDetail").hidden = !r;
  if (r) {
    const tot = CR_FACTORS.reduce((s, [k]) => s + (CR.w[k] > 0 && r.f[k] !== null && r.f[k] !== undefined ? CR.w[k] : 0), 0) || 1;
    $("corrDetail").innerHTML = `<b>#${r.rank} ${r.c.name}</b> <span class="mute">score ${pct100(r.score)}</span>` +
      `<table>${CR_FACTORS.filter(([k]) => !crHidden().includes(k)).map(([k, label]) => `<tr><td>${label}</td><td>${pct100(r.f[k])}${k === "growth" && r.f.growthRaw !== null ? ` <small>(${r.f.growthRaw >= 0 ? "+" : ""}${r.f.growthRaw.toFixed(2)} composite)</small>` : ""}</td><td class="mute">${CR.w[k] > 0 && r.f[k] !== null && r.f[k] !== undefined ? Math.round(100 * CR.w[k] / tot) + "% of score" : "not used"}</td></tr>`).join("")}</table>` +
      `<p class="note"><b>Public classification:</b> ${r.c.public}</p>${r.c.note ? `<p class="note">${r.c.note}</p>` : ""}<p class="note">${r.c.cells.length} one-km cells in the band, ${r.c.ring.length} in the surrounding ring.</p>`;
  }
}
function crSelect(id) {
  CR.sel = CR.sel === id ? null : id; CR.on = true; crRender();
  const c = CR.data.corridors.find((x) => x.id === CR.sel);
  if (c) { const m = c.spine[(c.spine.length / 2) | 0]; flyTo(m[0], m[1], 60); } else requestDraw();
}
function crRefresh() { crRender(); crChipSync(); requestDraw(); }

function crDrawBands() {
  const C = S.cells, hw = C.w / 2, hh = C.h / 2, top = CR.rows.length;
  for (const r of CR.rows) {
    const sel = CR.sel === r.c.id, col = ramp(SEQ, crClamp((r.score - 0.25) / 0.6));
    ctx.fillStyle = rgb(col, sel ? 0.42 : 0.2); ctx.strokeStyle = rgb(col, sel ? 1 : 0.55); ctx.lineWidth = sel ? 1.6 : 0.8;
    for (const [i, w] of r.c.cells) {
      const x = C.x[i], y = C.y[i];
      ctx.beginPath();
      warp(x - hw, y - hh); ctx.moveTo(toSX(WX), toSY(WY)); warp(x + hw, y - hh); ctx.lineTo(toSX(WX), toSY(WY));
      warp(x + hw, y + hh); ctx.lineTo(toSX(WX), toSY(WY)); warp(x - hw, y + hh); ctx.lineTo(toSX(WX), toSY(WY));
      ctx.closePath(); ctx.fill(); if (sel) ctx.stroke();
    }
    ctx.beginPath(); ctx.lineWidth = sel ? 3 : 2; ctx.strokeStyle = rgb(col, 1);
    let first = true;
    for (let s = 0; s < r.c.spine.length - 1; s++) {
      const [ax, ay] = r.c.spine[s], [bx, by] = r.c.spine[s + 1], n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.3));
      for (let k = (s ? 1 : 0); k <= n; k++) { warp(ax + (bx - ax) * k / n, ay + (by - ay) * k / n); if (first) { ctx.moveTo(toSX(WX), toSY(WY)); first = false; } else ctx.lineTo(toSX(WX), toSY(WY)); }
    }
    ctx.stroke();
  }
  for (const r of CR.rows) { const m = r.c.spine[(r.c.spine.length / 2) | 0]; warp(m[0], m[1]); drawTag(`${r.rank}. ${r.c.name.split(" (")[0]}`, toSX(WX), toSY(WY) - 10); }
}
const crOrigLabels = drawLabels;
drawLabels = function () { crOrigLabels(); if (CR.on && CR.data && S.lens === "prox" && P.data && CR.rows.length) crDrawBands(); };
const crOrigUI = updateUI;
updateUI = function () { crOrigUI(); if (CR.data && P.data) { if (!CR.built) { crBuildUI(); CR.built = true; } crRender(); } };
const crOrigLoad = loadCity;
loadCity = async function (key) {
  CR.data = null; CR.built = false; CR.sel = null; CR.rows = []; $("corrSec").hidden = true;
  try { CR.data = await getJSON("data/" + key + "/corridors.json"); } catch (e) { CR.data = null; }
  await crOrigLoad(key);
  if (CR.data && new URLSearchParams(location.search).get("corridors") === "1") { CR.on = true; crRender(); requestDraw(); }
};
$("corrOn").onchange = (e) => { CR.on = e.target.checked; requestDraw(); };
$("corrPreset").onchange = (e) => crPreset(e.target.value);
$("corrAgg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; CR.agg = b.dataset.m; crRefresh(); };
