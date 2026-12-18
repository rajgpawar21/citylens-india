#!/usr/bin/env python3
"""web/data/capabilities.json: what each city actually has (rent years, wards, slums, model, point layers, lenses). The Ask feature reads it so it never offers a view that does not exist. --check fails if stale."""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr", "prayagraj", "jhansi"]

def build():
    out = {}
    for c in CITIES:
        d = ROOT / f"web/data/{c}"; meta = json.load(open(d / "meta.json")); rp = next((p for p in (d / "rent.full.json", d / "rent.json") if p.exists()), None)
        r = json.load(open(rp)) if rp else None; pts = json.load(open(d / "points.json"))["layers"]; prox = json.load(open(d / "proximity.json"))
        out[c] = {"name": meta["name"], "rent": bool(r), "rent_years": r["years"] if r else [], "rent_areas": len(r["areas"]) if r else 0, "societies": len(r["societies"]) if r else 0,
                  "model": bool(r and r.get("model")), "model_r2": (r["model"]["nested_cv_r2"] if r and r.get("model") else None), "wards": (d / "wards.json").exists(), "slums": (d / "slums.json").exists(),
                  "listings": (d / "rent_listings.json").exists(), "metro": bool(prox.get("lines")), "point_layers": {l["id"]: l["label"] for l in pts}, "corridors": (d / "corridors.json").exists()}
    return {"cities": out}

if __name__ == "__main__":
    text = json.dumps(build(), indent=1, sort_keys=True) + "\n"; p = ROOT / "web/data/capabilities.json"
    if "--check" in sys.argv: sys.exit(0 if p.exists() and p.read_text() == text else 1)
    p.write_text(text); print("wrote", p)
