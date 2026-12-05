# Data kept in this repository, and how to get the originals again

Files and checksums: `docs/data_manifest.csv` (regenerate with `python3 -I scripts/make_manifest.py`).
`data/` is gitignored, so new files need `git add -f`. Everything below is already in `main`; old branches can be deleted.

| kept in repo | what | to refetch the original |
|---|---|---|
| `data/rasters/pune_pop.tif` | WorldPop 2020 constrained, default population | WorldPop India: `ind_ppp_2020_constrained.tif` (506 MB), then `scripts/clip_rasters.sh <file> pop` |
| `data/rasters/pune_pop_2025.tif` | WorldPop R2025A 2025 | `https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IND/v1/100m/constrained/ind_pop_2025_CN_100m_R2025A_v1.tif` (742 MB; the server has no range reads, so download whole) |
| `data/rasters/pune_pop_ghs{2010,2015,2020,2025}.tif` | GHS-POP R2023A | `/vsicurl/https://jrc-ghsl.s3.eu-central-1.amazonaws.com/ghs-pop/r2023a/54009/100m/<year>/GHS_POP_E<year>_GLOBE_R2023A_54009_100_V1_0.tif` via `scripts/clip_rasters.sh <url> pop_ghs<year>` |
| `data/rasters/pune_built_s{,2010,2015}.tif` | GHS-BUILT-S 2020, 2010, 2015 | `/vsicurl/https://jrc-ghsl.s3.eu-central-1.amazonaws.com/ghs-built-s/r2023a/54009/100m/<year>/GHS_BUILT_S_E<year>_GLOBE_R2023A_54009_100_V1_0.tif` |
| `data/rasters/pune_height.tif` | GHS-BUILT-H ANBH 2018 (default height) | `/vsicurl/https://jrc-ghsl.s3.eu-central-1.amazonaws.com/ghs-built-h-anbh/r2023a/54009/100m/2018/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_54009_100_V1_0.tif` |
| `data/rasters/pune_height_ob2023.tif` | Open Buildings 2.5D Temporal 2023 | `scripts/gee_open_buildings_height.js` in the Earth Engine Code Editor |
| `data/rasters/pune_census2011_pop.tif` | CIESIN/SEDAC India census 2011 population grid, 1 km, CC BY 4.0 | doi.org/10.7927/gya1-wp91, file `india-spatial-india-census-2011-population-states-geotiff.zip`, state `mh`, clip with `scripts/clip_rasters.sh <file> census2011_pop` |
| `data/census/*` | PMC/PCMC ward boundaries, 2012 voters, admin wards | DataMeet `Pune_wards` and `Municipal_Spatial_Data` on GitHub (CC BY-SA 2.5 India); see `data/census/README.md` |
| `data/snapshots/pune-{2019,2021,2023,2025}.osm.pbf`, `data/pune-latest.osm.pbf` | yearly OSM extracts | Geofabrik full history `india-internal.osh.pbf`, cut with `scripts/prepare_snapshots.sh` |
| `config/external/*` | quoted prices, SEZ list, work hubs | see docs/notes/WORKING_NOTES.md and config/external/ headers |

**Bengaluru** (same sources, same steps; `CITY=bengaluru BBOX="77.38 12.70 77.90 13.20"` with `scripts/clip_rasters.sh`): `data/rasters/bengaluru_{pop,built_s,built_s2010,built_s2015,height,census2011_pop,pop_ghs2010,pop_ghs2015,pop_ghs2020,pop_ghs2025}.tif`, `data/bengaluru-latest.osm.pbf` (Geofabrik `https://download.geofabrik.de/asia/india/southern-zone-latest.osm.pbf`, cut with `scripts/prepare_city.sh`), `data/snapshots/bengaluru-{2019,2021,2023,2025}.osm.pbf` (cut from `india-internal.osh.pbf` with `CITY=bengaluru BBOX="77.38,12.70,77.90,13.20" scripts/prepare_snapshots.sh`). The census file is the Karnataka one (`...population-ka.tif`) in the same SEDAC folder.

**Not in the repo (too large):** the national and global originals above, and the full-history file `india-internal.osh.pbf` (several GB; download from `https://osm-internal.download.geofabrik.de/asia/india.html` with a free OSM login). The yearly extracts cut from it are in the repo.

**Licences:** WorldPop, GHSL, Open Buildings: CC BY 4.0 (Open Buildings also ODbL); OSM: ODbL; DataMeet: CC BY-SA 2.5 India. Attribution is shown in the explorer's "Data sources and licences" panel.
