"""Ingest data/raw/scraped/*.jsonl into data/master/master_prices_full.csv as R32 (Housing.com) / R33 (NoBroker) rent rows, one row per (city, locality, BHK, year) with >= 3 listings.
The year is the capture year (Wayback) or fetch year (live). Localities are placed at the lat/lon of the same-named locality already in the master table (median of its rows); unmatched names are skipped and counted.
Tier unlicensed_scraped, quality D. Idempotent. Usage: python scripts/master_add_scraped.py"""
import os
import csv, json, re
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; P = ROOT / "data/master/master_prices_full.csv"
SID = {"housing": "R32", "nobroker": "R33", "magicbricks": "R36"}
def clean(s):   # URL slugs carry noise such as "banashankari bangalore for rs 8000"
    s = re.sub(r"\b(for|at|rs|inr)\b.*$", "", str(s).lower()); s = re.sub(r"\b(bangalore|bengaluru|pune|hyderabad|delhi|gurgaon|gurugram|noida|ghaziabad|faridabad|greater noida|secunderabad|rent|flat|apartment|house)\b", " ", s)
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()
norm = clean
MINL = int(os.environ.get("MIN_LISTINGS", "3"))   # listings needed for one (site, locality, size, year) median
L = [json.loads(l) for f in (ROOT / "data/raw/scraped").glob("*.jsonl") if "_sale_" not in f.name and "_trends_" not in f.name and "comm_" not in f.name for l in open(f) if '"kind": "sale"' not in l]   # sale and price-trend files belong to scripts/buy_intake.py
if not L: raise SystemExit("no scraped files yet")
old = list(csv.DictReader(open(P))); cols = list(old[0].keys()); keep = [r for r in old if r["source_id"] not in SID.values()]
m = pd.DataFrame(keep); m = m[m.lat.astype(str).ne("") & m.lat.notna()].copy(); m["lat"] = pd.to_numeric(m.lat, errors="coerce"); m["lon"] = pd.to_numeric(m.lon, errors="coerce"); m = m.dropna(subset=["lat", "lon"]); m["k"] = m.locality.map(norm)
gz = m.groupby(["city", "k"])[["lat", "lon"]].median()
AI = json.load(open(ROOT / "config/locality_geo_ai.json"))["places"]   # AI-estimated and independently cross-checked centres (config/locality_geo_ai.json)
df = pd.DataFrame(L).drop_duplicates("url"); df = df[df.seen.notna() & df.seen.astype(str).str[:4].str.isdigit()].copy(); df["year"] = df.seen.str[:4].astype(int); df["k"] = df.locality.map(norm); new = []; skipped = 0
for (site, city, k, b, y), g in df.groupby(["site", "city", "k", "bhk", "year"]):
    if len(g) < MINL: continue
    if not k: continue
    la, lo = gz.loc[(city, k)] if (city, k) in gz.index else ((AI.get(city, {}).get(k, {}).get("lat", ""), AI.get(city, {}).get(k, {}).get("lon", "")))   # no coordinates yet: scripts/rent_geocode_areas.py places it from OpenStreetMap names, unmatched names are dropped there
    new.append(dict(city=city, locality=k.title(), lat=round(la, 5) if la != "" else "", lon=round(lo, 5) if lo != "" else "", asset_class="flat_rent", metric=f"median_{int(b)}bhk_rent", unit="INR/month", value=round(float(g.rent.median())), value_low=round(float(g.rent.quantile(.1))), value_high=round(float(g.rent.quantile(.9))),
                    period=y, year=y, basis=f"median of {site} listings ({g['mode'].iloc[0]})", source_id=SID[site], licence_tier="unlicensed_scraped", quality="D", imputed=0, impute_method="", notes=f"{len(g)} listings"))
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(keep + [{k: r.get(k, "") for k in cols} for r in new])
print("added", len(new), "rows;", sum(1 for r in new if r["lat"] == ""), "without coordinates (to be placed by rent_geocode_areas.py)")
