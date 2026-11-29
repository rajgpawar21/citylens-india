#!/usr/bin/env bash
# Clip a big GeoTIFF down to the Pune scan area so it is small enough for GitHub (a few MB).
#   ./scripts/clip_rasters.sh <source.tif> <name>     name = pop | built_s | height
# Output: data/rasters/pune_<name>.tif (any source CRS is fine, e.g. WorldPop WGS84 or GHSL Mollweide).
# Requires GDAL:  brew install gdal   (Mac)   |   conda install -c conda-forge gdal
set -euo pipefail
SRC="$1"; NAME="$2"
BBOX="${BBOX:-73.65 18.32 74.07 18.72}"       # west south east north: the scan margin in config/cities.yaml
mkdir -p data/rasters
gdalwarp -te $BBOX -te_srs EPSG:4326 -overwrite -co COMPRESS=DEFLATE "$SRC" "data/rasters/pune_${NAME}.tif"
gdalinfo -stats "data/rasters/pune_${NAME}.tif" | grep -E "Size is|Pixel Size|STATISTICS_(MIN|MAX|MEAN)|NoData"
ls -lh "data/rasters/pune_${NAME}.tif"
