/* Ask, optional "Smart mode": a small language model that runs inside the browser (WebLLM, WebGPU). No API, no account, nothing leaves the device.
   It is used for two narrow jobs only, so it cannot invent data:
     1. plan(): turn a free-form question into a JSON plan (city, areas, budget, order, metric...). The plan is validated against known values (AskAnswer.validatePlan)
        and only fills what the rule-based parser left empty; the numbers always come from the rent tables.
     2. explain(): rewrite the computed result as two plain sentences. The reply is rejected if it contains any number that is not in the result table.
   First use downloads the model weights (hundreds of MB, then cached by the browser). Without WebGPU or on any error the normal rule-based Ask keeps working. */
const AskLLM = (function () {
  const MODELS = { light: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", better: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC" }, VERS = ["0.2.79", "0.2.78", "0.2.77"];
  let engine = null, loading = null;
  const supported = () => typeof navigator !== "undefined" && !!navigator.gpu;
  async function load(kind, onProgress) {
    if (engine) return engine; if (loading) return loading;
    loading = (async () => {
      let lib = null, err = null; for (const v of VERS) { try { lib = await import(`https://esm.run/@mlc-ai/web-llm@${v}`); break; } catch (e) { err = e; } }
      if (!lib) throw new Error("could not load the model runtime (" + (err && err.message) + ")");
      engine = await lib.CreateMLCEngine(MODELS[kind || "light"], { initProgressCallback: (p) => onProgress && onProgress(p) }); return engine;
    })();
    try { return await loading; } finally { loading = null; }
  }
  const SYS = (cities) => `You convert a question about house rents in Indian cities into one JSON object and output nothing else.
Keys: "city" (one of ${cities.join(", ")} or null), "areas" (area names exactly as written in the question, else []), "bhk" (1, 2, 3 or null), "year" (number or null), "min" and "max" (rupees per month, numbers or null; 25k = 25000), "topn" (integer or null), "order" ("asc" for cheapest or lowest, "desc" for most expensive or highest, else null), "metric" ("rent" by default; "gap" if asking whether areas are overpriced or underpriced for what they offer; "change" if asking about rent growth or fall), "near" ("work" for near jobs or offices, "metro" for near metro, "life" for amenities and daily life, else null).
Examples:
Q: any good value 2bhk spots in pune below 25k? A: {"city":"pune","areas":[],"bhk":2,"year":null,"min":null,"max":25000,"topn":null,"order":"asc","metric":"gap","near":null}
Q: is whitefield pricier than hsr? A: {"city":"bengaluru","areas":["Whitefield","HSR Layout"],"bhk":null,"year":null,"min":null,"max":null,"topn":null,"order":null,"metric":"rent","near":null}
Q: where has rent shot up the most in hyderabad since 2021 A: {"city":"hyderabad","areas":[],"bhk":null,"year":null,"min":null,"max":null,"topn":null,"order":"desc","metric":"change","near":null}`;
  async function plan(text, ASKS) {
    const e = engine; if (!e) return null; const cities = Object.keys(ASKS.man.cities);
    const r = await e.chat.completions.create({ messages: [{ role: "system", content: SYS(cities) }, { role: "user", content: "Q: " + text + " A:" }], temperature: 0, max_tokens: 160 });
    const t = (r.choices[0].message.content || "").match(/\{[\s\S]*\}/); if (!t) return null; try { return JSON.parse(t[0]); } catch (x) { return null; }
  }
  const nums = (t) => (String(t).replace(/,/g, "").match(/\d+(?:\.\d+)?/g) || []).map(Number);
  function allowed(a) {   // every figure the model may repeat: values in the shown rows, in the same roundings the table uses
    const ok = new Set([1, 2, 3, 4, 5]); const add = (v) => { if (v == null || !isFinite(v)) return; ok.add(Math.round(v)); ok.add(Math.round(Math.abs(v) * 100)); ok.add(Math.round(v / 1000)); ok.add(Math.round(v)); ok.add(+v.toFixed(1)); };
    for (const r of a.rows || []) for (const [k] of a.cols || []) { const v = r[k]; if (typeof v === "number") add(v); else if (typeof v === "string") nums(v).forEach((n) => ok.add(n)); }
    ok.add((a.rows || []).length); ok.add((a.all || []).length); (a.plan && [a.plan.min, a.plan.max, a.plan.topn, a.plan.bhk, a.plan.year]).forEach((v) => v && ok.add(+v) && ok.add(+v / 1000)); return ok;
  }
  async function explain(text, a) {
    const e = engine; if (!e) return null; const rows = (a.rows || []).slice(0, 6).map((r) => Object.fromEntries((a.cols || []).map(([k, l]) => [l, typeof r[k] === "number" ? Math.round(r[k] * (Math.abs(r[k]) < 5 ? 100 : 1) * 10) / 10 : r[k]])));
    const r = await e.chat.completions.create({ messages: [{ role: "system", content: "Answer the user's question in at most two short sentences using ONLY the facts in the table. Do not add any number that is not in the table. Rents are rupees per month; fractions in the table are already percentages where the column says change or gap." }, { role: "user", content: `Question: ${text}\nTable: ${JSON.stringify(rows)}\nAnswer:` }], temperature: 0.2, max_tokens: 110 });
    const out = (r.choices[0].message.content || "").trim(), ok = allowed(a), bad = nums(out).some((n) => !ok.has(n) && !ok.has(Math.round(n)));
    return out && !bad && out.length < 400 ? out : null;
  }
  return { supported, load, plan, explain, MODELS, ready: () => !!engine };
})();
