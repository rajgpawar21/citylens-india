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
Layers whose licence is non-commercial (Ookla speed tiles and district speeds, assembly-constituency nightlights) or unspecified/not open (police stations, Delhi bus and metro stops) are tier `noncommercial` or `unverified`. They are built into `web/data/<city>/restricted/` (committed since 2026-12-20 under the owner decision), show on the site while `allow_restricted_layers_in_site` in `config/release_policy.json` is set to true by the owner. `scripts/check_compliance.py` fails if such files are tracked while the flag is false, or if a public file names a restricted source.
Build order: `export_points.py`, `build_geodata_points.py`, `build_geodata_extra.py`, `build_context.py`, `build_manifest.py`, `build_attribution.py`.

## Answer layer and Smart mode (v2)

Ask now answers questions directly instead of only routing to a view. `web/ask_answer.js` parses area names (with small typo tolerance), budgets ("under 25k", "15 to 20k"), top-N, cheapest/priciest, over/underpriced (gap vs model), rent rise/fall, and "near jobs/metro/daily life", then computes the answer from the rent tables. Results show a short templated summary, a table, **Show on map** (opens the rent layer with those areas ringed and labelled, via the `hl` URL parameter) and **Open all rows**. Every number comes from the data; nothing is generated.

**Smart mode** (optional, shown only when the browser has WebGPU) loads a small language model in the page (`web/ask_llm.js`, WebLLM, no API or account, one-time download of several hundred MB). It is used only to (1) turn free-form wording into a JSON plan, which is validated against known cities/ranges and can only fill what the rules left empty, and (2) reword the computed answer, rejected if it contains any figure not in the result table. If it is unavailable or fails, the rule-based answer is shown.

Limits: the answer layer covers rent questions for cities with rent data (Pune, Bengaluru, Hyderabad, Delhi NCR); other topics still route to views and tables. Smart mode could not be exercised in the build sandbox (no WebGPU or model host access); its validation logic is unit-tested with mocked output only.

## City FAQ (2026-12-29)
The Ask tab opens with chips "FAQ · <city>" (askFaq in web/ask.js). Only questions the city has data for are offered (rent, model, wards, slums, metro, rent_years); cities without rent get "Wards of X". The chips follow the city selector.
