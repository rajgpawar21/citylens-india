"""Compare population rasters with the CIESIN census 2011 1 km grid (data/rasters/pune_census2011_pop.tif).
Each raster is summed into the census grid's own cells. Level = total vs census total (growth since 2011 is expected for later epochs);
pattern = correlation after rescaling to the census total. Run: python3 -I scripts/compare_to_census_grid.py [rasters...]"""
import sys
from pathlib import Path

import numpy as np
import rasterio

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from traveltime.density import read_raster_points  # noqa: E402

import os
CITY = os.environ.get("CITY", "pune")
CENSUS = f"data/rasters/{CITY}_census2011_pop.tif"
DEFAULT = ["pop_ghs2010", "pop_ghs2015", "pop", "pop_ghs2020", "pop_2025", "pop_ghs2025"]


def rank(a):
    return np.argsort(np.argsort(a)).astype(float)


if __name__ == "__main__":
    paths = sys.argv[1:] or [f"data/rasters/{CITY}_{n}.tif" for n in DEFAULT]
    with rasterio.open(CENSUS) as ds:
        c = ds.read(1, masked=True).astype(float).filled(np.nan); T = ds.transform; H, W = c.shape
    c = np.where(c < 0, np.nan, c)
    print(f"census 2011 grid: {W}x{H} cells, total {np.nansum(c):,.0f}, max {np.nanmax(c):,.0f}, cells >= 20,000: {(c >= 20000).sum()}")
    print(f"{'raster':24s} {'total':>10s} {'ratio':>6s} | {'Pearson':>7s} {'Spearman':>8s} {'dense cells: median abs err':>28s} {'densest cell vs census':>24s}")
    for p in paths:
        x, y, v = read_raster_points(p)
        col = np.floor((x - T.c) / T.a).astype(int); row = np.floor((y - T.f) / T.e).astype(int)
        ok = (col >= 0) & (col < W) & (row >= 0) & (row < H)
        g = np.zeros((H, W)); np.add.at(g, (row[ok], col[ok]), v[ok])
        m = np.isfinite(c); s = np.nansum(c) / g[m].sum(); gs = g * s
        dense = m & (c >= 10000)
        err = np.median(np.abs(gs[dense] - c[dense]) / c[dense])
        print(f"{Path(p).stem:24s} {g[m].sum():10,.0f} {g[m].sum() / np.nansum(c):6.2f} | {np.corrcoef(g[m], c[m])[0, 1]:7.2f} "
              f"{np.corrcoef(rank(g[m]), rank(c[m]))[0, 1]:8.2f} {err * 100:27.0f}% {g[m].max():12,.0f} vs {np.nanmax(c):,.0f}")
