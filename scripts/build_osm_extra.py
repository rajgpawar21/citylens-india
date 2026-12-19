"""OSM-derived additions where no official layer exists (ODbL, share-alike). Needs data/<city>-latest.osm.pbf.
 1. Informal settlements (informal=yes or residential=slum polygons) -> web/data/<city>/slums.json for cities without an official slum layer.
 2. Highway corridors (named motorway/trunk roads) -> config/corridors/<city>.yaml for cities without a curated corridor file, then run build_corridors.py.
Both are thin and unofficial: OSM tagging is volunteer-made, so counts are lower bounds. Usage: python scripts/build_osm_extra.py [slums|corridors] [city ...]"""
import json, math, hashlib, sys
from pathlib import Path
import numpy as np, osmium, yaml
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_geodata import ROOT, REG, KL, KE, city_box, rings
from shapely.geometry import Polygon, box as sbox
SLUM_CITIES = ["pune", "prayagraj", "jhansi"]
CORR = {   # OSM name (exact) -> label; chosen from the longest named motorway/trunk roads in each extract
    "delhi_ncr": [("Delhi - Meerut Expressway", "Delhi–Meerut Expressway"), ("Yamuna Expressway", "Yamuna Expressway"), ("DND-KMP Expressway", "DND–KMP Expressway"), ("Grand Trunk Road", "Grand Trunk Road (GT Karnal Road)"), ("Gurgaon Rewari Narnaul Singhana Road", "Gurugram–Manesar–Rewari road"), ("Delhi-Dehradun Expressway", "Delhi–Dehradun Expressway")],
    "prayagraj": [("Ganga Expressway", "Ganga Expressway"), ("NH30", "NH30 (Lucknow–Rewa)"), ("NH35", "NH35"), ("Rewa Road", "Rewa Road"), ("Mirzapur Road", "Mirzapur Road"), ("Grand Trunk Road", "Grand Trunk Road")],
    "jhansi": [("NH27", "NH27"), ("NH44", "NH44 (Jhansi–Gwalior / Kanpur)"), ("NH539", "NH539"), ("Jhansi - Mauranipur Highway", "Jhansi–Mauranipur Highway")],
}

def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def slums(city, prov):
    box = city_box(city, 0.5); out = []
    for o in osmium.FileProcessor(str(ROOT / f"data/{city}-latest.osm.pbf")).with_locations().with_filter(osmium.filter.KeyFilter("informal", "residential")):
        if not o.is_way() or not o.is_closed(): continue
        t = o.tags
        if not (t.get("informal") == "yes" or t.get("residential") == "slum"): continue
        try: pts = [(n.lon, n.lat) for n in o.nodes]
        except Exception: continue
        if len(pts) < 4: continue
        pg = Polygon(pts)
        if not pg.is_valid or pg.is_empty or not pg.representative_point().within(sbox(*box)): continue
        a = Polygon([((x - pts[0][0]) * KE * math.cos(math.radians(pts[0][1])), (y - pts[0][1]) * KL) for x, y in pts]).area * 1e6
        out.append({"n": t.get("name") or "Informal settlement", "t": "OSM informal=yes" if t.get("informal") == "yes" else "OSM residential=slum", "a": round(a), "r": rings(pg.simplify(0.00005))})
    if not out: print(city, "no tagged informal settlements: no slums.json"); return
    spec = REG["layers"]["OSM_Informal_Settlements"]
    json.dump({"source": spec["attribution"], "licence": spec["licence"], "share_alike": True, "slums": out}, open(ROOT / f"web/data/{city}/slums.json", "w"), separators=(",", ":"))
    prov["OSM_Informal_Settlements"] = {"file": f"data/{city}-latest.osm.pbf (per city extract, Geofabrik)", "sha256": sha(ROOT / f"data/{city}-latest.osm.pbf"), "rows": len(out)}; print(city, "slums", len(out))

def corridors(city):
    cx = np.array(json.load(open(ROOT / f"web/data/{city}/cells.json"))["x"], float); box = city_box(city, 1.0); names = {n for n, _ in CORR[city]}; pts = {n: [] for n in names}
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]
    for o in osmium.FileProcessor(str(ROOT / f"data/{city}-latest.osm.pbf")).with_locations().with_filter(osmium.filter.KeyFilter("highway")):
        if not o.is_way() or o.tags.get("name") not in names and o.tags.get("ref") not in names: continue
        if o.tags.get("highway") not in ("motorway", "trunk", "primary"): continue
        try: pts[o.tags.get("name") if o.tags.get("name") in names else o.tags.get("ref")] += [(n.lon, n.lat) for n in o.nodes if box[0] <= n.lon <= box[2] and box[1] <= n.lat <= box[3]]
        except Exception: pass
    items = []
    for n, label in CORR[city]:
        P = np.array(pts[n])
        if len(P) < 20: print(city, n, "too few points", len(P)); continue
        c = P.mean(0); u, s, vt = np.linalg.svd((P - c) * [math.cos(math.radians(lat0)), 1], full_matrices=False); t = (P - c) @ (vt[0] / [math.cos(math.radians(lat0)), 1]) * 1.0
        t = ((P - c) * [math.cos(math.radians(lat0)), 1]) @ vt[0]; edges = np.linspace(t.min(), t.max(), 9); spine = []
        for a, b in zip(edges[:-1], edges[1:]):
            m = (t >= a) & (t <= b)
            if m.sum() >= 3: spine.append([round(float(np.median(P[m, 0])), 4), round(float(np.median(P[m, 1])), 4)])
        if len(spine) >= 3: items.append({"id": "osm_" + "".join(ch for ch in n.lower().replace(" ", "_") if ch.isalnum() or ch == "_")[:28], "name": label, "type": "Highway corridor (OSM)", "spine": spine, "half_width_km": 1.5,
                                           "public": "Highway corridor drawn from OpenStreetMap road geometry (ODbL). A band along the road, not a market-growth assessment."})
    (ROOT / f"config/corridors/{city}.yaml").write_text(yaml.safe_dump({"city": city, "generated": "scripts/build_osm_extra.py from OpenStreetMap named motorway and trunk roads", "sources": {"osm": "OpenStreetMap contributors, ODbL"}, "corridors": items}, sort_keys=False, allow_unicode=True)); print(city, "corridors", len(items))

if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"; only = sys.argv[2:]; prov = json.load(open(ROOT / "config/geodata_sources.json"))
    if what in ("slums", "all"):
        for c in only or SLUM_CITIES: slums(c, prov)
    if what in ("corridors", "all"):
        for c in only or list(CORR): corridors(c)
    json.dump(prov, open(ROOT / "config/geodata_sources.json", "w"), indent=1)
