// Usage: node scripts/ask_eval.js  -> JSON report of Ask accuracy on tests/ask_queries.json
const fs = require("fs"), path = require("path"), root = path.join(__dirname, "..");
const E = require(path.join(root, "web/ask_engine.js")), cat = JSON.parse(fs.readFileSync(path.join(root, "web/ask_catalogue.json"))), man = JSON.parse(fs.readFileSync(path.join(root, "web/data/capabilities.json"))), idx = E.buildIndex(cat);
const Q = JSON.parse(fs.readFileSync(path.join(root, "tests/ask_queries.json"))), rep = { sets: {}, failures: [], slots: [], questions: [] };
for (const set of ["dev", "heldout", "blind", "blind2"]) {
  let t1 = 0, t3 = 0; for (const [q, want] of Q[set]) { const r = E.interpret(cat, idx, q, {}, man), ids = r.ranked.map((x) => x.id); if (ids[0] === want) t1++; else rep.failures.push({ set, q, want, got: ids.slice(0, 3) }); if (ids.slice(0, 3).includes(want)) t3++; }
  rep.sets[set] = { n: Q[set].length, top1: +(t1 / Q[set].length).toFixed(3), top3: +(t3 / Q[set].length).toFixed(3) };
}
for (const [q, want] of Q.slots) { const s = E.extractSlots(q, {}).slots; for (const [k, v] of Object.entries(want)) if (JSON.stringify(s[k]) !== JSON.stringify(v)) rep.slots.push({ q, k, want: v, got: s[k] }); }
for (const [q, want] of Q.questions) { const r = E.interpret(cat, idx, q, {}, man); if (!r.questions.some((z) => z.id === want)) rep.questions.push({ q, want, got: r.questions.map((z) => z.id) }); }
console.log(JSON.stringify(rep, null, 1));
