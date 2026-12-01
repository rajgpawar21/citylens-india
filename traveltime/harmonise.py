"""Small, dependency-light transformations for making different raster datasets comparable.

Every function takes plain numpy arrays (one value per grid cell, NaN = no data) and returns a new array.
Nothing here is applied to the published layers by default: apply it deliberately, and keep the raw clips.
See docs/data_harmonisation.md for when each one is appropriate.
"""
from __future__ import annotations

import numpy as np


def ratio_to_total(x, target_total):
    """Scale so the sum equals a control total (e.g. a census-based city total). Fixes level, not pattern."""
    x = np.asarray(x, float); s = np.nansum(x)
    return x * (target_total / s) if s > 0 else x.copy()


def zone_rescale(x, zone, targets):
    """Proportional adjustment inside zones: each zone's cells are scaled so the zone sums to targets[zone].
    The single-margin case of iterative proportional fitting; keeps the within-zone pattern of the raster."""
    x = np.asarray(x, float); out = x.copy(); zone = np.asarray(zone)
    for z, t in targets.items():
        m = (zone == z) & np.isfinite(x); s = x[m].sum()
        if s > 0:
            out[m] = x[m] * (t / s)
    return out


def quantile_map(src, ref, n=101, positive_only=True):
    """Map `src` onto the distribution of `ref` (CDF / quantile matching): cell ranks stay the same, the
    values take the reference dataset's baseline and spread. Good for a height or density layer whose
    ranking is trusted but whose level is not. Fit on the cells where both exist, apply everywhere."""
    src = np.asarray(src, float); ref = np.asarray(ref, float)
    ok = np.isfinite(src) & np.isfinite(ref)
    if positive_only:
        ok &= (src > 0) & (ref > 0)
    if ok.sum() < n:
        raise ValueError("too few overlapping cells to fit a quantile map")
    q = np.linspace(0, 1, n)
    xs, ys = np.quantile(src[ok], q), np.quantile(ref[ok], q)
    xs = np.maximum.accumulate(xs + np.arange(n) * 1e-12)       # strictly increasing for interpolation
    out = np.interp(src, xs, ys)                                  # clamps outside the fitted range
    return np.where(np.isfinite(src), out, np.nan)


def loglinear_calibrate(src, ref):
    """Fit log(ref) = a + b log(src) on overlapping positive cells; returns (calibrated array, a, b).
    Handles a level shift (a) and a stretch (b) at once; unlike quantile_map it can change rank only through noise."""
    src = np.asarray(src, float); ref = np.asarray(ref, float)
    ok = np.isfinite(src) & np.isfinite(ref) & (src > 0) & (ref > 0)
    b, a = np.polyfit(np.log(src[ok]), np.log(ref[ok]), 1)
    with np.errstate(invalid="ignore", divide="ignore"):
        out = np.where(src > 0, np.exp(a + b * np.log(src)), np.where(np.isfinite(src), 0.0, np.nan))
    return out, float(a), float(b)


def rank01(x):
    """Percentile rank in [0, 1] (NaN stays NaN): a baseline-free way to combine layers (this is what the
    explorer's 'relative' scoring does)."""
    x = np.asarray(x, float); out = np.full(x.shape, np.nan); ok = np.isfinite(x)
    if ok.sum() > 1:
        out[ok] = np.argsort(np.argsort(x[ok])) / (ok.sum() - 1)
    return out


def ensemble_median(layers):
    """Cell-wise median of several already-harmonised layers, plus the spread (max - min) as a rough
    disagreement/uncertainty measure to show or to down-weight."""
    a = np.vstack([np.asarray(l, float) for l in layers])
    return np.nanmedian(a, axis=0), np.nanmax(a, axis=0) - np.nanmin(a, axis=0)
