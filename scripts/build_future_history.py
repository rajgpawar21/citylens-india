#!/usr/bin/env python3
"""Turn OSM history snapshots (scripts/collect_osm_history.py) into a development timeline: web/data/<city>/future_history.json.
Each object gets first_year = the first snapshot it appears in (upper bound on when it was built: mapping lags construction) and last_year;
'before' = true when it is already in the first snapshot (built earlier than the history window).
usage: build_future_history.py --city pune [--in path_to_jsonl ...]"""
import json, sys, argparse, glob, collections
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--in", dest="inp", nargs="*"); a = ap.parse_args()
files = a.inp or sorted(glob.glob(str(ROOT / "data/raw/scraped/osmhist_*.jsonl")))
rows = [json.loads(l) for f in files for l in open(f) if l.strip()]; rows = [r for r in rows if r["city"] == a.city]
if not rows: raise SystemExit("no rows")
years = sorted({r["year"] for r in rows}); obj = {}
for r in rows:
    k = (r["cat"], r["type"], r["id"]); o = obj.setdefault(k, {"cat": r["cat"], "name": r["name"], "lat": r["lat"], "lng": r["lng"], "first": r["year"], "last": r["year"], "tags": r["tags"]})
    o["first"] = min(o["first"], r["year"]); o["last"] = max(o["last"], r["year"]); o["name"] = o["name"] or r["name"]
out = []; 
for o in obj.values():
    t = o["tags"]; sd = t.get("start_date") or t.get("opening_date")
    out.append({"c": o["cat"], "n": o["name"], "la": o["lat"], "ln": o["lng"], "y0": o["first"], "y1": o["last"], "before": o["first"] == years[0], "gone": o["last"] < years[-1], "sd": sd or ""})
by = collections.Counter((o["c"], o["y0"]) for o in out if not o["before"])
DISCLAIMER = "Don't read these years as construction dates. The counts partly show when people mapped things in OpenStreetMap: mapping drives and bulk imports create jumps, and new buildings are often mapped months or years after they open. Treat a year as 'on the map by then'. Transport dates come from official sources where we have them."
doc = {"city": a.city, "disclaimer": DISCLAIMER, "snapshots": years, "note": "y0 = first snapshot year in which the object is in OpenStreetMap (upper bound on build year); before = already mapped in the first snapshot; sd = mapped start_date tag if any", "objects": out, "appeared_by_year": {f"{c}:{y}": n for (c, y), n in sorted(by.items())}}
p = ROOT / f"web/data/{a.city}/future_history.json"; json.dump(doc, open(p, "w"), ensure_ascii=False, separators=(",", ":")); print(len(out), "objects ->", p, "| appeared after first snapshot:", sum(by.values()))
