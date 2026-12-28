/* Ask: describe what you want in plain words; the panel proposes matching views and tables, asks what it needs, then opens the map view or a data table.
   All matching runs in the browser (see ask_engine.js). Nothing is sent anywhere. */
const ASK = { cat: null, idx: null, man: null, ctx: null, slots: {}, focus: null, text: "", ready: false, open: false };
const ASK_EXAMPLES = ["Which areas in Bengaluru are overpriced for what they offer?", "Rent by ward in Pune", "Where are the slums in Hyderabad?", "Compare all cities", "2 BHK listings in Delhi with year posted", "How accurate is the price model?"];
const FEATURE_LABELS = { work: "Jobs access", dining: "Dining access", nightlife: "Nightlife access", malls: "Mall access", cinemas: "Cinema access", parks: "Park access", metro: "Metro access", jobs: "Jobs within 45 min", dens: "Population density", built: "Built-up share",
  t_station: "Time to nearest station", stn15: "Stations within 15 min", gain: "Metro gain", rel_gain: "Relative metro gain", jobs_drive: "Jobs reachable by road", classic: "Connected activity", office_mass: "Office mass", height: "Building height", floors: "Floors", fric: "Travel friction",
  d_airport: "Distance to airport", d_sez: "Distance to SEZ", d_hospital: "Distance to hospital", d_lake: "Distance to lake", lake_ha: "Lake area within 2 km", d_slum: "Distance to slum", slum_share: "Slum share nearby" };
const featLabel = (k) => FEATURE_LABELS[k] || (k.startsWith("poi_") ? "Places nearby: " + k.slice(4) : k.startsWith("n2_") ? "Neighbours (2 km): " + k.slice(3) : k.startsWith("n5_") ? "Neighbours (5 km): " + k.slice(3) : k);
async function askLoad() {
  if (ASK.ready) return; const j = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  const [cat, man, ctx] = await Promise.all([j("ask_catalogue.json"), j("data/capabilities.json"), j("data/context.json").catch(() => null)]);
  await Promise.all(Object.keys(man.cities).map(async (k) => { try { const r = await fetch(`data/${k}/restricted/points.json`); if (r.ok) for (const l of (await r.json()).layers) man.cities[k].point_layers[l.id] = l.label; } catch (e) { /* local builds only */ } }));
  Object.assign(ASK, { cat, man, ctx, idx: AskEngine.buildIndex(cat), ready: true });
}
const ASK_RC = {};
async function askRent(city) { if (ASK_RC[city] !== undefined) return ASK_RC[city]; return (ASK_RC[city] = await askRent0(city)); }
async function askRent0(city) { for (const f of ["rent.full.json", "rent.json"]) { try { const r = await fetch(`data/${city}/${f}`); if (r.ok) return r.json(); } catch (e) { /* try next */ } } return null; }
async function askTable(pl) {
  const man = ASK.man.cities, cn = (c) => man[c].name, yr = (d, y) => (y === "latest" || !y ? d.years[d.years.length - 1] : y);
  if (pl.table === "areas") {
    const d = await askRent(pl.city); const Y = String(pl.year && pl.year !== "latest" && d.years.includes(pl.year) ? pl.year : (ASK.defYear ? ASK.defYear(d) : d.years[d.years.length - 1])), k = "r" + pl.bhk, first = d.years[0];
    const dk = "d" + pl.bhk, xk = "x" + pl.bhk;
    const rows = d.areas.filter((a) => a.s[Y] && (a.s[Y][k] || a.s[Y][dk])).map((a) => { const e = a.s[Y], f = a.s[first], v = e[k] || e[dk], exp = e[xk] || (pl.bhk === 2 ? e.ex : null); return { area: a.name, rent: v, basis: e[k] ? "reported" : "estimated from other sizes", exp: exp || null, gap: exp ? v / exp - 1 : null, chg: e[k] && f && f[k] && +first < +Y ? e[k] / f[k] - 1 : null, src: (d.sources[e.src] || {}).title || e.src }; });
    return { title: `Rent by area, ${cn(pl.city)}, ${Y}, ${pl.bhk} BHK`, subtitle: `${rows.length} areas (${rows.filter((r) => r.basis === "reported").length} reported, ${rows.filter((r) => r.basis !== "reported").length} estimated). Median asking or reported rent per month.`, sort: "rent", dir: -1, filename: `rent-${pl.city}-${Y}-${pl.bhk}bhk`,
      cols: [{ key: "area", label: "Area" }, { key: "rent", label: "Rent / month", type: "money" }, { key: "basis", label: "Basis" }, { key: "exp", label: "Model expects", type: "money" }, { key: "gap", label: "Gap vs model", type: "pct" }, { key: "chg", label: `Change since ${first}`, type: "pct" }, { key: "src", label: "Source" }], rows,
      note: (d.full ? "Includes derived figures from restricted-licence sources (owner decision, see docs/RENT_LAYER.md). " : "") + "One model fitted on 1, 2 and 3 BHK together; a size nobody reported in an area is estimated from the area's other sizes and its location (Basis column). Gap = rent / model expectation - 1. Medians from different sources are not strictly comparable." };
  }
  if (pl.table === "wards") {
    const [d, w] = await Promise.all([askRent(pl.city), fetch(`data/${pl.city}/wards.json`).then((r) => r.json())]); const Y = String(pl.year && pl.year !== "latest" && d.years.includes(pl.year) ? pl.year : d.years[d.years.length - 1]);
    const rows = Object.entries(d.ward_stats).filter(([i, ys]) => ys[Y]).map(([i, ys]) => ({ ward: w.wards[+i].n, body: w.wards[+i].u, n: ys[Y][0], rent: ys[Y][1], gap: ys[Y][2] }));
    return { title: `Rent by ward, ${cn(pl.city)}, ${Y}, 2 BHK`, subtitle: `${rows.length} of ${w.wards.length} wards have at least one area with data.`, sort: "rent", dir: -1, filename: `ward-rent-${pl.city}-${Y}`,
      cols: [{ key: "ward", label: "Ward" }, { key: "body", label: "Municipal body" }, { key: "n", label: "Areas counted", type: "num", dp: 0 }, { key: "rent", label: "Median rent", type: "money" }, { key: "gap", label: "Gap vs model", type: "pct" }], rows,
      note: `${w.source}. Licence: ${w.licence}${w.share_alike ? " (share-alike)" : ""}. A ward with one area is one data point, not a ward median.` };
  }
  if (pl.table === "compare") {
    const c = ASK.ctx; const rows = Object.keys(man).map((k) => { const x = c && c.cities[k]; return { city: cn(k), nl: x ? x.nightlights.cagr_2013_2024 : null, built: x ? x.built_up.growth_2000_2020 : null, bld: x && x.buildings ? x.buildings.growth_count_2016_2023 : null, ap: x ? x.airport.name : null, pax: x ? x.airport.passengers_2025_26 : null, apd: x ? x.airport.distance_km : null, years: man[k].rent_years.join(", ") || "none", r2: man[k].model_r2 }; });
    return { title: "Compare cities", subtitle: "Regional context from district-level data, plus how much rent data and model each city has.", sort: "nl", dir: -1, filename: "citylens-city-comparison",
      cols: [{ key: "city", label: "City" }, { key: "nl", label: "Nightlight growth / yr, 2013-24", type: "pct", dp: 1 }, { key: "built", label: "Built-up growth 2000-20", type: "pct" }, { key: "bld", label: "Building count growth 2016-23", type: "pct" }, { key: "ap", label: "Nearest major airport" }, { key: "apd", label: "Airport distance (km)", type: "num", dp: 1 }, { key: "pax", label: "Airport passengers 2025-26", type: "num", dp: 0 }, { key: "years", label: "Rent years" }, { key: "r2", label: "Model honest R²", type: "num", dp: 2 }], rows,
      note: (c ? c.caveat + " " : "") + (c ? c.sources.map((s) => s.attribution).join("; ") : "") };
  }
  if (pl.table === "model") {
    const d = await askRent(pl.city), m = d.model, st = new Set(m.stable || []);
    const rows = Object.entries(m.weights).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => ({ f: featLabel(k), w: v, s: st.size ? (st.has(k) ? "yes" : "no") : "n/a" }));
    return { title: `What drives rent in ${cn(pl.city)}`, subtitle: `${m.feature_set}: ${m.n_features} factors, honest accuracy R² ${m.nested_cv_r2}. Weights are per standard deviation of the factor, on log rent. Negative = a penalty.`, sort: "w", dir: -1, filename: `model-weights-${pl.city}`,
      cols: [{ key: "f", label: "Factor" }, { key: "w", label: "Weight", type: "num", dp: 3 }, { key: "s", label: "Sign stable in 90%+ of resamples" }], rows, note: "Many factors overlap, so single weights and signs are unstable unless marked stable; predictions use all of them." };
  }
  if (pl.table === "scorecard" || pl.table === "growth") {
    const ds = await Promise.all(Object.keys(man).filter((k) => man[k].model).map(async (k) => [k, await askRent(k)]));
    if (pl.table === "scorecard") return { title: "How accurate is the price model", subtitle: "Share of rent differences explained on areas the model never saw (nested cross-validation, selection included).", sort: "r2", dir: -1, filename: "model-scorecard",
      cols: [{ key: "city", label: "City" }, { key: "r2", label: "Honest R²", type: "num", dp: 2 }, { key: "eq", label: "Old equal-weight score (in sample)", type: "num", dp: 2 }, { key: "n", label: "Area-years", type: "num", dp: 0 }, { key: "nf", label: "Factors", type: "num", dp: 0 }, { key: "fs", label: "Chosen model" }, { key: "yrs", label: "Rent years" }],
      rows: ds.map(([k, d]) => ({ city: cn(k), r2: d.model.nested_cv_r2, eq: d.model.equal_weight_r2, n: d.model.n_obs, nf: d.model.n_features, fs: d.model.feature_set, yrs: d.model.years.join(", ") })), note: "An R² of 0.3 means about 70% of rent differences between areas are unexplained by these factors. Not investment advice." };
    return { title: "Do high-growth areas look overvalued today?", subtitle: "Correlation between a first-year model error and later rent growth, against what measurement noise alone would produce.", filename: "growth-theory-test",
      cols: [{ key: "city", label: "City" }, { key: "n", label: "Areas", type: "num", dp: 0 }, { key: "obs", label: "Observed correlation", type: "num", dp: 2 }, { key: "noise", label: "Pure-noise expectation", type: "num", dp: 2 }, { key: "pers", label: "Expectation with persistent mispricing", type: "num", dp: 2 }, { key: "rng", label: "90% range" }, { key: "read", label: "Reading" }],
      rows: ds.filter(([, d]) => d.model.growth_null).map(([k, d]) => { const g = d.model.growth_null, p = g.with_persistence, inside = g.observed_rho >= p.null_rho_5_95[0] && g.observed_rho <= p.null_rho_5_95[1]; return { city: cn(k), n: g.n_areas, obs: g.observed_rho, noise: g.noise_only_rho_mean, pers: p.null_rho_mean, rng: p.null_rho_5_95.join(" to "), read: inside ? "Within noise: neither supports nor refutes" : "Outside the noise range" }; }),
      note: "Cities with fewer than two rent years per area cannot be tested. Same-source repeat measurements would be needed for a clean test." };
  }
  if (pl.table === "extra") {
    const load = async (k, f) => { const o = [`data/${k}/extra.json`, `data/${k}/restricted/extra.json`, `data/${k}/slum_wards.json`], out = {}; for (const u of o) { try { const r = await fetch(u); if (r.ok) Object.assign(out, await r.json()); } catch (e) { /* absent */ } } return out; };
    const cities = pl.city ? [pl.city] : Object.keys(man), all = await Promise.all(cities.map(async (k) => [k, await load(k)])), key = pl.what, rows = [];
    const M = { finance: ["Municipal income and expenditure", [["n", "Urban local body"], ["type", "Type"], ["inc22", "Income 2021-22 (Rs)", "num"], ["exp22", "Expenditure 2021-22 (Rs)", "num"], ["inc23", "Income 2022-23 (Rs)", "num"], ["exp23", "Expenditure 2022-23 (Rs)", "num"]], "inc23"],
      pmay: ["Housing under PMAY-U", [["n", "Urban area"], ["sanctioned", "Houses sanctioned", "num"], ["grounded", "Grounded", "num"], ["completed", "Completed", "num"], ["invest_cr", "Investment (Rs crore)", "num"]], "sanctioned"],
      flood_events: ["Reported flood events, 2014-2016", [["id", "Event"], ["start", "Start"], ["cause", "Main cause"], ["districts", "Districts affected"]], null],
      slum_wards: ["Slums by ward office (Pune Municipal Corporation)", [["n", "Ward office"], ["pop", "Ward population", "num"], ["slum_pop", "Slum population", "num"], ["slum_share", "Slum share of population %", "num"], ["slums", "Slums", "num"], ["declared", "Declared slums", "num"], ["slum_ha", "Slum area (ha)", "num"], ["structures", "Slum structures", "num"]], "slum_share"],
      slum_prabhags: ["Slum households by prabhag (Pune Municipal Corporation)", [["n", "Prabhag"], ["office", "Ward office"], ["slum_hh", "Slum households", "num"], ["slum_area", "Slum area (unit not stated)", "num"]], "slum_hh"],
      speeds: ["Internet speeds by district, Q3 2026", [["district", "District"], ["connection", "Connection"], ["down_mbps", "Download Mbps", "num"], ["up_mbps", "Upload Mbps", "num"], ["latency_ms", "Latency ms", "num"], ["tests", "Tests", "num"]], "down_mbps"],
      ac_nightlights: ["Night-light brightness by assembly constituency", [["n", "Constituency"], ["pc", "Parliamentary seat"], ["area_km2", "Area km²", "num"], ["rad_early", "Brightness 2012-14", "num"], ["rad_late", "Brightness 2022-24", "num"], ["growth_pct", "Change %", "num"]], "growth_pct"] }[key];
    const src = {}; for (const [k, d] of all) { for (const r of d[key] || []) rows.push({ city: cn(k), ...r }); Object.assign(src, d.sources || {}); }
    if (!rows.length) return null;
    return { title: M[0] + (pl.city ? ` (${cn(pl.city)})` : ""), subtitle: `${rows.length} rows.`, sort: M[2], dir: -1, filename: "citylens-" + key,
      cols: [{ key: "city", label: "City" }, ...M[1].map(([k, l, t]) => ({ key: k, label: l, ...(t ? { type: "num", dp: k.includes("mbps") || k.includes("rad") || k.includes("growth") || k.includes("invest") || k === "slum_share" || k === "slum_ha" ? 1 : 0 } : {}) }))], rows,
      note: (src[key] || "") + (key.startsWith("slum_") ? ". Counts by administrative unit as published by the municipal corporation; the file states no year (population is at 2011 Census scale) and no coordinates. Ward systems differ between files, so they are not joined to the map's ward polygons." : ". Areas are matched to the city by location, not by name. Boundaries of the body can extend beyond the mapped city.") };
  }
  if (pl.table === "sources") {
    const rows = [], cities = pl.city ? [pl.city] : Object.keys(man);
    for (const k of cities) { const d = man[k].rent ? await askRent(k) : null; if (d) for (const [id, s] of Object.entries(d.sources)) rows.push({ city: cn(k), layer: "Rent", src: s.title, tier: s.tier, note: s.basis }); }
    for (const k of cities) for (const f of ["wards", "slums"]) { try { const j = await fetch(`data/${k}/${f}.json`).then((r) => (r.ok ? r.json() : null)); if (j) rows.push({ city: cn(k), layer: f === "wards" ? "Ward boundaries" : "Slum areas", src: j.source, tier: j.licence, note: j.share_alike ? "share-alike" : "" }); } catch (e) { /* none */ } }
    if (ASK.ctx) for (const s of ASK.ctx.sources) rows.push({ city: "All", layer: "City context", src: s.attribution, tier: s.licence, note: "" });
    return { title: "Data sources and licences" + (pl.city ? ` (${cn(pl.city)})` : ""), subtitle: "Tier open = free to reuse with credit; copyright_research and unlicensed_scraped are restricted (derived medians only).", filename: "citylens-sources",
      cols: [{ key: "city", label: "City" }, { key: "layer", label: "Layer" }, { key: "src", label: "Source" }, { key: "tier", label: "Licence / tier" }, { key: "note", label: "Notes" }], rows, note: "Full list: ATTRIBUTION.md in the repository. Terms of the original portals were not independently verified." };
  }
  if (pl.table === "coverage") return { title: "What data exists for each city", subtitle: "From data/capabilities.json, rebuilt with the data.", filename: "citylens-coverage",
    cols: [{ key: "city", label: "City" }, { key: "yrs", label: "Rent years" }, { key: "a", label: "Rent areas", type: "num", dp: 0 }, { key: "l", label: "Listings" }, { key: "w", label: "Wards" }, { key: "s", label: "Slums" }, { key: "m", label: "Metro" }, { key: "mod", label: "Model R²", type: "num", dp: 2 }],
    rows: Object.entries(man).map(([k, v]) => ({ city: v.name, yrs: v.rent_years.join(", ") || "none", a: v.rent_areas, l: v.listings ? "yes" : "no", w: v.wards ? "yes" : "no", s: v.slums ? "yes" : "no", m: v.metro ? "yes" : "no", mod: v.model_r2 })), note: "Prayagraj and Jhansi have no rent data; wards, lakes and banks exist for all six." };
  return null;
}
async function askEnv() {
  const man = ASK.man.cities, ks = Object.keys(man).filter((k) => man[k].rent), data = {}, areas = {};
  await Promise.all(ks.map(async (k) => { const d = await askRent(k); if (d) { data[k] = d; areas[k] = d.areas.map((a) => ({ name: a.name, s: a.s })); } }));
  const cur = $("city") && $("city").value, cache = {};
  const lens = (c, r, kind) => {   // access percentile (0-100) of the nearest map cell, for the city that is open on the map only
    try {
      if (c !== cur || typeof P === "undefined" || !P.data || !S.cells) return null; const y = rtYear(), D = P.data, i = rtNearest(r.x, r.y), key = kind;
      const f = (j) => (kind === "work" ? D.work[y][j] : kind === "metro" ? (D.lines && D.lines.length ? D.metro[y][j] : null) : lifestyleAt(y, j)); if (f(i) == null) return null;
      if (!cache[key]) cache[key] = Array.from({ length: S.cells.x.length }, (_, j) => (S.cells.valid[j] ? f(j) : null)).filter((v) => v != null).sort((a, b) => a - b);
      const arr = cache[key], v = f(i); let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return Math.round((lo / Math.max(1, arr.length - 1)) * 100);
    } catch (e) { return null; }
  };
  return { data, areas, cities: Object.keys(man), cityName: (c) => man[c].name, lens };
}
async function askAnswer(text, extra) {
  if (typeof AskAnswer === "undefined") return null; const env = await askEnv(), plan = AskAnswer.parse(text, { ...ASK.slots }, env);
  if (extra) { const ex = AskAnswer.validatePlan(extra, env) || {}, ru = plan.areas; Object.assign(plan, ex, { areas: ru });   // the model only fills what the rules left empty
    for (const k of ["city", "bhk", "year", "min", "max", "topn", "order", "metric", "near"]) if (extra && ru && ex[k] != null && (k === "metric" ? plan.metric === "rent" : plan[k] == null || plan[k] === ex[k])) plan[k] = ex[k];
    if (!plan.areas.length && ex.areas && ex.areas.length) { const pool = []; for (const c of plan.city ? [plan.city] : Object.keys(env.areas)) for (const a of env.areas[c] || []) pool.push({ ...a, city: c }); plan.areas = AskAnswer.matchAreas(AskAnswer.norm(ex.areas.join(" ; ")), pool).map((a) => ({ name: a.name, city: a.city })); }
    plan.hasFilter = true; }
  return AskAnswer.run(plan, env);
}
const askEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function askRender() {
  const out = $("askOut"), E = AskEngine, st = { slots: ASK.slots, focus: ASK.focus, confirmed: !!ASK.focus && ASK.confirmed }, r = E.interpret(ASK.cat, ASK.idx, ASK.text, st, ASK.man); ASK.slots = r.slots; ASK.last = r;
  if (r.focus && !ASK.focus && !r.questions.some((q) => q.id === "intent")) ASK.focus = r.focus;
  const man = ASK.man.cities, chips = []; const S = r.slots;
  if (S.city) chips.push(["city", man[S.city].name]); if (S.cities) chips.push(["cities", S.cities.map((c) => man[c].name).join(" + ")]); if (S.year) chips.push(["year", S.year]); if (S.bhk) chips.push(["bhk", S.bhk + " BHK"]); if (S.poi) chips.push(["poi", S.poi.join(", ")]);
  let h = askAnswerHtml(ASK.answer) + (chips.length ? `<div class="askrow"><span class="asklab">Understood</span>${chips.map(([k, v]) => `<button class="askchip on" data-clr="${k}" title="Remove">${askEsc(v)} ×</button>`).join("")}</div>` : "");
  if (r.weak && !r.focus && !ASK.answer) h += `<p class="asknote">I could not match that to a view. Try describing what you want to see (rent, wards, slums, places, growth, accuracy), or pick an example.</p><div class="askrow">${askFaq(S.city || ($("city") && $("city").value)).map((e, i) => `<button class="askchip" data-ex="${i}">${askEsc(e)}</button>`).join("")}</div>`;
  const cur = r.focus || (r.ranked[0] && !r.weak ? r.ranked[0].id : null);
  let shown = r.ranked.filter((x) => x.score >= (r.ranked[0].score * 0.45)).slice(0, 3);
  if (r.focus) { const f = r.ranked.find((x) => x.id === r.focus) || (() => { const it = ASK.cat.intents.find((z) => z.id === r.focus), av = AskEngine.availability(it, S.city, ASK.man); return { id: it.id, kind: it.kind, title: it.title, blurb: it.blurb, why: [], available: av.ok, missing: av.missing }; })(); shown = r.slotOnly ? [f] : [f, ...shown.filter((x) => x.id !== r.focus)].slice(0, 3); }
  if (!r.weak || r.focus) {
    h += `<div class="asklab">${r.focus ? "Selected view" : "Closest matches"}</div>` + shown.map((x) => `<button class="askcard ${cur === x.id ? "on" : ""}" data-pick="${x.id}"><b>${askEsc(x.title)}</b><span class="kind">${x.kind}</span><small>${askEsc(x.blurb)}</small>${x.available ? "" : `<small class="warn">Not available for ${askEsc(S.city ? man[S.city].name : "this city")}: needs ${x.missing.join(", ")} data</small>`}${x.why.length ? `<small class="why">matched: ${askEsc(x.why.slice(0, 3).join(", "))}</small>` : ""}</button>`).join("");
  }
  const qs = r.questions.filter((q) => q.options.length); const blocking = qs.filter((q) => q.blocking);
  for (const q of qs) h += `<div class="askq"><div class="asklab">${askEsc(q.text)}${q.blocking ? "" : " <i>(optional)</i>"}</div><div class="askrow">${q.options.map((o, i) => `<button class="askchip" data-q="${q.id}" data-o="${i}">${askEsc(o.label)}</button>`).join("")}</div></div>`;
  if (cur) {
    const pl = E.plan(ASK.cat, cur, S, ASK.man); ASK.plan = pl;
    h += pl.ok ? `<div class="askplan"><div class="asklab">What I will do</div><ol>${pl.steps.map((s) => `<li>${askEsc(s)}</li>`).join("")}</ol>${(pl.notes || []).map((n) => `<p class="asknote">${askEsc(n)}</p>`).join("")}<div class="askact"><button id="askGo" class="tbtn go">${pl.kind === "table" ? "Open table" : "Show on the map"}</button><span class="asknote">Add detail in the box above to refine, e.g. a year or another city.</span></div></div>` : `<p class="asknote warn">${askEsc(pl.reason)}</p>`;
  }
  out.innerHTML = h; ASK.lastQs = qs;
  ASK.faqList = askFaq(S.city || ($("city") && $("city").value)); out.removeAttribute("data-faq"); askFaqWire();
  out.querySelectorAll("[data-clr]").forEach((b) => b.onclick = () => { const k = b.dataset.clr; delete ASK.slots[k]; if (k === "city") delete ASK.slots.cities; ASK.text = ""; askRender(); });
  out.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => { ASK.focus = b.dataset.pick; ASK.confirmed = true; ASK.text = ""; askRender(); });
  out.querySelectorAll("[data-q]").forEach((b) => b.onclick = () => { const q = ASK.lastQs.find((z) => z.id === b.dataset.q), o = q.options[+b.dataset.o]; for (const [k, v] of Object.entries(o.set)) { if (k === "focus") { ASK.focus = v; ASK.confirmed = true; } else ASK.slots[k] = v; } ASK.text = ""; askRender(); });
  if ($("askGo")) $("askGo").onclick = askGo; askAnswerWire();
}
async function askGo() {
  const pl = ASK.plan; if (!pl || !pl.ok) return;
  if (pl.kind === "map") { location.assign(location.pathname + AskEngine.toQuery(pl.params)); return; }
  $("askGo").disabled = true; $("askGo").textContent = "Loading…";
  try { const t = await askTable(pl); if (t) { closeAsk(); showTable(t); } else toast("That table is not available yet."); } catch (e) { toast("Could not build the table: " + e.message); }
  if ($("askGo")) { $("askGo").disabled = false; $("askGo").textContent = "Open table"; }
}
async function askSubmit() {
  const v = $("askIn").value.trim(); if (!v) return; const before = ASK.focus; ASK.text = v;
  const probe = AskEngine.interpret(ASK.cat, ASK.idx, v, { slots: ASK.slots, focus: before, confirmed: false }, ASK.man);
  let slotOnly = probe.slotOnly; try { if (slotOnly && typeof AskAnswer !== 'undefined') { const q = AskAnswer.parse(v, { ...(probe.slots || ASK.slots) }, await askEnv()); if (q.hasFilter || (q.areas && q.areas.length)) slotOnly = false; } } catch (e) { /* keep probe result */ }
  probe.slotOnly = slotOnly;
  if (!probe.slotOnly) { ASK.focus = null; ASK.confirmed = false; ASK.qtext = v; ASK.llmPlan = null; }   // a new intent replaces the old one; slots such as the city carry over
  if (!probe.slotOnly) ASK.slots = ASK.slots.city ? { city: ASK.slots.city } : {};   // a new question keeps the city only; BHK, year and layer filters from the last one do not leak
  if (!probe.slotOnly) ASK.slots = ASK.slots.city ? { city: ASK.slots.city } : {};   // a new question keeps the city only; BHK, year and layer filters from the last one do not leak
  askRender(); $("askIn").value = "";
  await askRefreshAnswer(v, probe.slotOnly);
}
async function askRefreshAnswer(v, slotOnly) {
  const out = $("askOut"); if (!out) return; let extra = null;
  if (ASK.smart && ASK.llm && !slotOnly) { out.insertAdjacentHTML("afterbegin", `<p class="asknote" id="askThink">Thinking…</p>`); try { extra = await ASK.llm.plan(v, ASK); ASK.llmPlan = extra; } catch (e) { ASK.smartErr = e.message; } if ($("askThink")) $("askThink").remove(); }
  else if (slotOnly) extra = ASK.llmPlan || null;
  try { ASK.answer = await askAnswer(slotOnly && ASK.qtext ? ASK.qtext : v, extra); } catch (e) { ASK.answer = null; }
  if (ASK.answer && ASK.smart && ASK.llm && ASK.answer.rows && ASK.answer.rows.length) { try { ASK.answer.nice = await ASK.llm.explain(v, ASK.answer); } catch (e) { /* grounded template summary is used */ } }
  askRender();
}
function askFmt(v, t) { if (v == null || v === "") return "–"; if (t === "money") return "₹" + Math.round(v).toLocaleString("en-IN"); if (t === "pct") return (v > 0 ? "+" : "") + Math.round(v * 100) + "%"; if (t === "pct0") return Math.round(v * 100) + "%"; if (t === "num0") return Math.round(v); return askEsc(v); }
function askAnswerHtml(a) {
  if (!a) return ""; const cols = a.cols || [], rows = (a.rows || []).slice(0, 8);
  const tbl = rows.length ? `<div class="askans-t"><table><thead><tr>${cols.map((c) => `<th>${askEsc(c[1])}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${askFmt(r[c[0]], c[2])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "";
  const acts = rows.length && a.city ? `<button class="tbtn go" id="askAnsMap">Show on map</button>` : ""; const tb = (a.all || a.rows || []).length > 3 ? `<button class="tbtn" id="askAnsTbl">Open all ${(a.all || a.rows).length} rows</button>` : "";
  return `<div class="askans"><div class="asklab">Answer</div><b>${askEsc(a.title)}</b><p>${askEsc(a.nice || a.summary || "")}</p>${tbl}<div class="askact">${acts}${tb}</div>${(a.notes || []).slice(0, 2).map((n) => `<p class="asknote">${askEsc(n)}</p>`).join("")}${a.nice ? `<p class="asknote">Wording by the in-browser model; every number comes from the table above.</p>` : ""}</div>`;
}
function askAnswerWire() {
  const a = ASK.answer; if (!a) return;
  if ($("askAnsMap")) $("askAnsMap").onclick = () => { const q = new URLSearchParams(); q.set("city", a.city); q.set("rent", a.plan && a.plan.metric === "gap" ? "gap" : a.plan && a.plan.metric === "change" ? "change" : "actual"); if (a.year) q.set("ry", a.year); q.set("rb", a.bhk || 2); q.set("hl", (a.highlight || []).slice(0, 12).join("|")); location.assign(location.pathname + "?" + q.toString()); };
  if ($("askAnsTbl")) $("askAnsTbl").onclick = () => { const all = a.all || a.rows, cols = a.cols; closeAsk(); showTable({ title: a.title, subtitle: a.summary, filename: "citylens-answer", cols: cols.map((c) => ({ key: c[0], label: c[1], ...(c[2] === "money" ? { type: "money" } : c[2] === "pct" || c[2] === "pct0" ? { type: "pct" } : c[2] ? { type: "num", dp: 0 } : {}) })), rows: all, note: (a.notes || []).join(" ") }); };
}

/* FAQ: questions worded for the city on screen, limited to what that city has data for. Each one runs through the normal Ask engine. */
function askFaq(city) {
  const c = ASK.man && ASK.man.cities[city]; if (!c) return ASK_EXAMPLES; const n = c.name, q = [];
  if (c.rent) q.push(`Rent by area in ${n}`, `Which areas in ${n} are overpriced for what they offer?`, `How has rent changed in ${n} since ${c.rent_years && c.rent_years.length ? c.rent_years[0] : "2019"}?`, `2 BHK listings in ${n} with year posted`);
  if (c.model) q.push(`How accurate is the price model for ${n}?`, `What drives rent in ${n}?`);
  if (c.wards) q.push(c.rent ? `Rent by ward in ${n}` : `Wards of ${n}`);
  if (c.slums) q.push(`Where are the slums in ${n}?`);
  if (c.metro) q.push(`Which areas of ${n} gain most from the metro?`);
  q.push(`Where are the offices and IT parks in ${n}?`, `How fast is ${n} growing?`, `What data does ${n} have?`, "Compare all cities");
  return q;
}
function askFaqHtml(city) {
  const c = ASK.man && ASK.man.cities[city], l = askFaq(city); ASK.faqList = l;
  return `<div class="asklab">FAQ${c ? " · " + askEsc(c.name) : ""}</div><div class="askrow">${l.map((e, i) => `<button class="askchip" data-ex="${i}">${askEsc(e)}</button>`).join("")}</div>`;
}
function askFaqWire() { const o = $("askOut"); o.querySelectorAll("[data-ex]").forEach((b) => b.onclick = () => { $("askIn").value = (ASK.faqList || ASK_EXAMPLES)[+b.dataset.ex]; askSubmit(); }); }
function askFaqShow() {
  const o = $("askOut"); if (!o) return; const cur = (ASK.slots.city) || ($("city") && $("city").value);
  if (!o.innerHTML.trim() || o.dataset.faq) { o.innerHTML = askFaqHtml(cur); o.dataset.faq = cur; askFaqWire(); }
}
document.addEventListener("change", (e) => { if (e.target && e.target.id === "city" && ASK.open && ASK.ready) { const o = $("askOut"); if (o && o.dataset.faq) { ASK.slots = {}; if (ASK.man.cities[e.target.value]) ASK.slots.city = e.target.value; o.innerHTML = ""; askFaqShow(); } } });
async function openAsk() {
  let p = $("askPanel");
  if (!p) {
    p = document.createElement("div"); p.id = "askPanel"; p.className = "askp"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Ask CityLens");
    p.innerHTML = `<div class="askh"><b>Ask CityLens</b><button id="askX" class="tbtn round" aria-label="Close">×</button></div>
      <form id="askForm" class="askform" autocomplete="off"><input id="askIn" type="text" placeholder="Describe what you want to see, in your own words…" aria-label="Describe what you want to see"><button class="tbtn go" type="submit">Ask</button></form>
      <p class="asknote">Runs entirely in your browser: no account, no API, nothing sent anywhere. It matches your words to the views and tables below, asks what it needs, then opens the result.</p><label class="asksmart" id="askSmartL" hidden><input type="checkbox" id="askSmart"> Smart mode <span id="askSmartS"></span></label><div id="askOut"></div>`;
    document.body.appendChild(p);
    askSmartInit(); $("askX").onclick = closeAsk; $("askForm").onsubmit = (e) => { e.preventDefault(); askSubmit(); };
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !p.hidden) closeAsk(); });
  }
  p.hidden = false; ASK.open = true; $("askBtn").classList.add("on"); $("askBtn").setAttribute("aria-expanded", "true");
  try { await askLoad(); } catch (e) { $("askOut").innerHTML = `<p class="asknote warn">Could not load the catalogue (${askEsc(e.message)}).</p>`; return; }
  if (!ASK.slots.city) { const c = $("city") && $("city").value; if (c && ASK.man.cities[c]) ASK.slots.city = c; }   // start from the city on screen
  askFaqShow(); $("askIn").focus();
}
function closeAsk() { const p = $("askPanel"); if (p) p.hidden = true; ASK.open = false; $("askBtn").classList.remove("on"); $("askBtn").setAttribute("aria-expanded", "false"); }
$("askBtn").onclick = () => (ASK.open ? closeAsk() : openAsk());

/* Optional in-browser language model (see ask_llm.js). Off by default; the first switch-on downloads the weights. */
function askSmartInit() {
  if (typeof AskLLM === "undefined" || !AskLLM.supported()) return;   // no WebGPU: the rule-based Ask is all there is
  const l = $("askSmartL"), c = $("askSmart"), st = $("askSmartS"); l.hidden = false; l.title = "Runs a small language model inside your browser (WebGPU). One-time download of several hundred MB, no account, no API. Numbers still come from the data tables.";
  const on = async () => {
    st.textContent = "loading…";
    try { await AskLLM.load("light", (p) => { st.textContent = Math.round((p.progress || 0) * 100) + "%"; }); ASK.llm = AskLLM; ASK.smart = true; st.textContent = "on"; try { localStorage.setItem("clAskSmart", "1"); } catch (e) { /* optional */ } }
    catch (e) { c.checked = false; ASK.smart = false; st.textContent = "unavailable"; }
  };
  c.onchange = () => { if (c.checked) on(); else { ASK.smart = false; st.textContent = ""; try { localStorage.removeItem("clAskSmart"); } catch (e) { /* optional */ } } };
  try { if (localStorage.getItem("clAskSmart") === "1") { c.checked = true; on(); } } catch (e) { /* optional */ }
}
