#!/usr/bin/env bash
# Cut per-year Pune snapshots out of the Geofabrik India full-history file (needs an OSM login to download it).
#   1. Download india-internal.osh.pbf from https://osm-internal.download.geofabrik.de/asia/india.html
#   2. ./scripts/prepare_snapshots.sh india-internal.osh.pbf 2019 2021 2023 2025
# Output: data/snapshots/pune-<year>.osm.pbf (small). Then add `pbf: data/snapshots/pune-<year>.osm.pbf` to the
# matching entry under proximity.years in config/cities.yaml. Requires osmium-tool.
set -euo pipefail
HIST="$1"; shift
BBOX="${BBOX:-73.65,18.32,74.07,18.72}"
mkdir -p data/snapshots
osmium extract -b "$BBOX" --with-history "$HIST" -o data/snapshots/pune.osh.pbf --overwrite
for y in "$@"; do
  osmium time-filter data/snapshots/pune.osh.pbf "${y}-01-01T00:00:00Z" -o "data/snapshots/pune-${y}.osm.pbf" --overwrite
done
