"""Add bank-branch and lake point layers (and their provenance) to web/data/<city>/points.json.
Run after scripts/export_points.py (which rewrites points.json). Idempotent: layers with the same id are replaced.
Lakes: India-WRIS polygons of 2 ha or more inside the city box, one point per lake at its centroid with area in hectares."""
import json, math, sys, hashlib
from pathlib import Path
import geopandas as gpd, numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_geodata import ROOT, REG, KL, KE, city_box, fetch, txt, CITIES

def to_xy(city):
    lon0, lat0 = json.load(open(ROOT / f"web/data/{city}/meta.json"))["lonlat0"]; kx = KE * math.cos(math.radians(lat0))
    return lambda lon, lat: (round((lon - lon0) * kx, 2), round((lat - lat0) * KL, 2))

if __name__ == "__main__":
    cache = {}; prov = json.load(open(ROOT / "config/geodata_sources.json"))
    for name, spec in REG["layers"].items():
        if spec["kind"] != "points": continue
        p, h = fetch(name); g = gpd.read_parquet(p); prov[name] = {"file": spec["file"], "sha256": h, "rows": int(len(g))}
        if name == "WRIS_Lakes": g = g[g["area_ha"].astype(float) >= 2]
        for city in spec["cities"]:
            if city not in CITIES: continue
            box = city_box(city, 1.0); xy = to_xy(city); s = g.cx[box[0]:box[2], box[1]:box[3]]; items = []
            if name == "RBI_Bank_Branches":
                s = s[s["type"].fillna("").str.lower().str.contains("branch")]
                for r in s.itertuples():
                    q = r.geometry.centroid; x, y = xy(q.x, q.y); items.append([x, y, txt(r.bank)[:40], txt(r.bankgroup)[:24]])
            else:
                for r in s.itertuples():
                    q = r.geometry.representative_point(); x, y = xy(q.x, q.y); items.append([x, y, txt(r.wbname)[:40] or "Lake", round(float(r.area_ha), 1)])
            pj = ROOT / f"web/data/{city}/points.json"; d = json.load(open(pj)); d["layers"] = [l for l in d["layers"] if l["id"] != spec["layer_id"]]
            d["layers"].append({"id": spec["layer_id"], "label": spec["label"], "group": spec["group"], "color": spec["color"], "ext": name, "licence": spec["licence"], "source": spec["attribution"],
                                "note": spec["attribution"] + ". Locations as published; completeness not verified.", "items": items})
            json.dump(d, open(pj, "w"), separators=(",", ":")); print(city, spec["layer_id"], len(items), flush=True)
    json.dump(prov, open(ROOT / "config/geodata_sources.json", "w"), indent=1)
