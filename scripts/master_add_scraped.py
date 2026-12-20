"""Ingest data/raw/scraped/*.jsonl into data/master/master_prices_full.csv as R32 (Housing.com) / R33 (NoBroker) rent rows, one row per (city, locality, BHK, year) with >= 3 listings.
The year is the capture year (Wayback) or fetch year (live). Localities are placed at the lat/lon of the same-named locality already in the master table (median of its rows); unmatched names are skipped and counted.
Tier unlicensed_scraped, quality D. Idempotent. Usage: python scripts/master_add_scraped.py"""
import csv, json, re
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; P = ROOT / "data/master/master_prices_full.csv"
SID = {"housing": "R32", "nobroker": "R33"}
norm = lambda s: re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()
L = [json.loads(l) for f in (ROOT / "data/raw/scraped").glob("*.jsonl") for l in open(f)]
if not L: raise SystemExit("no scraped files yet")
old = list(csv.DictReader(open(P))); cols = list(old[0].keys()); keep = [r for r in old if r["source_id"] not in SID.values()]
m = pd.DataFrame(keep); m = m[m.lat.astype(str).ne("") & m.lat.notna()].copy(); m["lat"] = pd.to_numeric(m.lat, errors="coerce"); m["lon"] = pd.to_numeric(m.lon, errors="coerce"); m = m.dropna(subset=["lat", "lon"]); m["k"] = m.locality.map(norm)
gz = m.groupby(["city", "k"])[["lat", "lon"]].median()
df = pd.DataFrame(L); df["year"] = df.seen.str[:4].astype(int); df["k"] = df.locality.map(norm); new = []; skipped = 0
for (site, city, k, b, y), g in df.groupby(["site", "city", "k", "bhk", "year"]):
    if len(g) < 3: continue
    if (city, k) not in gz.index: skipped += len(g); continue
    la, lo = gz.loc[(city, k)]
    new.append(dict(city=city, locality=g.locality.iloc[0], lat=round(la, 5), lon=round(lo, 5), asset_class="flat_rent", metric=f"median_{int(b)}bhk_rent", unit="INR/month", value=round(float(g.rent.median())), value_low=round(float(g.rent.quantile(.1))), value_high=round(float(g.rent.quantile(.9))),
                    period=y, year=y, basis=f"median of {site} listings ({g['mode'].iloc[0]})", source_id=SID[site], licence_tier="unlicensed_scraped", quality="D", imputed=0, impute_method="", notes=f"{len(g)} listings"))
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(keep + [{k: r.get(k, "") for k in cols} for r in new])
print("added", len(new), "rows; listings skipped for unmatched locality:", skipped)
