"""Turn data/rent/bengaluru_places.csv + the area CSV into web/data/bengaluru/rent.json (cells.json km frame).
Societies placed at the same OSM spot (alternate spellings) are merged by averaging. Usage: python scripts/export_rent.py"""
import csv, json, math
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
KL, KE = 110.574, 111.320
meta = json.load(open(ROOT / "web/data/bengaluru/meta.json"))
lon0, lat0 = meta["lonlat0"]; kx = KE * math.cos(math.radians(lat0))
xy = lambda lon, lat: (round((lon - lon0) * kx, 2), round((lat - lat0) * KL, 2))
rd = lambda p: csv.DictReader(l for l in open(p) if not l.startswith("#"))
pl = {(r["kind"], r["name"]): r for r in rd(ROOT / "data/rent/bengaluru_places.csv")}
areas = []
for a in rd(ROOT / "config/external/bengaluru_rent_areas.csv"):
    p = pl[("area", a["area"])]
    if not p["lon"]: continue
    x, y = xy(float(p["lon"]), float(p["lat"]))
    areas.append({"name": a["area"], "x": x, "y": y, "pins": int(a["pins"]), "r1": int(a["rent_1bhk"]), "r2": int(a["rent_2bhk"]), "r3": int(a["rent_3bhk"]), "how": p["match"]})
groups = {}
for r in rd(ROOT / "data/rent/bengaluru_places.csv"):
    if r["kind"] != "society" or not r["lon"] or not r["rent_2bhk"]: continue
    g = groups.setdefault((r["lon"], r["lat"]), {"names": [], "rents": [], "area": r["area"], "match": r["match"]})
    g["names"].append(r["name"]); g["rents"].append(float(r["rent_2bhk"]))
soc = []
for (lon, lat), g in groups.items():
    x, y = xy(float(lon), float(lat))
    soc.append({"name": " / ".join(g["names"]), "area": g["area"], "x": x, "y": y, "r2": round(sum(g["rents"]) / len(g["rents"])), "how": g["match"]})
out = {"city": "bengaluru", "asof": "bengaluru.rent pages read 2026-12-07; rents are tenant-reported medians in INR/month, unverified",
       "source": "https://bengaluru.rent", "areas": areas, "societies": soc}
json.dump(out, open(ROOT / "web/data/bengaluru/rent.json", "w"), separators=(",", ":"))
print(len(areas), "areas;", len(soc), "societies with a 2 BHK rent and a location")
