"""Does a basic transformation make two height datasets agree? Split-sample test on ~1 km cells.
Fit on a random half of cells, judge on the other half. Run: python3 -I scripts/harmonise_evidence.py"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from traveltime import harmonise as h  # noqa: E402
from traveltime.density import read_raster_points  # noqa: E402


def bin_mean(path, step=0.01, x0=73.65, y0=18.32, nx=42, ny=40):
    x, y, v = read_raster_points(path); m = v > 0
    ix, iy = ((x[m] - x0) / step).astype(int), ((y[m] - y0) / step).astype(int)
    ok = (ix >= 0) & (ix < nx) & (iy >= 0) & (iy < ny)
    s = np.zeros((ny, nx)); n = np.zeros((ny, nx)); np.add.at(s, (iy[ok], ix[ok]), v[m][ok]); np.add.at(n, (iy[ok], ix[ok]), 1)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(n >= 20, s / n, np.nan).ravel()        # need 20+ built pixels so a cell mean means something


if __name__ == "__main__":
    ref, src = bin_mean("data/rasters/pune_height.tif"), bin_mean("data/rasters/pune_height_ob2023.tif")   # GHS-BUILT-H 2018, Open Buildings 2023
    ok = np.isfinite(ref) & np.isfinite(src)
    rng = np.random.default_rng(1); fit = ok & (rng.random(ok.size) < 0.5); test = ok & ~fit
    print(f"cells with both: {ok.sum()} (fit {fit.sum()}, test {test.sum()})")

    def report(name, pred):
        e = pred[test] - ref[test]
        print(f"{name:34s} bias {e.mean():+6.2f} m  median abs err {np.median(np.abs(e)):5.2f} m  "
              f"median ratio {np.median(pred[test] / ref[test]):.2f}  p95 {np.nanquantile(pred[test], .95):5.1f} m")
    report("raw Open Buildings 2023", src)
    sc = np.nanmedian(ref[fit]) / np.nanmedian(src[fit]); report(f"one scale factor x{sc:.2f}", src * sc)
    cal, a, b = h.loglinear_calibrate(np.where(fit, src, np.nan), np.where(fit, ref, np.nan))
    report(f"log-linear (a={a:.2f}, b={b:.2f})", np.exp(a + b * np.log(src)))
    qm = h.quantile_map(np.where(fit, src, np.nan), np.where(fit, ref, np.nan)); xs = np.quantile(src[fit], np.linspace(0, 1, 101))
    report("quantile map", np.interp(src, np.maximum.accumulate(xs + np.arange(101) * 1e-12), np.quantile(ref[fit], np.linspace(0, 1, 101))))
    print(f"rank correlation raw vs reference: {np.corrcoef(np.argsort(np.argsort(src[ok])), np.argsort(np.argsort(ref[ok])))[0, 1]:.2f}"
          " (no monotone transformation can change this)")
