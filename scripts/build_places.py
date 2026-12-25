"""One merged places dataset -> the Data points tab.  python3 scripts/build_places.py [city ...]

Source: Overture Maps Places (release in config/places_taxonomy.json), one GeoParquet per state from the india-geodata release.
Classification: Overture's own `category` taxonomy, grouped into layers by config/places_taxonomy.json (a category is in exactly one layer).
Replaces the old per-source layers (OSM restaurants/bars/offices/hospitals/schools, the Overture_* category layers, RBI banks, HOT schools,
BPRD police). Run after export_points.py (which now writes only the non-place reference layers) and build_geodata_points.py.
Writes the layers into web/data/<city>/points.json (idempotent) and the counts table docs/PLACES.md."""
import hashlib, json, sys, urllib.request, zipfile
from pathlib import Path
import numpy as np, pandas as pd
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build_geodata import KL, KE
import yaml
TAX = json.load(open(ROOT / "config/places_taxonomy.json"))
CACHE = ROOT / "data/external_cache/ovp"
BASE = "https://github.com/yashveeeeeeer/india-geodata/releases/download/" + TAX["release"]
LEGACY = {"offices", "dining", "nightlife", "malls", "cinemas", "parks", "hospitals", "education", "banks", "police", "edu_hot",
          "ov_restaurants", "ov_hotels", "ov_pharmacies", "ov_atms", "ov_fuel", "ov_hospitals", "ov_govt"}
IDS = [l["id"] for l in TAX["layers"]]
COLS = ["name", "basic_category", "category", "confidence", "operating_status", "longitude", "latitude"]


def state_file(code):
    d = CACHE / f"x{code}"; f = d / f"places-{code}.parquet"
    if not f.exists():
        z = CACHE / f"places-{code}.zip"
        if not z.exists():
            CACHE.mkdir(parents=True, exist_ok=True); urllib.request.urlretrieve(f"{BASE}/places-{code}.zip", z)
        zipfile.ZipFile(z).extractall(d)
    return f, hashlib.sha256((CACHE / f"places-{code}.zip").read_bytes()).hexdigest() if (CACHE / f"places-{code}.zip").exists() else ""


def lookup():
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


def build(city, prov):
    cfgs = yaml.safe_load((ROOT / "config/cities.yaml").read_text()); cfg = cfgs[city] if city in cfgs else cfgs["cities"][city]
    w, s, e, n = cfg["bbox"]; lon0, lat0 = json.loads((ROOT / f"web/data/{city}/meta.json").read_text())["lonlat0"]; kx = KE * np.cos(np.radians(lat0))
    exact, suffix = lookup(); parts = []
    for code in TAX["states"][city]:
        f, h = state_file(code); prov[code] = h
        d = pd.read_parquet(f, columns=COLS); d = d[d.longitude.between(w, e) & d.latitude.between(s, n)]
        parts.append(d)
    d = pd.concat(parts, ignore_index=True)
    d = d[(d.confidence.fillna(0) >= TAX["min_confidence"]) & ~d.operating_status.fillna("").str.contains("clos", case=False)]
    got = [classify(c, b, exact, suffix) for c, b in zip(d.category.values, d.basic_category.values)]
    d["lid"] = [g[0] for g in got]; d["leaf"] = [g[1] for g in got]; d = d[d.lid.notna()]
    d["x"] = ((d.longitude - lon0) * kx).round(2); d["y"] = ((d.latitude - lat0) * KL).round(2)
    d["nm"] = d.name.fillna("").astype(str).str.strip().str.slice(0, 44)
    d = d.sort_values("confidence", ascending=False)
    d["gx"] = (d.x / 0.025).round().astype(int); d["gy"] = (d.y / 0.025).round().astype(int)   # ~25 m: same name, same layer = one place
    d = d[(d.nm == "") | ~d.duplicated(["lid", "nm", "gx", "gy"])]
    layers = []
    for l in TAX["layers"]:
        g = d[d.lid == l["id"]]
        if not len(g): continue
        items = [[float(a), float(b), nm or leaf.replace("_", " "), leaf.replace("_", " ")[:24]] for a, b, nm, leaf in zip(g.x, g.y, g.nm, g.leaf)]
        layers.append({"id": l["id"], "label": l["label"], "group": l["group"], "color": l["color"], "ext": "Overture_Places",
                       "licence": "CDLA Permissive 2.0 / CC0 / Apache 2.0 (per record)",
                       "source": "Places: Overture Maps Foundation (release " + TAX["release"].split("places-india-")[-1] + ") via India Geodata; Foursquare notice applies, see https://opensource.foursquare.com/places-notice-txt/",
                       "note": "Overture Places category(ies): " + ", ".join(sorted(set(g.leaf)))[:240] + f". Confidence at least {TAX['min_confidence']}; open places only; duplicates (same name within 25 m) merged. Records can be stale or mislocated.",
                       "items": items})
    p = ROOT / f"web/data/{city}/points.json"; J = json.load(open(p))
    J["layers"] = [l for l in J["layers"] if l["id"] not in LEGACY and l["id"] not in IDS] + layers
    json.dump(J, open(p, "w"), separators=(",", ":"), ensure_ascii=False)
    rp = ROOT / f"web/data/{city}/restricted/points.json"
    if rp.exists():
        R = json.load(open(rp)); R["layers"] = [l for l in R["layers"] if l["id"] not in LEGACY and l["id"] not in IDS]; json.dump(R, open(rp, "w"), separators=(",", ":"))
    print(city, {l["id"]: len(l["items"]) for l in layers}, f"{p.stat().st_size/1e6:.1f} MB", flush=True)
    return {l["id"]: len(l["items"]) for l in layers}


if __name__ == "__main__":
    prov, counts = {}, {}
    cities = sys.argv[1:] or list(TAX["states"])
    for c in cities: counts[c] = build(c, prov)
    json.dump({"release": TAX["release"], "state_zip_sha256": prov, "counts": counts}, open(ROOT / "config/places_build.json", "w"), indent=1) if len(cities) == len(TAX["states"]) else None
