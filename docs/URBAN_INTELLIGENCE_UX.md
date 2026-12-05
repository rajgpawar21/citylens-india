# Urban Intelligence UX refresh

## Purpose
This branch refines the Urban Intelligence workspace so it feels native to the CityLens explorer, reduces the gap between map exploration and analytical detail, and makes the available model outputs easier to understand visually. It is a presentation and interaction pass over the existing analytical construct. It does not add new source data or claim new model capabilities.

## Design references and principles
The design review draws on:
- [ArcGIS Urban interface guidance](https://doc.esri.com/en/arcgis-urban/latest/help/help-intro.html): map-first overview, searchable side panel, layers and contextual dashboards.
- [ArcGIS Urban March 2026 interface update](https://www.esri.com/arcgis-blog/products/urban/announcements/whats-new-in-arcgis-urban-march-2026): clearer navigation hierarchy, layer controls and analysis thumbnails.
- [Urbanity dashboard research](https://www.nature.com/articles/s41597-023-02578-1): complementary panels for spatial distributions, city subzones and comparative indicators.
- [Geospatial dashboard design research](https://www.mdpi.com/2071-1050/11/20/5648): menu-driven drill-down is appropriate when many indicators cannot usefully fit in one screen.

Principles adopted:
1. Preserve the map as the primary spatial context; use an anchored analysis workspace rather than a detached full-screen product.
2. Reuse the main explorer's typography, dark navy surfaces, amber selection accent, teal secondary accent, rounded controls and restrained borders.
3. Organise the analytical task into three explicit views: Compare places, Time scenarios and Equity gaps.
4. Lead with the question and the key result, then show supporting indicators, coverage and caveats.
5. Use charts only where the underlying data supports them. Keep missing values unavailable and do not fabricate interpolation or neighbourhood boundaries.
6. Keep desktop and mobile behaviour purpose-built: right-side workspace on desktop, bottom sheet on mobile, scrollable tables with a pinned first column.

## What changed from the analytical branch
- The comparison workspace is now an anchored right-side panel on desktop, preserving a visible portion of the map. On narrow screens it becomes a bottom sheet.
- Visual language now uses the same CSS tokens and control styling as `web/style.css` on main: `--panel`, `--panel2`, `--line`, `--text`, `--mute`, `--accent` and `--teal`.
- Navigation, selection controls, KPI cards, metadata chips, tables and action controls have been restyled to match the explorer.
- The comparison view now includes an accessible pillar profile chart comparing overall, jobs, daily-life and metro access scores for the selected cells.
- The time-scenario view now includes a nine-bin histogram of cell-level score changes, calculated from the actual comparable cell deltas.
- The equity view now visualises the top-population and bottom-access quartile thresholds used by the screen.
- The existing tables, CSV exports, shortlist, share links, map locate, coordinate copy and coverage disclosures remain in place.

## Visualisation inventory and data limits
| Existing data | Visual treatment | Interpretation limit |
|---|---|---|
| Overall, jobs, lifestyle and metro scores | Paired horizontal bars in the comparison profile | Scores are model outputs on a 0–100 scale, not valuations |
| Comparison-cell composite scores | KPI cards with percentile context | Percentile is within the selected city distribution |
| Cell-level score deltas between snapshots | Nine-bin histogram plus gain/loss tables | Difference between snapshots is not a causal estimate |
| Population-density and access quartiles | Threshold bars and candidate table | Relative screen, not a deprivation or beneficiary measure |
| Jobs reachable by road and road + metro | Numeric comparison table | Modelled opportunity mass, not verified employment |
| Metro uplift, station time and station count | Numeric comparison table | Derived from existing network outputs |
| Population, building height and residential space per person | Numeric table when source coverage exists | Optional coverage varies by city |
| Source coverage | Expandable coverage disclosure | Presence is not a certification of accuracy or freshness |

No chart is drawn for unavailable values. The pillar profile omits the visual magnitude of unavailable values rather than treating them as zero. The scenario histogram is a distribution of observed cell deltas in the current dataset, not a forecast.

## Preview
The isolated preview for this branch is:
`https://rajgpawar21.github.io/citylens-india/preview/urban-intelligence-ux-v7/?city=pune`

The preview workflow is `.github/workflows/preview-urban-intelligence-ux.yml`. It deploys the `web/` directory from this branch to the dedicated `preview/urban-intelligence-ux-v7/` folder on `gh-pages`. It does not publish to `/explorer/` and does not change `main`.

## Run locally
From the repository root:
```bash
python -m http.server 8000 --directory web
```
Open `http://localhost:8000/?city=pune`.

## Validation and housekeeping
- JavaScript syntax: `node --check web/insights.js` and the existing explorer scripts.
- Python regression suite: `python -m pytest -q`.
- Keyboard accessibility: modal focus moves to Close on open, Escape closes and restores focus, and Tab / Shift+Tab remain within the open workspace. Chart containers expose descriptive accessible labels.
- Browser smoke tests: open Compare, change both selected cells, inspect the comparison chart, switch to Time scenarios and inspect the histogram, switch to Equity gaps and inspect the quartile threshold visual, export CSV, use Locate and Copy coordinates, test all six supported cities and test mobile horizontal table scrolling.
- Confirm no uncaught browser errors, no empty chart containers, no horizontal page overflow at mobile widths, and no console errors from missing optional city data.
- Confirm the original map tabs, layer menu, year slider, corridor tools, map shape slider, share URL and light-theme toggle still work.
- Review the preview screenshots before requesting merge.

## Known limitations
- The charts are intentionally simple and use only the current grid-level outputs. There is no new underlying neighbourhood geometry, observed transaction dataset, demographic vulnerability measure or arbitrary infrastructure scenario engine.
- The map remains visible behind the analysis workspace but is not yet interactively linked to every chart selection.
- Visual automated checks do not replace a human review of chart readability, analytical interpretation and city-specific data quality.
- The branch remains isolated until explicitly approved for merge.
