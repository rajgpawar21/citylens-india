"""Population, building coverage (horizontal), building height (vertical) and the standard-of-living index.

Inputs, all optional so the build never breaks:
  population  GeoTIFF of people per pixel (WorldPop India 100 m constrained, 2020), clipped to the city
  built_s     GeoTIFF of built-up surface m2 per pixel (GHS-BUILT-S 100 m)           -> horizontal density
  height      GeoTIFF of average net building height in metres (GHS-BUILT-H ANBH 100 m, 2018) -> vertical density
Without built_s there is no horizontal density: OSM footprints miss most of Pune's dense old city, so they are not used.
Without height there is no vertical density: OSM building:levels is tagged on ~1 % of Pune's buildings, so it is
not used as a fallback (a made-up default would be worse than a gap).

Standard of living (residential): weighted GEOMETRIC mean of the components that exist for a cell,
  amenity    lifestyle access (restaurants, malls, parks...), from the proximity lens
  activity   original activity x connectivity score
  crowding   people per km2: 1 at <= crowd_ok, 0 at >= crowd_bad
  intensity  built floor area per land area (FSI = coverage x storeys): 1 at <= fsi_ok, 0 at >= fsi_bad
             (coverage-only version when height is unavailable)
  space      gross built floor area per resident: 0 at space_lo m2, 1 at space_hi m2
The anchors and weights are ASSUMPTIONS (config `density`), not measured welfare: calibrate before relying on them.
Cells with fewer than min_pop_km2 residents per km2 are not residential and get no score.
"""
from __future__ import annotations

import csv
from pathlib import Path

import numpy as np

from .proximity import bin_weights

STOREY_M = 3.0
DEFAULTS = {
    "weights": {"amenity": 0.30, "activity": 0.15, "crowding": 0.20, "intensity": 0.15, "space": 0.20},
    # ABSOLUTE norms (assumed, India-urban rules of thumb): people per km2, floor area / land area, m2 of floor per resident
    "crowd_ok": 5000.0, "crowd_bad": 30000.0,
    "fsi_ok": 0.5, "fsi_bad": 3.0,
    "cover_ok": 0.25, "cover_bad": 0.60,            # fallback when no height
    "space_lo": 10.0, "space_hi": 60.0,
    "min_pop_km2": 1000.0,
}


def ramp_down(v, ok, bad):
    """1 at v <= ok, 0 at v >= bad, linear between (NaN stays NaN)."""
    return np.clip((bad - v) / (bad - ok), 0.0, 1.0)


def read_raster_points(path):
    """Pixel centres as lon/lat plus values, nodata and non-finite removed."""
    import rasterio
    from pyproj import Transformer
    with rasterio.open(path) as ds:
        a = ds.read(1, masked=True)
        rows, cols = np.indices(a.shape)
        xs, ys = rasterio.transform.xy(ds.transform, rows.ravel(), cols.ravel())
        xs, ys = np.asarray(xs), np.asarray(ys)
        if ds.crs is not None and ds.crs.to_epsg() != 4326:
            xs, ys = Transformer.from_crs(ds.crs, "EPSG:4326", always_xy=True).transform(xs, ys)
        v = np.ma.filled(a.astype(float), np.nan).ravel()
    ok = np.isfinite(v) & np.isfinite(xs) & np.isfinite(ys) & (v > -1e30)
    return xs[ok], ys[ok], v[ok]


def bin_raster(path, proj, grid_xy, cell, how="sum"):
    """Aggregate a raster to the grid: 'sum' (counts), or 'mean_pos' (mean of positive pixels)."""
    lon, lat, v = read_raster_points(path)
    x, y = proj.fwd(lon, lat)
    pts = np.column_stack([x, y])
    tot = bin_weights(pts, v, grid_xy, cell)
    if how == "sum":
        return tot
    npos = bin_weights(pts, (v > 0).astype(float), grid_xy, cell)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(npos > 0, tot / np.maximum(npos, 1), np.nan)


def census_grid_density(path, proj, grid_xy, cell, sub=5):
    """People per km2 from a census-count grid (CIESIN 1 km): average the density of the census cells under a
    sub x sub set of points inside each model cell, so the two grids need not line up. Cells outside the grid are NaN."""
    import rasterio
    with rasterio.open(path) as ds:
        a = ds.read(1, masked=True).astype(float); a = np.ma.filled(a, np.nan); a = np.where(a < 0, np.nan, a); T = ds.transform
    off = (np.arange(sub) + 0.5) / sub - 0.5
    out = np.full(len(grid_xy), np.nan)
    for i, (x, y) in enumerate(grid_xy):
        px = x + off[:, None] * cell[0] * np.ones((1, sub)); py = y + off[None, :] * cell[1] * np.ones((sub, 1))
        lon, lat = proj.inv(px.ravel(), py.ravel())
        lon, lat = np.asarray(lon), np.asarray(lat)
        col = np.floor((lon - T.c) / T.a).astype(int); row = np.floor((lat - T.f) / T.e).astype(int)
        ok = (col >= 0) & (col < a.shape[1]) & (row >= 0) & (row < a.shape[0])
        if not ok.any():
            continue
        v = a[row[ok], col[ok]]
        area = abs(T.a) * 111.32 * np.cos(np.radians(lat[ok])) * abs(T.e) * 110.57       # km2 of each census pixel
        d = v / area
        if np.isfinite(d).any():
            out[i] = np.nanmean(d)
    return out


def measures(scan, proj, grid_xy, cell, rasters: dict | None = None):
    """Physical per-cell measures plus a provenance record. Missing inputs give NaN, never an invented number."""
    rasters = rasters or {}
    area_km2 = cell[0] * cell[1]
    prov = {}
    pop = bin_raster(rasters["population"], proj, grid_xy, cell, "sum") if rasters.get("population") else None
    prov["population"] = f"raster {Path(rasters['population']).name}" if pop is not None else "missing"
    if rasters.get("built_s"):
        built = bin_raster(rasters["built_s"], proj, grid_xy, cell, "sum"); prov["coverage"] = f"raster {Path(rasters['built_s']).name}"
    else:
        # OSM footprints are NOT used as a stand-in: in Pune they miss most of the dense old city (the Peths look
        # empty), so a coverage map from them would be wrong exactly where it matters.
        built = np.full(len(grid_xy), np.nan)
        prov["coverage"] = "missing (needs the GHS-BUILT-S raster; OSM footprints are too incomplete)"
    cover = np.clip(built / (area_km2 * 1e6), 0.0, 1.0)
    if rasters.get("height"):
        hgt = bin_raster(rasters["height"], proj, grid_xy, cell, "mean_pos"); prov["height"] = f"raster {Path(rasters['height']).name}"
        floors = hgt / STOREY_M
    else:
        hgt = floors = np.full(len(grid_xy), np.nan); prov["height"] = "missing"
    fsi = cover * floors
    popd = pop / area_km2 if pop is not None else np.full(len(grid_xy), np.nan)
    with np.errstate(invalid="ignore", divide="ignore"):
        space = np.where(pop > 0, fsi * area_km2 * 1e6 / pop, np.nan) if pop is not None else np.full(len(grid_xy), np.nan)
    return {"pop_km2": popd, "cover": cover, "height_m": hgt, "floors": floors, "fsi": fsi, "space_pp": space,
            "provenance": prov}


def components(m, cfg=None):
    c = {**DEFAULTS, **(cfg or {})}
    crowd = ramp_down(m["pop_km2"], c["crowd_ok"], c["crowd_bad"])
    inten = np.where(np.isfinite(m["fsi"]), ramp_down(m["fsi"], c["fsi_ok"], c["fsi_bad"]),
                     ramp_down(m["cover"], c["cover_ok"], c["cover_bad"]))   # NaN when there is no raster coverage
    space = np.clip((m["space_pp"] - c["space_lo"]) / (c["space_hi"] - c["space_lo"]), 0.0, 1.0)
    resid = np.isfinite(m["pop_km2"]) & (m["pop_km2"] >= c["min_pop_km2"]) if np.isfinite(m["pop_km2"]).any() \
        else np.ones(len(crowd), bool)
    return {"crowding": crowd, "intensity": inten, "space": space, "residential": resid}


def standard_of_living(parts: dict, weights: dict, floor=0.02):
    """Weighted geometric mean over the components present (finite) in each cell; NaN where none are."""
    names = [k for k in weights if k in parts and weights[k] > 0]
    n = len(next(iter(parts.values())))
    num, den = np.zeros(n), np.zeros(n)
    for k in names:
        v = np.asarray(parts[k], float); ok = np.isfinite(v)
        num[ok] += weights[k] * np.log(np.maximum(v[ok], floor)); den[ok] += weights[k]
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(den > 0, np.exp(num / den), np.nan)


def build(key, cfg, proj, grid_xy, cell, valid, scan, amenity, activity, out_dir: Path, out_csv: Path, root: Path):
    dc = cfg.get("density")
    if not dc:
        return None
    rasters = {}
    for k, v in (dc.get("rasters") or {}).items():      # a path or a list of paths in priority order: first one that exists wins
        for cand in ([v] if isinstance(v, str) else (v or [])):
            if (root / cand).exists():
                rasters[k] = root / cand; break
    m = measures(scan, proj, grid_xy, cell, rasters)
    dc = dict(dc)
    c0 = {**DEFAULTS, **dc}
    absolute = {k: c0[k] for k in DEFAULTS if k not in ("weights", "min_pop_km2")}
    relative = dict(absolute)             # relative: 1 at the city's own 10th percentile, 0 at its 90th (residential cells)
    res = np.isfinite(m["pop_km2"]) & (m["pop_km2"] >= c0["min_pop_km2"])
    q = lambda a, p: float(np.nanquantile(np.where(res, a, np.nan), p))
    if res.any():
        relative.update(crowd_ok=q(m["pop_km2"], 0.10), crowd_bad=q(m["pop_km2"], 0.90))
        if np.isfinite(m["fsi"][res]).any():
            relative.update(fsi_ok=q(m["fsi"], 0.10), fsi_bad=q(m["fsi"], 0.90))
        if np.isfinite(m["space_pp"][res]).any():
            relative.update(space_lo=q(m["space_pp"], 0.10), space_hi=q(m["space_pp"], 0.90))
    w = {**DEFAULTS["weights"], **(dc.get("weights") or {})}
    default_mode = "relative" if dc.get("anchors", "relative") in ("relative", "quantile") else "absolute"
    sols, comps = {}, {}
    for mode, anc in (("relative", relative), ("absolute", absolute)):
        comp = components(m, {**dc, **anc}); comps[mode] = comp
        parts = {"amenity": amenity, "activity": activity, "crowding": comp["crowding"], "intensity": comp["intensity"],
                 "space": comp["space"]}
        sols[mode] = np.where(comp["residential"] & valid, standard_of_living(parts, w), np.nan)
    comp, sol = comps[default_mode], sols[default_mode]

    # built-up surface at several epochs from ONE source (GHS-BUILT-S, satellite-derived): a consistent growth series
    series = {}
    for yr, rel in sorted((dc.get("built_series") or {}).items()):
        if (root / rel).exists():
            series[int(yr)] = np.clip(bin_raster(root / rel, proj, grid_xy, cell, "sum") / (cell[0] * cell[1] * 1e6), 0.0, 1.0)

    def r(a, d=3):
        return [None if not np.isfinite(v) else round(float(v), d) for v in np.asarray(a, float)]
    export = {"weights": w, "anchors": {"relative": relative, "absolute": absolute}, "default_mode": default_mode, "min_pop_km2": c0["min_pop_km2"],
              "provenance": m["provenance"], "storey_m": STOREY_M,
              "pop_km2": r(m["pop_km2"], 0), "cover": r(m["cover"]), "height_m": r(m["height_m"], 1),
              "floors": r(m["floors"], 1), "fsi": r(m["fsi"], 2), "space_pp": r(m["space_pp"], 1),
              "crowding": r(comp["crowding"]), "intensity": r(comp["intensity"]), "space": r(comp["space"]),
              "residential": [bool(v) for v in comp["residential"]], "sol": r(sol),
              "sol_relative": r(sols["relative"]), "sol_absolute": r(sols["absolute"])}
    # population at two dates, UNADJUSTED and from different sources (census-based 2011, modelled 2020): shown as a change view
    pser = []
    for e in dc.get("pop_series") or []:
        f = root / e["raster"]
        if not f.exists():
            continue
        dens = census_grid_density(f, proj, grid_xy, cell) if e.get("kind") == "census_grid" else bin_raster(f, proj, grid_xy, cell, "sum") / (cell[0] * cell[1])
        pser.append((e, dens))
    if len(pser) >= 2:
        allv = np.concatenate([np.where(valid, d, np.nan) for _, d in pser]); full = float(np.nanquantile(allv, 0.99))
        export["pop_series"] = {"years": [int(e["year"]) for e, _ in pser], "labels": [e.get("label", str(e["year"])) for e, _ in pser],
                                "pop_km2": [r(d, 0) for _, d in pser], "full": round(full),
                                "mixed": len({e.get("kind", "counts") for e, _ in pser}) > 1}
        print(f"[{key}] population series {export['pop_series']['labels']}: totals " + ", ".join(f"{np.nansum(np.where(valid, d, 0)) * cell[0] * cell[1]:,.0f}" for _, d in pser))
    if len(series) >= 2:
        export["built_series"] = {"years": list(series), "cover": [r(v) for v in series.values()]}
        print(f"[{key}] built-up series {list(series)}: mean coverage " + ", ".join(f"{np.nanmean(v[valid]):.3f}" for v in series.values()))
    (out_dir / "density.json").write_text(__import__("json").dumps(export, separators=(",", ":")))
    if m["provenance"]["population"] == "missing":   # without population the index would only echo amenity: no table
        print(f"[{key}] density: no population raster, so no standard-of-living table; provenance {m['provenance']}")
        return export
    out_csv.mkdir(parents=True, exist_ok=True)
    rows = []
    for i in np.argsort(-np.nan_to_num(sol, nan=-1)):
        lon, lat = proj.inv(*grid_xy[i])
        rows.append({"lat": round(float(lat), 5), "lon": round(float(lon), 5), "standard_of_living": r(sol)[i], "sol_relative": r(sols["relative"])[i], "sol_absolute": r(sols["absolute"])[i],
                     "pop_per_km2": r(m["pop_km2"], 0)[i], "building_coverage": r(m["cover"])[i],
                     "storeys": r(m["floors"], 1)[i], "fsi": r(m["fsi"], 2)[i], "floor_m2_per_resident": r(m["space_pp"], 1)[i],
                     "amenity": r(amenity)[i], "activity": r(activity)[i]})
    with open(out_csv / f"{key}_density.csv", "w", newline="") as fh:
        wr = csv.DictWriter(fh, fieldnames=list(rows[0].keys())); wr.writeheader(); wr.writerows(rows)
    have = {k: v for k, v in m["provenance"].items()}
    print(f"[{key}] density: {have}; SoL defined in {int(np.isfinite(sol).sum())} of {len(sol)} cells")
    return export
