"""Add dated public rent history to data/master/master_prices_full.csv (idempotent; replaces earlier R30/R31 rows).
 R30 Anarock published micro-market rents (standard 2BHK ~1,000 sq ft, INR/month): 2019 (CXOToday/Hans India, 13-17 Feb 2023), 2022 and 2023 (Anarock via Estrade 20 Apr 2023 and Punekar News 9-11 Nov 2023).
     Year convention: 2022 = end-2022 where published else Q1 2022; 2023 = 9M 2023 where published else Q1 2023. Coordinates are approximate locality centres.
 R31 anurodhmohapatra/Bengaluru-House-Rent-Prediction House_Data_Bangalore.csv (NoBroker listings, undated; median rent matches the 2021 level, dated 2021).
Usage: python scripts/master_add_rent_history.py <Bengaluru-House-Rent-Prediction dir>"""
import csv, sys
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; P = ROOT / "data/master/master_prices_full.csv"
# city, locality, lat, lon, {year: (value, period note)}
A = [
 ("bengaluru", "Sarjapur Road", 12.910, 77.687, {2019: (21000, "2019"), 2022: (24000, "end-2022"), 2023: (30500, "9M 2023")}),
 ("bengaluru", "Whitefield", 12.9698, 77.7500, {2019: (19000, "2019"), 2022: (22500, "end-2022"), 2023: (29400, "9M 2023")}),
 ("bengaluru", "Thanisandra Main Road", 13.0560, 77.6310, {2022: (21000, "Q1 2022"), 2023: (26000, "Q1 2023")}),
 ("bengaluru", "Marathahalli", 12.9553, 77.6984, {2022: (22500, "Q1 2022"), 2023: (28000, "Q1 2023")}),
 ("hyderabad", "Hitech City", 17.4482, 78.3786, {2019: (23000, "2019"), 2022: (24600, "end-2022"), 2023: (28500, "9M 2023")}),
 ("hyderabad", "Gachibowli", 17.4401, 78.3489, {2019: (22000, "2019"), 2022: (23400, "end-2022"), 2023: (29000, "9M 2023")}),
 ("hyderabad", "Kondapur", 17.4650, 78.3566, {2022: (21500, "Q1 2022"), 2023: (24000, "Q1 2023")}),
 ("delhi_ncr", "Sohna Road Gurgaon", 28.4100, 77.0420, {2019: (25000, "2019"), 2022: (28500, "end-2022"), 2023: (31500, "9M 2023")}),
 ("delhi_ncr", "Sector 150 Noida", 28.4380, 77.4930, {2019: (15500, "2019"), 2022: (19000, "end-2022"), 2023: (21500, "9M 2023")}),
 ("delhi_ncr", "Dwarka", 28.5921, 77.0460, {2019: (19500, "2019"), 2022: (22000, "end-2022"), 2023: (25000, "9M 2023")}),
 ("pune", "Hinjewadi", 18.5912, 73.7389, {2019: (17500, "2019"), 2022: (21000, "end-2022"), 2023: (24500, "9M 2023")}),
 ("pune", "Wagholi", 18.5806, 73.9833, {2019: (14000, "2019"), 2022: (17000, "end-2022"), 2023: (20000, "9M 2023")}),
 ("pune", "Baner", 18.5607, 73.7783, {2022: (18500, "Q1 2022"), 2023: (23000, "Q1 2023")}),
]
COLS = ["city","locality","lat","lon","asset_class","metric","unit","value","value_low","value_high","period","year","basis","source_id","licence_tier","quality","imputed","impute_method","notes"]
def row(city, loc, lat, lon, metric, v, lo, hi, yr, basis, sid, tier, q, notes):
    return dict(city=city, locality=loc, lat=lat, lon=lon, asset_class="flat_rent", metric=metric, unit="INR/month", value=v, value_low=lo, value_high=hi, period=yr, year=yr, basis=basis, source_id=sid, licence_tier=tier, quality=q, imputed=0, impute_method="", notes=notes)
new = []
for c, l, la, lo, ys in A:
    for y, (v, per) in ys.items():
        new.append(row(c, l, la, lo, "median_2bhk_rent", v, "", "", y, "Anarock published micro-market average, standard 2BHK ~1,000 sq ft", "R30", "copyright_research", "C", f"Anarock {per}; area average not a listing median"))
d = pd.read_csv(Path(sys.argv[1]) / "House_Data_Bangalore.csv"); d["r"] = pd.to_numeric(d["Rent(Rs)"], errors="coerce")
d = d[d.BHK.isin([1, 2, 3]) & d.r.between(2000, 300000) & d.Latitude.between(12.7, 13.3) & d.Longitude.between(77.3, 77.9) & d.Address.notna() & (d.Address.astype(str).str.strip().str.len() > 2) & ~d.Address.astype(str).str.lower().isin(["nan", "none", "na", "null"])]
for (a, b), g in d.groupby([d.Address.str.strip().str.title(), "BHK"]):
    if len(g) < 5: continue
    new.append(row("bengaluru", a, round(float(g.Latitude.median()), 5), round(float(g.Longitude.median()), 5), f"median_{int(b)}bhk_rent", round(float(g.r.median())), round(float(g.r.quantile(.1))), round(float(g.r.quantile(.9))), 2021, "median of NoBroker listings (undated dump, dated 2021 from rent level)", "R31", "unlicensed_scraped", "D", f"{len(g)} listings"))
old = list(csv.DictReader(open(P))); cols = list(old[0].keys())
keep = [r for r in old if r["source_id"] not in ("R30", "R31")]
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(keep + [{k: r.get(k, "") for k in cols} for r in new])
print("added", len(new), {s: sum(1 for r in new if r["source_id"] == s) for s in ("R30", "R31")})
