"""Build compact ward and slum layers for each city from the india-geodata releases.
Downloads are cached in data/external_cache/ (git-ignored) and their sha256 is recorded in config/geodata_sources.json.
Outputs: web/data/<city>/wards.json and slums.json (simplified polygons in WGS84, plus attributes)."""
import json, hashlib, math, sys, urllib.request
from pathlib import Path
import geopandas as gpd, numpy as np
ROOT = Path(__file__).resolve().parents[1]; CACHE = ROOT / "data/external_cache"; REG = json.load(open(ROOT / "config/geodata_registry.json"))
KL, KE = 110.574, 111.320
SIMPLIFY = 0.00015   # about 15 m
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr", "prayagraj", "jhansi"]

def fetch(name):
    spec = REG["layers"][name]; p = CACHE / spec["file"]; CACHE.mkdir(exist_ok=True)
    if not p.exists():
        with urllib.request.urlopen(spec.get("url") or REG["release_base"] + spec["file"], timeout=600) as r, open(p, "wb") as f: f.write(r.read())
    return p, hashlib.sha256(p.read_bytes()).hexdigest()

def city_box(city, pad_km=2.0):
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; c = json.load(open(ROOT / f"web/data/{city}/cells.json"))
    x, y = np.array(c["x"], float), np.array(c["y"], float); kx = KE * math.cos(math.radians(lat0))
    return (lon0 + (x.min() - pad_km) / kx, lat0 + (y.min() - pad_km) / KL, lon0 + (x.max() + pad_km) / kx, lat0 + (y.max() + pad_km) / KL)

def rings(geom):
    polys = [geom] if geom.geom_type == "Polygon" else list(geom.geoms) if geom.geom_type == "MultiPolygon" else []
    return [[[round(c[0], 5), round(c[1], 5)] for c in p.exterior.coords] for p in polys if not p.is_empty]

def clean(g):
    g = g[g.geometry.notna() & ~g.geometry.is_empty].copy(); g["geometry"] = g.geometry.make_valid().simplify(SIMPLIFY, preserve_topology=True); return g[~g.geometry.is_empty]

def load(name, p):
    g = gpd.read_file(p) if p.suffix == ".geojson" else gpd.read_parquet(p)
    return g.to_crs(4326) if g.crs is not None and g.crs.to_epsg() != 4326 else g

def txt(v): return "" if v is None or (isinstance(v, float) and math.isnan(v)) else str(v).strip()

def num(v):
    try: return None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)
    except Exception: return None

if __name__ == "__main__":
    prov = {}; cache = {}; wd = {}
    for city in sys.argv[1:] or CITIES:
        box = city_box(city); out_dir = ROOT / f"web/data/{city}"
        for name, spec in REG["layers"].items():
            if city not in spec["cities"] or spec.get("builder"): continue
            if name not in cache:
                p, h = fetch(name); cache[name] = load(name, p); prov[name] = {"file": spec["file"], "sha256": h, "rows": int(len(cache[name]))}
            g = cache[name]; g = g.cx[box[0]:box[2], box[1]:box[3]]
            g = g[g.geometry.representative_point().within(__import__("shapely").geometry.box(*box))]
            if spec["kind"] == "wards":
                if "ulb_include" in spec: g = g[g["ulbname"].isin(spec["ulb_include"][city])]
                g = clean(g)
                if "name" in spec: rows = [{"n": txt(getattr(r, spec["name"])), "c": txt(getattr(r, spec["code"])), "u": "PMC" if "Pune" in name else "PCMC" if "PCMC" in name else name, "r": rings(r.geometry)} for r in g.itertuples()]
                else: rows = [{"n": txt(r.wardname) or txt(r.wardcode), "c": txt(r.wardcode), "u": txt(r.ulbname), "r": rings(r.geometry)} for r in g.itertuples()]
                rows = [r for r in rows if r["r"]]; wd[city] = wd.get(city, []) + [(spec, rows)]; continue
            else:
                g = clean(g)
                if name.startswith("BBMP"): rows = [{"n": txt(r.Slum_Name).replace("_", " "), "t": txt(r.Slum_Type), "a": round(num(r.Slum_Area_Hectares) * 10000) if num(r.Slum_Area_Hectares) else None, "r": rings(r.geometry)} for r in g.itertuples()]
                elif name.startswith("DUSIB"): rows = [{"n": txt(r.SLUM_NM), "t": txt(r.L_OWN_AG), "a": round(num(r.AREA_SQMTS)) if num(r.AREA_SQMTS) else None, "hh": num(r.APPR_JHUGI), "r": rings(r.geometry)} for r in g.itertuples()]
                else: rows = [{"n": txt(r.SLUMNAME), "t": txt(r.NOTIFIED_N), "a": round(num(r.AREA)) if num(r.AREA) else None, "pop": num(r.TOTAL_POPU), "hh": num(r.TOTAL_NO_O), "r": rings(r.geometry)} for r in g.itertuples()]
                rows = [r for r in rows if r["r"]]; payload = {"source": spec["attribution"], "licence": spec["licence"], "slums": rows}; fn = "slums.json"
            json.dump(payload, open(out_dir / fn, "w"), separators=(",", ":")); print(city, fn, len(rows), f"{(out_dir / fn).stat().st_size / 1e3:.0f} KB", flush=True)
        if city in wd:
            specs = [x[0] for x in wd[city]]; rows = [r for _, rr in wd[city] for r in rr]
            payload = {"source": "; ".join(dict.fromkeys(sp["attribution"] for sp in specs)), "licence": "/".join(dict.fromkeys(sp["licence"] for sp in specs)), "share_alike": any(sp["share_alike"] for sp in specs), "wards": rows}
            json.dump(payload, open(out_dir / "wards.json", "w"), separators=(",", ":")); print(city, "wards.json", len(rows), payload["licence"], f"{(out_dir / 'wards.json').stat().st_size / 1e3:.0f} KB", flush=True)
    old = json.load(open(ROOT / "config/geodata_sources.json")) if (ROOT / "config/geodata_sources.json").exists() else {}
    old.update(prov); json.dump(old, open(ROOT / "config/geodata_sources.json", "w"), indent=1)
