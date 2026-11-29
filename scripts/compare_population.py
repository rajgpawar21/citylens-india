"""Compare clipped population rasters over the same window: totals, densest pixel, and correlation at 1 km.
Usage: python3 scripts/compare_population.py data/rasters/pune_pop.tif data/rasters/pune_pop_ghs2025.tif ...
A newer raster is only worth using if its total is not LOWER than the older one for a growing city and its
pattern still resembles the others (correlation close to 1). Needs rasterio and pyproj.
"""
import sys

import numpy as np
import rasterio
from pyproj import Transformer


def km_grid(path, step_km=1.0):
    with rasterio.open(path) as ds:
        a = ds.read(1, masked=True); rows, cols = np.indices(a.shape)
        xs, ys = rasterio.transform.xy(ds.transform, rows.ravel(), cols.ravel())
        xs, ys = np.asarray(xs), np.asarray(ys)
        if ds.crs is not None and ds.crs.to_epsg() != 4326:
            xs, ys = Transformer.from_crs(ds.crs, "EPSG:4326", always_xy=True).transform(xs, ys)
        v = np.ma.filled(a.astype(float), np.nan).ravel()
    ok = np.isfinite(v) & (v > 0) & np.isfinite(xs)
    return xs[ok], ys[ok], v[ok]


if __name__ == "__main__":
    paths = sys.argv[1:]
    x0, y0 = 73.65, 18.32      # same window as the scan margin; bins are 0.01 degree (~1 km)
    grids = {}
    for p in paths:
        x, y, v = km_grid(p); inb = (x >= 73.65) & (x <= 74.07) & (y >= 18.32) & (y <= 18.72)
        x, y, v = x[inb], y[inb], v[inb]
        ix, iy = ((x - x0) / 0.01).astype(int), ((y - y0) / 0.01).astype(int)
        g = np.zeros((42, 40)); np.add.at(g, (np.clip(iy, 0, 39), np.clip(ix, 0, 41)), v)
        grids[p] = g
        print(f"{p}: total {v.sum():,.0f} people, densest 1 km bin {g.max():,.0f}")
    ps = list(grids)
    for i in range(len(ps)):
        for j in range(i + 1, len(ps)):
            a, b = grids[ps[i]].ravel(), grids[ps[j]].ravel()
            print(f"corr {ps[i]} vs {ps[j]}: {np.corrcoef(a, b)[0, 1]:.3f}; total ratio {b.sum() / a.sum():.2f}")
