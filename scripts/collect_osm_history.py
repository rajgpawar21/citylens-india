#!/usr/bin/env python3
"""Development timeline from OpenStreetMap history (Overpass "attic" queries with [date:...]).
For every year snapshot, fetch the objects of each development category in the city bbox; an object's first snapshot year is the
year it appeared IN THE MAP (an upper bound for when it was built: mapping lags construction, and early years are less complete).
Polite: one query at a time, delay between queries, robots.txt checked once, stops on repeated 429/5xx. No login, nothing bypassed.
usage: collect_osm_history.py --city pune --years 2015,2019,2023,2026 [--cats a,b] [--delay 12] [--trial]
Output: data/raw/scraped/osmhist_live.jsonl  rows {city,year,cat,type,id,lat,lng,name,tags}"""
import json, sys, time, argparse, urllib.request, urllib.parse, urllib.error, re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / "scripts")); import scrape_rent as sr
CATS = {
 "industrial_land": 'nwr["landuse"="industrial"]', "commercial_land": 'nwr["landuse"="commercial"]', "retail_land": 'nwr["landuse"="retail"]',
 "office_building": 'nwr["building"~"^(office|commercial)$"]', "industrial_building": 'nwr["building"="industrial"]', "it_park": 'nwr["name"~"IT Park|Infotech|Info Park|Tech Park|SEZ|Software Park|Business Park|Commerz|Cybercity",i]',
 "mall": 'nwr["shop"="mall"]', "hospital": 'nwr["amenity"="hospital"]', "university": 'nwr["amenity"~"^(university|college)$"]',
 "metro_station": 'nwr["railway"="station"]["station"="subway"]', "rail_station": 'nwr["railway"="station"]', "metro_line": 'way["railway"~"^(subway|light_rail)$"]',
 "flyover": 'way["bridge"="yes"]["highway"~"^(motorway|trunk|primary|secondary)$"]', "expressway": 'way["highway"~"^(motorway|trunk)$"]', "airport_terminal": 'nwr["aeroway"~"^(terminal|aerodrome)$"]',
 "apartments": 'nwr["building"="apartments"]["name"]', "under_construction": 'nwr["construction"]', "proposed": 'nwr["proposed"]',
}
ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--years", default="2015,2019,2023,2026"); ap.add_argument("--cats", default=""); ap.add_argument("--delay", type=float, default=12)
ap.add_argument("--trial", action="store_true"); ap.add_argument("--max_minutes", type=int, default=300); a = ap.parse_args()
import yaml
bb = yaml.safe_load(open(ROOT / "config/cities.yaml"))["cities"][a.city]["bbox"]; W, S, E, N = bb
cats = [c for c in (a.cats.split(",") if a.cats else CATS)]; years = [int(y) for y in a.years.split(",")]
if a.trial: cats = cats[:4]; years = years[:2]
EP = "https://overpass-api.de/api/interpreter"
if not sr.allowed(EP): raise SystemExit("robots.txt refuses the Overpass endpoint; stopping")
out = sr.OUT; out.mkdir(parents=True, exist_ok=True); f = open(out / "osmhist_live.jsonl", "w"); t0 = time.time(); bad = 0; n = 0
for y in years:
    for c in cats:
        if time.time() - t0 > a.max_minutes * 60 or bad >= 5: print("stopping:", "time" if bad < 5 else "repeated errors"); break
        q = f'[out:json][timeout:120][date:"{y}-01-01T00:00:00Z"];({CATS[c]}({S},{W},{N},{E}););out center tags qt;'
        req = urllib.request.Request(EP + "?data=" + urllib.parse.quote(q), headers={"User-Agent": sr.UA})
        time.sleep(a.delay)
        try:
            d = json.loads(urllib.request.urlopen(req, timeout=180).read()); bad = 0
        except Exception as e:
            bad += 1; print(y, c, "error", str(e)[:80]); continue
        k = 0
        for el in d.get("elements", []):
            ctr = el.get("center") or el; t = el.get("tags", {})
            if "lat" not in ctr: continue
            keep = {x: t[x] for x in ("name", "landuse", "building", "railway", "highway", "construction", "proposed", "opening_date", "start_date", "operator", "height", "building:levels") if x in t}
            f.write(json.dumps({"city": a.city, "year": y, "cat": c, "type": el["type"], "id": el["id"], "lat": round(ctr["lat"], 5), "lng": round(ctr["lon"], 5), "name": t.get("name", ""), "tags": keep}, ensure_ascii=False) + "\n"); k += 1
        n += k; print(y, c, k, flush=True)
print("rows", n)
