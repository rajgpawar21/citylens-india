#!/usr/bin/env bash
# Clip every raster a city needs, in one go. GHSL files are read over the web (/vsicurl) so nothing big is downloaded.
#   CITY=prayagraj BBOX="81.54 25.18 82.12 25.72" ./scripts/clip_city_rasters.sh <ind_ppp_2020_constrained.tif> <census2011 tif or vrt>
# BBOX = scan margin from config/cities.yaml, space separated (west south east north). Requires GDAL (brew install gdal).
# Writes data/rasters/<city>_{pop,built_s,built_s2010,built_s2015,height,pop_ghs2010,pop_ghs2015,pop_ghs2020,census2011_pop}.tif
set -euo pipefail
WP="$1"; CEN="$2"; : "${CITY:?set CITY}"; : "${BBOX:?set BBOX}"
B=https://jrc-ghsl.s3.eu-central-1.amazonaws.com
clip() { CITY="$CITY" BBOX="$BBOX" ./scripts/clip_rasters.sh "$1" "$2" | tail -3; }
clip "$WP" pop
clip "$CEN" census2011_pop
clip "/vsicurl/$B/ghs-built-h-anbh/r2023a/54009/100m/2018/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_54009_100_V1_0.tif" height
for y in 2010 2015 2020; do
  clip "/vsicurl/$B/ghs-pop/r2023a/54009/100m/$y/GHS_POP_E${y}_GLOBE_R2023A_54009_100_V1_0.tif" pop_ghs$y
  m=built_s$y; [ "$y" = 2020 ] && m=built_s
  clip "/vsicurl/$B/ghs-built-s/r2023a/54009/100m/$y/GHS_BUILT_S_E${y}_GLOBE_R2023A_54009_100_V1_0.tif" "$m"
done
ls data/rasters | grep "^${CITY}_" | grep -v aux.xml
