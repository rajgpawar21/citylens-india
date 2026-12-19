/* Checks the answer layer on real data: node scripts/ask_answer_eval.js  (prints JSON: failures list). Cases in tests/ask_answer_cases.json */
const fs = require("fs"), path = require("path"), A = require("../web/ask_answer.js"), E = require("../web/ask_engine.js");
const ROOT = path.join(__dirname, ".."), man = JSON.parse(fs.readFileSync(ROOT + "/web/data/capabilities.json")), cat = JSON.parse(fs.readFileSync(ROOT + "/web/ask_catalogue.json")), idx = E.buildIndex(cat);
const data = {}, areas = {};
for (const c of Object.keys(man.cities)) { const p = ["rent.full.json", "rent.json"].map((f) => `${ROOT}/web/data/${c}/${f}`).find(fs.existsSync); if (p) { data[c] = JSON.parse(fs.readFileSync(p)); areas[c] = data[c].areas.map((a) => ({ name: a.name, x: a.x, y: a.y, s: a.s })); } }
const env = { cityAliases: E.CITY_ALIASES, data, areas, cities: Object.keys(man.cities), cityName: (c) => man.cities[c].name };
const cases = JSON.parse(fs.readFileSync(ROOT + "/tests/ask_answer_cases.json")), rep = { n: cases.length, failures: [], answered: 0 };
for (const [q, want] of cases) {
  const slots = E.extractSlots(q, {}).slots, plan = A.parse(q, slots, env), res = A.run(plan, env); const got = { kind: res ? res.kind : null, ...(res && res.rows ? { n: res.rows.length } : {}) };
  let bad = null;
  if (want.kind !== undefined && got.kind !== want.kind) bad = ["kind", want.kind, got.kind];
  for (const k of ["min", "max", "topn", "bhk", "metric", "order", "near", "city"]) if (!bad && want[k] !== undefined && JSON.stringify(plan[k]) !== JSON.stringify(want[k])) bad = [k, want[k], plan[k]];
  if (!bad && want.areas && JSON.stringify(plan.areas.map((a) => a.name).sort()) !== JSON.stringify(want.areas.slice().sort())) bad = ["areas", want.areas, plan.areas.map((a) => a.name)];
  if (!bad && want.ordered && res && res.rows.length > 1) { const v = res.rows.map((r) => r[want.ordered.key]); const ok = v.every((x, i) => i === 0 || (want.ordered.dir > 0 ? v[i - 1] <= x : v[i - 1] >= x)); if (!ok) bad = ["order", want.ordered, v.slice(0, 5)]; }
  if (!bad && want.within && res) { const [lo, hi] = want.within; if (!res.rows.every((r) => r.rent >= lo && r.rent <= hi)) bad = ["within", want.within, res.rows.map((r) => r.rent)]; }
  if (res) rep.answered++; if (bad) rep.failures.push({ q, bad });
}
console.log(JSON.stringify(rep));
