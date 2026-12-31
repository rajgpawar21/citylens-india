#!/usr/bin/env python3
"""MagicBricks flat SALE listings (data/raw/scraped/mbresi_*.jsonl, kind=sale) -> master_prices_full.csv rows, source R35 (flat_buy, median asking price per sq ft per locality and year).
Per locality: median price per sq ft, 25th and 75th percentile, number of listings (notes '<n> properties', read by export_buy), centre = median listing coordinates. Localities need >= MIN_N listings.
Locality names go through config/locality_aliases.json ('same') so name variants join. Re-running replaces all R35 rows. Then run scripts/export_buy.py <city>."""
import csv, json, os, sys, glob, collections, statistics as st
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; P = ROOT / "data/master/master_prices_full.csv"; MIN_N = int(os.environ.get("MIN_N", "3"))
alias = json.load(open(ROOT / "config/locality_aliases.json")).get("same", {})
rows = []; seen = set()
for f in sorted(glob.glob(str(ROOT / "data/raw/scraped/mbresi_*.jsonl"))):
    for l in open(f):
        if '"kind": "sale"' not in l: continue
        r = json.loads(l)
        if r["id"] in seen or not r.get("psf") or not r.get("lat"): continue
        seen.add(r["id"]); rows.append(r)
G = collections.defaultdict(list)
for r in rows:
    loc = alias.get(r["city"], {}).get(r["locality"], r["locality"]); G[(r["city"], loc, r["seen"][:4])].append(r)
old = list(csv.DictReader(open(P))); cols = list(old[0].keys()); keep = [r for r in old if r["source_id"] != "R35"]; new = []
def q(v, p): v = sorted(v); return v[min(len(v) - 1, int(p * (len(v) - 1) + .5))]
for (city, loc, yr), g in sorted(G.items()):
    if len(g) < MIN_N: continue
    ps = [r["psf"] for r in g]; lat = st.median(float(r["lat"]) for r in g); lon = st.median(float(r["lng"]) for r in g)
    new.append(dict(city=city, locality=loc, lat=round(lat, 4), lon=round(lon, 4), asset_class="flat_buy", metric="median_asking_price_per_sqft", unit="INR/sqft", value=round(st.median(ps)), value_low=round(q(ps, .25)), value_high=round(q(ps, .75)),
                    period=yr, year=yr, basis="median of MagicBricks asking prices (live)", source_id="R35", licence_tier="unlicensed_scraped", quality="D", imputed=0, impute_method="", notes=f"{len(g)} properties"))
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(keep); w.writerows(new)
print(f"{len(rows)} sale listings -> {len(new)} locality-year rows (R35)")
