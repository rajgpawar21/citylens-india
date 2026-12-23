"""Build per-city adaptive-resolution building-intelligence exports.

Run after preparing data/rasters:
    python scripts/export_building_intelligence.py
Missing rasters are reported and the viewer continues to use its existing ~1 km
CityLens density export. This script never substitutes OSM tag counts for raster data.
"""
from pathlib import Path
import sys

import numpy as np
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from traveltime.geo import projection_for
from traveltime.building_intelligence import aggregate_adaptive, write_export


def first_existing(value):
    candidates = [value] if isinstance(value, str) else (value or [])
    return next((ROOT / p for p in candidates if (ROOT / p).exists()), None)


def raster_samples(built_path, height_path, bbox):
    import rasterio
    from rasterio.warp import reproject, Resampling
    from pyproj import Transformer

    with rasterio.open(built_path) as src:
        built = np.ma.filled(src.read(1, masked=True).astype(float), np.nan)
        height = np.full(built.shape, np.nan, dtype=float)
        with rasterio.open(height_path) as hs:
            reproject(
                source=hs.read(1),
                destination=height,
                src_transform=hs.transform,
                src_crs=hs.crs,
                src_nodata=hs.nodata,
                dst_transform=src.transform,
                dst_crs=src.crs,
                dst_nodata=np.nan,
                resampling=Resampling.bilinear,
            )
        rows, cols = np.indices(built.shape)
        xx, yy = rasterio.transform.xy(src.transform, rows.ravel(), cols.ravel())
        xx, yy = np.asarray(xx, float), np.asarray(yy, float)
        if src.crs and src.crs.to_epsg() != 4326:
            xx, yy = Transformer.from_crs(src.crs, "EPSG:4326", always_xy=True).transform(xx, yy)
        proj = projection_for(bbox)
        x, y = proj.fwd(xx, yy)
        good = np.isfinite(built.ravel()) & (built.ravel() >= 0)
        x, y = np.asarray(x)[good] * 1000, np.asarray(y)[good] * 1000
        b, h = built.ravel()[good], height.ravel()[good]
        corners = np.array([[bbox[0], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[1]], [bbox[2], bbox[3]]])
        bx, by = proj.fwd(corners[:, 0], corners[:, 1])
        bounds = (float(np.min(bx) * 1000), float(np.min(by) * 1000),
                  float(np.max(bx) * 1000), float(np.max(by) * 1000))
        return x, y, b, h, bounds


def main():
    cities = yaml.safe_load((ROOT / "config/cities.yaml").read_text())["cities"]
    targets = yaml.safe_load((ROOT / "config/building_intelligence.yaml").read_text())["cities"]
    for key in targets:
        cfg = cities[key]
        dc = cfg.get("density") or {}
        built = first_existing((dc.get("rasters") or {}).get("built_s"))
        height = first_existing((dc.get("rasters") or {}).get("height"))
        if not built or not height:
            print(f"[{key}] skipped: built-s or height raster not available; web view uses existing density grid")
            continue
        try:
            x, y, b, h, bounds = raster_samples(built, height, cfg["bbox"])
            grid = aggregate_adaptive(x, y, b, h, bounds,
                yaml.safe_load((ROOT / "config/building_intelligence.yaml").read_text())["resolution"]["minimum_valid_cell_share"])
            prov = {"footprint": built.relative_to(ROOT).as_posix(),
                    "height": height.relative_to(ROOT).as_posix(),
                    "height_method": "area-weighted raster height; aligned to footprint raster"}
            out = ROOT / "web" / "data" / key / "building_intelligence.json"
            write_export(out, cfg["name"], grid, prov, epoch="source raster epochs")
            print(f"[{key}] {grid['resolution_m']} m grid; valid-cell share {grid['valid_cell_share']:.1%}; wrote {out.relative_to(ROOT)}")
        except Exception as exc:
            print(f"[{key}] ERROR: {exc}")
            raise


if __name__ == "__main__":
    main()
