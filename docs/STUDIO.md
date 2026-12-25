# Studio tab: make your own map

A blank map you set up yourself, for one city at a time. Code: `web/studio.js`. Panel text lives in the same file (the "How to use the Studio" block inside the tab, which also prints live counts and any tab it does not cover).

## What you choose
1. **Colour by**: a data family, a measure, a year, a palette (reverse, full range or 2nd to 98th percentile).
2. **Raise by** (grid families only): a second measure becomes 3D block height (relative, not metres).
3. **Highlight places**: every layer in the Data points menu (SEZs, IT parks, and the merged places layers from docs/PLACES.md: hospitals, malls, metro, rail, corridors, ...) plus wards and informal settlements. Emphasise = bigger with a white ring; names = labels for sets of up to 90.
4. **Map**: opacity, tilt, base map drawn from the city's own `vector.json` (no tile server).
Recipes give ready-made starting points (only shown when the data exists). **Copy link** stores the whole recipe in the URL hash (`#studio=...`).

## Not hard-coded
At load the Studio asks the rest of the app what exists:
- Scores: every key of `LAYER_NAME` (via `yearVal`). Raw measures: every numeric per-cell array in `P.data` and `P.dens` (1-D, or 2-D by year).
- Buildings: every numeric array in `building_intelligence.json`. Lights: `lights_px.json`. Rent: `rent.full.json` (reported/derived, model estimate, gap). Purchase: `buy.json` (price per sq ft, yield).
- Highlights: `dpLayers()` (so any new `points.json` layer appears).
So a new column, layer or year shows up with no Studio change. A new **tab** with a new data format needs a small "family" in `stFamilies()` (or an entry in `ST_NO_MAP`): the panel lists uncovered tabs and `tests/test_smoke_browser.py::test_studio_tab_renders_every_family_and_covers_every_tab` fails until none remain.

## Caveats shown to the user
Families differ in cell size and years: compare patterns, not exact numbers. Rents and asking prices are listings; night lights are not income; building heights are satellite estimates. Per-measure notes appear under "Your map in words".
