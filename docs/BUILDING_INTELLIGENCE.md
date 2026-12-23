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