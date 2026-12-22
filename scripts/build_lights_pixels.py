"""VIIRS night-light pixels -> web/data/<city>/lights_px.json.
Input: data/raw/lights/<city>_viirs.tif, bands in the order of scripts/gee_viirs_lights.js (FY2014-15, FY2018-19, FY2022-23, FY2023-24), EPSG:4326, ~500 m.
Output (compact, only pixels that are lit in some period): {epochs, px_km, x, y (km east/north of the city origin, as every other layer), v: [[..] per epoch] radiance in 0.1 nW/cm2/sr}.
Run: python scripts/build_lights_pixels.py [city ...]. Missing input files are skipped with a message (nothing is invented)."""
import json, math, sys
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[1]; EPOCHS = ["FY2014-15", "FY2018-19", "FY2022-23", "FY2023-24"]
KL, KE = 110.574, 111.320  # km per degree, same constants as build_geodata
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]; MIN_LIT = 0.3  # nW/cm2/sr: below this a pixel is treated as dark

def build(city, tif=None, out=None):
    import rasterio
    tif = Path(tif or ROOT / f"data/raw/lights/{city}_viirs.tif"); out = Path(out or ROOT / f"web/data/{city}/lights_px.json")
    if not tif.exists(): print(f"{city}: {tif} not found, skipped"); return None
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; kx = KE * math.cos(math.radians(lat0))
    with rasterio.open(tif) as r:
        a = r.read().astype("float64"); T = r.transform; nd = r.nodata
    if nd is not None: a[a == nd] = np.nan
    a = np.where(np.isfinite(a), a, 0.0); a[a < 0] = 0.0; nb, h, w = a.shape; nb = min(nb, len(EPOCHS))
    rr, cc = np.nonzero((a[:nb] >= MIN_LIT).any(axis=0))
    lon = T.c + (cc + 0.5) * T.a; lat = T.f + (rr + 0.5) * T.e
    x = np.round((lon - lon0) * kx, 2); y = np.round((lat - lat0) * KL, 2)
    px = round(abs(T.a) * kx, 3)
    d = {"city": city, "epochs": EPOCHS[:nb], "px_km": px, "unit": "0.1 nW/cm2/sr", "n": int(len(x)),
         "x": x.tolist(), "y": y.tolist(), "v": [np.round(a[b][rr, cc] * 10).astype(int).tolist() for b in range(nb)],
         "source": "NOAA EOG VIIRS DNB monthly composites VCMSLCFG via Google Earth Engine; median of monthly composites per period.",
         "notes": "Radiance is a signal of lit activity (streets, buildings, industry), not income. Pixels under 0.3 nW/cm2/sr are dropped. Bright flares, ports and airports also show."}
    out.parent.mkdir(parents=True, exist_ok=True); json.dump(d, open(out, "w"), separators=(",", ":")); print(f"{city}: {d['n']} lit pixels -> {out}"); return d

if __name__ == "__main__":
    for c in (sys.argv[1:] or CITIES): build(c)
