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


## Interactive rebuild (December 2026)
The previous perspective-grid mock-up has been replaced by a MapLibre geographic map. The light OSM basemap provides geographic context and standard pan/zoom/rotation controls. 2D choropleth and 3D fill-extrusion modes share the same georeferenced analysis-cell polygons and click-to-inspect details. The 3D mode extrudes cell averages in metres; it does not imply individual building geometry. Metric colour breaks are derived from the distribution of the selected metric in the loaded city package.

The preview remains isolated at `/preview/building-density-3d/`; no Buildings application code is merged to `main`. External MapLibre GL JS/CSS is loaded from unpkg, and the OSM raster basemap requires an internet connection.
