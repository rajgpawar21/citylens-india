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
