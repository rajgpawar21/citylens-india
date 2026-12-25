# Building intelligence methodology

## Scope and navigation
A dedicated **Buildings** tab is added to the existing CityLens explorer. It is a separate analytical view, not another layer inside Living Standard. It is enabled for Pune, Delhi NCR, Hyderabad and Bengaluru and uses the shared city selector.

## Measures
- **Footprint coverage:** GHS-BUILT-S built-up surface divided by analysis-cell land area. Historical epochs use the same GHS-BUILT-S family where available.
- **Mean height:** GHS-BUILT-H net average building height (2018) where configured, with Open Buildings 2.5D Temporal as a secondary/fallback source.
- **Built-up volume proxy:** footprint coverage × mean height × cell area. This is an aggregate proxy, not a surveyed building-volume sum.
- **FSI/FAR and floors:** derived by the existing CityLens density pipeline. Floors use the configured 3 m storey conversion; treat these as modelled estimates.
- **Distribution:** histogram of valid analysis-cell values; missing values are excluded.

## Resolution and fallback
Input rasters are generally 100 m. Existing published density JSON is aggregated to CityLens's city analysis grid (approximately 1 km in these four metros). The tab displays this aggregation resolution and source provenance; it does not imply that output precision is 100 m. Configured raster priority lists choose the first available file. Missing cells remain null rather than being converted to zero. OSM footprints and building-level tags are incomplete and are contextual rather than a citywide census.

## 2D and 3D
2D and grid modes colour analysis cells by the selected metric. 3D mode extrudes each analysis cell into a prism using its estimated mean height. These are grid-level analytical extrusions, not individual building outlines. A true building-by-building 3D view requires complete, georeferenced footprints and height estimates for each building.

## Context overlays
The view reuses each city's existing `points.json` layers. SEZs and mapped offices/IT parks can be switched on alongside building intensity. Locations inherit source precision; SEZ coordinates may be locality-level, not cadastral boundaries. Metro markers appear where the city point layer provides them.

## Historical coverage and caveats
The existing time series currently provides built-up surface epochs (typically 2010, 2015, 2020), not a complete historical height/FSI series. Historical height should not be inferred from the coverage slider. Overlay availability depends on the completeness of CityLens point layers.

## Current four-city data audit (branch snapshot)

The committed web exports were checked for all four requested geographies:

| Study area | Analysis cells | Published analysis spacing | Height observations present | Footprint source | Height source |
|---|---:|---:|---:|---|---|
| Pune | 1,122 | about 0.99 km | 1,082 | GHSL built-up surface | GHSL height |
| Delhi NCR | 4,544 | about 1.00 km | 4,383 | GHSL built-up surface | GHSL height |
| Hyderabad | 1,116 | about 1.00 km | 1,104 | GHSL built-up surface | GHSL height |
| Bengaluru | 1,155 | about 0.99 km | 1,150 | GHSL built-up surface | GHSL height |

The source rasters are 100 m, but the currently published browser analysis grid is approximately 1 km. The explorer reports both facts; it must not present 100 m source pixels as 100 m map precision. The new aggregation module defines a 100 / 250 / 500 / 1,000 m finest-supported fallback policy and has unit tests, but the currently published four-city view continues to use the verified CityLens analysis grid until a separate high-resolution geospatial export and alignment are generated. This avoids misplacing SEZ / office / metro overlays by pretending that the existing warped 1 km CityLens grid is a 100 m geographic grid.

The Buildings tab reuses existing city-specific points data for SEZs, offices / workland / hubs and metro / rail context, and includes 2D, grid and extruded-cell 3D modes, a distribution chart, metric KPIs and click-to-inspect cell details. Historical built-up surface is available for 2010, 2015 and 2020. Historical height, FSI and volume are not represented as a time series unless source epochs are available; planned metro context is not treated as historical built-form data.


## Current publication status

The four existing CityLens web packages contain `density.json`, `cells.json`, `points.json` and `vector.json`. The Buildings tab currently builds its grid from those published density arrays, so the displayed analysis grid is approximately 1 km (the exact cell dimensions are read from `cells.json`). The underlying GHSL source rasters are typically 100 m, but this does **not** make the current web output 100 m. The backend module defines 100/250/500/1,000 m candidates and a selector that chooses the finest candidate meeting the configured 15% valid-cell-share threshold; if none meets it, the selector falls back to 1,000 m. The selector is covered by unit tests. `scripts/export_building_intelligence.py` can create a fine-grid export from the configured local GeoTIFFs; it is a separate manual data-preparation step and is not yet part of the standard CityLens build/publish workflow. Finer-resolution exports are not currently committed for these cities, so the live view correctly falls back to the existing CityLens grid.

The browser reads existing CityLens point/vector packages to overlay SEZs, IT parks/workland, offices, industrial areas, metro stations/lines and daily-life POIs. The overlays are contextual; they do not alter the underlying height or footprint measurements. Population is shown only as a contextual point overlay when enabled.

## Validation status

The Python aggregation module includes tests for area-weighted height, coverage, volume, FSI/floors, resolution fallback, invalid input shapes and provenance/histogram output. The static viewer fallback is exercised against the published city JSON structure at runtime. A GitHub Actions run was not returned for the connector-created commits, so automated CI/browser verification remains to be completed before merging or publishing this branch.


## Producing finer exports

After preparing the city rasters listed in `config/cities.yaml` under `density.rasters`, install the optional geospatial dependencies with `pip install -r requirements-building.txt`, then run `python scripts/export_building_intelligence.py`. The script aligns the height raster to the built-surface raster, projects pixel centres to the city's local metric coordinate system, evaluates 100/250/500/1,000 m grids and writes `web/data/<city>/building_intelligence.json`. The viewer prefers this export when present; otherwise it uses the already-published `density.json` + `cells.json` package. The script skips cities whose source rasters are not available and never invents building heights from sparse OSM tags.


## Buildings tab (December 2026 rebuild)
- **Where:** the "Buildings" tab in the explorer, same panel, top bar and tab strip as every other tab. MapLibre GL (vendored in `web/vendor/`, no CDN) draws the cells on a base map built from the city's own `vector.json` (OpenStreetMap roads, rail, water, parks, place names; no tile server, so it works offline and matches the theme); the canvas map is swapped out while the tab is open.
- **Data:** `web/data/<city>/building_intelligence.json`, built by `python scripts/export_building_intelligence.py` from the 100 m rasters in `config/cities.yaml` (GHS-BUILT-S footprint, GHS-BUILT-H height 2018). Output cells are the finest of 100/250/500/1,000 m that keeps occupied cells under 30,000 (Pune, Hyderabad, Bengaluru 250 m; Delhi NCR 500 m). Older built-up epochs (2010, 2015) are on the same grid for the "New built-up" metric.
- **Per-cell values:** built-up share (built surface / pixels actually inside the cell; this removes the stripes you get when 100 m pixels straddle the output grid), mean height weighted by built surface, floors (3 m storey), FSI (share x floors), volume (built surface x height). Missing height stays null and is drawn flat, never as zero.
- **Views:** flat or 3D (cell extruded to mean height x exaggeration 1-40, default 10, because a 250 m cell is wider than most buildings are tall). Colours use the city's own 0-98th percentile range, with fainter cells where there is little built, so streets stay visible. Click a cell for its numbers and where it ranks in the city. SEZ, IT park/industrial and metro overlays reuse `points.json` and `vector.json`.
- **Validation (tests/test_buildings_data.py):** built-up total within 5% of the independent 1 km density package (observed: Pune 147 vs 146 km2, Bengaluru 244 vs 242, Hyderabad 231 vs 233, Delhi NCR 621 vs 626), per-km correlation of coverage 0.96-0.99 and of height 0.975-0.997. The pixel-count normalisation has its own unit test. A browser test opens the tab for all four cities, toggles 3D and every metric, and returns to the main map.
- **Limits:** satellite models, weakest for small and informal buildings; no historical height; not building outlines. A true building-by-building 3D view would need complete footprints with heights (Google Open Buildings 2.5D is the candidate; it reads about 0.6x GHSL in Bengaluru and Pune).
- Prayagraj and Jhansi have no rasters, so the tab is disabled there.

## Do these features improve the rent model? (2026-12-23, `scripts/building_lights_model_test.py`)
Honest grouped-by-area CV R² of each city's own best model, with and without fine-grid building features (FSI, built share, new built-up since 2010, volume) and pixel-level night lights (2023 level, 2014-23 change), averaged over 1 km around each area:

| City | Base | + buildings | + lights | + both |
|---|---|---|---|---|
| Pune | 0.342 | 0.330 | 0.325 | 0.328 |
| Bengaluru | 0.307 | 0.311 | 0.315 | 0.318 |
| Hyderabad | 0.510 | 0.512 | 0.508 | 0.506 |
| Delhi NCR | 0.332 | 0.336 | 0.300 | 0.296 |

No gain beyond noise (about plus or minus 0.02); the model already carries 1 km height, floors, density and built share. Not adopted. For ranking which areas' rents grew most, only lights are interesting in Hyderabad (Spearman 0.36 level, 0.44 change, p 0.006 and 0.001) and Pune (level 0.36, p 0.003); Delhi NCR points the other way (change -0.35) and Bengaluru shows nothing, so with 24 tests and contradictory signs this is not a reliable signal. The lights change window (2014-23) also overlaps the rent window, so it is not a forecast.

## Dec 2026 interface changes
The Buildings view now offers four metrics (built-up share, height, density as FSI, new built-up since 2010); floors and volume stay in the data and are selectable in the Studio tab. The tab sits under **Land** (with Night lights) in the five-tab layout. The exaggeration slider (default 10, up to 40) makes low-rise areas readable in 3D.
