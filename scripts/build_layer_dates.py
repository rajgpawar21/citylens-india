"""web/data/layer_dates.json: per city, when each data layer file was last changed (git commit date) and what quality tier it is (curated vs OSM corridors, official vs OSM slums).
Used by the viewer's Coverage block. Run after rebuilding data, before committing:  python scripts/build_layer_dates.py"""
import json, subprocess
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; D = ROOT / "web/data"
FILES = {"rent": ["rent.full.json", "rent.json"], "listings": ["rent_listings.json"], "corridors": ["corridors.json"], "points": ["points.json"], "slums": ["slums.json"], "wards": ["wards.json"], "metro": ["proximity.json"], "slum_counts": ["slum_wards.json"]}


def last(p):
    try:
        s = subprocess.run(["git", "log", "-1", "--format=%cs", "--", str(p.relative_to(ROOT))], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except Exception: s = ""
    return s or None


out = {"cities": {}}
for c in sorted(x.name for x in D.iterdir() if (x / "meta.json").exists()):
    e = {}
    for k, names in FILES.items():
        for n in names:
            p = D / c / n
            if p.exists(): e[k] = last(p); break
    co = json.load(open(D / c / "corridors.json"))["corridors"] if (D / c / "corridors.json").exists() else []
    e["corridors_curated"] = sum(1 for x in co if not str(x.get("id", "")).startswith("osm_")); e["corridors_osm"] = len(co) - e["corridors_curated"]
    if (D / c / "slums.json").exists(): e["slums_licence"] = json.load(open(D / c / "slums.json")).get("licence")
    out["cities"][c] = e
(D / "layer_dates.json").write_text(json.dumps(out, indent=1)); print({c: (v["corridors_curated"], v["corridors_osm"]) for c, v in out["cities"].items()})
