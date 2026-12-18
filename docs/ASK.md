# Ask: find the right view from a plain-language question

Button **Ask** in the viewer header. No API, no model download, no cost: it runs in the browser.

## How it works
1. `web/ask_catalogue.json` lists 26 views and tables (title, blurb, terms, examples, what data each needs).
2. `web/ask_engine.js` matches the request: synonym canonicalisation, BM25 over the catalogue, phrase bonuses, a bonus for words that appear in a view's title, and a penalty for views whose data is missing for the chosen city.
3. It extracts slots (city, year, BHK, place type) and asks clarifying questions only when needed: two intents within 14% of each other, no city, data not available, no year or BHK for rent views.
4. The user refines in the same box. **Open map** reloads the viewer with URL parameters (`?city=&rent=&ry=&rb=&geo=`); **Open table** shows a sortable, filterable table with CSV download.

`web/data/capabilities.json` (built by `scripts/build_manifest.py`) says what each city has, so Ask never offers a view with no data.

## Limits (honest)
- Lexical matching, not understanding. On wording the catalogue was never tuned on, top-1 was 74% and 80% on the two first blind sets (top-3 85% and 92%). The sets in `tests/ask_queries.json` have since been tuned on, so they are regression tests, not accuracy estimates.
- A fresh unseen set is needed for a new estimate. Add new real questions there when users send them.
- Optional upgrade: in-browser embeddings (transformers.js) for paraphrases. Needs a model download, so it is not built.

## Tests
`tests/test_ask_engine.py` runs `scripts/ask_eval.js` with floors, checks the catalogue and the manifest. CI runs it in the `checks` job.
