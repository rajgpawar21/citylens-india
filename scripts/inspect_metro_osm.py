"""List what OSM calls the metro in a city extract, and check config/metro/<city>.yaml against it.
Usage: python scripts/inspect_metro_osm.py <city>        (needs data/<city>-latest.osm.pbf; reads scan_margin from config/cities.yaml)
Prints (1) metro way names with counts, (2) station node names, (3) names in the yaml's `stations`/`station_open` that OSM does not have.
Paste the output back if names do not match: fix the yaml spellings, not the code."""
import collections
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from traveltime.osm_scan import scan_pbf  # noqa: E402

city = sys.argv[1]
cfg = yaml.safe_load(open(ROOT / "config" / "cities.yaml"))["cities"][city]
sc = scan_pbf(str(ROOT / cfg["snapshots"][0]["pbf"]), tuple(cfg["scan_margin"]), bool(cfg.get("scan_metro_stops")))
print("METRO WAYS (name: count)")
for k, v in collections.Counter(n for n, _s, _c in sc.metro_ways).most_common():
    print(f"  {k!r}: {v}")
nodes = sorted({n for n, _x, _y in sc.metro_nodes})
print(f"\nSTATION NODES ({len(nodes)} names)")
print("  " + " | ".join(nodes))
norm = lambda t: "".join(ch for ch in t.lower() if ch.isalnum())
have = {norm(n) for n in nodes}
m = yaml.safe_load(open(ROOT / "config" / "metro" / f"{city}.yaml"))
print("\nIN YAML BUT NOT IN OSM (fix these spellings)")
for ln in m["lines"]:
    for n in sorted(set(ln.get("stations") or []) | set(ln.get("station_open") or {})):
        if norm(n) not in have:
            print(f"  {ln['id']}: {n}")
