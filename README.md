# CityLens India

**Travel-time maps and micro-market signals for Indian cities.**
Redraw a city by how long it takes to get around, then see which neighbourhoods are close to jobs, daily life and metro, and how that changes over the years.

**[Open the live explorer](https://rajgpawar21.github.io/citylens-india/explorer/)** · Pune (with PCMC) · Bengaluru · Hyderabad · Delhi NCR · Prayagraj · Jhansi

![Python](https://img.shields.io/badge/python-3.11%2B-blue) ![tests](https://img.shields.io/badge/tests-53%20passing-brightgreen) ![data](https://img.shields.io/badge/map%20data-OpenStreetMap%20(ODbL)-informational)

## What it does

The **Buildings** tab is a separate urban-form workspace for Pune, Delhi NCR, Hyderabad and Bengaluru. It is designed for adaptive-resolution footprint, height, volume, estimated FSI / floors and height-distribution analysis, with a distinct map, grid and 3D-style view. See [the methodology and current data status](docs/BUILDING_INTELLIGENCE.md).

| You want to know | Where to look |
|---|---|
| Which areas are good for what I care about? | **Overall** tab, with *Home buyer / Rental investor / Retail* presets and weight sliders |
| How close are jobs, restaurants and malls? | **Jobs** and **Daily life** tabs (OSM offices, IT parks, SEZs, curated hubs) |
| What does the metro change? | **Metro** tab and the year slider (stations in service per year, planned lines marked as scenarios) |
| Is it crowded or well-built? | **Living standard** tab (population, building cover, height, amenities) |
| How tall and intensely built is each part of the city? | **Buildings** tab: dedicated 2D/grid/3D cell view, footprint coverage, mean height, volume proxy, FSI, floors and distribution; toggle SEZ, workland, offices and metro context |
| How do named belts compare (Hinjewadi–Wakad, HITEC City–Gachibowli …)? | **Corridors** tab: our own corridors with nine weighted factors, including the strength of the surrounding areas |
| Where exactly are the SEZs, offices, malls, stations? | **Data points** menu: switch each layer on or off, hover for names, search |
| How has the city changed? | **Year** slider and *Change over years* (red = earliest, green = middle, blue = latest) |
| What would the map look like by time, not distance? | **Map shape** slider: 0 % = geography, 100 % = travel time |

Every view is shareable by URL (`?city=hyderabad&layer=jobs&y=2025&pts=sez,malls&corridors=1`). Light and dark themes are in the ⚙ menu.

## Quick start

```bash
git clone https://github.com/rajgpawar21/citylens-india && cd citylens-india
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

python -m traveltime.build --city pune        # about 30 s per snapshot; add --city for any city in config/cities.yaml
cd web && python -m http.server 8000          # open http://localhost:8000
```

Pre-built data for all six cities is already in `web/data/`, so the viewer runs without building anything. Docker is not needed.

## How it works

```
OSM extract ──► osm_scan ──► router ──► embed ──► metrics / proximity ──► web/data/<city>/
 (roads, rail,   (offices,    (free-flow  (fixed-scale  (pillar scores,       (static JSON read
  POIs, metro)    malls, POIs)  graph + metro) MDS + TPS) composite, clusters)  by the viewer)
```

* **Map shape.** Roads, water and parks are vector geometry bent by a smooth thin-plate-spline field, checked to be fold-free. Labels are placed afterwards, always horizontal.
* **Fixed scale.** One map-km is the distance covered at a reference speed, identical across years, so differences are real.
* **Pillars.** *Work* and *Lifestyle* are gravity-weighted access (half-lives 15 and 10 min); *Metro* is door-to-door multimodal time to a station in service that year.
* **Composite.** A weighted geometric mean of the pillars, so a place cannot score high with a zero in one of them. A city with no metro drops that pillar instead of scoring it zero.
* **Corridors.** A spine plus half-width in `config/corridors/<city>.yaml`; cells are weighted by distance from the spine. The *Surroundings* factor is the mean composite of the ring just outside the corridor.
* **Population.** WorldPop 2020 anchored to the 2011 census grid; GHS-POP and GHS-BUILT epochs give change over time.

Details, assumptions and tests of each choice: [docs/PROXIMITY_LENS_PLAN.md](docs/PROXIMITY_LENS_PLAN.md), [docs/data_harmonisation.md](docs/data_harmonisation.md), and the chronological [working notes](docs/notes/WORKING_NOTES.md).

## Read this before trusting a number

1. **Scores are hypotheses, not prices.** Check them against rents or asking prices before acting. Back-testing against price history has not been done.
2. **OSM growth is partly mapping growth.** Older snapshots are less complete, so early "growth" in offices and malls is indicative only.
3. **Fidelity is regional.** The warp matches travel time well beyond 8 km but not under 3 km (rivers, one-ways). Read neighbourhoods, not blocks.
4. **Jobs are modelled.** No public ward-level employment table exists, so work mass is `max(OSM offices, land use) + SEZ + curated hubs`. SEZ positions are locality-level, not site boundaries.
5. **Work scores saturate** in big cities; *Jobs within reach* and *Work concentration* separate corridors better. Hyderabad's Uppal–Nagole ranks high partly because of industrial and SEZ land.
6. **Corridors exist only for Pune, Bengaluru and Hyderabad.** Prices and work-hub headcounts are partial; see the per-city status in the working notes.

## Repository layout

| Path | Contents |
|---|---|
| `traveltime/` | The pipeline: `build`, `osm_scan`, `router`, `embed`, `metrics`, `proximity`, `metro`, `density`, `harmonise` |
| `web/` | The static viewer (`app.js` engine, `lens.js` layers, `corridors.js`, `layers.js` data points, `ui.js` layout) and `web/data/<city>/` |
| `config/` | `cities.yaml`, `metro/`, `corridors/`, `external/` (SEZ list, hubs, quoted prices) |
| `scripts/` | Data preparation (extracts, rasters, snapshots), `export_points.py`, `build_corridors.py`, census checks, `make_manifest.py` |
| `data/` | Input extracts and rasters (git-ignored; committed with `git add -f`; manifest in `docs/data_manifest.csv`) |
| `outputs/` | Ranked CSVs per city: micro-markets, proximity, density |
| `docs/` | Plans, data sources, harmonisation notes, [adding a city](docs/ADDING_A_CITY.md), working notes |
| `tests/` | `python -m pytest -q` (53 tests: metro graph, weights, composite, MDS, fold-free fields, points, corridors) |
| `legacy/pune-cartogram/` | The original v1 raster pipeline and its Actions UI, kept for reference |
| `.github/workflows/` | `publish-explorer.yml` publishes `web/` to GitHub Pages at `/explorer/` and `pages-root/` (a redirect page) at the site root |

## Contributing

Issues and pull requests are welcome, especially new cities ([guide](docs/ADDING_A_CITY.md)), better employment proxies and price data. Run `python -m pytest -q` before opening a PR.

## Data and licences

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Population: WorldPop and JRC GHSL (GHS-POP, GHS-BUILT-S/H); Census of India 2011 grid via CIESIN; Open Buildings 2.5D temporal (Google); SEZ list from [india-sez-atlas](https://github.com/rajgpawar21/india-sez-atlas); metro dates from press coverage and operator notices; congestion calibration from TomTom Traffic Index. The viewer lists the sources actually loaded under *Data sources and licences*, and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) gives how to refetch each original. Building-intelligence assumptions, resolution and 3D interpretation are documented in [docs/BUILDING_INTELLIGENCE.md](docs/BUILDING_INTELLIGENCE.md).

The repository has no code licence yet; add one (for example MIT) before others reuse it.
