"use strict";
/* Presentation layer: top bar with lens tabs, plain-language lens header, floating legend / timeline / map-shape
 * docks, area card, shareable URL, phone bottom sheet. It only reads from and calls into the engine
 * (app.js, lens.js, corridors.js, layers.js); it does not compute scores. */
const UI = { mobile: false, cardIdx: -1 };
const LT = { tab: false, on: false, data: null, rest: null, geo: "district", series: "chen", sel: null };   // Lights tab state (web/lights.js)
const BY = { tab: false, on: false, data: null };
// Buildings tab state lives in web/buildings.js (BD); this flag only tells the tab bar it is open
const BDT = { on: false };   // Buy tab state (web/buy.js)
const TABS = [
  ["composite", "Overall", "#ffd166"], ["work", "Jobs", "#5fa0ff"],
  ["metro", "Metro", "#2ec4b6"], ["sol", "Living standard", "#f0a35e"], ["corridors", "Corridors", "#9ad17a"], ["rents", "Rents", "#e08a3c"], ["lights", "Lights", "#f5d76e"], ["buy", "Buy", "#d96ba8"], ["buildings", "Buildings", "#9bd0c8"], ["insights", "Insights", "#c9a0ff"], ["catch", "People nearby", "#8ecae6"], ["hubs", "Business hubs", "#f4a261"], ["compare", "Compare", "#7bd88f"], ["future", "Future", "#ff8fab"], ["studio", "Studio", "#c58af9"],
];
const COPY = {
  composite: ["Overall", "Where jobs, daily life and metro are all close: the best all-round places to live and work."],
  work: ["Jobs access", "How many jobs you can reach quickly at peak hour, by road or metro."],
  lifestyle: ["Daily life", "Restaurants, bars, malls, cinemas and parks within quick reach."],
  metro: ["Metro access", "How close each area is to a metro station that is open in the selected year."],
  sol: ["Standard of living", "Amenities, space and crowding combined. Residential areas only."],
  corridors: ["Corridors", "Named belts such as Hinjewadi–Wakad or HITEC City–Gachibowli, ranked on what you choose to weigh."],
  lights: ["Night lights", "Satellite night-time lights at about 500 m, 2014 to 2023 (brightness, change over time), or district and constituency totals back to 1992, next to what rents did there."],
  compare: ["Compare", "Two localities, in any city, on one absolute 0 to 100 ruler per measure."],
  studio: ["Studio", "Build your own map: choose what to colour, what to raise and which places to highlight, from everything this city has."],
  buildings: ["Buildings", "How much of the city is built, how tall, and how densely: from satellite built-up surface and building height. Flat or extruded in 3D."],
  buy: ["Buy", "Flat asking prices by area and year, the rent they could earn, and whether each area looks cheap or dear on rent, on growth, and on both."],
  rents: ["Rents", "What tenants pay each month, by area and year. Medians from the sources listed under About this data."],
  premium: ["Metro premium", "Extra jobs within reach because of the metro, compared with driving only."],
  pop: ["Population density", "People per km². Satellite-modelled and scaled to the 2011 census where we have it."],
  cover: ["Building coverage", "Share of the ground covered by buildings."],
  height: ["Building height", "Average building height, in storeys."],
  price: ["Quoted prices", "A few asking prices per sq ft, for context. Not a valuation."],
  inflation: ["Time-warp inflation", "Teal areas are quick to reach, so they shrink on the travel-time map. Orange areas are slow and swell."],
  classic: ["Connected activity", "Busy places that are also quickly reachable from other busy places."],
};
const PERSONA_SHORT = { buyer: "Where to live" };
const PRIMARY = new Set(["composite", "work", "lifestyle", "metro", "sol"]);
const guard = (f, d) => { try { return f(); } catch (e) { return d; } };

/* ---------- plain-language names used by the engine's own text ---------- */
Object.assign(LAYER_NAME, { composite: "Overall", work: "Jobs access", lifestyle: "Daily life", metro: "Metro access", sol: "Standard of living", classic: "Connected activity" });

/* ---------- tabs ---------- */
function buildTabs() {
  $("tabs").innerHTML = TABS.map(([k, l, c]) => `<button class="tab" data-k="${k}" style="--c:${c}" role="tab">${"<i></i>"}${l}</button>`).join("");
  $("tabs").querySelectorAll(".tab").forEach((b) => b.onclick = () => selectTab(b.dataset.k));
  document.querySelectorAll("#pmodes label[data-lens]").forEach((l) => l.classList.add("dupe"));
}
function selectTab(k) {
  closePops();
  if (typeof INS !== "undefined") { INS.tab = k === "insights"; if (INS.tab) k = "composite"; }
  if (typeof MT !== "undefined") { MT.tab = k === "catch" || k === "hubs" ? k : null; if (MT.tab) { if (typeof INS !== "undefined") INS.tab = false; k = "composite"; } }   // Insights keeps the Explore map state and adds its own panel (web/commercial_insights.js)
  if (typeof CP !== "undefined") { CP.tab = k === "compare"; if (!CP.tab && document.body.classList.contains("cp-on")) cpShow(false); }
  if (typeof FU !== "undefined") { FU.tab = k === "future"; if (!FU.tab && document.body.classList.contains("fu-on")) fuShow(false); }
  if (typeof ST !== "undefined") { ST.tab = k === "studio"; if (!ST.tab && document.body.classList.contains("st-on")) stShow(false); }
  BDT.on = k === "buildings"; if (typeof BD !== "undefined") { BD.tab = BDT.on; bdShow(BDT.on); }
  if (typeof CP !== "undefined" && CP.tab) { BDT.on = false; if (typeof BD !== "undefined") { BD.tab = false; bdShow(false); } BY.tab = BY.on = false; P.chg = false; CR.on = false; RT.tab = RT.on = false; LT.tab = LT.on = false; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } cpOpen(); return; }
  if (typeof FU !== "undefined" && FU.tab) { BY.tab = BY.on = false; P.chg = false; CR.on = false; RT.tab = RT.on = false; LT.tab = LT.on = false; if (typeof BD !== "undefined") { BD.tab = false; bdShow(false); } BDT.on = false; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } fuOpen(); return; }
  if (typeof ST !== "undefined" && ST.tab) { BY.tab = BY.on = false; P.chg = false; CR.on = false; RT.tab = RT.on = false; LT.tab = LT.on = false; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } stOpen(); return; }
  if (BDT.on) { BY.tab = BY.on = false; P.chg = false; CR.on = false; RT.tab = RT.on = false; LT.tab = LT.on = false; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } return; }
  BY.tab = BY.on = (k === "buy");
  if (k === "buy") { P.chg = false; CR.on = false; RT.tab = false; RT.on = false; LT.tab = false; LT.on = false; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } }
  else if (k === "lights") { P.chg = false; CR.on = false; RT.tab = false; RT.on = false; LT.tab = true; LT.on = true; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } }
  else if (k === "rents") { P.chg = false; CR.on = false; LT.tab = false; LT.on = false; RT.tab = true; RT.on = true; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } }
  else if (k === "corridors") { P.chg = false; CR.on = true; if (P.layer !== "composite") setLayer("composite"); else { updateUI(); requestDraw(); } }
  else { CR.on = false; RT.tab = false; RT.on = false; LT.tab = false; LT.on = false; if (P.layer !== k) setLayer(k); else { updateUI(); requestDraw(); } }
  if (UI.mobile && $("panel").classList.contains("collapsed")) { /* keep the map visible on phones */ }
}
const activeTab = () => (typeof MT !== "undefined" && MT.tab ? MT.tab : typeof INS !== "undefined" && INS.tab ? "insights" : typeof CP !== "undefined" && CP.tab ? "compare" : typeof FU !== "undefined" && FU.tab ? "future" : typeof ST !== "undefined" && ST.tab ? "studio" : BDT.on && BD.data ? "buildings" : BY.tab && BY.data ? "buy" : LT.tab && LT.data ? "lights" : RT.tab && RT.data ? "rents" : CR.on && P.layer === "composite" && CR.data ? "corridors" : PRIMARY.has(P.layer) ? P.layer : null);

/* ---------- popovers ---------- */
const POPS = [["layersMenu", "layersBtn"], ["dataMenu", "dataBtn"], ["mapOpts", "optsBtn"]];
function closePops(except) { for (const [m, b] of POPS) if (m !== except) { $(m).hidden = true; $(b).setAttribute("aria-expanded", "false"); $(b).classList.remove("on"); } }
function togglePop(m, b) { const open = $(m).hidden; closePops(m); $(m).hidden = !open; $(b).setAttribute("aria-expanded", String(open)); $(b).classList.toggle("on", open); if (open && m === "dataMenu") dpBuildMenu(); }
$("layersBtn").onclick = (e) => { e.stopPropagation(); togglePop("layersMenu", "layersBtn"); };
$("dataBtn").onclick = (e) => { e.stopPropagation(); togglePop("dataMenu", "dataBtn"); };
$("optsBtn").onclick = (e) => { e.stopPropagation(); togglePop("mapOpts", "optsBtn"); };
$("dataDone").onclick = () => closePops();
$("dataClear").onclick = () => { DP.on.clear(); CR.on = false; DP.metroOn = true; dpBuildMenu(); dpLegend(); uiSync(); requestDraw(); };
document.addEventListener("click", (e) => { if (!e.target.closest(".pop") && !e.target.closest("#top") && !e.target.closest("#zoom")) closePops(); });
$("pmodes").addEventListener("change", () => { CR.on = false; RT.tab = false; RT.on = false; closePops(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePops(); closeCard(); $("helpDlg").hidden = true; $("results").hidden = true; } });

/* ---------- help, licences, share, welcome ---------- */
$("helpBtn").onclick = () => { $("helpDlg").hidden = false; $("helpClose").focus(); };
$("helpClose").onclick = () => { $("helpDlg").hidden = true; };
$("helpDlg").onclick = (e) => { if (e.target === $("helpDlg")) $("helpDlg").hidden = true; };
$("licLink").onclick = (e) => { e.preventDefault(); $("helpDlg").hidden = false; $("licences").open = true; };
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2200); }
$("shareBtn").onclick = async () => {
  syncURL();
  try { await navigator.clipboard.writeText(location.href); toast("Link copied: it opens this exact view"); } catch (e) { toast("Copy the address bar to share this view"); }
};
function welcome() {
  const seen = guard(() => localStorage.getItem("ttm-welcome"), "1"); if (seen) return;
  $("welcome").hidden = false;
  const done = () => { $("welcome").hidden = true; guard(() => localStorage.setItem("ttm-welcome", "1")); };
  $("welcomeOk").onclick = done;
  if (matchMedia("(max-width:720px)").matches) { setTimeout(done, 7000); cv.addEventListener("pointerdown", done, { once: true }); }   // on a phone the card covers the map, so it leaves on first touch or after 7 s
}

/* ---------- viewpoint chips ---------- */
function buildChips() {
  const sel = $("persona"), opts = [...sel.options].filter((o) => o.value !== "custom");
  $("chips").innerHTML = opts.map((o) => `<button data-k="${o.value}" role="radio">${PERSONA_SHORT[o.value] || o.text}</button>`).join("");
  $("chips").querySelectorAll("button").forEach((b) => b.onclick = () => { sel.value = b.dataset.k; sel.onchange({ target: sel }); });
  $("chips").hidden = opts.length < 2;   // one viewpoint only (residential): nothing to choose
}
function relabelSliders() {
  const names = { Work: "Jobs access", Lifestyle: "Daily life", Metro: "Metro access", "Conn. activity": "Connected activity" };
  const hasMetro = !!(P.data.lines && P.data.lines.length);
  document.querySelectorAll("#pillars .sl").forEach((r) => { const sp = r.querySelector("span"); if (sp.textContent === "Metro" && !hasMetro) r.hidden = true; if (names[sp.textContent]) { sp.textContent = names[sp.textContent]; r.classList.add("wide"); } });
}

/* ---------- legend / header text ---------- */
function yearLabel() { const D = P.data; return D && D.years.length > 1 ? D.years[Math.min(D.years.length - 1, Math.round(P.yf))].label : ""; }
function legendPost() {
  const lg = $("pLegend"), key = activeTab() || P.layer, name = (COPY[key] || [LAYER_NAME[P.layer] || ""])[0];
  let cap = name;
  if (chgOn && chgOn()) { const e = changeEnds(); cap = `${LAYER_NAME[P.layer] || name}: change ${yrLabel(e[0])} → ${yrLabel(e[2])}`; }
  else if (P.data && P.data.years.length > 1 && !["pop", "cover", "height", "price", "inflation", "classic"].includes(P.layer)) cap += " · " + yearLabel();
  $("legendCap").textContent = cap;
  const ps = [...lg.querySelectorAll("p")];
  if (ps.length && !lg.querySelector("details.how")) {
    const det = document.createElement("details"); det.className = "how"; det.innerHTML = "<summary>How is this worked out?</summary>";
    ps.forEach((p) => det.appendChild(p)); lg.appendChild(det);
  }
  lg.querySelectorAll(".ends").forEach((e) => { const sp = e.querySelectorAll("span"); if (sp.length === 2 && sp[0].textContent === "low") { sp[0].textContent = "weaker"; sp[1].textContent = "stronger"; } });
}
function headPost() {
  const key = activeTab() || P.layer, c = COPY[key] || ["", ""]; let t = c[0];
  if (chgOn && chgOn()) t += " · change over years";
  $("lensTitle").textContent = t; $("lensDesc").textContent = c[1];
}

/* ---------- state sync ---------- */
function uiSync() {
  if (!P.data) return;
  const tab = activeTab(), hasMetro = !!(P.data.lines && P.data.lines.length);
  $("tabs").querySelectorAll(".tab").forEach((b) => {
    const k = b.dataset.k; b.classList.toggle("on", k === tab); b.setAttribute("aria-selected", String(k === tab));
    b.disabled = (k === "metro" && !hasMetro) || (k === "sol" && $("dl_sol").hidden) || (k === "corridors" && !CR.data) || (k === "rents" && !RT.data) || (k === "lights" && !LT.data) || (k === "buy" && !BY.data) || (k === "buildings" && !(typeof BD !== "undefined" && BD.data)) || (k === "studio" && !window.maplibregl);
    b.title = b.disabled ? (k === "rents" ? "No rent data for this city yet" : k === "buy" ? "No purchase prices for this city yet" : k === "metro" ? "No metro in this city" : k === "corridors" ? "No corridors are defined for this city yet" : "Needs population data") : "";
  });
  const premium = document.querySelector('#pmodes input[value="premium"]'); if (premium) premium.closest("label").hidden = !hasMetro;
  $("layersBtn").firstChild.textContent = !tab ? `${(COPY[P.layer] || [""])[0]} ` : "More layers ";
  $("layersBtn").classList.toggle("on", !tab);
  const corr = tab === "corridors";
  $("corrSec").hidden = !(corr && CR.data);
  const lights = tab === "lights"; $("lightSec").hidden = !lights; if (lights) lgRender();
  const buy = tab === "buy"; $("buySec").hidden = !buy; if (buy) byRender();
  const bld = tab === "buildings"; $("buildSec").hidden = !bld; if (bld) bdRender(); if (!bld && BDT.on === false && document.body.classList.contains("bd-on")) bdShow(false);
  const stu = tab === "studio"; $("studioSec").hidden = !stu; if (stu) stRender();
  const fut = tab === "future"; $("futureSec").hidden = !fut; if (fut) fuRender();
  const rents = tab === "rents"; $("rentSec").hidden = !rents; $("rtLegend").hidden = !rents; $("pLegend").hidden = rents || lights || buy || bld || stu || fut;
  if (rents || lights || buy || bld || stu || fut) { $("pListSec").hidden = true; $("viewSec").hidden = true; $("scaleSec").hidden = true; $("chgSec").hidden = true; RT.hid = true; rtRender(); }
  else if (RT.hid) { RT.hid = false; $("viewSec").hidden = false; $("pListSec").hidden = false; }
  if (!rents && corr) { $("pListSec").hidden = true; $("viewSec").hidden = false; $("scaleSec").hidden = true; $("chgSec").hidden = true; }
  $("chips").querySelectorAll("button").forEach((b) => { const on = $("persona").value === b.dataset.k; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
  headPost(); legendPost();
  $("timeDock").hidden = ($("pyearSec").hidden && $("chgSec").hidden) || rents || lights || buy || bld || fut;
  if (rents || lights || buy || bld) $("legendCap").textContent = "";
  $("viewSec").querySelector("h3").textContent = corr ? "Viewpoint for the Overall score" : "What matters to you?";
  const cm = ["inflation", "classic"].includes(P.layer);
  $("warpDock").hidden = false; $("shapeDet").hidden = false;
  syncURL();
}
const uiOrigUpdate = updateUI;
updateUI = function () { uiOrigUpdate(); uiSync(); };

function syncURL() {
  if (!P.data || !UI.ready) return;   // not while a city is loading: the other scripts still read the link's parameters
  const q = new URLSearchParams(), D = P.data;
  q.set("city", $("city").value);
  if (RT.tab && RT.data) q.set("rent", RT.mode); else if (CR.on && P.layer === "composite") q.set("corridors", "1"); else if (P.layer !== "composite") q.set("layer", P.layer);
  if (RT.tab && RT.data) { q.set("ry", RT.year); q.set("rb", RT.bhk); if (RT.flip) q.set("rf", "1"); if (RT.view && RT.view !== "areas") q.set("rv", RT.view); }
  if (typeof RL !== "undefined" && RL.on) { q.set("rl", "1"); if (RL.bhk) q.set("rlb", RL.bhk); }
  { const g = [GE.wOn && "wards", GE.sOn && "slums", !GE.shade && "noshade"].filter(Boolean); if (g.length) q.set("geo", g.join(",")); }
  if ($("persona").value !== "buyer") q.set("persona", $("persona").value);
  if (D.years.length > 1) q.set("y", String(Math.round(P.yf * 100) / 100));
  if (chgOn && chgOn()) q.set("change", "1");
  if (P.shape !== "mm") q.set("shape", P.shape);
  if (Math.abs(S.t - 1) > 0.01) q.set("t", String(Math.round(S.t * 100) / 100));
  if (P.sMode && P.dens && P.sMode !== P.dens.default_mode) q.set("scale", P.sMode);
  if (DP.on.size) q.set("pts", [...DP.on].join(","));
  guard(() => history.replaceState(null, "", "?" + q.toString()));
}

/* ---------- hover tip and area card ---------- */
const uiOrigHover = hover;
hover = function (mx, my) {
  if (DP.hitAt && DP.hitAt(mx, my)) return uiOrigHover(mx, my);   // a data point is under the pointer
  if (S.lens !== "prox" || !P.data || P.layer === "price" || (chgOn && chgOn()) || !S.centres) { cv.style.cursor = ""; return uiOrigHover(mx, my); }
  const C = S.cells; let best = -1, bd = (S.view.k * C.w * 0.7) ** 2;
  for (let i = 0; i < C.x.length; i++) { if (!C.valid[i]) continue; const dx = S.centres[2 * i] - mx, dy = S.centres[2 * i + 1] - my, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  const tip = $("tip"); if (best < 0) { tip.hidden = true; return; }
  cv.style.cursor = "pointer";
  const y = yIdx(), v = layerValue(best, y), key = activeTab() || P.layer;
  let val;
  if (DENS_LAYERS.has(P.layer) && P.layer !== "sol") { const r = densRaw(best); val = !nz(r) ? "n/a" : P.layer === "pop" ? Math.round(r).toLocaleString() + " people/km²" : P.layer === "cover" ? Math.round(r * 100) + "% built" : (r / (P.dens.storey_m || 3)).toFixed(1) + " storeys"; }
  else val = v === null || v === undefined ? "n/a" : String(Math.round(v * 100)) + " / 100";
  tip.innerHTML = `<b>${nearName(C.x[best], C.y[best])}</b><br>${(COPY[key] || [""])[0]}: ${val}<br><small>Click for details</small>`; tip.hidden = false;
  tip.style.left = Math.min(mx + 14, S.W - 270) + "px"; tip.style.top = Math.min(my + 14, S.H - 90) + "px";
};
function closeCard() { $("card").hidden = true; UI.cardIdx = -1; }
function cellAt(mx, my) {
  const C = S.cells; if (!S.centres) return -1; let best = -1, bd = (S.view.k * C.w * 0.7) ** 2;
  for (let i = 0; i < C.x.length; i++) { if (!C.valid[i]) continue; const dx = S.centres[2 * i] - mx, dy = S.centres[2 * i + 1] - my, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  return best;
}
const bar = (label, v, col) => `<div class="mrow"><span>${label}</span><div class="b"><i style="width:${v === null || v === undefined ? 0 : Math.round(v * 100)}%;background:${col}"></i></div><output>${v === null || v === undefined ? "–" : Math.round(v * 100)}</output></div>`;
function openCard(i) {
  if (!P.data || S.lens !== "prox") return;
  const D = P.data, C = S.cells, y = yIdx(), N = D.years.length, jobs = (v) => (Math.round(v / 100) * 100).toLocaleString();
  UI.cardIdx = i;
  const name = nearName(C.x[i], C.y[i]), ts = D.t_station[y][i];
  const sol = P.dens && P.sw ? solAt(y, i) : null;
  const inCorr = CR.data ? CR.data.corridors.filter((c) => c.cells.some((q) => q[0] === i)).map((c) => c.name.split(" (")[0]) : [];
  const facts = [];
  if (D.lines && D.lines.length) facts.push(ts < 900 ? `Nearest metro station: ${Math.round(ts)} min away; ${D.stn15[y][i]} within 15 min.` : "No metro in service this year.");
  facts.push(`Jobs within ${D.job_horizon_min} min: ${jobs(D.jobs30_drive[y][i])} by road` + (D.jobs30[y][i] - D.jobs30_drive[y][i] > 50 ? `, ${jobs(D.jobs30[y][i])} with metro.` : "."));
  if (P.dens) { const d = P.dens; if (nz(d.pop_km2[i])) facts.push(`About ${Math.round(d.pop_km2[i]).toLocaleString()} people per km²${nz(d.floors[i]) ? `, buildings average ${d.floors[i].toFixed(1)} storeys` : ""}.`); }
  if (N > 1) { const e = Math.min(y, N - 1); const dlt = P.comp[e][i] - P.comp[0][i]; if (e > 0) facts.push(`Overall score since ${D.years[0].year}: ${dlt >= 0 ? "+" : ""}${Math.round(dlt * 100)} points (part is OSM mapping getting more complete).`); }
  if (inCorr.length) facts.push(`In corridor: ${inCorr.join(", ")}.`);
  $("card").innerHTML = `<button class="x" aria-label="Close">×</button><h4>${name}</h4><div class="sub">1 km² square · ${yearLabel() || "current"}</div>` +
    `<div class="big">${Math.round(P.comp[y][i] * 100)}<small>Overall, out of 100</small></div>` +
    `<div style="margin-top:10px">${bar("Jobs access", D.work[y][i], "#5fa0ff")}${bar("Daily life", lifestyleAt(y, i), "#e07bd0")}${D.lines && D.lines.length ? bar("Metro access", D.metro[y][i], "#2ec4b6") : ""}${bar("Living standard", sol, "#f0a35e")}</div>` +
    `<ul>${facts.map((f) => `<li>${f}</li>`).join("")}</ul>`;
  $("card").hidden = false; $("card").querySelector(".x").onclick = closeCard; $("tip").hidden = true;
}
cv.addEventListener("click", (e) => {
  if (moved) return;
  if (DP.hitAt && DP.hitAt(e.clientX, e.clientY)) return;
  const i = cellAt(e.clientX, e.clientY); if (i >= 0) openCard(i); else closeCard();
});

/* ---------- search ---------- */
let sHi = -1, sRes = [];
function showResults() {
  const box = $("results"); sRes = dpSearch($("search").value); sHi = sRes.length ? 0 : -1;
  box.hidden = !sRes.length && $("search").value.trim().length < 2;
  box.innerHTML = sRes.length ? sRes.map((r, k) => `<button data-k="${k}" class="${k === 0 ? "hi" : ""}">${r.n}<small>${r.kind}</small></button>`).join("") : `<div class="note" style="padding:8px">No match. Try a locality, a station, an SEZ or a mall.</div>`;
  box.querySelectorAll("button").forEach((b) => b.onclick = () => pick(+b.dataset.k));
}
function pick(k) { const r = sRes[k]; if (!r) return; $("results").hidden = true; $("search").value = r.n; $("search").blur(); dpGoto(r); }
$("search").addEventListener("input", showResults);
$("search").addEventListener("keydown", (e) => {
  if (e.key === "Enter") pick(Math.max(sHi, 0));
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sHi = Math.max(0, Math.min(sRes.length - 1, sHi + (e.key === "ArrowDown" ? 1 : -1))); $("results").querySelectorAll("button").forEach((b, k) => b.classList.toggle("hi", k === sHi)); }
});
document.addEventListener("click", (e) => { if (!e.target.closest("#searchBox")) $("results").hidden = true; });

/* ---------- phones: docks move into the bottom sheet ---------- */
function panelScrollInit() {   // year/show bar stays put at the top of the panel; title, legend, options and lists scroll together beneath it
  if ($("panelScroll")) return; const sc = document.createElement("div"); sc.id = "panelScroll"; const lh = $("lensHead"); lh.before(sc); sc.append(lh, $("slotHead"), $("body")); sc.before($("timeDock"));
}
function place() {
  const mob = window.innerWidth <= 720; UI.mobile = mob;
  if (mob) $("slotHead").appendChild($("legendDock")); else document.body.append($("legendDock"));
  panelScrollInit();
}
window.addEventListener("resize", () => { place(); });

/* ---------- loading hook: runs after the engine has loaded a city ---------- */
const uiOrigLoad = loadCity;
loadCity = async function (key) {
  UI.ready = false; closeCard(); await uiOrigLoad(key); UI.ready = true;
  if (P.data) { buildChips(); relabelSliders(); dpBuildMenu(); dpLegend(); uiSync(); }
};
buildTabs(); place(); welcome();

/* Phones: the search box is behind a magnifier button so the top bar fits on one row. */
(function () { const t = document.getElementById("searchTog"), b = document.getElementById("searchBox"); if (!t || !b) return;
  t.onclick = () => { b.classList.toggle("mopen"); if (b.classList.contains("mopen")) document.getElementById("search").focus(); };
  document.addEventListener("click", (e) => { if (b.classList.contains("mopen") && !b.contains(e.target) && e.target !== t) b.classList.remove("mopen"); });
  document.getElementById("results").addEventListener("click", () => b.classList.remove("mopen")); })();
