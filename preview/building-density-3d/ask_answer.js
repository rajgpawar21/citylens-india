/* Ask, answer layer: understands questions about specific areas, budgets and rankings and answers them from the rent data directly, with the numbers it used.
   Pure functions (loadable in node for tests). It never invents a figure: every number comes from a row of rent.json.
   Handles: "rent in Kharadi", "Baner vs Aundh", "2 BHK under 25k in Pune", "cheapest areas near jobs in Hyderabad", "top 5 overpriced areas in Bengaluru", "between 15 and 20k".
   An optional in-browser language model (ask_llm.js) can fill the same plan structure for phrasings these rules miss; its output is validated here before use. */
(function (root) {
  const norm = (t) => String(t).toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
  const lev = (a, b) => { const m = a.length, n = b.length; if (Math.abs(m - n) > 1) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
  const money = (v, u) => { v = parseFloat(v); u = (u || "").toLowerCase(); return u === "k" || u === "thousand" ? v * 1e3 : u === "l" || u === "lakh" || u === "lac" ? v * 1e5 : v < 500 ? v * 1e3 : v; };   // "25" alone means 25k: rents are never Rs 25
  const NUM = "(\\d+(?:\\.\\d+)?)\\s*(k|thousand|lakh|lac|l)?\\b";
  function numbers(n0) {
    let n = n0.replace(/\b\d\s*bhk\b/g, " ").replace(/\b20\d\d\b/g, " "), min = null, max = null, m;
    if ((m = n.match(new RegExp("\\bbetween " + NUM + " (?:and|to) " + NUM)))) { const hi = money(m[3], m[4] || m[2]), lo = money(m[1], m[2] || m[4]); min = Math.min(lo, hi); max = Math.max(lo, hi); return { min, max }; }
    if ((m = n.match(new RegExp("\\b" + NUM + " (?:to|-) " + NUM)))) { const hi = money(m[3], m[4] || m[2]), lo = money(m[1], m[2] || m[4]); if (hi > 0) { min = Math.min(lo, hi); max = Math.max(lo, hi); return { min, max }; } }
    if ((m = n.match(new RegExp("\\b(?:under|below|less than|max|maximum|upto|up to|within|budget(?: of)?|at most|not more than|cheaper than|lower than|around)\\s*(?:rs|inr)?\\s*" + NUM)))) max = money(m[1], m[2]);
    if ((m = n.match(new RegExp("\\b(?:over|above|more than|at least|min|minimum|from|higher than|costlier than)\\s*(?:rs|inr)?\\s*" + NUM)))) min = money(m[1], m[2]);
    return { min, max };
  }
  function matchAreas(n, names) {   // longest names first so "koregaon park" beats "koregaon"; typo-tolerant for single long words
    const found = []; let rest = " " + n + " "; const sorted = names.slice().sort((a, b) => norm(b.name).length - norm(a.name).length);
    for (const a of sorted) { const k = norm(a.name); if (k.length < 3) continue; if (rest.includes(" " + k + " ")) { found.push(a); rest = rest.replace(" " + k + " ", " ~ "); } }
    const toks = rest.trim().split(" ").filter((t) => t.length >= 5 && t !== "~");
    for (const t of toks) for (const a of sorted) { const k = norm(a.name); if (!k.includes(" ") && k.length >= 5 && lev(t, k) === 1 && !found.includes(a)) { found.push(a); break; } }
    return found;
  }
  function parse(text, slots, env) {
    const n = norm(text), plan = { raw: text, city: slots.city || null, cities: slots.cities || null, bhk: slots.bhk || null, year: slots.year || null, areas: [], min: null, max: null, topn: null, metric: "rent", order: null, near: null, listAll: false };
    const nm = numbers(n); plan.min = nm.min; plan.max = nm.max;
    let m = n.match(/\b(?:top|best|first|cheapest|costliest|priciest|lowest|highest)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b/) || n.match(/\b(\d+|five|ten|three)\s+(?:cheapest|costliest|priciest|best|top|areas|places|localities|neighbourhoods|neighborhoods)\b/);
    if (m && !/bhk/.test(n.slice(m.index, m.index + m[0].length + 5))) { const v = WORDS[m[1]] || parseInt(m[1], 10); if (v > 0 && v <= 50 && v !== plan.year) plan.topn = v; }
    if (/\b(cheap|cheapest|affordable|budget|lowest|inexpensive|least expensive|low rent)\b/.test(n)) plan.order = "asc";
    if (/\b(expensive|priciest|costliest|costly|pricey|highest|premium|luxury|most expensive)\b/.test(n)) plan.order = "desc";
    if (/\b(overpriced|overvalued|too expensive for|paying too much)\b/.test(n)) { plan.metric = "gap"; plan.order = "desc"; }
    if (/\b(underpriced|undervalued|bargain|good value|value for money|worth|steal|hidden gem)\b/.test(n)) { plan.metric = "gap"; plan.order = "asc"; }
    if (/\b(rose|risen|rising|growth|grown|grew|increase|appreciat|jump|surge|fastest growing|gone up|more expensive|pricier|costlier|gotten expensive|got expensive)\b/.test(n)) { plan.metric = "change"; plan.order = "desc"; }
    if (/\b(fell|fallen|dropped|declin|decrease|gone down|falling)\b/.test(n)) { plan.metric = "change"; plan.order = "asc"; }
    if (/\b(near|close to|closest to|commute|walkable|access to)\b.*\b(jobs?|offices?|work|workplace|it park|tech)\b|\b(jobs?|offices?|work)\b.*\b(near|close|access|commute)\b|\bjobs access\b|\bnear (?:my )?(?:office|work)\b/.test(n)) plan.near = "work";
    else if (/\b(near|close to|access to)\b.*\b(metro|station|rail)\b|\bmetro (?:access|connected|nearby)\b/.test(n)) plan.near = "metro";
    else if (/\b(daily life|lifestyle|amenit|walkable|restaurants?|dining|parks?)\b/.test(n) && /\b(near|good|best|access|with)\b/.test(n)) plan.near = "life";
    const cities = plan.cities && plan.cities.length ? plan.cities : plan.city ? [plan.city] : Object.keys(env.areas);
    const cityWords = new Set(["delhi", "ncr", "pune", "bengaluru", "bangalore", "hyderabad", "prayagraj", "allahabad", "jhansi"].concat(env.cities.map((c) => norm(env.cityName(c))))), pool = []; for (const c of cities) for (const a of (env.areas[c] || [])) if (!cityWords.has(norm(a.name))) pool.push({ ...a, city: c });   // an area literally named like its city ("Hyderabad") would swallow city mentions
    plan.areas = matchAreas(n, pool).map((a) => ({ name: a.name, city: a.city }));
    if (plan.areas.length && !plan.city) { const cs = [...new Set(plan.areas.map((a) => a.city))]; if (cs.length === 1) plan.city = cs[0]; }
    plan.listAll = /\b(all areas|every area|list (?:of )?areas|areas in)\b/.test(n);
    plan.hasFilter = plan.min != null || plan.max != null || plan.topn != null || !!plan.order || !!plan.near || plan.listAll || /\bwhere (?:can|should) i (?:live|rent|stay|look)\b|\bwhich areas?\b|\bwhere to (?:live|rent)\b|\bareas? (?:with|under|below|within)\b/.test(n);
    return plan;
  }
  const inr = (v) => "₹" + Math.round(v).toLocaleString("en-IN"), pct = (g) => (g > 0 ? "+" : "") + Math.round(g * 100) + "%";
  const goodYears = (d) => { const n = {}; for (const a of d.areas) for (const y in a.s) if (a.s[y].r2 > 0 || a.s[y].r1 > 0 || a.s[y].r3 > 0) n[y] = (n[y] || 0) + 1; const best = Math.max(1, ...Object.values(n)); const ok = d.years.map(String).filter((y) => (n[y] || 0) >= Math.max(8, best * 0.2)); return ok.length ? ok : d.years.map(String); };   // a year with a handful of areas is not "the latest" for answers
  const latestYear = (d, y) => String(y && d.years.map(String).includes(String(y)) ? y : goodYears(d).slice(-1)[0]);
  const obs = (a, y, b) => { const e = a.s[y]; return e && e["r" + b] > 0 ? e["r" + b] : 0; };   // reported
  const val = (a, y, b) => { const e = a.s[y]; return obs(a, y, b) || (e && e["d" + b] > 0 ? e["d" + b] : 0); };   // reported, else estimated from the area's other sizes (one model for all sizes)
  function rowsFor(d, Y, bhk, env, city) {
    const first = d.years.map(String)[0]; const base = d.areas.map((a) => { const r = val(a, Y, bhk); if (!r) return null; const est = !obs(a, Y, bhk); let b0 = 0, by = null; for (const y of d.years.map(String)) { if (+y >= +Y) break; const v = obs(a, y, bhk); if (v) { b0 = v; by = y; break; } }
      const ex = a.s[Y] && (a.s[Y]["x" + bhk] || (bhk === 2 && a.s[Y].ex)) || null; return { name: a.name, est, rent: r, pins: a.pins || 0, change: b0 && !est ? r / b0 - 1 : null, since: by, exp: ex, gap: ex ? r / ex - 1 : null, x: a.x, y: a.y }; }).filter(Boolean);
    const sorted = base.map((r) => r.rent).sort((a, b) => a - b); for (const r of base) { r.pctile = sorted.length > 1 ? sorted.filter((v) => v < r.rent).length / (sorted.length - 1) : 0.5; if (env.lens) { r.lens = {}; } }
    return base;
  }
  function run(plan, env) {
    const out = { plan, notes: ["Medians from different sources and years are not strictly comparable; thin areas rest on few reports."] };
    const cities = plan.cities && plan.cities.length ? plan.cities : plan.city ? [plan.city] : Object.keys(env.data);
    const bhk = plan.bhk || 2; out.bhk = bhk;
    if (plan.areas.length) {   // specific places
      const cs = {}; const rows = [], hl = [];
      for (const a of plan.areas) { const d = env.data[a.city]; if (!d) continue; const Y = latestYear(d, plan.year); (cs[a.city] = cs[a.city] || rowsFor(d, Y, bhk, env, a.city)); let r = cs[a.city].find((x) => x.name === a.name), YY = Y;
        if (!r) for (const y of d.years.map(String).slice().reverse()) { if (y === Y) continue; const alt = rowsFor(d, y, bhk, env, a.city).find((x) => x.name === a.name); if (alt) { r = alt; YY = y; out.notes.push(`${a.name} has no ${bhk} BHK rent for ${Y}; showing ${y}.`); break; } }
        if (r) { rows.push({ city: env.cityName(a.city), year: YY, ...r }); hl.push(a.name); } else out.notes.push(`${a.name} has no ${bhk} BHK rent in any year.`); }
      if (!rows.length) return null;
      out.kind = rows.length > 1 ? "compare" : "area"; out.highlight = hl; out.city = plan.areas[0].city; out.year = rows[0].year; out.rows = rows;
      out.cols = [["name", "Area"], ["city", "City"], ["rent", `${bhk} BHK rent / month`, "money"], ["year", "Year"], ["change", "Change since earliest", "pct"], ["exp", "Model expects", "money"], ["gap", "Gap vs model", "pct"], ["pctile", "Pricier than % of areas", "pct0"]];
      out.title = rows.length > 1 ? "Comparison: " + rows.map((r) => r.name).join(" vs ") : rows[0].name + ", " + rows[0].city;
      out.summary = rows.map((r) => `${r.name} (${r.city}): ${bhk} BHK ${inr(r.rent)}/month${r.est ? " (estimated from this area's other sizes, none reported)" : ""} in ${r.year}${r.change != null ? `, ${pct(r.change)} since ${r.since}` : ""}.${r.exp ? " " : ""}${r.exp ? `The fitted model expects ${inr(r.exp)}, so it is ${Math.abs(Math.round(r.gap * 100))}% ${r.gap >= 0 ? "above" : "below"} that.` : ""} It is pricier than ${Math.round(r.pctile * 100)}% of areas in ${r.city}${r.pins < 2 ? " (one report only: treat as indicative)" : ""}.`).join(" ");
      return out;
    }
    if (!plan.hasFilter) return null;
    const all = [];
    for (const c of cities) { const d = env.data[c]; if (!d) continue; const Y = latestYear(d, plan.year); for (const r of rowsFor(d, Y, bhk, env, c)) { r.city = env.cityName(c); r.cityKey = c; r.year = Y; if (plan.near && env.lens) r.lensv = env.lens(c, r, plan.near); all.push(r); } }
    if (!all.length) { out.kind = "none"; out.title = "No rent data"; out.summary = "None of the cities in scope has rent data yet. Prayagraj and Jhansi have none."; out.rows = []; out.cols = []; return out; }
    let near = plan.near;
    if (near && !all.some((r) => r.lensv != null)) { out.notes.push("Access scores are only computed for the city open on the map, so this list is ordered by rent. Open that city to rank by access."); near = null; }
    let rows = all.filter((r) => (plan.min == null || r.rent >= plan.min) && (plan.max == null || r.rent <= plan.max));
    const m = plan.metric, dir = plan.order === "desc" ? -1 : 1;
    if (m !== "rent") rows = rows.filter((r) => r[m] != null).sort((a, b) => dir * (a[m] - b[m]));
    else if (near && rows.some((r) => r.lensv != null)) rows = rows.filter((r) => r.lensv != null).sort((a, b) => b.lensv - a.lensv || a.rent - b.rent);
    else rows = rows.sort((a, b) => (plan.order === "desc" ? -1 : 1) * (a.rent - b.rent));
    const total = rows.length; out.all = rows; rows = rows.slice(0, plan.topn || 10);
    out.kind = "rank"; out.rows = rows; out.highlight = rows.map((r) => r.name); out.city = cities.length === 1 ? cities[0] : null; out.year = rows[0] ? rows[0].year : null;
    out.cols = [["name", "Area"], ...(cities.length > 1 ? [["city", "City"]] : []), ["rent", `${bhk} BHK rent / month`, "money"], ...(near ? [["lensv", near === "work" ? "Jobs access (0-100)" : near === "metro" ? "Metro access (0-100)" : "Daily-life access (0-100)", "num0"]] : []), ["change", "Change since earliest", "pct"], ["gap", "Gap vs model", "pct"]];
    const bud = plan.min != null && plan.max != null ? ` between ${inr(plan.min)} and ${inr(plan.max)}` : plan.max != null ? ` under ${inr(plan.max)}` : plan.min != null ? ` above ${inr(plan.min)}` : "";
    const what = m === "gap" ? (plan.order === "desc" ? "most above the model's expectation" : "most below the model's expectation") : m === "change" ? (plan.order === "desc" ? "biggest rent rise" : "biggest rent fall") : near ? (near === "work" ? "best job access first" : near === "metro" ? "best metro access first" : "best daily-life access first") : plan.order === "desc" ? "most expensive first" : "cheapest first";
    out.title = `${bhk} BHK areas${bud}: ${what}`;
    const f0 = rows[0], fv = m === "gap" ? `${pct(f0.gap)} vs the model` : m === "change" ? `${pct(f0.change)} since ${f0.since}` : `${inr(f0.rent)}/month`;
    if (rows.some((r) => r.est)) out.notes.push(`${rows.filter((r) => r.est).length} of the rows show a ${bhk} BHK rent estimated from the area's other sizes (marked "est."); the rest are reported.`);
    for (const r of rows) if (r.est) r.name = r.name + " (est.)";
    out.summary = rows.length ? `${total} area${total === 1 ? "" : "s"} match${total === 1 ? "es" : ""}; showing ${rows.length}. First: ${f0.name} (${f0.city}), ${fv}${m !== "rent" ? `, rent ${inr(f0.rent)}/month` : ""}.` : `No ${bhk} BHK area matches${bud}. Try a higher budget or another city.`;
    return out;
  }
  function validatePlan(p, env) {   // the optional language model may only fill known fields with values from known sets
    const ok = {}; if (!p || typeof p !== "object") return null;
    if (env.cities.includes(p.city)) ok.city = p.city; if ([1, 2, 3].includes(+p.bhk)) ok.bhk = +p.bhk; if (+p.year >= 2015 && +p.year <= 2030) ok.year = String(p.year);
    for (const k of ["min", "max"]) if (typeof p[k] === "number" && p[k] > 0 && p[k] < 5e6) ok[k] = p[k]; if (Number.isInteger(p.topn) && p.topn > 0 && p.topn <= 50) ok.topn = p.topn;
    if (["asc", "desc"].includes(p.order)) ok.order = p.order; if (["rent", "gap", "change"].includes(p.metric)) ok.metric = p.metric; if (["work", "metro", "life"].includes(p.near)) ok.near = p.near;
    if (Array.isArray(p.areas)) ok.areas = p.areas.filter((n) => typeof n === "string").slice(0, 4); return ok;
  }
  const api = { parse, run, validatePlan, norm, numbers, matchAreas };
  if (typeof module !== "undefined") module.exports = api; else root.AskAnswer = api;
})(typeof window !== "undefined" ? window : globalThis);
