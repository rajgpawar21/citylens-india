"""Build the extra layers and tables from india-geodata releases.
Open-tier layers  -> web/data/<city>/points.json (appended, idempotent) and web/data/<city>/extra.json (tables)
Restricted tiers (noncommercial, unverified) -> web/data/<city>/restricted/points.json and restricted/extra.json
  (git-ignored; see config/release_policy.json: only committed/deployed if the owner flag allows it)
Run after export_points.py and build_geodata_points.py.   python scripts/build_geodata_extra.py [city ...]"""
import json, math, sys, zipfile, hashlib, re
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_geodata import ROOT, REG, KL, KE, city_box, fetch, txt, num, CITIES
from build_geodata_points import to_xy
from shapely.geometry import box as sbox
RESTRICTED = {"noncommercial", "unverified"}
CACHE = ROOT / "data/external_cache"

def get(name):
    spec = REG["layers"][name]; p = CACHE / spec["file"]
    if not p.exists():
        if not spec["url"].startswith("https://github.com/yashveeeeeeer/india-geodata/releases/download/"): print(f"  skip {name}: not cached and no direct download ({spec['url'][:60]})"); return None, None
        p, h = fetch(name)
    return p, hashlib.sha256(p.read_bytes()).hexdigest()

def read_points(name, p):
    spec = REG["layers"][name]
    if name == "GatiShakti_Industrial_Parks":   # footprints (centroids) plus point records that have no footprint within 500 m
        fp = gpd.read_parquet(p); fp["geometry"] = fp.geometry.representative_point(); q = CACHE / spec["file2"]
        if not q.exists(): import urllib.request; q.write_bytes(urllib.request.urlopen(spec["url2"], timeout=600).read())
        pt = gpd.read_parquet(q); f_utm, p_utm = fp.to_crs(32644), pt.to_crs(32644); near = p_utm.geometry.apply(lambda g: f_utm.geometry.distance(g).min() < 500); return gpd.GeoDataFrame(__import__("pandas").concat([fp, pt[~near.values]]), crs=4326)
    if p.suffix == ".zip":
        d = CACHE / "ov" / p.stem; d.mkdir(parents=True, exist_ok=True)
        if not (d / spec["member"]).exists(): zipfile.ZipFile(p).extractall(d)
        return gpd.read_file(d / spec["member"])
    return gpd.read_parquet(p) if p.suffix == ".parquet" else gpd.read_file(p)

def merge_layer(path, layer):
    path.parent.mkdir(parents=True, exist_ok=True)
    d = json.load(open(path)) if path.exists() else {"layers": []}
    d["layers"] = [l for l in d["layers"] if l["id"] != layer["id"]] + [layer]; json.dump(d, open(path, "w"), separators=(",", ":"))

def out_points(city, spec): return (ROOT / f"web/data/{city}" / ("restricted" if spec["tier"] in RESTRICTED else "") / "points.json")

def layer_dict(name, spec, items, extra=""):
    return {"id": spec["layer_id"], "label": spec["label"], "group": spec["group"], "color": spec["color"], "ext": name, "licence": spec["licence"], "source": spec["attribution"],
            "note": spec["attribution"] + ". " + (extra or "Locations as published; completeness not verified."), "items": items}

def flood_points(p, box, xy):
    import rasterio
    from rasterio.windows import from_bounds
    with rasterio.open(p) as r:
        w = from_bounds(box[0], box[1], box[2], box[3], r.transform); a = r.read(1, window=w.round_offsets().round_lengths()); t = r.window_transform(w.round_offsets().round_lengths())
    a = (a > 0).astype(float); B = 10; H, W = (a.shape[0] // B) * B, (a.shape[1] // B) * B; m = a[:H, :W].reshape(H // B, B, W // B, B).mean((1, 3)); items = []
    for i, j in zip(*np.where(m >= 0.3)):
        lon, lat = t * ((j + .5) * B, (i + .5) * B); x, y = xy(lon, lat); items.append([x, y, "Likely flooded (Sentinel-1, 12 Jul 2023)", round(float(m[i, j]) * 100)])
    return items

def build_points(cities, prov):
    for name, spec in REG["layers"].items():
        if spec.get("builder") or spec["kind"] not in ("points", "tiles", "raster_points") or "member" not in spec and spec.get("layer_id") in ("banks", "lakes"): continue
        if spec["layer_id"] in ("banks", "lakes"): continue
        p, h = get(name)
        if p is None: continue
        prov[name] = {"file": spec["file"], "sha256": h}
        if spec["kind"] != "raster_points": g = read_points(name, p); prov[name]["rows"] = int(len(g))
        if spec["kind"] != "raster_points" and g.crs is not None and g.crs.to_epsg() != 4326: g = g.to_crs(4326)
        for city in spec["cities"]:
            if city not in cities: continue
            bx = city_box(city, 1.0); xy = to_xy(city); extra = ""
            if spec["kind"] == "raster_points": items = flood_points(p, bx, xy)
            else:
                s = g.cx[bx[0]:bx[2], bx[1]:bx[3]]; items = []
                if spec["kind"] == "tiles":
                    s = s[s["tests"] >= 3]
                    for r in s.itertuples(): q = r.geometry.centroid; x, y = xy(q.x, q.y); items.append([x, y, f"{r.avg_d_kbps / 1000:.1f} Mbps down, {r.avg_u_kbps / 1000:.1f} up, {int(r.avg_lat_ms)} ms", round(r.avg_d_kbps / 1000, 1)])
                    extra = "Tiles of about 600 m with at least 3 tests, Q3 2026, so crowded places are better measured than quiet ones; value is download Mbps."
                elif name.startswith("Overture"):
                    s = s[(s["confidence"].fillna(0) >= 0.5) & ~s["operating_status"].fillna("").str.contains("clos", case=False)]
                    for r in s.itertuples(): x, y = xy(r.geometry.x, r.geometry.y); items.append([x, y, txt(r.name)[:44] or txt(r.category).replace("_", " "), txt(r.category).replace("_", " ")[:24]])
                    extra = "Confidence at least 0.5; Overture records can be stale, duplicated or mislocated."
                elif name == "Police_Stations_BPRD":
                    for r in s.itertuples(): x, y = xy(r.geometry.x, r.geometry.y); items.append([x, y, txt(r.ps).title(), txt(r.district).title()[:24]])
                    extra = "2019 list; only a handful of stations carry coordinates precise to a block."
                elif name == "GatiShakti_Industrial_Parks":
                    for r in s.itertuples(): x, y = xy(r.geometry.x, r.geometry.y); items.append([x, y, txt(r.park_name).title()[:44] or "Industrial park", txt(r.park_type)[:24]])
                    extra = "Parks and estates from the GatiShakti inventory; type shown. Completeness and operating status not verified."
                elif name == "HOT_Education_Facilities":
                    for r in s.itertuples(): x, y = xy(r.geometry.x if r.geometry.geom_type == "Point" else r.geometry.centroid.x, r.geometry.y if r.geometry.geom_type == "Point" else r.geometry.centroid.y); items.append([x, y, txt(r.name)[:44] or txt(r.amenity), txt(r.amenity)[:20]])
                elif name == "GSDL_Localities":
                    for r in s.itertuples(): q = r.geometry.representative_point(); x, y = xy(q.x, q.y); items.append([x, y, txt(r.local_nm).title()[:40], ""])
                    extra = "Locality centroids, Delhi only."
                else:
                    for r in s.itertuples(): x, y = xy(r.geometry.x, r.geometry.y); items.append([x, y, txt(r.stop_name)[:44], txt(r.network)])
                    extra = "GTFS stops, snapshot 2026-11-29."
            if not items: print(f"  {city} {spec['layer_id']}: none"); continue
            merge_layer(out_points(city, spec), layer_dict(name, spec, items, extra)); print(city, spec["layer_id"], len(items), "(restricted)" if spec["tier"] in RESTRICTED else "", flush=True)

def build_tables(cities, prov):
    """Per-city tables. Finance/PMAY: urban bodies whose centroid lies in the city box, joined by polygon (no name matching).
    Flood inventory: events whose district polygons intersect the city box. Speeds: district medians via Census/LGD dist_lgd of the tiles inside the box."""
    data = {}
    for name in ("CityFinance_ULB", "PMAY_U_Cities", "IMD_Flood_Inventory", "Ookla_District_Speeds", "Susewind_AC_Nightlights"):
        p, h = get(name)
        if p is None: continue
        prov[name] = {"file": REG["layers"][name]["file"], "sha256": h}
        data[name] = p
    mob = gpd.read_parquet(get("Ookla_Mobile_Tiles")[0]) if "Ookla_District_Speeds" in data else None
    for city in cities:
        bx = city_box(city, 0.0); bb = sbox(*bx); open_out, rest_out = {}, {}
        if "CityFinance_ULB" in data:
            g = gpd.read_parquet(data["CityFinance_ULB"]); g = g[g.geometry.notna()]; g = g[g.geometry.representative_point().within(bb)]
            open_out["finance"] = [{"n": r.cf_ulb_name, "type": r.cf_ulb_type, "inc22": num(r.total_income_2021_22), "exp22": num(r.total_expenditure_2021_22), "inc23": num(r.total_income_2022_23), "exp23": num(r.total_expenditure_2022_23)} for r in g.itertuples()]
        if "PMAY_U_Cities" in data:
            g = gpd.read_parquet(data["PMAY_U_Cities"]); g = g[g.geometry.notna()]; g = g[g.geometry.representative_point().within(bb)]
            open_out["pmay"] = [{"n": r.urban_area, "sanctioned": num(r.sanctioned), "grounded": num(r.grounded), "completed": num(r.completed), "invest_cr": num(r.investment_crore)} for r in g.itertuples()]
        if "IMD_Flood_Inventory" in data:
            g = gpd.read_file(data["IMD_Flood_Inventory"]); hit = g[g.geometry.intersects(bb)]
            ev = hit.groupby("FID").agg(start=("StartDate", "first"), cause=("MainCause", "first"), districts=("Districts", lambda s: ", ".join(sorted(set(s))))).reset_index()
            open_out["flood_events"] = [{"id": r.FID, "start": r.start, "cause": r.cause, "districts": r.districts[:80]} for r in ev.itertuples()]
        if "Ookla_District_Speeds" in data and mob is not None:
            m = mob.cx[bx[0]:bx[2], bx[1]:bx[3]]
            if len(m):
                vc = m.groupby(["state_lgd", "dist_lgd"]).size(); keep = vc[vc >= 0.05 * vc.sum()].index; sp = pd.read_csv(data["Ookla_District_Speeds"]); sp = sp[[(a, b) in set(keep) for a, b in zip(sp.state_lgd, sp.dist_lgd)]]
                rest_out["speeds"] = [{"district": r.dtname, "connection": r.connection, "down_mbps": r.down_mbps, "up_mbps": r.up_mbps, "latency_ms": r.latency_ms, "tests": int(r.tests)} for r in sp.itertuples()]
        if "Susewind_AC_Nightlights" in data:
            ac = gpd.read_parquet(CACHE / "Susewind_Assembly_Constituencies_2014.parquet"); ac = ac[ac.geometry.notna()]
            sel = ac[ac.geometry.representative_point().within(bb)]
            n = pd.read_parquet(data["Susewind_AC_Nightlights"], columns=["region_id", "region_name", "state_name", "year", "mean", "area_km2"])
            rows = []
            for r in sel.itertuples():
                rid = f"ac-susewind2014:{r.state}:{int(r.ac):03d}"; s = n[n.region_id == rid].sort_values("year")
                if len(s) < 5: continue
                a, b = s[s.year.between(2012, 2014)]["mean"].mean(), s[s.year.between(2022, 2024)]["mean"].mean()
                y0, y1 = s.year.min(), s.year.max()
                rows.append({"n": r.ac_name, "pc": r.pc_name, "area_km2": round(float(s.area_km2.iloc[0])), "rad_early": round(float(a), 2), "rad_late": round(float(b), 2), "growth_pct": round((b / a - 1) * 100, 1) if a > 0 else None, "years": f"{int(y0)}-{int(y1)}"})
            rest_out["ac_nightlights"] = rows
        for out, tier in ((open_out, ""), (rest_out, "restricted")):
            if not out: continue
            path = ROOT / f"web/data/{city}" / tier / "extra.json"; path.parent.mkdir(parents=True, exist_ok=True)
            src = {k: REG["layers"][v]["attribution"] for k, v in {"finance": "CityFinance_ULB", "pmay": "PMAY_U_Cities", "flood_events": "IMD_Flood_Inventory", "speeds": "Ookla_District_Speeds", "ac_nightlights": "Susewind_AC_Nightlights"}.items() if k in out}
            ext = {k: v for k, v in {"finance": "CityFinance_ULB", "pmay": "PMAY_U_Cities", "flood_events": "IMD_Flood_Inventory", "speeds": "Ookla_District_Speeds", "ac_nightlights": "Susewind_AC_Nightlights"}.items() if k in out}
            json.dump({"city": city, "sources": src, "ext": ext, **out}, open(path, "w"), separators=(",", ":")); print(city, "extra", {k: len(v) for k, v in out.items()}, tier or "open", flush=True)

if __name__ == "__main__":
    cities = sys.argv[1:] or CITIES; prov = json.load(open(ROOT / "config/geodata_sources.json"))
    build_points(cities, prov); build_tables(cities, prov)
    json.dump(prov, open(ROOT / "config/geodata_sources.json", "w"), indent=1)
