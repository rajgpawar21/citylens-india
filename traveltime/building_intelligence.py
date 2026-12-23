"""Building-intelligence aggregation primitives for CityLens."""
from pathlib import Path
import json
import numpy as np

RESOLUTION_CANDIDATES_M = (100, 250, 500, 1000)
STOREY_M = 3.0


def aggregate_arrays(x_m, y_m, built_m2, height_m, bounds, resolution_m, pixel_area_m2=None):
    x, y, b, h = [np.asarray(v, dtype=float) for v in (x_m, y_m, built_m2, height_m)]
    if not (x.shape == y.shape == b.shape == h.shape):
        raise ValueError("x, y, built-up and height arrays must have identical shapes")
    xmin, ymin, xmax, ymax = map(float, bounds)
    r = int(resolution_m)
    if r <= 0 or xmax <= xmin or ymax <= ymin:
        raise ValueError("resolution and bounds must be positive")
    nx, ny = max(1, int(np.ceil((xmax-xmin)/r))), max(1, int(np.ceil((ymax-ymin)/r)))
    ix, iy = np.floor((x-xmin)/r).astype(int), np.floor((y-ymin)/r).astype(int)
    inside = (ix>=0)&(ix<nx)&(iy>=0)&(iy<ny)
    good = inside & np.isfinite(b) & (b>=0)
    flat = iy[good]*nx+ix[good]; n=nx*ny
    bsum=np.bincount(flat,weights=b[good],minlength=n).astype(float)
    count=np.bincount(flat,minlength=n)
    gh=good & np.isfinite(h) & (h>0) & (b>0); fh=iy[gh]*nx+ix[gh]
    hw=np.bincount(fh,weights=b[gh],minlength=n); hs=np.bincount(fh,weights=b[gh]*h[gh],minlength=n)
    hm=np.divide(hs,hw,out=np.full(n,np.nan),where=hw>0)
    if pixel_area_m2:   # source pixels do not line up with the output grid, so some cells hold 4 pixels and some 6: divide by the pixels actually inside, not by the nominal cell area
        coverage=np.divide(bsum,count*float(pixel_area_m2),out=np.zeros(n),where=count>0); coverage=np.clip(coverage,0,1); bsum=coverage*r*r
    else: coverage=np.clip(bsum/(r*r),0,1)
    floors=hm/STOREY_M; fsi=coverage*floors
    volume=bsum*hm; volume[~np.isfinite(hm)]=np.nan
    return {"nx":nx,"ny":ny,"resolution_m":r,"built_area_m2":bsum.reshape(ny,nx),
      "coverage":coverage.reshape(ny,nx),"height_m":hm.reshape(ny,nx),
      "floors_est":floors.reshape(ny,nx),"fsi_est":fsi.reshape(ny,nx),
      "volume_m3":volume.reshape(ny,nx),"source_pixel_count":count.reshape(ny,nx),
      "valid_cell_share":float(np.mean(count>0)),"bounds_m":[xmin,ymin,xmax,ymax]}


def choose_supported_resolution(coverage_by_resolution, minimum_valid_share=0.15):
    for resolution in RESOLUTION_CANDIDATES_M:
        share=float(coverage_by_resolution.get(resolution,0))
        if np.isfinite(share) and share>=minimum_valid_share:
            return resolution
    return RESOLUTION_CANDIDATES_M[-1]



def aggregate_adaptive(x_m, y_m, built_m2, height_m, bounds, minimum_valid_share=0.15):
    """Choose the finest grid with enough source coverage; use 1 km if none qualifies."""
    attempts = {}
    for resolution in RESOLUTION_CANDIDATES_M:
        candidate = aggregate_arrays(x_m, y_m, built_m2, height_m, bounds, resolution)
        attempts[resolution] = candidate["valid_cell_share"]
        if candidate["valid_cell_share"] >= minimum_valid_share:
            candidate["resolution_attempts"] = attempts
            return candidate
    fallback = aggregate_arrays(x_m, y_m, built_m2, height_m, bounds, RESOLUTION_CANDIDATES_M[-1])
    fallback["resolution_attempts"] = attempts
    return fallback


def summary(city, grid, provenance, epoch=None):
    def stats(key):
        a=np.asarray(grid[key],float); v=a[np.isfinite(a)]
        return {"valid_cells":int(v.size),"min":float(v.min()) if v.size else None,
          "median":float(np.median(v)) if v.size else None,"p90":float(np.quantile(v,.9)) if v.size else None,
          "max":float(v.max()) if v.size else None}
    h=np.asarray(grid["height_m"],float); bands={"0-3":(0,3),"3-6":(3,6),"6-12":(6,12),"12-24":(12,24),"24+":(24,np.inf)}
    def json_grid(key):
        a=np.asarray(grid[key],float).astype(object)
        a[~np.isfinite(np.asarray(grid[key],float))]=None
        return a.tolist()
    result={"schema_version":1,"city":city,"epoch":epoch,"resolution_m":int(grid["resolution_m"]),
      "valid_cell_share":float(grid["valid_cell_share"]),"provenance":provenance,
      "metrics":{k:stats(k) for k in ("coverage","height_m","floors_est","fsi_est","volume_m3")},
      "height_distribution_m":{k:int(np.sum((h>=lo)&(h<hi))) for k,(lo,hi) in bands.items()},
      "grid":{k:json_grid(k) for k in ("coverage","height_m","floors_est","fsi_est","volume_m3")}}
    result["grid"].update({"nx":grid["nx"],"ny":grid["ny"],"bounds_m":grid.get("bounds_m")})
    result["resolution_attempts"] = {str(k): float(v) for k, v in grid.get("resolution_attempts", {}).items()}
    return result


def write_export(path, city, grid, provenance, epoch=None):
    result=summary(city,grid,provenance,epoch); Path(path).parent.mkdir(parents=True,exist_ok=True)
    Path(path).write_text(json.dumps(result,separators=(",",":"),allow_nan=False)); return result


def sparse_export(grid, extra_coverage=None, digits=3):
    """Compact export of the occupied cells only: centre (m, local km*1000 frame), coverage, height, floors, FSI, volume, plus optional older-epoch coverage grids
    (same shape). Cells with no built-up surface and no height are dropped, missing values stay null (never zero)."""
    cov = np.asarray(grid["coverage"], float); ny, nx = cov.shape; r = grid["resolution_m"]; xmin, ymin = grid["bounds_m"][:2]
    keep = np.isfinite(cov) & (cov > 0.002)
    iy, ix = np.nonzero(keep)
    def col(a, d=digits):
        v = np.asarray(a, float)[iy, ix]; return [None if not np.isfinite(t) else round(float(t), d) for t in v]
    out = {"schema_version": 2, "resolution_m": int(r), "n": int(len(ix)), "x_m": [round(float(xmin + (i + .5) * r), 1) for i in ix], "y_m": [round(float(ymin + (j + .5) * r), 1) for j in iy],
           "coverage": col(cov, 3), "height_m": col(grid["height_m"], 1), "floors": col(grid["floors_est"], 1), "fsi": col(grid["fsi_est"], 3), "volume_m3": col(grid["volume_m3"], 0)}
    out["coverage_epochs"] = {str(k): col(v, 3) for k, v in (extra_coverage or {}).items()}
    return out
