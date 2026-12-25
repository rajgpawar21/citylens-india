/* Ask engine: turns a plain-language request into matching views, tables and questions. No server, no API, no model download.
   Method: weighted keyword matching (BM25) over web/ask_catalogue.json, a small domain synonym list, phrase bonuses, and rule-based slot extraction
   (city, year, flat size, type of place). Ambiguity is turned into clarifying questions instead of a guess. Pure functions; also loaded by node for tests. */
(function (root) {
  "use strict";
  const CITY_ALIASES = {
    pune: ["pune", "pimpri", "chinchwad", "pcmc", "hinjewadi", "kothrud", "wakad"],
    bengaluru: ["bengaluru", "bangalore", "blr", "bengalooru", "whitefield", "koramangala"],
    hyderabad: ["hyderabad", "hyd", "secunderabad", "hitec"],
    delhi_ncr: ["delhi", "ncr", "gurgaon", "gurugram", "noida", "ghaziabad", "faridabad", "dwarka"],
    prayagraj: ["prayagraj", "allahabad"],
    jhansi: ["jhansi"],
  };
  const POI_WORDS = {
    dining: ["restaurant", "restaurants", "cafe", "cafes", "food", "dining", "eat", "eating"], nightlife: ["nightlife", "bar", "bars", "pub", "pubs", "club", "clubs"],
    malls: ["mall", "malls", "shopping"], cinemas: ["cinema", "cinemas", "movie", "movies", "theatre", "theater", "multiplex", "multiplexes"], parks: ["park", "parks", "garden", "gardens", "green space", "green spaces", "open space", "open spaces", "greenery"],
    hospitals: ["hospital", "hospitals", "clinic", "clinics", "healthcare", "medical"], education: ["school", "schools", "college", "colleges", "university", "universities", "education"],
    offices: ["office", "offices", "workplace", "workplaces", "employer", "employers"], sez: ["sez", "sezs", "it park", "it parks", "tech park"], airports: ["airport", "airports"],
    banks: ["bank", "banks", "bank branch", "bank branches"], lakes: ["lake", "lakes", "pond", "ponds", "waterbody", "waterbodies", "water body"],
    hotels: ["hotel", "hotels", "stay", "lodging"], pharmacies: ["pharmacy", "pharmacies", "chemist", "chemists", "drug store"], fuel: ["petrol pump", "petrol pumps", "fuel", "petrol", "gas station", "gas stations", "ev charging"], govt: ["government office", "government offices", "govt office", "police", "police station", "police stations", "post office"],
    grocery: ["supermarket", "supermarkets", "grocery", "groceries", "kirana"], gyms: ["gym", "gyms", "fitness", "yoga", "swimming pool"], clinics: ["dentist", "dentists", "doctor", "doctors", "dental"], it_firms: ["it company", "it companies", "software company", "software companies", "tech company", "tech companies", "it firm", "it firms"], atms: ["atm", "atms", "cash machine"], delhi_bus: ["bus stop", "bus stops"], delhi_metro: ["metro stop", "metro stops"], speed_mobile: ["mobile speed", "4g", "5g", "mobile internet", "mobile network"], speed_fixed: ["broadband", "wifi", "fibre", "fiber", "fixed internet", "internet speed", "internet speeds"],
    flood2023: ["flood", "floods", "flooding", "flooded", "waterlogging"], localities: ["locality", "localities", "neighbourhood boundaries"],
  };
  const SYN = [   // canonical token -> words that mean the same in this domain
    ["expensive", ["pricey", "costly", "costliest", "priciest", "dear", "luxury", "premium", "highest"]], ["cheap", ["cheapest", "affordable", "budget", "inexpensive", "lowest", "bargain"]],
    ["growth", ["growing", "rise", "rising", "rose", "increase", "increased", "appreciation", "appreciate", "hike", "expanding", "expansion", "jump", "jumped", "surge", "surged", "spike", "soared", "gone up", "went up", "shot up", "boom"]], ["change", ["trend", "trends", "evolution", "history", "over time"]],
    ["rent", ["rental", "rents", "renting", "tenant", "tenants", "lease", "leasing", "rent price", "rent prices"]], ["undervalued", ["underpriced", "undervalue", "hidden gem", "hidden gems", "mispriced", "steal", "underrated", "overlooked", "undiscovered", "sleeper"]],
    ["overpriced", ["overvalued", "overheated", "bubble", "hyped", "overpay", "overpaying", "overpaid", "paying too much"]], ["listing", ["listings", "ads", "advertisements", "advertisement", "advert", "adverts", "listed", "posted", "scraped", "classifieds"]],
    ["table", ["spreadsheet", "csv", "excel", "download", "export", "tabulate", "compile", "list"]], ["compare", ["comparison", "versus", "vs"]],
    ["accuracy", ["accurate", "reliable", "trust", "validated", "validation", "r2", "error"]], ["factor", ["factors", "driver", "drivers", "feature", "features", "weights", "weight", "determinants", "predicts", "predict", "predictors", "explains", "explain"]],
    ["ward", ["wards", "prabhag", "municipal", "corporation"]], ["slum", ["slums", "jhuggi", "informal", "basti"]], ["job", ["jobs", "employment", "work", "commute", "workplace"]],
  ];
  const STOP = new Set("a an the of in on at to for from by with and or is are was were be been it its this that these those i me my we our you your show give tell find get want need see look please can could would should what which where who how do does did there here about any some all than then so if as into over under near me us them area areas city cities".split(" "));
  const TABLE_WORDS = ["table", "spreadsheet", "csv", "download", "export", "rank", "ranking", "list", "compile", "tabulate", "excel"];
  const MAP_WORDS = ["map", "where", "highlight", "locate", "view", "plot", "draw"];
  const CROSS_WORDS = ["compare", "comparison", "all cities", "every city", "which city", "each city", "between cities", "cities"];

  const norm = (t) => String(t).toLowerCase().replace(/(\d)\s*-?\s*(bhk|bed(room)?s?|bd)\b/g, "$1 bhk").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const stem = (w) => (w.length > 4 && w.endsWith("ies") ? w.slice(0, -3) + "y" : w.length > 5 && w.endsWith("ly") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
  const toks = (t) => norm(t).split(" ").filter(Boolean).map(stem);
  const CITY_WORDS = new Set(Object.values(CITY_ALIASES).flat().map(stem));   // city names carry no intent; they are slots
  const SYNMAP = new Map(); for (const [c, ws] of SYN) for (const w of ws) for (const part of [norm(w)]) SYNMAP.set(part, c);
  function expand(text) {   // stemmed content tokens plus canonical synonym tokens
    const n = norm(text), out = []; const t = n.split(" ").filter(Boolean);
    for (let i = 0; i < t.length; i++) {
      const s = stem(t[i]); if (STOP.has(t[i]) || STOP.has(s) || CITY_WORDS.has(s)) continue; out.push([s, 1]);
      for (const cand of [t[i], s, t[i] + " " + (t[i + 1] || "")]) if (SYNMAP.has(cand.trim())) out.push([SYNMAP.get(cand.trim()), 0.7]);
    }
    return out;
  }

  function extractSlots(text, prev) {
    const n = norm(text), slots = Object.assign({}, prev || {}), found = {};
    const cities = []; for (const [k, al] of Object.entries(CITY_ALIASES)) if (al.some((a) => new RegExp("\\b" + a + "\\b").test(n))) cities.push(k);
    if (cities.length === 1) { slots.city = cities[0]; found.city = cities[0]; delete slots.cities; } else if (cities.length > 1) { slots.cities = cities; found.cities = cities; delete slots.city; }
    const years = [...n.matchAll(/\b(20[12]\d)\b/g)].map((m) => +m[1]); if (years.length) { slots.year = years[years.length - 1]; found.year = slots.year; if (years.length > 1) { slots.fromYear = Math.min(...years); } }
    else if (/\b(latest|current|currently|now|today|recent|newest)\b/.test(n)) { slots.year = "latest"; found.year = "latest"; }
    else if (/\b(earliest|oldest|first year)\b/.test(n)) { slots.year = "earliest"; found.year = "earliest"; }
    const b = n.match(/\b([1-4]) bhk\b/); if (b) { slots.bhk = +b[1]; found.bhk = +b[1]; } else if (/\bstudio\b/.test(n)) { slots.bhk = 1; found.bhk = 1; }
    const poi = []; for (const [id, ws] of Object.entries(POI_WORDS)) if (ws.some((w) => new RegExp("\\b" + w + "\\b").test(n))) poi.push(id);
    if (poi.length) { slots.poi = poi; found.poi = poi; }
    const words = n.split(" "), has = (L) => L.some((w) => (w.includes(" ") ? n.includes(w) : words.includes(w)));
    found.wantsTable = has(TABLE_WORDS); found.wantsMap = has(MAP_WORDS); found.cross = has(CROSS_WORDS) || (slots.cities && slots.cities.length > 1) || /\b(all|every) (the )?cit/.test(n);
    return { slots, found };
  }

  function buildIndex(cat) {
    const docs = cat.intents.map((it) => {
      const f = new Map(), add = (text, w) => { for (const [t, wt] of expand(text)) f.set(t, (f.get(t) || 0) + w * wt); };
      add(it.title, 2); add(it.blurb, 1); (it.terms || []).forEach((t) => add(t, 3)); (it.examples || []).forEach((t) => add(t, 2));
      const len = [...f.values()].reduce((a, b) => a + b, 0); return { it, f, len, phrases: (it.terms || []).map(norm), title: new Set(expand(it.title).map(([t]) => t)) };
    });
    const df = new Map(); docs.forEach((d) => d.f.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
    return { docs, df, N: docs.length, avg: docs.reduce((a, d) => a + d.len, 0) / docs.length };
  }

  function availability(it, city, man) {
    if (!city || !man) return { ok: true, missing: [] };
    const c = man.cities[city]; if (!c) return { ok: false, missing: ["city"] }; const miss = [];
    for (const need of it.needs || []) if (!c[need === "rent" ? "rent" : need] ) miss.push(need);
    return { ok: !miss.length, missing: miss };
  }

  function rank(index, text, slots, found, man, focus) {
    const q = expand(text), n = norm(text), k1 = 1.2, b = 0.75, out = [];
    for (const d of index.docs) {
      let s = 0; const why = [];
      for (const [t, w] of q) { const tf = d.f.get(t); if (!tf) continue; const idf = Math.log(1 + (index.N - (index.df.get(t) || 0) + 0.5) / ((index.df.get(t) || 0) + 0.5)); s += w * idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d.len / index.avg)); if (!why.includes(t) && w === 1) why.push(t); }
      for (const p of d.phrases) if (p && new RegExp("\\b" + p + "\\b").test(n)) { s += 1.2 + 0.8 * Math.sqrt(p.split(" ").length); why.unshift(p); }
      for (const [t, w] of q) if (w === 1 && d.title.has(t)) s += 1.5;   // a word of the request that is in the view's title
      const it = d.it;
      if (found.wantsTable) s *= it.kind === "table" ? 1.6 : 0.8; else if (found.wantsMap && it.kind === "map") s *= 1.1;
      if (found.poi && it.id === "points") s += 4; if (found.poi && it.id !== "points" && !/hospital|school|college|bank|lake|mall|park/.test(it.id)) s *= 0.85;
      if (found.cross && it.cross_city) s += 3.5; if (found.cross && !it.cross_city) s *= 0.7;
      if (!found.cross && it.cross_city && !found.wantsTable && !/source|licen|accura|trust|theory|priced in|data do you/.test(n) ) s *= 0.8;
      if (focus && it.id === focus) s *= 1.15;
      const av = availability(it, slots.city, man); if (!av.ok) s *= 0.8;
      out.push({ id: it.id, kind: it.kind, title: it.title, blurb: it.blurb, score: Math.round(s * 100) / 100, why: why.slice(0, 4), available: av.ok, missing: av.missing, uses: it.uses || [], needs: it.needs || [], cross_city: !!it.cross_city, group: it.group });
    }
    return out.sort((a, b2) => b2.score - a.score);
  }

  const CITY_NAMES = (man) => Object.fromEntries(Object.entries(man.cities).map(([k, v]) => [k, v.name]));
  function citiesWith(it, man) { return Object.keys(man.cities).filter((c) => availability(it, c, man).ok); }

  function interpret(cat, index, text, state, man) {
    state = state || {}; const { slots, found } = extractSlots(text, state.slots); const ranked = rank(index, text, slots, found, man, state.focus);
    const contentTokens = expand(text).filter(([t]) => !Object.values(CITY_ALIASES).flat().includes(t) && !/^20\d\d$/.test(t) && !/^\d$/.test(t) && t !== "bhk" && !["latest", "current", "now", "recent", "today", "earliest"].includes(t));
    const setsSlot = Object.entries(found).some(([k, v]) => v && !/^(wantsTable|wantsMap|cross)$/.test(k) && (!Array.isArray(v) || v.length));
    const slotOnly = !!state.focus && contentTokens.length <= 1 && setsSlot;   // a bare reply such as "2025" or "in Pune" refines the last question; other text starts a new one
    const top = ranked[0], second = ranked[1], weak = !top || top.score < 1.2;
    const focusId = slotOnly ? state.focus : weak ? null : top.id; const it = focusId ? cat.intents.find((x) => x.id === focusId) : null;
    const questions = [];
    if (it && !slotOnly && second && !weak && second.score >= top.score * 0.86 && second.id !== top.id && !state.confirmed)
      questions.push({ id: "intent", blocking: true, text: "These two fit about equally. Which do you mean?", options: ranked.slice(0, 3).filter((r) => r.score >= top.score * 0.7).map((r) => ({ label: r.title, set: { focus: r.id } })) });
    if (it && (it.uses || []).includes("city") && !it.cross_city && !slots.city) questions.push({ id: "city", blocking: true, text: "Which city?", options: citiesWith(it, man).map((c) => ({ label: man.cities[c].name, set: { city: c } })) });
    if (it && slots.city && man.cities[slots.city] && !availability(it, slots.city, man).ok) { const alt = citiesWith(it, man); questions.push({ id: "unavailable", blocking: true, text: `${man.cities[slots.city].name} has no ${availability(it, slots.city, man).missing.join(" / ")} data for this view. Pick another city?`, options: alt.map((c) => ({ label: man.cities[c].name, set: { city: c } })) }); }
    const cm = slots.city && man.cities[slots.city];
    if (it && cm && (it.uses || []).includes("year") && !slots.year && cm.rent_years.length > 1) questions.push({ id: "year", blocking: false, text: "Which year? (default: the latest well-covered year)", options: [...cm.rent_years].reverse().map((y) => ({ label: String(y), set: { year: y } })) });
    if (it && (it.uses || []).includes("bhk") && !slots.bhk) questions.push({ id: "bhk", blocking: false, text: "Which flat size? (default: 2 BHK)", options: [1, 2, 3].map((v) => ({ label: v + " BHK", set: { bhk: v } })) });
    if (it && it.id === "points" && !(slots.poi || []).length) questions.push({ id: "poi", blocking: true, text: "Which kind of place?", options: Object.keys(POI_WORDS).map((p) => ({ label: p, set: { poi: [p] } })) });
    return { slots, found, ranked: ranked.slice(0, 4), focus: focusId, weak, slotOnly, questions };
  }

  function plan(cat, focusId, slots, man) {
    const it = cat.intents.find((x) => x.id === focusId); if (!it) return { ok: false, reason: "No view selected." };
    const city = slots.city, c = city && man.cities[city]; const a = it.action, steps = [], params = {};
    if (!it.cross_city && (it.uses || []).includes("city") && !city) return { ok: false, reason: "Choose a city first." };
    const av = availability(it, city, man); if (!av.ok) return { ok: false, reason: `${c ? c.name : "This city"} has no ${av.missing.join(" / ")} data for this view.` };
    let year = slots.year, notes = [];
    if (c && (it.uses || []).includes("year") && year) {
      const ys = c.rent_years; if (year === "latest") year = ys[ys.length - 1]; else if (year === "earliest") year = ys[0];
      else if (!ys.includes(year)) { const near = ys.reduce((p, y) => (Math.abs(y - year) < Math.abs(p - year) ? y : p), ys[0]); notes.push(`No rent data for ${year}; using ${near}.`); year = near; }
    }
    if (city) params.city = city;
    if (a.type === "rent") {
      params.rent = a.mode; if (year) params.ry = year; if (slots.bhk && (it.uses || []).includes("bhk")) params.rb = slots.bhk; if (a.flip) params.rf = 1; if (a.geo) params.geo = a.geo.join(",");
      if (a.listings) { params.rl = 1; if (slots.bhk) params.rlb = slots.bhk; delete params.ry; }
      steps.push(`Open the Rents tab for ${c.name}` + (a.mode === "gap" ? ", in the 'Vs score' view" : a.mode === "change" ? ", in the 'Change' view" : "") + (year ? `, ${year}` : "") + (params.rb ? `, ${params.rb} BHK` : "") + (a.flip ? ", cheapest or lowest-gap first" : "") + (a.geo ? ", wards shaded by rent" : "") + (a.listings ? ", listings switched on" : "") + ".");
    } else if (a.type === "layer") { params.layer = a.layer; steps.push(`Show the ${it.title.toLowerCase()} layer for ${c.name}.`); }
    else if (a.type === "corridors") { params.corridors = 1; steps.push(`Show the growth corridors for ${c.name}.`); }
    else if (a.type === "geo") { params.geo = a.geo.join(","); steps.push(`Switch on ${a.geo.join(" and ")} for ${c.name}.`); }
    else if (a.type === "points") {
      const want = slots.poi || [], have = Object.keys(c.point_layers), ok = want.filter((p) => have.includes(p)), miss = want.filter((p) => !have.includes(p));
      if (!ok.length) return { ok: false, reason: `${c.name} has no ${want.join(", ")} layer.` }; if (miss.length) notes.push(`${c.name} has no ${miss.join(", ")} layer.`);
      params.pts = ok.join(","); steps.push(`Put ${ok.map((p) => c.point_layers[p]).join(", ")} on the map for ${c.name}.`);
    } else if (a.type === "table") { steps.push(`Open the table "${it.title}"` + (c && !it.cross_city ? ` for ${c.name}` : "") + (year && (it.uses || []).includes("year") ? `, ${year}` : "") + "."); return { ok: true, kind: "table", table: a.table, what: a.what, city, year, bhk: slots.bhk || 2, steps, notes, title: it.title }; }
    return { ok: true, kind: "map", params, steps, notes, title: it.title };
  }

  function toQuery(params) { return "?" + Object.entries(params).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&"); }

  const api = { interpret, plan, buildIndex, extractSlots, toQuery, CITY_ALIASES, POI_WORDS, norm, citiesWith, availability, CITY_NAMES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.AskEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
