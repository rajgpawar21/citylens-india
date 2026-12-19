"""Hyderabad rent listings with coordinates -> web/data/hyderabad/rent_listings.json (same row format as export_listings.py).
Inputs (git-ignored clones, see data/master/sources.csv):
  R29 azeem110201/House-Rent-Dataset hyd_v2.csv: NoBroker listings, lat/lon in `location`; undated, but locality medians match the 2021 rents already in the master table (Gachibowli 2 BHK Rs 20,000, Kondapur Rs 18,000), so dated 2021.
  R27 achuthofficial/KONU data/output/properties_all_sources.csv: NoBroker rent URLs ("-for-rent-in-") with lat/lon, YearMonth 2026.
Usage: python scripts/export_listings_hyderabad.py <House-Rent-Dataset dir> <KONU dir>"""
import json, math, re, sys
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; KL, KE = 110.574, 111.320
title = lambda s: re.sub(r"\s+", " ", str(s).replace("-", " ").replace("_", " ")).strip().title()
meta = json.load(open(ROOT / "web/data/hyderabad/meta.json")); lon0, lat0 = meta["lonlat0"]; kx = KE * math.cos(math.radians(lat0))
cells = json.load(open(ROOT / "web/data/hyderabad/cells.json")); import numpy as np
xs, ys = np.array(cells["x"], float), np.array(cells["y"], float); X0, X1, Y0, Y1 = xs.min() - 3, xs.max() + 3, ys.min() - 3, ys.max() + 3
rows, seen = [], set()
a = pd.read_csv(Path(sys.argv[1]) / "hyd_v2.csv", low_memory=False)
a = a[a.type_bhk.isin(["BHK1", "BHK2", "BHK3"]) & a.rent_amount.between(2000, 500000) & a.location.notna()]
for r in a.itertuples():
    try: lat, lon = (float(v) for v in str(r.location).split(","))
    except Exception: continue
    k = ("R29", str(r.id))
    if k in seen: continue
    seen.add(k); rows.append((lat, lon, int(r.type_bhk[-1]), int(r.rent_amount), "2021", title(r.propertyTitle.split(" in ")[-1] if " in " in str(r.propertyTitle) else r.locality)[:48], "R29"))
k = pd.read_csv(Path(sys.argv[2]) / "data/output/properties_all_sources.csv", low_memory=False)
k = k[k.URL.astype(str).str.contains("-for-rent-in-", regex=False) & k.Latitude.notna() & k.Longitude.notna() & k.Price_INR.between(2000, 500000) & k.BHK.astype(str).isin(["1", "2", "3"])]
pat = re.compile(r"/([0-9a-f]{20,})/")
for r in k.itertuples():
    m = pat.search(str(r.URL)); key = ("R27", m.group(1) if m else str(r.URL))
    if key in seen: continue
    seen.add(key); ym = str(r.YearMonth); y = re.search(r"(20\d\d)", ym); rows.append((float(r.Latitude), float(r.Longitude), int(r.BHK), int(r.Price_INR), y.group(1) if y else "2026", title(r.Locality)[:48], "R27"))
out = []
for lat, lon, bhk, rent, posted, name, src in rows:
    x, y = round((lon - lon0) * kx, 2), round((lat - lat0) * KL, 2)
    if X0 <= x <= X1 and Y0 <= y <= Y1: out.append([x, y, bhk, rent, posted, name, src])
SRC = {"R29": "NoBroker Hyderabad listings, repo azeem110201/House-Rent-Dataset (undated; dated 2021 from rent levels)", "R27": "NoBroker Hyderabad rent listings, repo achuthofficial/KONU (2026 crawls)"}
json.dump({"city": "hyderabad", "fields": ["x", "y", "bhk", "rent", "posted", "name", "src"], "sources": SRC, "rows": out}, open(ROOT / "web/data/hyderabad/rent_listings.json", "w"), separators=(",", ":"))
print("hyderabad", len(out), {s: sum(1 for o in out if o[6] == s) for s in SRC})
