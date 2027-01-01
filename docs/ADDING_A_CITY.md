# Adding a city

The pipeline is per-city and independent, so cities can be built one at a time (RAM is the limit: Delhi NCR needs a few GB and about two hours).

1. **Cut the OSM extract.** `scripts/prepare_city.sh <key> <W> <S> <E> <N> <source.osm.pbf>` writes `data/<key>-latest.osm.pbf`.
   Yearly history: `CITY=<key> BBOX="W,S,E,N" scripts/prepare_snapshots.sh <history.osh.pbf> 2019 2021 2023 2025`.
2. **Clip the rasters** (WorldPop, GHS-POP, GHS-BUILT-S/H, census grid): `CITY=<key> BBOX="W S E N" scripts/clip_city_rasters.sh <population.tif> <census grid>`.
3. **Add a block to `config/cities.yaml`**: `bbox`, `scan_margin`, `grid_km` (0.5 for small or dense cities), `snapshots`, `density.rasters`, `proximity` (peak-speed factor, years, SEZ and hub CSVs).
4. **Metro (optional).** `config/metro/<key>.yaml` with lines, stations and opening years. A city with no file simply has no metro pillar; Overall then uses Jobs and Daily life only.
5. **Build.** `python -m traveltime.build --city <key>` writes `web/data/<key>/` and `outputs/<key>_*.csv`; `web/data/index.json` feeds the city selector.
6. **Extras.** `python scripts/export_points.py <key>` (SEZ, offices, malls and other map points); `config/corridors/<key>.yaml` then `python scripts/build_corridors.py <key>` (named belts).
7. **Check.** `python -m pytest -q`, `python3 -I scripts/make_manifest.py`, then open the viewer and look at every tab.

Data files under `data/` are git-ignored; add new ones with `git add -f`. Sources and how to refetch each original: [DATA_SOURCES.md](DATA_SOURCES.md).

## Price, commercial and data-quality pipeline for a new city (added 2026-12-30)
Do these after steps 1-7 above, in this order. Each step names the script and the file it writes; every one of them is safe to re-run.

**A. Listings (needs GitHub Actions; the sandbox cannot reach the portals)**
1. Add the city to the matrix in `.github/workflows/scrape-rent.yml` and `scrape-commercial.yml`, and its slug per site in `scripts/scrape_rent.py` / `scripts/scrape_commercial.py` (NoBroker used `bangalore` for Bengaluru, and tried delhi/gurgaon/noida/ghaziabad/faridabad for Delhi NCR; check each portal's URL first).
2. Run "Scrape rent listings" in `wayback` mode (past years) and again in `live` mode (current year), then "Scrape commercial listings". Respect robots.txt, keep the delay, stop on 403/429.
3. `python scripts/rent_intake.py --branch`, then `python scripts/rent_refresh.py` (rent, buy, models, exports, tests). Commercial: `python scripts/commercial_intake.py --city <key> $(ls data/raw/scraped/*comm_<key>_*.jsonl)`.

**B. One place, one name (do not skip: it is the commonest source of thin, split data)**
4. `python scripts/dedupe_localities.py` merges spelling variants by sound within 1.5 km (Hinjawadi / Hinjewadi). It runs inside `rent_refresh.py`.
5. `python scripts/audit_locality_names.py --city <key>` lists pairs that still look alike across rent, buy, commercial and price points. Read the list: a true duplicate (Bibwewadi / Bibvewadi, Adibatla / Adibhatla, `Baner Road` / `Baner`) goes into `config/locality_aliases.json` under `"same"` -> `<key>` -> `{variant: kept name}`; different places stay out (Sector 36 / Sector 36A, Raja Garden / Rajouri Garden, Manjari Budruk / Manjari Khurd). Re-run step 4, then rebuild commercial (step 3) so its names follow.

**C. Coverage by locality and year**
6. `python scripts/coverage_audit.py` writes `docs/COVERAGE_BY_YEAR.md` and `web/data/coverage_by_year.json`. Look for (a) years with far fewer localities than their neighbours, (b) localities with history but nothing in the current year. Scrape again (live mode for the current year, wayback for old years) until the current year is within about 20% of the best year. Archive snapshots only exist for some years, so old gaps may not be fillable; say so in the city's notes instead of guessing.

**D. Models and derived files**
7. `python scripts/commercial_model.py`, `commercial_weights.py --city <key>` and `commercial_expected.py --city <key>` (set `OMP_NUM_THREADS=1`); add `config/commercial_model/<key>.json` if the defaults need changing.
8. `python3 scripts/build_manifest.py`, `python3 scripts/check_compliance.py`, `python3 -m pytest -q tests --deselect tests/test_smoke_browser.py`, then the browser tests in the background.

**E. Look at it on three screens** (phone 390 px, tablet 820 px, desktop 1440 px): Explore (both POVs), Insights, Prices (Rent, Growth, Buy). Check that place names are readable on the dark end of the ramps (`web/readable_labels.js`), that the top bar stays on two rows, and that no text strip appears beside the map (`#mapNote`).

### After every big ingest (learned 31 Dec 2026)
Run `scripts/rebuild_after_ingest.sh` (exports from the master, one merge pass that repeats until stable, commercial rebuild, indexes). Do not run `export_buy.py` after the merge: it restores the unmerged names. Merge rules: a village core (`X Gaon`, `X Gaothan`, `X Village` before any comma) stays its own place unless `config/locality_aliases.json` "same" says otherwise (Hinjawadi Village); names whose prices differ by more than 1.5x with 10+ listings each stay apart; text after a comma is only a region label. Review `docs/LOCALITY_MERGES.md` (merged list and "Kept apart" table) after each ingest.
