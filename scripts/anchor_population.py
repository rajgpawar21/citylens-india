"""Census-anchored population: keep WorldPop's 2020 city total and its pattern INSIDE each census cell, but take the spread
BETWEEN 1 km census cells from the 2011 census grid (CIESIN). Fixes WorldPop's over-count of old dense cores and under-count
of fast-growing outskirts at 1 km scale (see docs/notes/WORKING_NOTES.md, Bengaluru). Assumes growth since 2011 is uniform across the city: the
census gives WHERE people were; growth since then is taken per census cell from the GHS-POP 2010 to 2020 ratio (one method,
clipped to 0.8-3.5, city factor where GHS has nothing), then all targets are rescaled so the total stays WorldPop's 2020 total. Writes data/rasters/<city>_pop_anchored.tif.
Usage: python3 -I scripts/anchor_population.py [city]   (default pune)"""
import sys
from pathlib import Path

import numpy as np
import rasterio

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from rasterio.warp import Resampling, reproject
from traveltime.harmonise import zone_rescale

city = sys.argv[1] if len(sys.argv) > 1 else "pune"
R = Path("data/rasters")
with rasterio.open(R / f"{city}_census2011_pop.tif") as c:
    census = c.read(1, masked=True).astype(float); census = np.ma.filled(census, np.nan); census = np.where(census < 0, np.nan, census); Tc = c.transform
with rasterio.open(R / f"{city}_pop.tif") as w:
    prof = w.profile; nodata = w.nodata; wp = w.read(1, masked=True).astype(float); mask = np.ma.getmaskarray(wp); a = np.ma.filled(wp, 0.0); T = w.transform
rows, cols = np.indices(a.shape)
lon = T.c + (cols + 0.5) * T.a; lat = T.f + (rows + 0.5) * T.e
cc = np.floor((lon - Tc.c) / Tc.a).astype(int); cr = np.floor((lat - Tc.f) / Tc.e).astype(int)
inside = (cc >= 0) & (cc < census.shape[1]) & (cr >= 0) & (cr < census.shape[0])
zone = np.where(inside, cr * census.shape[1] + cc, -1)
cvals = np.where(inside, census[np.clip(cr, 0, census.shape[0] - 1), np.clip(cc, 0, census.shape[1] - 1)], np.nan)
zs = np.unique(zone[inside & ~mask & (a > 0)])
csum = {z: float(census.flat[z]) for z in zs if np.isfinite(census.flat[z])}
g = float(a[inside & ~mask & np.isin(zone, list(csum))].sum()) / sum(csum.values())      # WorldPop 2020 total / census 2011 total
def on_census_grid(name):      # GHS-POP (Mollweide) summed onto the census cells
    with rasterio.open(R / name) as d:
        src = d.read(1, masked=True).astype("float32").filled(0); dst = np.zeros(census.shape, "float32")
        reproject(src, dst, src_transform=d.transform, src_crs=d.crs, dst_transform=Tc, dst_crs="EPSG:4326", resampling=Resampling.sum)
    return dst.astype(float)
g10, g20 = on_census_grid(f"{city}_pop_ghs2010.tif"), on_census_grid(f"{city}_pop_ghs2020.tif")
ratio = np.where(g10 > 50, np.clip(g20 / np.maximum(g10, 1), 0.8, 3.5), g)                  # local growth, city factor where GHS has too little
raw = {z: v * float(ratio.flat[z]) for z, v in csum.items() if v > 0}
k = sum(a[(zone == z) & ~mask].sum() for z in raw) / sum(raw.values())                      # keep WorldPop's total
targets = {z: v * k for z, v in raw.items()}                                                 # zero-census cells keep WorldPop as is
print(f"  local growth ratio: median {np.median([ratio.flat[z] for z in raw]):.2f}, 10th-90th pct "
      f"{np.quantile([ratio.flat[z] for z in raw], .1):.2f}-{np.quantile([ratio.flat[z] for z in raw], .9):.2f}; densest cell {max(targets.values()):,.0f} people (census {max(csum.values()):,.0f})")
flat = np.where(mask | ~inside, np.nan, a)
out = zone_rescale(flat.ravel(), zone.ravel(), targets).reshape(a.shape)
out = np.where(np.isnan(out), 0.0, out)
lost = sum(t for z, t in targets.items() if a[(zone == z) & ~mask].sum() <= 0)               # census cells with no WorldPop pixel to carry them
print(f"{city}: growth factor g = {g:.3f} (WorldPop 2020 / census 2011 over the window), "
      f"total before {a[~mask].sum():,.0f}, after {out[~mask].sum():,.0f}, census cells with nothing to carry them {lost:,.0f} people")
print(f"  max pixel {a.max():.0f} -> {out.max():.0f}; share of people east of the middle third of lon: "
      f"{a[:, lon[0] >= lon[0].min() + 2 * (lon[0].max() - lon[0].min()) / 3].sum() / a.sum():.3f} -> {out[:, lon[0] >= lon[0].min() + 2 * (lon[0].max() - lon[0].min()) / 3].sum() / out.sum():.3f}")
prof.update(dtype="float32", compress="deflate"); 
with rasterio.open(R / f"{city}_pop_anchored.tif", "w", **prof) as d:
    d.write(np.where(mask, nodata if nodata is not None else -99999, out).astype("float32"), 1)
