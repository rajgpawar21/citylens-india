"""Add Hyderabad rent medians from two public listing dumps to data/master/master_prices_full.csv (restricted tiers never go in the public file).
  R29 azeem110201/House-Rent-Dataset hyd_v2.csv (NoBroker, dated 2021 from rent levels) and R27 achuthofficial/KONU NoBroker rent URLs (2026).
One row per (locality, BHK) with at least 5 listings; lat/lon are the median of the listings. Idempotent: earlier R29 rows and R27 rent rows are replaced.
Usage: python scripts/master_add_hyderabad.py <House-Rent-Dataset dir> <KONU dir>"""
import csv, re, sys
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; P = ROOT / "data/master/master_prices_full.csv"
title = lambda s: re.sub(r"\s+", " ", str(s).replace("-", " ").replace("_", " ")).strip().title()

def rows_from(df, loc, bhk, price, lat, lon, year, sid, basis):
    out = []
    for (l, b), g in df.groupby([loc, bhk]):
        if len(g) < 5 or not str(l).strip(): continue
        out.append({"city": "hyderabad", "locality": title(l), "lat": round(float(g[lat].median()), 5), "lon": round(float(g[lon].median()), 5), "asset_class": "flat_rent", "metric": f"median_{int(b)}bhk_rent", "unit": "INR/month",
                    "value": round(float(g[price].median())), "value_low": round(float(g[price].quantile(.1))), "value_high": round(float(g[price].quantile(.9))), "period": year, "year": year, "basis": basis, "source_id": sid,
                    "licence_tier": "unlicensed_scraped", "quality": "D", "imputed": 0, "impute_method": "", "notes": f"{len(g)} listings"})
    return out

a = pd.read_csv(Path(sys.argv[1]) / "hyd_v2.csv", low_memory=False); a = a[a.type_bhk.isin(["BHK1", "BHK2", "BHK3"]) & a.rent_amount.between(2000, 500000) & a.location.notna()].copy()
ll = a.location.astype(str).str.split(",", expand=True); a["lat"] = pd.to_numeric(ll[0], errors="coerce"); a["lon"] = pd.to_numeric(ll[1], errors="coerce"); a = a.dropna(subset=["lat", "lon"]); a["b"] = a.type_bhk.str[-1].astype(int)
a = a[a.lat.between(17, 18) & a.lon.between(78, 79)]
new = rows_from(a, "locality", "b", "rent_amount", "lat", "lon", "2021", "R29", "median of NoBroker listings (undated dump, dated 2021 from rent levels)")
k = pd.read_csv(Path(sys.argv[2]) / "data/output/properties_all_sources.csv", low_memory=False)
k = k[k.URL.astype(str).str.contains("-for-rent-in-", regex=False) & k.Latitude.notna() & k.Price_INR.between(2000, 500000) & k.BHK.astype(str).isin(["1", "2", "3"])].copy(); k["b"] = k.BHK.astype(int)
k = k[k.YearMonth.astype(str).str.contains("2026") | k.YearMonth.isna()]
new += rows_from(k, "Locality", "b", "Price_INR", "Latitude", "Longitude", "2026", "R27", "median of NoBroker rent listings (2026 crawls)")
old = list(csv.DictReader(open(P))); cols = list(old[0].keys())
keep = [r for r in old if r["source_id"] != "R29" and not (r["source_id"] == "R27" and r["asset_class"] == "flat_rent")]
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(keep + new)
print("removed", len(old) - len(keep), "added", len(new), {s: sum(1 for r in new if r["source_id"] == s) for s in ("R29", "R27")})
