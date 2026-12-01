#!/usr/bin/env bash
# Clip a big GeoTIFF down to the Pune scan area so it is small enough for GitHub (a few MB).
#   ./scripts/clip_rasters.sh <source.tif> <name>     name = pop | built_s | height
# City: CITY=bengaluru BBOX="77.38 12.70 77.90 13.20" ./scripts/clip_rasters.sh <src.tif> <name>  (default Pune)
# Output: data/rasters/<city>_<name>.tif (any source CRS is fine, e.g. WorldPop WGS84 or GHSL Mollweide).
# Requires GDAL:  brew install gdal   (Mac)   |   conda install -c conda-forge gdal
set -euo pipefail
SRC="$1"; NAME="$2"; CITY="${CITY:-pune}"
BBOX="${BBOX:-73.65 18.32 74.07 18.72}"       # west south east north: the scan margin in config/cities.yaml
mkdir -p data/rasters
gdalwarp -te $BBOX -te_srs EPSG:4326 -overwrite -co COMPRESS=DEFLATE "$SRC" "data/rasters/${CITY}_${NAME}.tif"
gdalinfo -stats "data/rasters/${CITY}_${NAME}.tif" | grep -E "Size is|Pixel Size|STATISTICS_(MIN|MAX|MEAN)|NoData"
ls -lh "data/rasters/${CITY}_${NAME}.tif"
