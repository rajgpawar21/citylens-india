# Working notes (archive of the pre-rename README)

> Chronological build log with per-city numbers, tests and decisions. The current overview is the top-level [README](../../README.md); this file is kept for the reasoning and measurements behind the choices.



**[Open the interactive map](https://rajgpawar21.github.io/citylens-india/explorer/)**

Reshape a city by **how long it takes to get around**, track how that changes over time, and
use the result to find *micro-markets*: active neighbourhoods that are also quickly reachable
from other active neighbourhoods.

```
python -m traveltime.build --city pune          # or --city bengaluru; ~30 s per snapshot, no Docker needed
cd web && python -m http.server 8000            # open http://localhost:8000
```

Cities in the explorer: **Pune** and **Bengaluru** (City dropdown, or `?city=bengaluru`). The hosted copy is published to `gh-pages` under `/explorer/` by `.github/workflows/publish-explorer.yml`
(runs on merge to `main` when `web/` changes, or manually from the Actions tab).

## What changed from v1 (raster warp)

| v1 problem | Cause | Fix |
|---|---|---|
| Text rotated, sheared, resized, edges smeared | A *picture* of OSM tiles was warped with a triangulation of ~89 points; `BORDER_REPLICATE` smeared the margins | Nothing raster is warped. Roads, water and parks are **vector** geometry warped vertex-by-vertex by a smooth field; labels are placed afterwards in screen space, always horizontal, constant size, collision-checked |
| No way to compare with the normal map | Separate layers | **Stretch slider**: 0 % = geographic, 100 % = travel-time, continuous in between; optional ghost of the geographic roads |
| Fixed Leaflet image overlay | Overlay can't be re-projected | Own canvas viewer with wheel / pinch / drag / double-click zoom, level-of-detail by zoom |
| One snapshot | — | N snapshots in a shared frame (see below), **time slider**, delta layers |
| Per-run min-max rescaling | `MinMaxScaler` on every run | **Fixed scale**: map distance = km at a reference speed, identical across snapshots, so differences are real |
| Warp could fold | No check | Warp field is a thin-plate spline, **checked for negative Jacobian** and smoothed until fold-free |

## Pipeline

`osm_scan` (one pass over the PBF: roads, rail/metro, water, parks, places, POIs, buildings)
→ `router` (free-flow graph router, or OSRM, or your own matrix) → `embed` (1/d-weighted SMACOF
MDS in fixed units, aligned to the baseline frame, TPS field) → `metrics` (activity, gravity
accessibility, micro-market score, clusters) → `web/data/<city>/` + `outputs/<city>_micromarkets.csv`.

### Time series

Add snapshots to `config/cities.yaml`; every snapshot uses the **same grid and the same scale**.

```yaml
snapshots:
  - {id: osm-2018, label: "OSM 2018", pbf: data/snapshots/pune-2018.osm.pbf}
  - {id: osm-2022, label: "OSM 2022", pbf: data/snapshots/pune-2022.osm.pbf}
  - {id: osm-2026, label: "OSM 2026", pbf: data/pune-latest.osm.pbf}
  - {id: am-peak,  label: "Weekday 09:00", matrix: data/pune-0900.npy}   # n×n minutes, same grid
```

* **Infrastructure history**: re-route older OSM snapshots (Geofabrik history/internal extracts,
  Overpass `[date:…]`, ohsome). Metro lines, flyovers and ring roads show up as connectivity change.
* **Congestion**: supply peak/off-peak matrices from a traffic API (TomTom, HERE, Google, Mapbox). See "Concept notes".
* **Scenarios**: `speed_scale: {primary: 1.4}` for what-ifs (flagged in the UI). `docs/examples_whatif.yaml` is a demo of this, **not real history**.

### Colour theory of the change layer

Borrowed from [night-time-lights](https://github.com/rajgpawar21/night-time-lights): a temporal RGB
composite where **R = earliest, G = middle, B = latest** snapshot. White = persistently strong,
blue/cyan = new, red = fading, black = nothing (transparent). Differences are amplified ×5 around each
cell's own mean because change is small next to the spread across the city. The inflation layer
deliberately uses a different palette (teal ↔ orange) so the two meanings never mix.

### Micro-market score

`M = sqrt( pct(activity) × pct(accessibility to *other* active cells) )`, where
accessibility = `log1p Σ_j activity_j · 2^(−t_ij / half_life)` (gravity model, 10-min half-life) and
percentiles are taken against the **first snapshot**, so growth can exceed the baseline. Clusters are
contiguous 8-neighbour blocks of cells with `M ≥ threshold`. The CSV ranks clusters by Δscore when
there are ≥ 2 snapshots (otherwise by score).

## Proximity lens (second toggle, does not replace the above)

Switch **Connected activity → Proximity lens** in the viewer. Same map, warp and grid; different question:
*how close is each place to jobs, lifestyle and metro?* Plan and decisions: [`docs/PROXIMITY_LENS_PLAN.md`](docs/PROXIMITY_LENS_PLAN.md).

* **Work**: OSM offices (area-weighted headcount proxy) plus a soft boost from [india-sez-atlas](https://github.com/rajgpawar21/india-sez-atlas) (`config/external/sez_india_277.csv`; each SEZ spread over ~2 km because the coordinates are locality-level).
* **Lifestyle**: dining, nightlife, malls, cinemas, parks with tiered weights (a mall ≫ a cafe) and per-category sliders.
* **Metro**: door-to-door multimodal times (access, 5 min wait, ride at 32 km/h, dwell, transfers). Pillar = closeness to a station in service that year plus the **metro premium** (extra jobs reachable within 45 min vs road only).
* **Composite**: live pillar sliders, persona presets (buyer / rental-yield investor / commercial), weighted **geometric** mean. Clusters are contiguous blocks in the top 8% of cells.
* **Years**: `proximity.years` in `config/cities.yaml`; lines open per `config/metro/<city>.yaml`. Stretch can use drive (free-flow), drive (peak) or drive + metro (peak).
* Outputs: `web/data/<city>/proximity.json`, `outputs/<city>_proximity.csv` (ranked clusters per persona).

Assumptions to challenge (all in config): peak road speed = 50 % of free-flow (TomTom 2025: Pune rush hour ~15 km/h; 60 % gives the same top clusters), SEZ mass 3000 headcount-units for an IT/ITES SEZ,
half-lives 15 min (work) / 10 min (lifestyle). **`config/metro/pune.yaml`** holds staged station-opening years taken from press coverage (Purple, Aqua, Line 3 incl. the 4 pending stations as a 2027 scenario);
OSM's own open/construction tags are ignored (OSM maps Line 3 as open). A few OSM-to-news station-name mappings are flagged unverified in that file.

## Concept notes (read before trusting a number)

1. **Which way "inflated" points depends on the data.** With free-flow speeds the dense, well-connected
   core is *compressed* (everything is close) and the periphery inflates. "Busy neighbourhoods inflate"
   is a *congestion* effect and only appears with peak-hour traffic matrices. Activity and inflation are
   therefore kept as separate layers; the micro-market score uses connected activity, which is
   robust to either.
2. **Fidelity is regional, not street-level.** Pune: map error vs travel time is 8 % beyond 8 km (plain
   geography: 24 %), 15 % at 3–8 km (18 %), but **31 % under 3 km (21 %)**: river crossings, one-ways and barriers can't
   be embedded in 2-D. Read neighbourhoods, not blocks. Per-snapshot numbers are in `meta.json`.
3. **OSM activity trends are biased.** POI/building counts grow as mapping effort grows. Before
   believing a rising micro-market, cross-check with independent growth signals (VIIRS night lights,
   Google Open Buildings temporal, registrations) and **back-test against price data**: does Δscore at
   t₀ predict appreciation to t₁? Until it does, treat the ranking as hypotheses, not a signal.
4. The built-in router is free-flow with a 4 s junction delay, no turn costs, no traffic. Use OSRM
   (`--router osrm`, chunked tables) if you want a specific engine's behaviour.

## Scaling to all T1/T2 cities

**Checklist for a new city** (Bengaluru is the worked example, see its section): (1) add a block to `config/cities.yaml` (Hyderabad is the second worked example) (`bbox`, `scan_margin`, `density`, `proximity`); (2) cut the OSM file with `scripts/prepare_city.sh`; (3) clip the rasters with `CITY=<key> BBOX="<scan margin>" scripts/clip_rasters.sh`; (4) write `config/metro/<key>.yaml` (check how OSM names the lines: if ways are not named after the line, list each line's `stations`); (5) optional yearly snapshots with `CITY=<key> scripts/prepare_snapshots.sh`; (6) build, then run `scripts/compare_to_census_grid.py` and check the new rasters before trusting the ranks; (7) `git add -f` the data files and `python3 -I scripts/make_manifest.py`. Cities are independent, so
run them in parallel (a CI matrix over `--city`). Cut per-city PBFs from state extracts with
`osmium extract -b W,S,E,N`. ~500 cells and one snapshot take ~30 s; 0.5 km grids for dense cores are ~4× cells.
`web/data/index.json` feeds the city selector automatically.

## Tests

`python -m pytest tests` covers the metro graph (opening years, transfers), office/lifestyle weights, SEZ mass, composite scoring, fixed-scale MDS, fold-free fields, one-way routing, speed scenarios,
accessibility, percentile comparability and clustering.

## Legacy

`distance_maps/`, `main.py`, `PCoA.R`, `site/` and `worker/` are the v1 raster pipeline and its
GitHub-Actions generator UI, left untouched (deps in `requirements-legacy.txt`).

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).


## Per-year OSM snapshots (proximity lens)
A year entry under `proximity.years` may carry `pbf: data/snapshots/pune-2021.osm.pbf`. Offices and lifestyle
places for that year then come from that snapshot, while roads stay current (so travel times are not distorted
by old, incomplete road mapping). Caveat: older OSM is less complete, so some "growth" in offices/malls is mapping
growth. Treat early-year activity changes as indicative. Create snapshots with `scripts/prepare_snapshots.sh`.

## Quoted-price layer (illustrative)
`config/external/pune_prices.csv` holds five Pune localities' quoted asking prices (Rs per sq ft of **carpet** area) and rental yields from Anarock's Pune Q3 2026 report, taken from the private `india-realestate-signals` repo, with the basis, source and coordinate provenance on every row. `config/external/bengaluru_prices.csv` does the same for five Bengaluru zones, but on **super built-up** area with year-on-year change (Anarock Q3 2026, approximate coordinates), so the two cities' prices must not be compared. The viewer's "Quoted prices" layer draws them as dots (never interpolated) and ranks price against the proximity score for the points that fall inside the scored grid. Five points, one quarter and asking prices make this a prompt for questions, not a valuation or a back-test. To withdraw the layer for a city, delete `prices_csv` from its block in `config/cities.yaml` and `web/data/<city>/prices.json`; the option disappears by itself.

## Display options
"Smooth colours" renders the cell colours at low resolution and scales them up with bilinear filtering. It is display only: scores, clusters and rankings stay per cell.

## One panel (v3 layout)
The viewer has a single panel and one layer list: Composite, Work, Lifestyle, Metro, Metro premium, Quoted prices, Inflation, Connected activity, Change over years. Inflation and Connected activity (the original analysis) are ordinary layers on free-flow drive times and the current OSM snapshot. The original score can also be mixed into the composite with its own weight (default 0, so existing results are unchanged), and its ranking is listed beside "Top areas". "Change over years" uses the year slider and never blends in planned scenarios. Old links (`?lens=classic&mode=inflation|micro|change|map`) still work and land on the matching layer.

## Jobs: several proxies, not one
Work mass per cell = `max(offices, land) + SEZ + curated hubs` (`traveltime/proximity.py: work_factors`; the proximity.json file also carries each part separately).
* **offices**: OSM offices and commercial buildings, headcount from tag and footprint.
* **land**: named IT / business / tech parks (name match, e.g. "EON IT Park", "Blue Ridge SEZ") and commercial, retail and industrial land use, divided by assumed m² of land per head (25 / 60 / 80 / 120). Office buildings sit inside parks, so offices and land are taken as a max, not added.
* **SEZ atlas**: soft Gaussian boost (locality-level coordinates).
* **hubs**: optional `config/external/pune_work_hubs.csv` (name, lat, lon, headcount, source) for anything you can source (company campus headcounts, MIDC or STPI figures).
No public ward-level employment table exists in usable form (Economic Census 2013 microdata is by enterprise and village), so the weights are relative assumptions: cells are scored by percentile.

## Density and standard of living (rasters are already in `data/rasters/`)
`traveltime/density.py` aggregates, per 1 km cell: **people/km²** (WorldPop India 100 m constrained 2020), **horizontal density** = share of ground covered by buildings (GHS-BUILT-S 100 m) and **vertical density** = average building height (GHS-BUILT-H ANBH 100 m, 2018, about 3 m per storey). From these: FSI = coverage × storeys, and gross built floor area per resident.
OSM is deliberately not a stand-in: only ~1 % of Pune's buildings carry building:levels, and mapped footprints miss most of the dense old city.
**Standard of living** (residential cells only, ≥1,000 people/km²) is a weighted geometric mean of amenity access, connected activity, low crowding, low building intensity (FSI) and floor space per resident. Components with no data are left out rather than treated as zero. Weights and cut-offs are assumptions (`density` in `config/cities.yaml`), not measured welfare.

### Relative vs absolute, and live weights (v4)
The viewer computes the index in the browser from exported raw measures, so it has (1) a **Scoring basis** toggle and (2) five **weight sliders** with presets.
- *Relative to city* (default): each component is 1 at the city's own 10th percentile and 0 at its 90th, so it ranks areas inside that city only.
- *Absolute norms*: fixed cut-offs (crowding 5k to 30k people/km², FSI 0.5 to 3, floor space 10 to 60 m² per person), assumed urban rules of thumb. The same toggle switches the population and height layers between a Pune-stretched and a fixed colour scale. Work/Lifestyle/Metro scores are percentile ranks within the city by construction and are not affected.
- `density.json` carries both anchor sets (`anchors.relative`, `anchors.absolute`); `outputs/pune_density.csv` has both scores.
- Link parameter: `?scale=absolute` or `?scale=relative`.

### Newer rasters (drop in, rebuild)
`config/cities.yaml` lists raster candidates in priority order; the first file that exists is used, so adding a newer file switches the layer automatically.
- **Population 2025 (tested, not used by default):** in Pune the R2025A total over the scan box is 6.28 M against 7.63 M in the 2020 file (-18%) and its densest pixel is 165 people against 274, although Pune grew, so it looks like an under-estimate for Pune. `pune_pop_2025.tif` is kept for comparison; to use it, list it first in `density.rasters.population`. WorldPop Global2 R2025A, 100 m constrained, annual 2015-2030 (CC BY 4.0). Expected file (path inferred from WorldPop's naming, not yet confirmed for India): `https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IND/v1/100m/constrained/ind_pop_2025_CN_100m_R2025A_v1.tif`, then `./scripts/clip_rasters.sh <file> pop_2025`.
- **Building height 2023 (tested, not default):** in Pune it gives about half the GHS-BUILT-H height (Kasba Peth 6 m against 12 m, Kharadi 8 m against 17 m, 95th percentile 7 m against 14 m; rank correlation between the two 0.84), too low for the 3-4 storey Peth wadas, so GHS-BUILT-H 2018 stays the default and `pune_height_ob2023.tif` is kept for comparison (list it first in `density.rasters.height` to use it). Google Open Buildings 2.5D Temporal (CC BY 4.0 or ODbL; modelled from Sentinel-2, so heights are estimates, not surveys). Run `scripts/gee_open_buildings_height.js` in the Earth Engine Code Editor (ran for Pune; Bengaluru has its own `_bengaluru` copy), download the GeoTIFF it exports, then `./scripts/clip_rasters.sh <file> height_ob2023`.
- Population 2020 and GHS-BUILT-H 2018 stay as fallbacks. GHS-BUILT-S coverage stays at 2020.

### Data licences and attribution
The viewer shows credits and a "Data sources and licences" panel for the datasets actually loaded. Summary: OpenStreetMap contributors (ODbL 1.0; derived databases stay under ODbL), WorldPop (CC BY 4.0), JRC Global Human Settlement Layer (CC BY 4.0, contains modified Copernicus Sentinel data), Google Open Buildings 2.5D Temporal (CC BY 4.0 or ODbL), SEZ locations from india-sez-atlas, quoted prices from Anarock (asking prices, illustrative). Scores are this project's own work and are not endorsed by any provider.

### Change over years for every layer (v5)
Under the layer list a **Show: Level | Change over years** switch applies the night-time-lights style temporal composite (red = start year, green = middle, blue = end year, white = no change, differences ×5) to any layer that has yearly values: Composite, Work, Lifestyle, Metro, Metro premium, Standard of living (amenity part only), Connected activity, plus Building coverage (GHS-BUILT-S epochs) and Population density (census 2011 to WorldPop 2020, as is; see below). "Compare from" picks the start year; the end is the slider year, capped at the last observed year. The panel then lists the biggest risers and fallers. Old `?layer=change` links still work.
**Connected activity** (formerly "Activity × connectivity", the original micro-market score: busy places that are also quick to reach) is now computed per year in `proximity.py` from each year's OSM snapshot on current free-flow times, with its percentile scale fixed to the latest year. Rises partly reflect OSM becoming more complete.

### Population source test, Pune (window 73.65-74.07 E, 18.32-18.72 N)
| raster | total | densest 1 km | median cell | correlation with WorldPop 2020 |
|---|---|---|---|---|
| WorldPop 2020 (default) | 7.63 M | 38k/km² | 2.7k/km² | 1 |
| GHS-POP R2023A 2025 (modelled) | 7.25 M | 73k/km² | 1.1k/km² | 0.79 |
| WorldPop R2025A 2025 | 6.28 M | 21k/km² | n/a | 0.92 |
GHS-POP piles people into the built-up core and empties the fringe, so it leaves 573 residential cells instead of 711 and the standard-of-living ranking correlates only 0.44 with the WorldPop-2020 one. Neither is verified against census wards, so the default stays WorldPop 2020. To try another source, list its file first under `density.rasters.population` and rebuild; `scripts/compare_population.py` reproduces the table. A census-ward check (Pune Municipal Corporation / PCMC 2011 wards, scaled to 2025) is the way to decide properly.

### Census check of the population rasters (PMC + PCMC)
`scripts/census_check.py` compares each raster with Census 2001/2011 city totals (PMC 3,124,458; PCMC 1,727,692), projects them to the raster's year at the 2001-11 growth rates (PMC +2.1 %/yr; PCMC between that and its own +5.5 %/yr, giving a band), and compares the pattern across PMC's 76 electoral wards (DataMeet Pune, CC BY-SA 2.5 IN) with a 2012-voters proxy. Results, with the plausible band for the year in brackets:

| raster | PMC | PCMC | PMC + PCMC | ward pattern vs voter proxy (Spearman) |
|---|---|---|---|---|
| WorldPop 2020 | 3.34 M | 2.00 M | 5.34 M (5.85-6.56 M) | 0.32 |
| GHS-POP 2025 | 4.59 M | 1.09 M | 5.68 M (6.49-7.83 M) | 0.24 |
| WorldPop R2025A 2025 | 2.34 M | 1.39 M | 3.73 M (6.49-7.83 M) | 0.36 |

WorldPop R2025A is below even the 2011 census for PMC, so it is rejected. GHS-POP 2025 puts only 1.09 M in PCMC, below its 2011 census count, so it is rejected for Pune. WorldPop 2020 is 9 % under the band, the closest of the three, and stays the default. The ward pattern check is weak evidence: adult voters are only a rough proxy for residents, and the traced ward boundaries are approximate.

GHS-POP R2023A, all epochs (same method, tested the same way): PMC 4.00 M (2010), 4.33 M (2015), 4.48 M (2020) against a census 2011 count of 3.12 M, and PCMC only 1.00 to 1.08 M against a census 2011 count of 1.73 M. The total over both is plausible but the split between them is wrong in every epoch, and the ward pattern is no better (Spearman 0.24 to 0.25). A consistent method does not fix a consistent bias, so GHS-POP is not used for Pune so GHS-POP is not used for a change layer. Built-up surface (GHS-BUILT-S, satellite-derived rather than census-allocated) is the candidate for a same-source growth layer.

### Built-up growth (one source, three epochs)
`density.built_series` in `config/cities.yaml` lists GHS-BUILT-S epochs (2010, 2015, 2020; satellite-derived, same method each time). When at least two exist the Building coverage layer gets the Change over years view (red = 2010, green = 2015, blue = 2020) and a risers list. This is built-up surface, not people. Clip the epochs with `./scripts/clip_rasters.sh "/vsicurl/https://jrc-ghsl.s3.eu-central-1.amazonaws.com/ghs-built-s/r2023a/54009/100m/<year>/GHS_BUILT_S_E<year>_GLOBE_R2023A_54009_100_V1_0.tif" built_s<year>`.

### Data, harmonisation and research notes
`docs/data_harmonisation.md` (why the datasets disagree, literature, transformations with a measured test, next steps), `docs/DATA_SOURCES.md` (what is kept and how to refetch the originals) and `docs/data_manifest.csv` (checksums). Transformations live in `traveltime/harmonise.py`.

### Population change 2011 → 2020 (as is, Pune)
Population density has a "Change over years" view: red = Census 2011 (CIESIN 1 km grid), blue = WorldPop 2020, green = their average. The two are **not harmonised** (census count vs satellite model), so read it as indicative: The two sources disagree most in the dense core (Pune: densest cell ~26k/km² in WorldPop vs 64k in the census), so some "fading" there is the method, not people leaving. Totals inside the mapped area: Pune 5.42M (2011) → 6.91M (2020); Bengaluru 8.74M → 11.91M. Configured by `density.pop_series` in `config/cities.yaml`.

## Status and repository map (December 2026)
**Live:** https://rajgpawar21.github.io/citylens-india/explorer/ (published from `main` by `publish-explorer.yml`). **Cities:** Pune is built and live. Bengaluru is built (see the Bengaluru section below). The old branch commit is also kept as `docs/parked/bengaluru_feature_branch.patch`.

| path | what it holds |
|---|---|
| `traveltime/` | pipeline: `build.py`, `density.py` (population, coverage, height, standard of living, `pop_series`, `built_series`), `proximity.py`, `metro.py`, `harmonise.py` (ratio_to_total, zone_rescale, quantile_map, loglinear_calibrate, rank01, ensemble_median) |
| `web/` | explorer (`lens.js` holds layers, scoring toggle, weight sliders, change-over-years view, licence panel) |
| `config/cities.yaml` | per-city settings, raster priority lists, `built_series`, `pop_series`, weights |
| `data/rasters/` | every raster gathered, committed to main (force-added; `data/` is gitignored): WorldPop 2020 and R2025A 2025, GHS-POP 2010/2015/2020/2025, GHS-BUILT-S 2010/2015/2020, GHS-BUILT-H 2018, Open Buildings height 2023 (Pune and Bengaluru), CIESIN census 2011 grid; Bengaluru has its own `bengaluru_*` set (no WorldPop 2025) |
| `data/census/`, `data/snapshots/`, `data/*-latest.osm.pbf` | Pune ward census inputs; yearly OSM snapshots (Pune and Bengaluru 2019, 2021, 2023, 2025); current OSM extracts |
| `scripts/` | `prepare_city.sh` (cut a city PBF), `prepare_snapshots.sh` (yearly OSM from a history file), `clip_rasters.sh` (city-aware via `CITY=`/`BBOX=`), `compare_population.py`, `census_check.py`, `compare_to_census_grid.py`, `harmonise_evidence.py`, `make_manifest.py`, `gee_open_buildings_height.js` |
| `docs/` | `data_harmonisation.md`, `DATA_SOURCES.md`, `data_manifest.csv`, `parked/` |
| `tests/` | `python -m pytest -q` (35 pass) |

**Decisions in force:** population default is the census-anchored raster (WorldPop 2020 rescaled to the 2011 census grid, see "Census-anchored population"; plain WorldPop 2020 is the fallback, R2025A and GHS-POP 2025 rejected for Pune); height default GHS-BUILT-H 2018 (Open Buildings 2023 reads about half as tall in Pune and 0.6x in Bengaluru); scoring default *relative to the city*, absolute toggle available; weights amenity .30, activity .15, crowding .20, intensity .15, space .20.
**Constraints worth knowing:** the build sandbox cannot reach the OSM, GHSL, WorldPop or SEDAC hosts, so those rasters are downloaded locally and clipped with `scripts/clip_rasters.sh`; OSM-derived change partly reflects mapping completeness; the 2011 to 2020 population view mixes two methods.
**Open items:** census-anchored hybrid population (scale WorldPop 2020 inside each census cell); ward-level 2011 census totals and a height ground truth; Bengaluru items (see its section); the full-history file `india-internal.osh.pbf` stays on your computer (several GB); delete old remote branches (`data/pune-rasters`, `feature/density-sol`, `feature/bengaluru`) once happy, as main holds everything.

## Bengaluru (built 2 Dec 2026)
Bengaluru is built and in the explorer (City dropdown). Same pipeline, sources and views as Pune: access scores, metro by year (2019 to 2026, plus a 2027 Pink-underground scenario), quoted prices, population, building coverage and height, standard of living, and change over years for every layer.

**Inputs in main:** `data/bengaluru-latest.osm.pbf` (Geofabrik Southern Zone, cut to the scan margin with `scripts/prepare_city.sh`, 43 MB); `data/rasters/bengaluru_*.tif` (WorldPop 2020 constrained `pop`, GHS-BUILT-S 2010/2015/2020, GHS-BUILT-H 2018 `height`, CIESIN census 2011 Karnataka grid `census2011_pop`), all clipped with `CITY=bengaluru BBOX="77.38 12.70 77.90 13.20" scripts/clip_rasters.sh`. Geofabrik URL: `https://download.geofabrik.de/asia/india/southern-zone-latest.osm.pbf`; GHS-BUILT-H path: `ghs-built-h-anbh/r2023a/54009/100m/2018/`.
**Config:** `bbox` 77.48-77.80 E, 12.80-13.10 N (1,155 cells), scan margin 77.38-77.90 E, 12.70-13.20 N; `config/metro/bengaluru.yaml`; `config/external/bengaluru_prices.csv` (five Anarock Q3 2026 zones, year-on-year only, approximate coordinates); `config/external/bengaluru_work_hubs.csv` (empty).

**Yearly OSM snapshots:** `data/snapshots/bengaluru-{2019,2021,2023,2025}.osm.pbf` (25, 30, 33, 43 MB) cut from `india-internal.osh.pbf` with `CITY=bengaluru BBOX="77.38,12.70,77.90,13.20" scripts/prepare_snapshots.sh india-internal.osh.pbf 2019 2021 2023 2025`; 2026 and the 2027 scenario use the current extract. Work mass in OSM rises from 755k (2019) to 1.11M (2025) and lifestyle POIs from 7.9k to 12.7k, so the mean Connected activity rises from 0.35 (2019) to 0.49 (2026); part of that is OSM mapping getting more complete, not only real growth.

**Metro:** Purple (2011, 2015, 2016, 2021, 2023), Green (2014, 2015, 2017, 2021, 2024), Yellow (10 Aug 2025), Pink (6 elevated stations 14 Nov 2026; underground a 2027 scenario). Purple and Green are named "Namma Metro - Reach N" in OSM, so `traveltime/metro.py` assigns unnamed ways to the line whose listed `stations` are nearest (within 0.6 km); ways named Phase 2A/2B (the unopened Blue Line) are excluded. Build output: Purple 37 stations, Green 31, Yellow 17, Pink 7; active stations 39 (2019), 50, 64, 82, 86 (2026), 87 (2027).

**Numbers from the first build:** population inside the window 8.70M (GHS-POP 2010), 10.25M (2015), 12.01M (2020); mean built-up coverage 0.172, 0.201, 0.213 (2010, 2015, 2020); standard of living defined in 751 of 1,155 cells; 6,473 OSM offices plus 25 SEZs; routed median trip 57 min at 13.7 km/h reference speed.

**Population check against the 2011 census grid** (`CITY=bengaluru python3 -I scripts/compare_to_census_grid.py data/rasters/bengaluru_pop_ghs2010.tif ...`; census total in the grid 10.03M):

| raster | total vs census | Pearson | Spearman | dense-cell median error | densest cell (census 64.0k) |
|---|---|---|---|---|---|
| GHS-POP 2010 | 1.01x | 0.76 | 0.59 | 84% | 53.3k |
| GHS-POP 2015 | 1.20x | 0.74 | 0.60 | 85% | 59.9k |
| WorldPop 2020 constrained (default) | 1.38x | 0.77 | 0.65 | 67% | 57.6k |
| GHS-POP 2020 | 1.43x | 0.74 | 0.57 | 86% | 70.8k |
| GHS-POP 2025 | 1.61x | 0.74 | 0.56 | 84% | 79.7k |

GHS-POP 2010 matches the census total (1.01x), so the level is right at the start; WorldPop 2020 has the best pattern. A shift test shows no grid misalignment. **Population change view:** Bengaluru uses GHS-POP 2010, 2015 and 2020 (one method across epochs; red = 2010, green = 2015, blue = 2020). It shows strong growth in the north and west (Yelahanka, Hebbal, Peenya, Rajajinagar) and little visible change at the sparse south-east edge, because cells fade out at low density, so small absolute gains there do not show. The earlier census-2011 to WorldPop-2020 comparison showed red in the south-east (HSR, Bellandur), which is a source artefact and is no longer used for Bengaluru; Pune still uses census 2011 to WorldPop 2020 as is.

**Known data problem (fixed by anchoring, see below): the east looked empty in the population layer.** The satellite models put people in the old core and under-count the fast-growing east. Per km² (census 2011 grid vs WorldPop 2020): Whitefield about 4,000-5,000 vs 2,200-2,800; Marathahalli about 4,600 vs 2,200; Koramangala about 16,300 vs 37,400; Rajajinagar about 33,700 vs 54,700. The share of the window's population east of 77.69 E is 8% in the census 2011 grid but only 3.7% in WorldPop 2020 and 3.6% in GHS-POP 2020.

**Calibration notes (2 Dec 2026):** the peak-speed factor for Bengaluru is 0.48 (free-flow time divided by rush-hour time, from TomTom 2025 congestion data); Pune's 0.5 is consistent with the same source. Absolute norms (crowding 5k-30k/km², FSI 0.5-3, space 10-60 m²/person) were checked against Bengaluru: FSI never reaches 3 and space is only half-saturated, so no change is recommended. Job hubs: only Manyata is sourced and entered as a top-up (hubs are additive to office and land mass, so rows must not repeat what OSM already counts); Embassy Tech Village is not needed. Prices now carry QoQ and YoY where quoted. Blue Line (Phase 2A/2B) cannot be modelled because OSM has no stations for it.

**Ward-level census check (2 Dec 2026):** `python3 -I scripts/census_ward_check_bengaluru.py data/rasters/bengaluru_pop.tif ...` compares rasters with the 2011 census for BBMP's 198 wards (Open City: `data/census/BBMP Ward Map - 2015.kml`, `Bengaluru Data - Census 2011.csv`; all 198 ward numbers and names match, census total 8,443,675). Wards were drawn with near-equal populations, so only ward *density* is a meaningful test. Ward density, log scale, Spearman: WorldPop 2020 0.67 (total 1.39x census), GHS-POP 2010 0.69 (1.01x), census-anchored 0.93 (median density error 21%; partly circular since it is built from the census grid). Plain WorldPop and GHS-POP carry median ward-density errors of 60% and 83% after rescaling, which is why the anchored raster is the default. `data/census/Bengaluru Urban Slums.csv` (485 slums, ~717k residents in BBMP) has names and counts but no coordinates or ward, so it is kept as reference only and not mapped.

**Building height 2023 for Bengaluru (2 Dec 2026):** `scripts/gee_open_buildings_height_bengaluru.js`, clipped to `bengaluru_height_ob2023.tif`. Over 2,586 1 km cells the median ratio to GHS-BUILT-H is 0.58 (mean 2.6 m against 4.4 m), rank correlation 0.80. Same pattern as Pune, so GHS-BUILT-H stays the default and Open Buildings is the second entry for comparison.

**Still open for Bengaluru:** the quoted prices cover five zones only.

## Delhi NCR, Prayagraj, Jhansi (built 4 Dec 2026)
Configs are in `config/cities.yaml` (`delhi_ncr`, `prayagraj`, `jhansi`); all three are built and in the viewer. Build one at a time (8 GB RAM; NCR takes about 2 h 15 min, Prayagraj about 50 min). OSM comes from your own `india-internal.osh.pbf` (so no Geofabrik zone file is needed), rasters are clipped over the web from the global GHSL files and from the 2011 census grids.
- **Delhi NCR** (76.85-77.58 E, 28.30-28.88 N, 1 km cells, ~4,600): Delhi, Gurugram, Faridabad, Noida, Greater Noida, Ghaziabad, with IGI airport; Jewar airport (28.17 N) is outside. The 2011 census grid is a mosaic of three state files (Delhi, Haryana, Uttar Pradesh). Peak-speed factor 0.53 from TomTom 2025 Delhi (71.7% morning, 107.4% evening congestion). Census-anchored population matches the 1 km census grid's rank order at 0.98 (raw WorldPop 0.71). Web data is about 25 MB.
- **Prayagraj** (81.64-82.02 E, 25.28-25.62 N, 0.5 km cells): includes Bamrauli airport (25.44 N, 81.73 E), 9 km inside the west edge. No metro in service. Peak-speed factor 0.65 is an assumption (no TomTom figure; Jaipur is 0.54).
- **Jhansi** (78.45-78.70 E, 25.35-25.55 N, 0.5 km cells): no metro; same assumed factor 0.65. Anchored densest cell is 13k/km² against a census 2011 maximum of 4.5k: GHS-POP growth ratios overshoot in small cities, so treat Jhansi densities as upper bounds.
- **Prayagraj result**: bbox covers Bamrauli airport (confirmed on the map). OSM activity in 2019 is very sparse (mean connected activity 0.03, against 0.52 in 2021, 0.58 in 2023, 0.59 in 2025), so the 2019 to 2021 change view mostly shows OSM mapping catching up, not real change.
- **Not done for the three new cities**: work hubs, price data, Open Buildings height (GHS-BUILT-H is used), ward-level census check. Namo Bharat opening dates are unofficial and need NCRTC confirmation.
- **Delhi metro model**: `config/metro/delhi_ncr.yaml` has 16 lines: Red, Yellow, Blue (main and Vaishali branch), Green (main and Kirti Nagar branch), Violet, Airport Express, Pink (main and the 2026 north section that closes the ring), Magenta (main and the 2026 north section), Grey, Noida Aqua, Rapid Metro Gurugram, Namo Bharat. Stations 259 (2019), 260 (2021), 268 (2023), 272 (2025), 283 (2026). Delhi maps stations as `railway=stop` nodes, so `scan_metro_stops: true`; 1,062 of its metro ways are yards, sidings and crossovers and are ignored. Branches reuse a line's ways (`ways_from`) and `only`/`exclude` assign hubs. Station order along a line is now the longest path of the stations' minimum spanning tree (U-shaped and looping lines stay in order); for every existing line in Pune, Bengaluru and Hyderabad it gives the same order as the old rule. Golden Line, Phase 4/5 sections not yet open and Meerut Metro are not modelled.
- **Rasters**: `CITY=<key> BBOX="<scan margin W S E N>" ./scripts/clip_city_rasters.sh <ind_ppp_2020_constrained.tif> <census grid>` does all nine clips. Census grids are in `india-spatial-india-census-2011-population-states-geotiff/`: Prayagraj and Jhansi use `..._population-up.tif`; NCR uses a mosaic of the Delhi, Haryana and Uttar Pradesh files (`gdalbuildvrt ncr_census.vrt ..._population-dl.tif ..._population-hr.tif ..._population-up.tif`). Then `python3 scripts/anchor_population.py <key>`.
- **Cutting OSM**: `CITY=<key> BBOX="<scan margin W,S,E,N with commas>" LATEST=2026-11-15 scripts/prepare_snapshots.sh india-internal.osh.pbf 2019 2021 2023 2025` writes `data/snapshots/<key>-<year>.osm.pbf` and `data/<key>-latest.osm.pbf`.

## Hyderabad (built 3 Dec 2026)
Third city, same pipeline: `python -m traveltime.build --city hyderabad`. Mapped area 78.28-78.62 E, 17.28-17.56 N (36 x 31 km, 1,116 cells); scan margin 78.18-78.72 E, 17.18-17.66 N.
- **Data** (all in `data/`): `hyderabad-latest.osm.pbf` (Geofabrik southern zone); rasters `hyderabad_{pop,pop_anchored,built_s,built_s2010,built_s2015,height,pop_ghs2010,pop_ghs2015,pop_ghs2020,census2011_pop}.tif`. The GHSL rasters were clipped straight from the global files without downloading them (`/vsicurl/https://jrc-ghsl.s3.eu-central-1.amazonaws.com/<ghs-pop|ghs-built-s|ghs-built-h-anbh>/r2023a/54009/100m/<year>/<GHS_..._GLOBE_R2023A_54009_100_V1_0.tif>` as the source of `scripts/clip_rasters.sh`). The census grid is the 2011 Andhra Pradesh file (`...population-ap.tif`; Telangana did not exist in 2011).
- **Metro** (`config/metro/hyderabad.yaml`): Red, Blue, Green, 57 stations, opened 2017 to 2020. OSM names the ways "Hyderabad Metro Line 1 (red)" etc.; 78 unnamed ways are assigned by `stations`. `fallback_skip_construction: true` stops under-construction Phase 2 ways (Old City, Falaknuma) from joining open lines. Check names with `python3 scripts/inspect_metro_osm.py hyderabad`.
- **Population**: WorldPop 2020 totals 1.20x the census 2011 grid over the window (GHS-POP 2010: 0.98x). Against the 1 km census grid: WorldPop Spearman 0.62, GHS-POP 2010 0.60, census-anchored 0.82 (median error in dense cells 49%, 53%, 14%). The anchored raster is the default (`scripts/anchor_population.py hyderabad`): growth ratio median 1.25, densest cell 87.7k/km² (census 2011: 57.9k).
- **Peak-speed factor 0.57** from TomTom 2025 (Hyderabad: 34:53 per 10 km in the morning peak at 66.4% congestion, 39:28 in the evening at 85.7%; free-flow = peak time / (1 + congestion) gives 0.60 and 0.54).
- **Prices**: four quoted zones inside the area (Gachibowli, Kondapur, Miyapur, LB Nagar; Anarock Q3 2026 via the `india-realestate-signals` repo, QoQ only; Adibatla, the fifth, lies south of the mapped area). `config/external/hyderabad_prices.csv`.
- **Building height 2023** (`scripts/gee_open_buildings_height_hyderabad.js`): median ratio to GHS-BUILT-H 0.60 over 2,392 1 km cells (mean 2.7 m against 4.2 m), rank correlation 0.77. Same pattern as Pune and Bengaluru, so GHS-BUILT-H stays the default.
- **Yearly snapshots** (1 January 2019, 2021, 2023, 2025 from `india-internal.osh.pbf`, plus the current extract as 2026): work mass 574k, 686k, 775k, 796k; metro stations active 50, 57, 57, 57. A station counts as active in its opening year, so the 2019 step includes the Blue Line stations that opened during 2019 (HITEC City to Raidurg) and the 2021 step adds the Green Line (opened Feb 2020). Mapping completeness grew over these years, so part of any rise in activity is OSM catching up.
- **Not done yet**: work-hub headcounts (none sourced: the web gave only city-wide IT employment figures, no per-campus numbers; job locations come from OSM offices and the SEZ points only), Phase 2 metro, ward-level census check (GHMC wards are being re-delimited and no ward-wise 2011 table with boundaries was found).

## Census-anchored population (default for both cities, added 2 Dec 2026)
`scripts/anchor_population.py <city>` writes `data/rasters/<city>_pop_anchored.tif`. It keeps WorldPop 2020's **city total** and its pattern **inside** each 1 km census cell, but takes the spread **between** cells from the 2011 census grid, grown to 2020 with each cell's own GHS-POP 2010 to 2020 ratio (one method; clipped to 0.8-3.5; city factor where GHS has under 50 people). Implemented with `zone_rescale` in `traveltime/harmonise.py`. Result: Bengaluru growth ratio median 1.40 (10th-90th percentile 1.01-2.65), densest cell 84k people/km² (census 2011: 64k), and standard of living is defined in 915 of 1,155 cells instead of 751; Pune median 1.27, densest cell 73k (census 63.7k), defined in 688 of 1,122 cells. Totals are unchanged (Bengaluru 14.12M and Pune 7.63M over the scan margin).
**Limits:** (1) it is the 2011 census pattern grown by GHS-POP's local ratios, so it inherits GHS-POP's view of where growth went; (2) inside a census cell people are placed on WorldPop's built pixels, so single 100 m pixels can hold thousands of people: use it at 1 km scale only; (3) the check against the census grid is now circular (it matches the census by construction), so use the plain WorldPop and GHS-POP rasters for independent tests; (4) the population change view for Pune (census 2011 to WorldPop 2020) and Bengaluru (GHS-POP epochs) still uses the unadjusted rasters. To go back to plain WorldPop, delete the `_pop_anchored.tif` entry from the `population:` list in `config/cities.yaml`.

## Corridors (Pune + PCMC, Bengaluru, Hyderabad)
Our own corridors, not scraped from any site. Each is a spine (lon/lat waypoints) and a half-width in `config/corridors/<city>.yaml`, drawn from the metro lines, the work clusters (OSM offices, SEZ, curated hubs) and named places, with a `public:` note recording how brokers and consultancies group the same area (JLL, Square Yards, CBRE and Analytics India Magazine, checked 5 Dec 2026). `python3 scripts/build_corridors.py` writes `web/data/<city>/corridors.json` (the 1 km cells in each band, plus a ring 0 to 3.5 km outside it). The viewer scores them live, so the Viewpoint weights, category weights and year slider all move the ranking.

Factors, each with its own weight slider: Work access, Lifestyle, Metro, Jobs in reach, Office mass, Living standard, Growth, **Surroundings** (the composite of the ring of cells just outside the corridor, so a corridor beside strong areas scores higher) and Composite (inside). Aggregation is a weighted average of cells (weight 1 on the spine, falling to 0.3 at the band edge), then a weighted average of factors, either additive or geometric ("Balanced").

Caveats: the Work pillar is near 1 in every corridor of a big city, so Jobs in reach and Office mass do most of the separating. Office mass counts modelled work land use, so industrial and SEZ land lifts Uppal in Hyderabad. Growth is relative between corridors and partly reflects OSM becoming more complete. Spines are hand-placed and checked against the nearest OSM place (all within about 1.5 km); corridors overlap by design.

## The viewer (redesigned 5 Dec 2026)
Layout follows what well-regarded map products do: the map fills the screen, one question per control, advanced options stay folded away until asked for.
- **Top bar**: city, five lens tabs (Overall, Jobs, Daily life, Metro, Living standard) plus Corridors, a search box, **Data points**, **More layers** (population, building coverage and height, quoted prices, metro premium, time-warp inflation, connected activity), **Share** (copies a link to the exact view) and **?** (how to read the map).
- **Left panel**: what the lens means in one sentence, "what matters to you?" chips (home buyer, rental investor, retail), the weights folded under "Fine-tune", and the ranked top areas or corridors.
- **On the map**: the legend (top left), map-shape slider (top right), year and level/change bar (bottom), and a detail card when you click a square. Hover shows a short label. On phones the panel becomes a bottom sheet.
- **Data points** (`scripts/export_points.py` writes `web/data/<city>/points.json`): switch on SEZs, curated hubs, OSM offices (sized by headcount proxy), IT parks and work land, restaurants, bars, malls, cinemas, parks, hospitals, schools and colleges, airports, metro lines and stations, railway stations and corridor bands. Hover for the name and detail, search to jump to any named point.
- The viewer keeps a shareable URL (`?city=…&layer=…&y=…&pts=sez,malls&corridors=1`).
- Cities with no metro (Jhansi, Prayagraj) drop the metro pillar from Overall instead of scoring it zero (fixed 5 Dec 2026; earlier builds capped them near 0.31).

Checks run on every city (headless browser): the Overall score in the viewer equals the formula recomputed outside the page (max error 3e-8); top-area scores match the build CSV; every tab and layer draws and has a legend; first and last year and change mode work; every data point lies inside the map grid and hovers with its name; corridor aggregates equal an independent recomputation from the JSON; putting all weight on one factor ranks corridors by that factor.


## Urban Intelligence Suite — mobile QA follow-up (5 Dec 2026)

**Observed:** The Chromium preview run passed on the v6 branch preview. Visual inspection of `compare-mobile.png` at 390 px showed that the comparison table is wider than the viewport, as intended, but the first indicator column was not consistently pinned for every table row type. The prior selector covered first-child header cells and body row headers only; scenario and equity rows can begin with a data cell.

**Change:** The mobile CSS now pins the first cell of every table body row, regardless of whether that cell is a `th` or `td`, while retaining horizontal overflow and adding a subtle edge shadow. The first header cell remains above the body cells in the stacking order.

**Regression guard:** The preview workflow now checks at a 390 px viewport that the comparison table actually overflows horizontally and that the first header cell's screen position remains fixed after setting the scroll container to its far-right position. The browser check resets the scroll position before saving the mobile screenshot.

**Why:** Keep the row/indicator context visible while users inspect the second neighbourhood's values on narrow screens. This is a presentation-only change; it does not alter score calculations, cell rankings, source data or the production explorer.

**Next:** Review the new workflow result and screenshot artifact. If the mobile test passes, continue with a multi-city coverage audit and clearer map-cell identification for equity candidates. Keep the branch isolated from `main` until the release checklist is complete.


## Supported-city browser coverage (5 Dec 2026)

The repository currently contains six supported city datasets with proximity outputs: Bengaluru, Delhi NCR, Hyderabad, Jhansi, Prayagraj and Pune. The existing browser smoke test covered Pune plus Jhansi. The preview workflow has now been expanded to open the remaining four cities in Chromium, verify the city selector and map layers finish loading, confirm at least two valid comparison choices, render the comparison and equity workspaces, capture city-specific screenshots and check that equity markers do not leak across city changes.

This is a presentation and integration coverage check, not a validation that each city's source data is equally complete or comparable. The equity workspace is expected to show its explicit missing/insufficient-data message where population-density coverage is inadequate; the test checks that the view renders rather than forcing a positive candidate count.

**Next:** Wait for the six-city preview run. Review any city-specific layout/data issue revealed by the screenshots. Keep all changes additive and the production explorer untouched.


## Equity candidate map locator (5 Dec 2026)

**Observed:** The six-city browser run rendered comparison and equity workspaces in Bengaluru, Delhi NCR, Hyderabad, Jhansi, Prayagraj and Pune. The candidate list is useful for ranking, but users still had to infer a candidate's position from the numbered top-15 map overlay. Some cells have no nearby named place, and several cities have multiple grid cells associated with the same nearby locality label. The cell index is therefore an important unique identifier.

**Change:** Each equity candidate row now has a Locate action. It activates the ranked top-15 markers, recentres the map on the selected grid cell, applies a useful zoom floor and closes the analysis workspace so the user can inspect the map. The row retains its cell index even when the nearest-place label is absent or repeated.

**Regression guard:** The preview workflow clicks the first candidate's Locate action, verifies that the analysis modal closes and that the selected cell remains in the marker set, then captures an equity-focused map screenshot. The action changes only map view state; it does not change access scores, candidate ranking or source data.

**Next:** Review the locator screenshot and run syntax/Python/browser checks on the latest head. Keep the branch isolated from `main`.


**QA refinement:** The first locator browser test selected the Parks indicator and assumed a Locate row would exist. That category did have candidates in the inspected Pune snapshot, but the test also needs to be robust when a category yields none. It now explicitly returns to Overall before testing the first candidate. The next run also reopens the analysis workspace after the Locate action closes it, before continuing with the mobile comparison test.

**Cache correction:** The locator markup was present in the published `insights.js`, but the preview HTML still referenced the old static asset query string. The preview therefore served a cached older script. The analysis JavaScript now uses version query `20261205-20`, and the preview was moved to the fresh `urban-intelligence-suite-v6` path to invalidate stale HTML as well as script caches.


**Locator verification result (5 Dec 2026):** The cache-busted preview run passed. Chromium successfully clicked a ranked candidate, verified the modal closed and the selected cell remained in the overlay, then captured `equity-focused-map.png`. Visual inspection confirms the map recentres and zooms to the selected north-eastern Pune candidate while preserving the numbered top-15 markers. The same run completed the 390 px sticky-column check and the comparison/equity checks for all six supported cities. The latest syntax and Python test workflow also passed. Preview workflow: run 47539567191. Validation: run 47539586874. Latest production code remains isolated on `feature/urban-intelligence-suite`; PR #3 is still draft and `main` is unchanged.

**Coordinate follow-up:** The grid-centre coordinate reference was subsequently confirmed from `traveltime/geo.py` and added to the table and CSV. The cell index remains the unique identifier; coordinates are approximate cell centres, not named neighbourhoods or street addresses.


## Equity candidate coordinate identification (5 Dec 2026)

**Observed:** The locator zooms to a candidate, but cells with no nearby named place still show only a numeric cell index. That is not sufficient when a user wants to cite or independently revisit the grid cell.

**Coordinate basis confirmed:** `traveltime/geo.py` defines the grid in a local equirectangular kilometre frame. Its inverse is `lon = lon0 + x / (111.320 × cos(lat0))` and `lat = lat0 + y / 110.574`, using the city's `meta.json lonlat0`. These are approximate WGS84 cell-centre coordinates, not street addresses or surveyed positions.

**Change:** The equity candidate table now prints the cell-centre latitude and longitude alongside the cell index, rounded to three decimals to avoid implying street-level precision. The CSV export includes separate `cell_centre_latitude` and `cell_centre_longitude` columns for every evaluated cell.

**Regression guard:** The preview browser workflow now checks that the exported Parks CSV contains both coordinate headers, in addition to the selected metric header. The existing Locate test continues to verify map recentering and ranked markers.

**Verified:** Desktop and 390 px mobile screenshots both show approximate cell-centre coordinates. The browser test checks the coordinate label on mobile and both coordinate columns in the CSV. The six-city comparison/equity checks and map-locator interaction also pass.


**Preview cache isolation:** The coordinate-display run showed that the deployed JavaScript could be newer than the HTML actually loaded by the headless browser. The Pages branch contained the coordinate-aware script and the HTML asset token had been bumped, but the v5 preview path still served an older HTML document at the CDN edge. The preview destination and test URL are therefore moving to a fresh `urban-intelligence-suite-v6` path. This invalidates the stale page-level cache as well as the script cache. The production `/explorer/` path remains untouched.


**Latest v6 QA result (5 Dec 2026):** Preview workflow 47540644784 passed on the isolated `urban-intelligence-suite-v6` path. Its screenshots include `equity-desktop.png`, `equity-mobile.png`, `equity-focused-map.png`, and comparison/equity views for the four additional cities. The coordinate label is visible on desktop and mobile. The preview workflow also checks the exported CSV coordinate headers, mobile sticky first-column behaviour, the Locate action, and all six city datasets. Validation workflow 47540644818 passed JavaScript syntax checks and Python tests. Production `/explorer/` remains untouched; PR #3 remains draft.

**Next iteration:** Consider a copy-coordinates affordance or a compact cell-detail panel, but keep the distinction between grid-cell references and named places explicit. No additional map or scoring assumptions should be introduced without checking the source data.


## Equity candidate coordinate copy (5 Dec 2026)

**User task:** Make approximate grid-cell coordinates easy to reuse outside CityLens without implying that they are postal addresses or named places.

**Change:** Each ranked equity candidate now has a compact Copy control beside its displayed three-decimal cell-centre coordinate. The clipboard payload keeps six decimal places for a more useful map-search handoff while the visible label remains rounded to three decimals. If clipboard permission is unavailable, the UI displays the coordinate string in its existing notification area rather than claiming it was copied.

**Regression guard:** The deployed Chromium preview grants clipboard permissions, clicks the first candidate's Copy control and reads the clipboard back. The test compares the copied value with the candidate's explicit data attribute before continuing to the Locate action and mobile checks.

**Scope:** No scoring, ranking, projection or map geometry changes. The coordinate remains an approximate inverse-projected grid-cell centre. The branch preview stays isolated at `preview/urban-intelligence-suite-v6/`; production `/explorer/` and `main` remain untouched.

**Next:** Review the browser run and inspect the updated equity desktop/mobile screenshots, including whether the compact Copy affordance wraps cleanly at 390 px.


**Verification result (5 Dec 2026):** The first preview attempt exposed a literal escaped newline in the new handler; this was corrected before the successful run. The hardened browser workflow now waits for the insights module to register before opening the modal and reports startup diagnostics on failure. Preview run 47542350940 passed, including the clipboard round-trip assertion, candidate Locate action, six-city coverage, mobile sticky-column check and screenshot capture. Validation run 47542350869 passed JavaScript syntax checks and the Python test suite. The published v6 preview contains the updated `insights.js` and `insights.css`; production `/explorer/` and `main` remain untouched.


## Urban Intelligence UX refresh (December 2026)

The presentation refresh is developed separately on `feature/urban-intelligence-ux`, based on `feature/urban-intelligence-suite`. It follows the shared main-explorer theme rather than introducing a separate product skin. The desktop analysis workspace is an anchored right panel and the mobile layout is a bottom sheet. Data-grounded visualisations include paired access-pillar bars, a distribution histogram of cell-level scenario deltas, and the population/access quartile thresholds used by equity screening. See [UX design and visualisation notes](../URBAN_INTELLIGENCE_UX.md) for design references, rationale, preview, visualisation inventory and QA. The branch publishes only to the isolated `/preview/urban-intelligence-ux-v7/` path; production `/explorer/` remains unchanged.
