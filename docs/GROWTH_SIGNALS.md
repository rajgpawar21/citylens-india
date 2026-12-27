# Real growth signals (checked 2026-12-27)

| Signal | Years | Verdict |
|---|---|---|
| Overture places, 26 monthly releases | 2024-02 .. 2026-11 | Pipeline noise (re-conflation Sep 2024, Mar 2025, Jul 2026); ID panel does not beat "no change" on a 6-month holdout. Snapshot only. docs/PLACES.md |
| Overture buildings | same | Total flat (~10 M); 73% from frozen Google/Microsoft data; OSM part grows by mapping drives. |
| Overture addresses | same | No India data. |
| OSM yearly POI counts | 2019-2026 | Mapping effort (Pune restaurants+bars 563 -> 1,918; Viman Nagar OSM 5%-complete). docs/OSM_COMPLETENESS.md |
| **Google Open Buildings 2.5D Temporal** | 2016-2023 annual | **Usable.** `scripts/fetch_open_buildings_temporal.py`, branch `data/open-buildings` (~1.1 km cells: n_buildings, presence, height). Per-cell log growth 2016 -> 2023 agrees with VIIRS night-light growth FY2014-15 -> FY2022-23 (Spearman 0.59 Pune, 0.57 Bengaluru, 0.75 Hyderabad, 0.41 Delhi NCR) - two independent satellite sources. Caveats: city-wide steps (about +17-20% in 2022 in four cities) look imagery-driven, so use per-cell growth relative to the city, not levels or year-on-year totals; counts are ~1.8x Overture's (fractional counts); coarse 4 m effective resolution merges touching buildings. |
| VIIRS night lights (4 periods FY2014-15 .. FY2023-24) | 2014-2024 | Usable; Prayagraj and Jhansi not exported yet. |

Rule: growth features must come from the last two rows; places and OSM POIs are levels only.

## Fabric and Open Buildings growth in the rent model (2026-12-28)
Features added as candidate groups in `scripts/price_model.py`: `fab_*` (six fabric shares per 0.01° cell), `ob_growth` (log growth 2016→2023 relative to the city), `ob_level`, `ob_height`.
Grouped-CV R² of the feature sets: fabric alone does not beat the base set (Pune 0.30 vs 0.32, Bengaluru 0.28 vs 0.26, Hyderabad 0.56 vs 0.58, Delhi NCR 0.16 vs 0.08). Added to `all` they lowered it in Pune (0.392→0.365), Hyderabad (0.545→0.530) and Delhi NCR (0.361→0.346) and raised it in Bengaluru (0.279→0.315).
So they are not in `all`; they are separate candidates the selection may pick. Nested R² after selection (before→after): Pune 0.368→0.356, Bengaluru 0.259→0.279, Hyderabad 0.578→0.580, Delhi NCR 0.263→0.277. Differences are within noise (about ±0.02). Verdict: fabric shares and building growth describe places well (Fabric tab) but add little to rent prediction beyond the existing features.

## Surface mix view (shipped 2026-12-28)
Buildings tab > View > **Surface mix** (`web/fabric.js`, data `web/data/<city>/fabric.json`): map of the 0.01° cells coloured by dominant surface or by any one share (buildings, streets, other built, water, green, farmland, bare/open), city mix bar, selected-cell split, and the 10 highest and 5 lowest named localities for the chosen share (tap to zoom). The Studio gets the same seven shares as a family ("Surface mix"). Localities outside the mapped grid are dropped rather than given the nearest cell's numbers. Prayagraj and Jhansi have the data file but no Buildings tab (no satellite building grid), so the view is not reachable there yet.
