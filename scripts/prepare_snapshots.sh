#!/usr/bin/env bash
# Cut per-year city snapshots (default Pune; Bengaluru: CITY=bengaluru BBOX="77.38,12.70,77.90,13.20") out of the Geofabrik India full-history file (needs an OSM login to download it).
#   1. Download india-internal.osh.pbf from https://osm-internal.download.geofabrik.de/asia/india.html
#   2. ./scripts/prepare_snapshots.sh india-internal.osh.pbf 2019 2021 2023 2025
# Output: data/snapshots/<city>-<year>.osm.pbf (small). Then add `pbf: data/snapshots/<city>-<year>.osm.pbf` to the
# matching entry under proximity.years in config/cities.yaml. Requires osmium-tool.
set -euo pipefail
HIST="$1"; shift
CITY="${CITY:-pune}"
BBOX="${BBOX:-73.65,18.32,74.07,18.72}"      # west,south,east,north: the scan margin in config/cities.yaml
mkdir -p data/snapshots
osmium extract -b "$BBOX" --with-history "$HIST" -o data/snapshots/${CITY}.osh.pbf --overwrite
# Optional: LATEST=2026-11-15 also writes data/${CITY}-latest.osm.pbf (the "current" extract) from the same history file, so no Geofabrik zone download is needed.
if [[ -n "${LATEST:-}" ]]; then
  osmium time-filter data/snapshots/${CITY}.osh.pbf "${LATEST}T00:00:00Z" -o "data/${CITY}-latest.osm.pbf" --overwrite
fi
for y in "$@"; do
  osmium time-filter data/snapshots/${CITY}.osh.pbf "${y}-01-01T00:00:00Z" -o "data/snapshots/${CITY}-${y}.osm.pbf" --overwrite
done
