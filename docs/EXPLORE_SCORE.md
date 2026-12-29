# Explore score: metro weight that adapts (2026-12-28)

**Rule.** The Overall score is a weighted geometric mean of jobs access, daily life and metro access. A cell's metro weight is `metro_weight x (1 - 0.85 x daily_life)`, with daily life on a 0 to 1 scale. Where daily life is already strong (Koregaon Park, Viman Nagar, Kalyani Nagar) the metro counts for little and the weight goes to jobs access and daily life, which is the connectivity that does not depend on one line. Where daily life is still weak but the metro is arriving (Hinjewadi, Balewadi) the metro keeps close to its full weight. Constant: `METRO_ESTABLISHED_CUT` in `traveltime/proximity.py`, exported as `metro_established_cut` in `proximity.json`, applied in `web/lens.js` `compositeAt`. The sliders still set the base metro weight.

**Check against rents.** Spearman rank correlation between a locality's 2025 rent (the cell under each rent area) and the Overall score:

| City | old (0.4/0.3/0.3, fixed) | adaptive, cut 0.85 |
|---|---|---|
| Pune | 0.446 | 0.565 |
| Bengaluru | 0.139 | 0.238 |
| Hyderabad | 0.581 | 0.612 |
| Delhi NCR | 0.443 | 0.554 |

A full cut of 1.0 scored slightly higher still, but it switches the metro off entirely in the best-served areas, which is not true, so 0.85 keeps at least 15% of the weight. Lowering the metro weight to 0.25 without adapting helped less (Pune 0.467). Bengaluru stays low because its rents track things this score does not carry (see the price model).

**Viewpoints.** Only one viewpoint remains ("Where to live", key `buyer` so old links work). Rental-yield investor and Commercial / retail presets were removed because only residential data exists; they return once commercial rent and sale data is in.

**Files.** The pillars did not change, so `scripts/patch_explore_weights.py` updated the exported `proximity.json` files and dropped the other viewpoints from `outputs/<city>_proximity.csv`. The ranked cluster rows in those CSVs still use the previous weights until the next full `traveltime.build`.

## Commercial POV (2026-12-29)
Explore has a Residential POV (this score) and a Commercial POV with its own office/shop score: see docs/COMMERCIAL.md.

Update 2026-12-29: Commercial POV is a single score mixing office and shop (see docs/COMMERCIAL.md, "Revision 2026-12-29 evening"); warehouse is not shown anywhere.

## Area names (2026-12-30)
Explore lists name 1 km cells with one vocabulary shared with Prices: rent localities first (same name, same position), OSM place names only where no Prices locality has that name; Prices localities win ties (distance bias 1.35). Cities without rent data (Prayagraj, Jhansi) keep OSM names only.
