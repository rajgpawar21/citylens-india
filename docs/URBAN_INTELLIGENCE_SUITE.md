# CityLens Urban Intelligence Suite

**Branch:** \`feature/urban-intelligence-suite\`  
**Base:** \`main\`  
**Status:** Active development; additive UI and analysis features. CI validation is configured. Do not treat this branch as merged or the production explorer as changed.

## 1. Goal

Move CityLens from a map-first urban accessibility explorer towards a coherent urban-intelligence workspace. A user should be able to:

1. understand where accessibility is high or low;
2. compare two neighbourhood cells on a consistent set of indicators;
3. inspect how accessibility changes between modelled years and planned snapshots;
4. retain and share useful comparisons;
5. export transparent, reproducible tables for further analysis;
6. screen for populated neighbourhoods with relatively weak modelled accessibility.

The product should remain grounded in CityLens's own data and methods. It should not become a collection of unrelated dashboards, speculative real-estate valuations or synthetic scenario outputs.

## 2. Product and engineering thinking

The key design principle is **one analytical source of truth, multiple useful ways to interrogate it**.

- Keep the existing travel-time cartogram, map renderer, vector layers, proximity engine, corridor analysis, persona controls and city data pipeline intact.
- Build analysis views as thin consumers of the existing model outputs.
- Prefer comparable indicators, clear units and explicit missing-data treatment over adding many weakly sourced indicators.
- Separate modelled accessibility from observed market prices and from causal claims.
- Use existing time snapshots for scenario comparison. Do not imply that a proposed station or amenity has been routed through the network unless a new routing run actually exists.
- Keep the application static and dependency-light. The current feature does not require a server, API key, map vendor or new JavaScript package.
- Borrow interaction patterns from relevant open projects, not their code or datasets. Relevant references include UrbanHabita (neighbourhood comparison), accessX and City Walkability (accessibility analysis), and Bharatlas (Indian geospatial-data context).

## 3. What is different from \`main\`

The branch is based on the existing \`main\` and adds an analysis workspace; it does not replace the original experience.

| Area | \`main\` | This branch |
|---|---|---|
| Core map | Travel-time warped city map | Unchanged |
| Existing layers and corridors | Existing CityLens layers and controls | Unchanged |
| Scoring | Existing proximity/persona/weight model | Reused, not redefined |
| Neighbourhood comparison | No dedicated side-by-side comparison workspace | Two-cell indicator comparison |
| Saved analysis | No comparison shortlist | Browser-local saved comparisons |
| Export | Existing map share behaviour | Comparison and scenario CSV exports |
| Time analysis | Existing year slider and map snapshots | Ranked cell-level gain/loss analysis between two snapshots |
| Shareability | Existing map URL parameters | Adds comparison pair or baseline/comparison year parameters |
| Documentation and CI | Existing project documentation | Feature-specific product/method note and validation workflow |

The feature's code is additive: \`web/insights.js\`, \`web/insights.css\`, a small integration in \`web/index.html\`, and this document. A validation workflow is added under \`.github/workflows/validate-explorer.yml\`.

## 4. Features implemented in this branch

### 4.1 Neighbourhood comparison

- Select two valid scored 1 km² grid cells from the current city.
- Show each selected cell’s percentile within the active city-wide composite-score distribution.
- Compare the current CityLens composite score and its jobs, lifestyle and metro pillars.
- Compare modelled job opportunity mass reachable by road and by road plus metro.
- Inspect metro uplift, nearest operating station time and number of stations within 15 minutes.
- Add optional density and built-form context when the city's density file provides it.
- Save up to 30 comparisons in browser local storage, scoped to city when displayed.
- Show city-wide composite-score percentile context for each selected cell.
- Disclose the percentage of valid cells with source values for core access and optional built-form indicators.
- Export the current comparison as CSV.
- Share the selected pair using URL parameters.

### 4.2 Time-scenario analysis

- Select any two snapshots in the active city's existing proximity dataset.
- Rank neighbourhood cells by composite accessibility-score movement.
- Display the ten largest gains and ten largest declines.
- Include the change in the existing \`jobs30\` modelled opportunity-mass output when present.
- Export all comparable cells to CSV.
- Share the selected baseline and comparison snapshots in the URL.

This is a comparison of already computed snapshots, including snapshots marked as planned/scenario in the source data. It is not a new transport simulation and does not estimate the impact of an arbitrary user-drawn station, road or amenity.


### 4.3 Urban equity and access-gap screening

- Evaluate cells with both a valid access score and a positive population-density observation. The access indicator can be the overall composite or an individual daily-life category such as dining, parks or malls.
- Define high population exposure as the top quartile of observed population density and low access as the bottom quartile of the comparable CityLens score distribution.
- Rank cells meeting both conditions using a transparent screening index: population-density rank × (1 − normalised access score).
- Show the thresholds, evaluated-cell count and the highest-ranked candidates, with the approximate WGS84 cell-centre latitude/longitude derived by inverting CityLens's local equirectangular grid projection. The coordinates identify the grid cell centre, not a surveyed address or a named neighbourhood.
- Each listed candidate can be located on the map, which zooms to the selected cell and displays the ranked top-15 markers.
- Export all evaluated cells with the underlying values, flags and cell-centre coordinates.
- Keep this view separate from any claim about poverty, deprivation, service quality or individual vulnerability.

The screen is a relative prioritisation aid, not a population-weighted beneficiary estimate. Cells with zero or missing population-density values are excluded. The population-density input is the city's static raster and is not re-estimated for each year; the access score follows the selected snapshot. Population and access thresholds are recalculated for each city and selected snapshot respectively.

## 5. Metric definitions and interpretation

| Metric | Source | Interpretation |
|---|---|---|
| Overall score | \`P.comp[year][cell]\` | Existing CityLens composite under the currently selected persona and weights |
| Jobs access | \`proximity.work\` | Existing gravity-weighted jobs-access pillar |
| Daily-life access | \`lifestyleAt(year, cell)\` | Existing weighted category access calculation |
| Metro access | \`proximity.metro\` | Existing metro-access pillar |
| Jobs reachable | \`jobs30\` / \`jobs30_drive\` | Modelled opportunity mass within the model's 30-minute horizon; not audited job counts |
| Metro uplift | Difference between multimodal and road-only outputs | Modelled incremental opportunity mass associated with the metro-enabled journey model |
| Station access | \`t_station\`, \`stn15\` | Existing nearest-station time and station-count indicators |
| Built form | \`density.json\` | Population and built-form proxies, subject to source coverage |

Important caveats:

- A modelled opportunity-mass change is not the creation or destruction of jobs.
- Accessibility scores are not property valuations, rent forecasts or investment recommendations.
- A difference between snapshots is not automatically a causal estimate of metro impact. Other model assumptions and network conditions may differ.
- Planned snapshots represent the assumptions encoded in the source dataset, not a guarantee of project completion.
- Missing values should remain unavailable. Do not silently replace them with zero.
- Coverage percentages indicate whether a value exists for a grid cell; they do not certify accuracy, freshness or representativeness.
- Density and built-form coverage varies by city. Optional fields should not be presented as universally available.

## 6. Previewing this branch

The feature branch has an isolated GitHub Pages preview at:

`https://rajgpawar21.github.io/citylens-india/preview/urban-intelligence-suite-v6/`

The preview workflow publishes only the `web/` directory from `feature/urban-intelligence-suite` into the `preview/urban-intelligence-suite-v6/` folder on the Pages publishing branch. It does not update `main` or overwrite the production `/explorer/` path.

Every relevant branch push also runs a Chromium smoke test against the deployed preview. The test captures desktop explorer, desktop comparison, desktop time-scenario and mobile comparison screenshots as a GitHub Actions artifact named `citylens-urban-intelligence-screenshots` (retained for 14 days). Open the Actions run for **Preview Urban Intelligence Explorer** and download that artifact to inspect the captured views.

The browser check verifies that the explorer finishes loading, the comparison workspace opens, both place selectors render, the time-scenario and equity views render, the top-15 equity overlay can be shown and cleared, category-specific equity selection updates correctly, the CSV reflects the selected indicator, the Locate action recentres the map on a ranked candidate and closes the workspace, all six supported cities (Bengaluru, Delhi NCR, Hyderabad, Jhansi, Prayagraj and Pune) load through the comparison and equity views, and the page emits no uncaught JavaScript errors. On the 390 px mobile viewport it also verifies that the comparison table genuinely overflows horizontally and that its first column remains pinned while the user scrolls across the remaining indicators. It captures desktop and mobile screenshots plus city-specific comparison and equity screenshots for the four additional cities. This is a useful automated regression check, not a substitute for a human review of map quality, data interpretation or every supported city.

## 7. Execution steps

### Run locally

From the repository root:

\`\`\`bash
python -m http.server 8000 --directory web
\`\`\`

Open \`http://localhost:8000\`.

### Use the comparison workspace

1. Select a city that has a proximity dataset.
2. Select **Compare** in the top bar.
3. Choose Place A and Place B.
4. Review the score pillars, opportunity mass, transit and built-form indicators.
5. Save the comparison, export CSV or copy the shareable URL.
6. Use the saved-comparisons section to reopen or remove a saved pair.

### Use time-scenario analysis

1. Open **Compare**.
2. Select **Time scenarios**.
3. Choose a baseline and comparison snapshot.
4. Inspect the largest accessibility gains and declines.
5. Export the all-cell table or copy the scenario URL.

The selected persona and pillar weights in CityLens are respected because the view reads the existing recomputed \`P.comp\` arrays.

### Automated validation

The workflow \`.github/workflows/validate-explorer.yml\` runs on branch pushes and pull requests. It checks JavaScript syntax for the explorer scripts and runs the repository's Python tests.

\`\`\`bash
node --check web/app.js
node --check web/lens.js
node --check web/corridors.js
node --check web/layers.js
node --check web/ui.js
node --check web/insights.js
python -m pytest -q
\`\`\`

### Manual smoke test checklist

- [ ] Explorer and analysis views load on each supported city (Bengaluru, Delhi NCR, Hyderabad, Jhansi, Prayagraj and Pune).
- [ ] Compare modal opens and closes using the close button, backdrop and Escape key.
- [ ] Changing either place selector refreshes the table.
- [ ] Lifestyle score is populated from the same weighted category calculation as the map.
- [ ] Missing density fields show as unavailable.
- [ ] Saved comparisons remain after reload and are scoped to the active city.
- [ ] CSV export downloads a valid file with headers and two place columns.
- [ ] Equity candidate Locate action closes the workspace, focuses the map on the selected cell and displays ranked markers.
- [ ] Comparison URL restores the same pair.
- [ ] Time-scenario selectors render the correct snapshot labels.
- [ ] Gain/loss ranking is consistent with the selected baseline and comparison.
- [ ] Scenario CSV includes all cells with valid scores in both snapshots.
- [ ] Scenario URL restores both selected snapshots.
- [ ] Existing map controls, layer changes, year slider, corridor view and share URL still work.

## 8. Code map

- \`web/index.html\`: entry point and modal integration.
- \`web/insights.js\`: comparison, shortlist, scenario ranking, URL state and CSV export.
- \`web/insights.css\`: responsive workspace styles.
- \`.github/workflows/validate-explorer.yml\`: syntax and Python test workflow.
- \`docs/URBAN_INTELLIGENCE_SUITE.md\`: this product, method and execution note.

## 9. Deliberately not included yet

These are potential next phases, not claims about current functionality:

1. **Arbitrary proposed-station / amenity scenario simulation.** Requires routing or an explicitly documented approximation and network recalculation.
2. **Observed real-estate market intelligence.** Requires sourced, dated and geocoded transaction/listing data, coverage disclosure and a methodology separating asking prices from transactions.
3. **Socioeconomic accessibility and equity.** Requires comparable ward/grid demographic data, careful denominator and boundary harmonisation, and privacy-aware aggregation.
4. **Multi-city benchmarking.** Requires common metric definitions, compatible grids, comparable snapshot dates and documented source coverage.
5. **Data provenance panel.** A central catalogue of dataset source, licence, vintage, spatial resolution, transformation and coverage should be added as source metadata is audited.

Do not add these as superficial UI toggles. Each should be implemented only when its data and method can support the claim.

## 10. UX refresh branch

The dedicated presentation pass is tracked separately on `feature/urban-intelligence-ux`. It aligns the workspace with the main explorer visual system, introduces data-grounded comparison, scenario-distribution and equity-threshold charts, and provides an isolated v7 preview. See [Urban Intelligence UX refresh](URBAN_INTELLIGENCE_UX.md) for design references, visualisation inventory, preview URL and QA checklist. The UX branch does not change `main` or production `/explorer/`.

## 11. Release criteria

Before merging into \`main\`:

- CI must pass on the latest branch head.
- The manual smoke test should be completed in a real browser on at least one city with density data and one city with limited optional coverage.
- The feature must not introduce errors in the original explorer.
- The PR description and this document must match the actual shipped behaviour.
- Any remaining limitations must be explicit. Do not merge solely because the code compiles.
