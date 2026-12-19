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

## Licence gate for layers (added with the extra geodata)
Layers whose licence is non-commercial (Ookla speed tiles and district speeds, assembly-constituency nightlights) or unspecified/not open (police stations, Delhi bus and metro stops) are tier `noncommercial` or `unverified`. They are built into `web/data/<city>/restricted/` (git-ignored), show in a local run, and are never deployed unless `allow_restricted_layers_in_site` in `config/release_policy.json` is set to true by the owner. `scripts/check_compliance.py` fails if such files are tracked while the flag is false, or if a public file names a restricted source.
Build order: `export_points.py`, `build_geodata_points.py`, `build_geodata_extra.py`, `build_context.py`, `build_manifest.py`, `build_attribution.py`.
