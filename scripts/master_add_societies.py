"""Societies layer for Hyderabad: named housing societies with >= 3 two-BHK listings in the same year, from the listing points already exported
to web/data/hyderabad/rent_listings.json (sources R29 2021, R27 2026; both restricted 'unlicensed_scraped' tier, so only the git-ignored full master table gets them).
Listing names look like "Mantri Celestia, Nanakramguda"; text before the first comma is the society, after it the area. Generic labels are dropped.
Writes society_median_2bhk_rent rows to data/master/master_prices_full.csv (idempotent). Then run export_rent.py --full."""
import csv, json, math, re, statistics as st, collections
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; P = ROOT / "data/master/master_prices_full.csv"
GENERIC = re.compile(r"^(standalone|sb\b|apartment|independent|individual|house|villa$|flat|gated|building|residential|na$|nil|none|my home$)|^\W*$|^\d+$", re.I)
meta = json.load(open(ROOT / "web/data/hyderabad/meta.json")); lon0, lat0 = meta["lonlat0"]; KX = 111.32 * math.cos(math.radians(lat0)); KL = 110.574
rows = json.load(open(ROOT / "web/data/hyderabad/rent_listings.json"))["rows"]
g = collections.defaultdict(list)
for x, y, b, rent, posted, name, src in rows:
    if b != 2 or ", " not in name and "," not in name: continue
    soc, area = [s.strip() for s in name.split(",", 1)]
    soc = re.sub(r"\s+", " ", soc).strip(" .-")
    if len(soc) < 4 or GENERIC.match(soc): continue
    g[(soc.lower(), posted or "", src)].append((x, y, rent, soc, area))
new = []
for (k, yr, src), v in g.items():
    if len(v) < 3 or not yr: continue
    xs, ys = st.median(a[0] for a in v), st.median(a[1] for a in v)
    if max(abs(a[0] - xs) for a in v) > 3 or max(abs(a[1] - ys) for a in v) > 3: continue   # same name in different places: skip
    rent = [a[2] for a in v]; area = collections.Counter(a[4] for a in v).most_common(1)[0][0]
    new.append({"city": "hyderabad", "locality": v[0][3], "lat": round(lat0 + ys / KL, 5), "lon": round(lon0 + xs / KX, 5), "asset_class": "flat_rent", "metric": "society_median_2bhk_rent", "unit": "INR/month",
                "value": round(st.median(rent)), "value_low": round(sorted(rent)[int(.1 * (len(rent) - 1))]), "value_high": round(sorted(rent)[int(.9 * (len(rent) - 1))]), "period": yr, "year": yr, "basis": "median of listings in the society",
                "source_id": src, "licence_tier": "unlicensed_scraped", "quality": "D", "imputed": 0, "impute_method": "", "notes": f"{area} · {len(v)} listings"})
old = list(csv.DictReader(open(P))); cols = list(old[0].keys())
keep = [r for r in old if not (r["city"] == "hyderabad" and r["metric"] == "society_median_2bhk_rent")]
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(keep + new)
print("societies added", len(new), collections.Counter(r["year"] for r in new))
