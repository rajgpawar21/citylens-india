"""The merged places dataset (Overture, classified by config/places_taxonomy.json) as input to the travel-time scores.

load_places(city, bbox) is the single reader: scripts/build_places.py uses it for the Data points tab and apply_places() uses it to
replace the OSM office / lifestyle / POI lists on a Scan, so the maps and the scores see the same places. The same (today's) places are used in
every year: there is no usable places history (docs/PLACES.md) and OSM's yearly POI counts mostly measure mapping effort (docs/OSM_COMPLETENESS.md)."""
from __future__ import annotations
import json, zipfile, urllib.request
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
TAX = json.load(open(ROOT / "config/places_taxonomy.json"))
CACHE = ROOT / "data/external_cache/ovp"
BASE = "https://github.com/yashveeeeeeer/india-geodata/releases/download/" + TAX["release"]
COLS = ["name", "basic_category", "category", "confidence", "operating_status", "longitude", "latitude"]


def state_file(code):
    d = CACHE / f"x{code}"; f = d / f"places-{code}.parquet"
    if not f.exists():
        z = CACHE / f"places-{code}.zip"
        if not z.exists():
            CACHE.mkdir(parents=True, exist_ok=True); urllib.request.urlretrieve(f"{BASE}/places-{code}.zip", z)
        zipfile.ZipFile(z).extractall(d)
    return f


def _lookup():
    exact, suffix = {}, []
    for l in TAX["layers"]:
        for c in l["categories"]: exact.setdefault(c, l["id"])
        for s in l.get("suffix", []): suffix.append((s, l["id"]))
    return exact, suffix


def classify(cat, basic, exact, suffix):
    for c in (cat, basic):
        if not isinstance(c, str): continue
        if c in exact: return exact[c], c
        for s, i in suffix:
            if c.endswith(s): return i, c
    return None, None


def load_places(city, bbox):
    """All shipped places of a city box: columns lid (layer id), leaf (Overture category), nm, longitude, latitude, confidence. Deduped."""
    w, s, e, n = bbox; exact, suffix = _lookup(); parts = []
    for code in TAX["states"][city]:
        d = pd.read_parquet(state_file(code), columns=COLS)
        parts.append(d[d.longitude.between(w, e) & d.latitude.between(s, n)])
    d = pd.concat(parts, ignore_index=True)
    d = d[(d.confidence.fillna(0) >= TAX["min_confidence"]) & ~d.operating_status.fillna("").str.contains("clos", case=False)]
    got = [classify(c, b, exact, suffix) for c, b in zip(d.category.values, d.basic_category.values)]
    d["lid"] = [g[0] for g in got]; d["leaf"] = [g[1] for g in got]; d = d[d.lid.notna()].copy()
    d["nm"] = d.name.fillna("").astype(str).str.strip().str.slice(0, 44)
    d = d.sort_values("confidence", ascending=False)
    d["gx"] = (d.longitude * 4000).round().astype(int); d["gy"] = (d.latitude * 4000).round().astype(int)   # ~25 m
    d = d[(d.nm == "") | ~d.duplicated(["lid", "nm", "gx", "gy"])]
    return d.drop(columns=["gx", "gy"]).reset_index(drop=True)


def apply_places(scan, city, bbox):
    """Replace the OSM office, lifestyle and POI lists of a Scan with the merged places (in place; roads, buildings, land stay OSM)."""
    d = load_places(city, bbox); P = TAX["pillars"]; scan.offices, scan.lifestyle, scan.poi = [], [], []
    lon = d.longitude.values.astype(float); lat = d.latitude.values.astype(float); lid = d.lid.values; leaf = d.leaf.values
    for k in range(len(d)):
        scan.poi.append((float(lon[k]), float(lat[k])))
        L = lid[k]
        if L in P["jobs"]: scan.offices.append((float(lon[k]), float(lat[k]), P["jobs"][L]))
        if L in P["lifestyle"]:
            c = P["lifestyle"][L]; scan.lifestyle.append((L, float(lon[k]), float(lat[k]), c["weights"].get(leaf[k], c["default"])))
    return scan
