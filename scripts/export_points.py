"""Named data points for the viewer's "Data points" panel: python3 scripts/export_points.py [city ...]

One pass over data/<city>-latest.osm.pbf plus the curated CSVs, written to web/data/<city>/points.json.
Each layer: {id, label, group, color, note, items: [[x_km, y_km, name, value], ...]} in the same km frame as cells.json.
Only things the scores are built from, or that explain them: SEZs and curated hubs, OSM offices and work land,
dining / nightlife / malls / cinemas / parks, hospitals, schools and colleges, airports. Metro and rail stations are
already in vector.json and quoted prices in prices.json, so they are not repeated here."""
import csv, json, sys
from pathlib import Path
import numpy as np, osmium, yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from traveltime.osm_scan import area_m2, lifestyle_of, office_weight, workland_kind
KL, KE = 110.574, 111.320

LAYERS = [  # id, label, group, colour, note
    ("sez", "SEZs", "Work", "#ff9f43", "India SEZ atlas. Positions are locality-level, not exact."),
    ("hubs", "Curated job hubs", "Work", "#ff5e5b", "Headcounts added by hand where OSM under-maps a big campus."),
    ("offices", "Offices (OSM)", "Work", "#5fa0ff", "OSM offices and office buildings; size = headcount proxy from floor area."),
    ("workland", "IT parks and work land", "Work", "#a0c4ff", "Named IT/business parks and commercial or industrial land (area centre)."),
    ("dining", "Restaurants and cafes", "Daily life", "#f78fb3", ""),
    ("nightlife", "Bars and pubs", "Daily life", "#c56cf0", ""),
    ("malls", "Malls", "Daily life", "#ffd166", ""),
    ("cinemas", "Cinemas and theatres", "Daily life", "#ff6b6b", ""),
    ("parks", "Parks and gardens", "Daily life", "#6bd48a", ""),
    ("hospitals", "Hospitals", "Services", "#ff7675", "amenity=hospital in OSM."),
    ("education", "Schools and colleges", "Services", "#74b9ff", "amenity=school, college or university in OSM."),
    ("airports", "Airports", "Transport", "#e8eaf6", "OSM aerodromes inside the map area."),
]
META = {l[0]: l for l in LAYERS}


def build(city):
    cfgs = yaml.safe_load((ROOT / "config/cities.yaml").read_text())
    cfg = cfgs[city] if city in cfgs else cfgs["cities"][city]
    meta = json.loads((ROOT / f"web/data/{city}/meta.json").read_text())
    lon0, lat0 = meta["lonlat0"]
    w, s, e, n = cfg["bbox"]
    kx = KE * np.cos(np.radians(lat0))

    def xy(lon, lat):
        return round((lon - lon0) * kx, 2), round((lat - lat0) * KL, 2)

    def inside(lon, lat):
        return w <= lon <= e and s <= lat <= n

    items = {k: [] for k in META}
    pc = cfg.get("proximity", {}) or {}
    for key, path in (("sez", pc.get("sez_csv")), ("hubs", pc.get("hubs_csv"))):
        if not path:
            continue
        with open(ROOT / path, encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                try:
                    lat = float(r.get("Latitude_approx") or r.get("lat")); lon = float(r.get("Longitude_approx") or r.get("lon"))
                except (TypeError, ValueError):
                    continue
                if not inside(lon, lat):
                    continue
                x, y = xy(lon, lat)
                if key == "sez":
                    items[key].append([x, y, r["Developer"], r["Sector_group"]])
                else:
                    items[key].append([x, y, r["name"], float(r["headcount"])])

    nm = lambda t: t.get("name:en") or t.get("name") or ""
    pbf = ROOT / f"data/{city}-latest.osm.pbf"

    def add(tags, lon, lat, way, area, kind):
        name = nm(tags)
        ow = office_weight(tags, area, way)
        if ow:
            items["offices"].append([*xy(lon, lat), name, round(ow)])
        ls = lifestyle_of(tags, area)
        if ls:
            items[ls[0]].append([*xy(lon, lat), name, round(ls[1], 1)])
        am = tags.get("amenity")
        if am == "hospital":
            items["hospitals"].append([*xy(lon, lat), name, ""])
        elif am in ("school", "college", "university"):
            items["education"].append([*xy(lon, lat), name, am])
        if tags.get("aeroway") == "aerodrome" and name:
            items["airports"].append([*xy(lon, lat), name, tags.get("iata") or ""])

    for o in osmium.FileProcessor(str(pbf)).with_locations().with_areas():
        t = o.tags
        if not t:
            continue
        if o.is_node():
            if o.location.valid() and inside(o.location.lon, o.location.lat):
                add(t, o.location.lon, o.location.lat, False, 0.0, "n")
        elif o.is_way():
            if not (t.get("office") or t.get("amenity") or t.get("shop") or t.get("leisure") or t.get("building") or t.get("aeroway")):
                continue
            try:
                c = np.array([(q.lon, q.lat) for q in o.nodes], float)
            except osmium.InvalidLocationError:
                continue
            if len(c) < 4:
                continue
            m = c.mean(axis=0)
            if inside(*m):
                add(t, m[0], m[1], True, area_m2(c), "w")
        elif o.is_area():
            wk = workland_kind(t)
            aero = t.get("aeroway") == "aerodrome" and nm(t)
            if not (wk or aero):
                continue
            for ring in o.outer_rings():
                c = np.array([(q.lon, q.lat) for q in ring], float)
                if len(c) < 4:
                    continue
                m = c.mean(axis=0)
                if not inside(*m):
                    continue
                a = area_m2(c)
                if aero:
                    items["airports"].append([*xy(*m), nm(t), t.get("iata") or ""])
                elif wk and a > 5000 and (wk[1] or wk[0] == "park"):
                    items["workland"].append([*xy(*m), wk[1], round(a / 10000, 1)])
    # one marker per airport (way + area + relation may repeat it)
    seen, uniq = [], []
    for it in items["airports"]:
        if any(abs(it[0] - s_[0]) < 3 and abs(it[1] - s_[1]) < 3 for s_ in seen):
            continue
        seen.append(it); uniq.append(it)
    items["airports"] = uniq
    items["workland"] = [i for i in items["workland"] if i[2]]   # unnamed land is context, not a data point to browse
    layers = [{"id": k, "label": META[k][1], "group": META[k][2], "color": META[k][3], "note": META[k][4], "items": items[k]}
              for k in META if items[k]]
    out = ROOT / f"web/data/{city}/points.json"
    out.write_text(json.dumps({"city": city, "layers": layers}, separators=(",", ":"), ensure_ascii=False))
    print(city, {l["id"]: len(l["items"]) for l in layers}, f"{out.stat().st_size/1e3:.0f} kB")


if __name__ == "__main__":
    for c in sys.argv[1:] or sorted(p.name for p in (ROOT / "web/data").iterdir() if (p / "meta.json").exists()):
        build(c)
