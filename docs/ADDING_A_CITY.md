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
