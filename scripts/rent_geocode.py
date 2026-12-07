"""Place bengaluru.rent societies and areas on the map using OpenStreetMap names.

Reads data/<city>-latest.osm.pbf once, keeps every named node/way/area, then matches
  * config/external/bengaluru_rent_areas.csv       -> area centroid (place=suburb/... node, else mean of society hits)
  * config/external/bengaluru_rent_societies.csv   -> society location (name match, nearest to its area)
and writes data/rent/bengaluru_places.csv with match quality, so nothing is placed silently.
Usage: python scripts/rent_geocode.py
"""
import csv, re, sys, math
from pathlib import Path
import osmium

ROOT = Path(__file__).resolve().parents[1]
STOP = {"apartments", "apartment", "residency", "phase", "the", "by", "and", "layout", "enclave", "heights", "park"}
KEEP_TAGS = ("building", "landuse", "place", "amenity", "leisure", "tourism", "office", "name:en")


def norm(s):
    s = re.sub(r"[^a-z0-9 ]", " ", s.lower())
    return " ".join(w for w in s.split())


def toks(s):
    return [w for w in norm(s).split() if w not in STOP]


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.items = []  # (name, lon, lat, kind)

    def _add(self, o, lon, lat):
        nm = o.tags.get("name") or o.tags.get("name:en") or o.tags.get("alt_name")
        if not nm:
            return
        kind = o.tags.get("place") or o.tags.get("building") or o.tags.get("landuse") or o.tags.get("amenity") or o.tags.get("leisure") or "other"
        self.items.append((nm, lon, lat, kind))

    def node(self, n):
        if n.location.valid():
            self._add(n, n.location.lon, n.location.lat)

    def area(self, a):
        try:
            ring = next(iter(a.outer_rings()))
            xs = [p.lon for p in ring]; ys = [p.lat for p in ring]
            self._add(a, sum(xs) / len(xs), sum(ys) / len(ys))
        except Exception:
            pass


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.32 * math.cos(math.radians(a[1])), (a[1] - b[1]) * 110.574)


def main():
    h = H()
    h.apply_file(str(ROOT / "data/bengaluru-latest.osm.pbf"), locations=True)
    items = h.items
    print(len(items), "named OSM features", file=sys.stderr)
    by_tok = {}
    for it in items:
        for t in set(toks(it[0])):
            by_tok.setdefault(t, []).append(it)

    areas = [r for r in csv.DictReader(l for l in open(ROOT / "config/external/bengaluru_rent_areas.csv") if not l.startswith("#"))]
    soc = [r for r in csv.DictReader(l for l in open(ROOT / "config/external/bengaluru_rent_societies.csv") if not l.startswith("#"))]

    # area centroids from place nodes
    PLACES = {"suburb", "neighbourhood", "quarter", "locality", "village", "town", "hamlet", "city_block"}
    acent = {}
    for a in areas:
        key = norm(a["area"])
        cands = [it for it in items if it[3] in PLACES and norm(it[0]) in (key, key.replace(" layout", ""), key.replace(" road", ""))]
        if cands:
            acent[a["area"]] = (sum(c[1] for c in cands) / len(cands), sum(c[2] for c in cands) / len(cands), "osm_place:%d" % len(cands))

    out = []
    for s in soc:
        tk = toks(s["society"])
        if len(tk) == 0:
            out.append({**s, "lon": "", "lat": "", "match": "none", "osm_name": ""}); continue
        pool = None
        for t in sorted(tk, key=lambda t: len(by_tok.get(t, [])) or 1e9):
            if t in by_tok:
                pool = by_tok[t]; break
        best = None
        if pool:
            for it in pool:
                it_t = set(toks(it[0]))
                cover = len(set(tk) & it_t) / len(set(tk))
                extra = len(it_t - set(tk))
                if cover < 1.0:
                    continue
                if len(set(tk)) < 2 and norm(it[0]) != norm(s["society"]):
                    continue  # one generic word (e.g. 'Purva Park' -> 'purva') must match exactly
                score = (extra, 0)
                if best is None or score < best[0]:
                    best = (score, it)
        if best:
            nm, lon, lat, kind = best[1]
            out.append({**s, "lon": "%.5f" % lon, "lat": "%.5f" % lat, "match": "osm_exact" if norm(nm) == norm(s["society"]) else "osm_name_contains", "osm_name": nm})
        else:
            out.append({**s, "lon": "", "lat": "", "match": "none", "osm_name": ""})

    # reject matches too far from their area (wrong homonym) and fill area centroid fallback
    for a in areas:
        hits = [(float(o["lon"]), float(o["lat"])) for o in out if o["area"] == a["area"] and o["lon"]]
        if a["area"] not in acent and hits:
            acent[a["area"]] = (sum(x for x, _ in hits) / len(hits), sum(y for _, y in hits) / len(hits), "mean_of_society_hits:%d" % len(hits))
    for o in out:
        c = acent.get(o["area"])
        if o["lon"] and c and km((float(o["lon"]), float(o["lat"])), c) > 7:
            o["match"] += "_far_rejected"; o["lon"] = o["lat"] = ""

    (ROOT / "data/rent").mkdir(exist_ok=True)
    with open(ROOT / "data/rent/bengaluru_places.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["kind", "name", "area", "rent_2bhk", "lon", "lat", "match", "osm_name"])
        for a in areas:
            c = acent.get(a["area"])
            w.writerow(["area", a["area"], a["area"], a["rent_2bhk"], "%.5f" % c[0] if c else "", "%.5f" % c[1] if c else "", c[2] if c else "none", ""])
        for o in out:
            w.writerow(["society", o["society"], o["area"], o["rent_2bhk"], o["lon"], o["lat"], o["match"], o["osm_name"]])
    n = len(out); m = sum(1 for o in out if o["lon"])
    print("areas placed %d/%d; societies placed %d/%d" % (len(acent), len(areas), m, n))
    for a in areas:
        if a["area"] not in acent: print("  area unplaced:", a["area"])


main()
