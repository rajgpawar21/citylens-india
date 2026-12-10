"""Place rent localities (areas) on the map from OpenStreetMap place names, for every city in the master table.

Reads the locality names of flat_rent rows that have no coordinates (data/master/master_prices_full.csv) and matches them to
place=suburb/neighbourhood/locality/... nodes in data/<city>-latest.osm.pbf. Writes data/rent/<city>_areas.csv
(git-ignored: derived from the restricted full table). Nothing is placed silently: unmatched names are listed and dropped.
Usage: python scripts/rent_geocode_areas.py [city ...]
"""
import csv, re, sys, math
from pathlib import Path
import osmium
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PLACES = {"suburb": 0, "neighbourhood": 1, "quarter": 1, "locality": 2, "city_block": 2, "village": 3, "hamlet": 4, "town": 3, "station": 6}
DROP = (" layout", " nagar", " colony", " road", " extension", " ext", " sector", " phase", " stage", " area", " city")


def norm(s):
    s = re.sub(r"\(.*?\)", " ", str(s).lower()); s = re.sub(r"[^a-z0-9 ]", " ", s)
    return " ".join(s.split())


ALIAS = {"hinjewadi": "hinjawadi", "hinjawadi": "hinjewadi", "chikhali": "chikali", "banjara hills": "banjara hills road no 12"}


def variants(s):
    s = str(s); v = set()
    for part in {s, s.split(",")[0]}:   # 'Banjara Hills, Nh 9' -> also 'Banjara Hills'
        n = norm(part); v |= {n, n.replace(" ", ""), ALIAS.get(n, n)}
        for d in DROP:
            if n.endswith(d): v.add(n[: -len(d)].strip())
    return {x for x in v if x}
def _unused(s):
    n = norm(s); v = {n, n.replace(" ", "")}
    for d in DROP:
        if n.endswith(d): v.add(n[: -len(d)].strip())
    return v


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__(); self.items = []
    def node(self, n):
        p = n.tags.get("place")
        if p not in PLACES and n.location.valid() and n.tags.get("name") and (n.tags.get("railway") in ("station", "halt") or n.tags.get("highway") == "bus_stop" or n.tags.get("public_transport") == "station"):
            self.items.append((n.tags["name"], n.location.lon, n.location.lat, "station"))   # last resort: a station or stop with the locality's name
            return
        if p in PLACES and n.location.valid():
            for k in ("name", "name:en", "alt_name", "old_name"):
                if n.tags.get(k): self.items.append((n.tags[k], n.location.lon, n.location.lat, p))
    def area(self, a):
        p = a.tags.get("place")
        if p in PLACES:
            try:
                ring = next(iter(a.outer_rings())); xs = [q.lon for q in ring]; ys = [q.lat for q in ring]
                for k in ("name", "name:en", "alt_name"):
                    if a.tags.get(k): self.items.append((a.tags[k], sum(xs) / len(xs), sum(ys) / len(ys), p))
            except Exception: pass


def main(cities):
    f = pd.read_csv(ROOT / "data/master/master_prices_full.csv")
    r = f[(f.asset_class == "flat_rent") & f.lat.isna()]
    (ROOT / "data/rent").mkdir(exist_ok=True)
    for city in sorted(r.city.unique()):
        if cities and city not in cities: continue
        h = H(); h.apply_file(str(ROOT / f"data/{city}-latest.osm.pbf"), locations=True)
        idx = {}
        for nm, lon, lat, p in h.items:
            for v in variants(nm): idx.setdefault(v, []).append((PLACES[p], lon, lat))
        names = sorted(r[r.city == city].locality.unique()); out = []; miss = []
        for nm in names:
            c = [x for v in variants(nm) for x in idx.get(v, [])]
            if not c: miss.append(nm); continue
            c.sort(); best = [x for x in c if x[0] == c[0][0]]
            mlon = sorted(x[1] for x in best)[len(best) // 2]; mlat = sorted(x[2] for x in best)[len(best) // 2]
            out.append((nm, "%.5f" % mlon, "%.5f" % mlat, len(c)))
        with open(ROOT / f"data/rent/{city}_areas.csv", "w", newline="") as fh:
            w = csv.writer(fh); w.writerow(["name", "lon", "lat", "n_candidates"]); w.writerows(out)
        print(f"{city}: placed {len(out)}/{len(names)}; unplaced e.g. {miss[:6]}")


main(sys.argv[1:])
