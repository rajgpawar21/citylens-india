# Urban Intelligence Suite

This branch adds a focused neighbourhood-comparison workspace to the existing CityLens explorer. It is deliberately additive: the map renderer, travel-time warp, scoring engine, corridor analysis and source datasets remain unchanged.

## Included

- **Side-by-side neighbourhood comparison.** Select two scored 1 km² cells from the active city and compare the same set of indicators.
- **Access profile.** Overall score, jobs access, daily-life access and metro access, all read from the existing proximity export.
- **Opportunity and transit diagnostics.** Road-only and road-plus-metro opportunity mass, the modelled metro uplift, nearest operating station time and operating stations within 15 minutes.
- **Built-form context.** Population density, average building height and residential space per person where those fields exist.
- **Shortlist.** Save up to 30 comparisons in browser local storage, reopen them, or remove them.
- **Portable outputs.** Export the active comparison to CSV and copy a URL that preserves the two selected cell indices.
- **Responsive workspace.** A modal comparison surface with a compact mobile layout, without adding a mapping or charting dependency.

## Design choices

This borrows product patterns rather than copying implementation code from related open projects: neighbourhood comparison and liveability framing (UrbanHabita), accessibility indicators (accessX and City Walkability), and the discipline of distinguishing source coverage from missing values (Bharatlas-style data provenance).

- https://github.com/r00tkat/UrbanHabita
- https://github.com/TransformTransport/accessX
- https://github.com/henryspatialanalysis/city_walkability
- https://github.com/urbanmorph/geodata

No third-party repository code or data is vendored by this feature.

## Data interpretation

All metrics are sourced from the active city's existing \`proximity.json\` and optional \`density.json\`. The selected year follows the explorer's year slider. The score is the existing CityLens composite, not a new score. The job-reach fields represent modelled opportunity mass, not audited employee counts. Metro uplift is the difference between the existing multimodal and road-only estimates. Missing fields are displayed as unavailable rather than fabricated or imputed.

A comparison URL uses \`cmp=<cell-index-a>,<cell-index-b>\` alongside the explorer's existing city, layer and year parameters. Shortlists are stored locally in the current browser and are not synced to an account or server.

## Run and smoke-check

\`\`\`bash
python -m http.server 8000 --directory web
# Open http://localhost:8000
\`\`\`

Choose a city with proximity data, select **Compare**, change either place selector, save a comparison, export CSV and copy a comparison link. The feature is a static client-side addition and requires no API key or backend.

The repository's Python pipeline tests remain the source of truth for the analytical build. A separate CI workflow checks JavaScript syntax and runs those tests.
