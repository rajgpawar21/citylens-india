"""Write docs/data_manifest.csv: every dataset file kept in the repo with size, checksum, raster facts and provenance.
Run from the repo root after adding or replacing a data file: python3 -I scripts/make_manifest.py"""
import csv
import hashlib
from pathlib import Path

import numpy as np
import rasterio

SRC = {   # file name without the city prefix (pune_, bengaluru_) -> (what it is, source, epoch, licence)
    "pop.tif": ("population, people per pixel", "WorldPop India 100 m constrained (ind_ppp_2020_constrained.tif), Global_2000_2020_Constrained", "2020", "CC BY 4.0"),
    "pop_anchored.tif": ("population, people per pixel (derived)", "WorldPop 2020 constrained rescaled inside each 1 km census cell to the CIESIN 2011 grid x local GHS-POP 2010-2020 growth; scripts/anchor_population.py", "2020 level, 2011 spread", "CC BY 4.0 (derived)"),
    "pop_2025.tif": ("population, people per pixel", "WorldPop Global2 R2025A 100 m constrained, ind_pop_2025_CN_100m_R2025A_v1.tif", "2025", "CC BY 4.0"),
    "pop_ghs2010.tif": ("population", "GHS-POP R2023A 100 m Mollweide (EPSG:54009), jrc-ghsl S3", "2010", "CC BY 4.0"),
    "pop_ghs2015.tif": ("population", "GHS-POP R2023A 100 m Mollweide", "2015", "CC BY 4.0"),
    "pop_ghs2020.tif": ("population", "GHS-POP R2023A 100 m Mollweide", "2020", "CC BY 4.0"),
    "pop_ghs2025.tif": ("population (modelled projection)", "GHS-POP R2023A 100 m Mollweide", "2025", "CC BY 4.0"),
    "built_s.tif": ("built-up surface, m2 per pixel", "GHS-BUILT-S R2023A 100 m", "2020", "CC BY 4.0"),
    "built_s2010.tif": ("built-up surface, m2 per pixel", "GHS-BUILT-S R2023A 100 m", "2010", "CC BY 4.0"),
    "built_s2015.tif": ("built-up surface, m2 per pixel", "GHS-BUILT-S R2023A 100 m", "2015", "CC BY 4.0"),
    "census2011_pop.tif": ("population, people per ~1 km cell (census-based)", "CIESIN/SEDAC India Census 2011 population grid, doi:10.7927/gya1-wp91", "2011", "CC BY 4.0"),
    "height.tif": ("average net building height, m", "GHS-BUILT-H R2023A ANBH 100 m", "2018", "CC BY 4.0"),
    "height_ob2023.tif": ("mean height of pixels with height>0, m, 100 m", "Google Open Buildings 2.5D Temporal via Earth Engine, scripts/gee_open_buildings_height.js", "2023", "CC BY 4.0 or ODbL"),
}


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


rows = []
for p in sorted(Path("data").rglob("*")):
    if not p.is_file() or "osrm" in p.name or p.name == "README.md":
        continue
    r = {"path": str(p), "bytes": p.stat().st_size, "sha256": sha(p)}
    if p.suffix == ".tif":
        what, src, ep, lic = SRC.get(p.name.split("_", 1)[1] if "_" in p.name else p.name, ("", "", "", ""))
        with rasterio.open(p) as d:
            a = d.read(1, masked=True)
            r.update(what=what, source=src, epoch=ep, licence=lic, crs=str(d.crs), size=f"{d.width}x{d.height}", nodata=d.nodata,
                     total=f"{float(a.sum()):.0f}", max=f"{float(a.max()):.1f}")
    elif p.parent.name == "census":
        r.update(what="ward boundaries/voters", source="DataMeet (see data/census/README.md)", licence="CC BY-SA 2.5 India")
    elif p.parent.name == "snapshots" or p.name.endswith(".osm.pbf"):
        r.update(what=f"OSM extract of {'Bengaluru' if 'bengaluru' in p.name else 'Pune'}", source="Geofabrik full-history extract cut with osmium (scripts/prepare_snapshots.sh)", licence="ODbL 1.0")
    rows.append(r)
cols = ["path", "what", "source", "epoch", "licence", "crs", "size", "nodata", "total", "max", "bytes", "sha256"]
Path("docs").mkdir(exist_ok=True)
with open("docs/data_manifest.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore"); w.writeheader(); w.writerows(rows)
print(f"{len(rows)} files -> docs/data_manifest.csv")
