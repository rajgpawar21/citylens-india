"""Individual rent listings that carry real coordinates -> web/data/<city>/rent_listings.json (rows: x, y, bhk, rent, posted, name, source).
Local inputs (git-ignored clones, see data/master/sources.csv): R25/R28 Bengaluru, R23 Pune + Delhi. Only the fields needed to place and describe the dot
are kept (no URL, description, contact or listing id). Usage: python scripts/export_listings.py <ext4 dir> <UrbanNest train.csv>"""
import json, math, re, sys
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; KL, KE = 110.574, 111.320
ext4, urban = Path(sys.argv[1]), sys.argv[2]
SRC = {"R25": "NoBroker listings, repo sarweshshah/blr-rental-map", "R28": "Bengaluru renter copilot dataset", "R23": "UrbanNest listings (undated dump, c. 2025-26)"}
title = lambda s: re.sub(r"\s+", " ", str(s).replace("-", " ").replace("_", " ")).strip().title()


def write(city, rows):
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; kx = KE * math.cos(math.radians(lat0)); out = []
    for lat, lon, bhk, rent, posted, name, src in rows:
        out.append([round((lon - lon0) * kx, 2), round((lat - lat0) * KL, 2), int(bhk), int(rent), posted, name[:48], src])
    json.dump({"city": city, "fields": ["x", "y", "bhk", "rent", "posted", "name", "src"], "sources": SRC, "rows": out}, open(ROOT / f"web/data/{city}/rent_listings.json", "w"), separators=(",", ":"))
    print(city, len(out))


# Bengaluru: NoBroker listings with coordinates (detail enrichment joined to first-seen date and the rent/BHK/locality in the URL) + copilot dataset
fs = json.load(open(ext4 / "blr-rental-map/data/cache/first_seen.json")); en = json.load(open(ext4 / "blr-rental-map/data/cache/nobroker_detail_enrichment.json"))
pat = re.compile(r"/property/(\d)-bhk-[a-z-]+-for-rent-in-(.+?)-bangalore-for-rs-(\d+)/([0-9a-f]+)")
seen = {}
for u, dt in fs.items():
    m = pat.search(u)
    if m and m.group(4) in en and en[m.group(4)].get("latitude"):
        e = en[m.group(4)]; seen[m.group(4)] = (e["latitude"], e["longitude"], int(m.group(1)), int(m.group(3)), str(dt)[:7], title(e.get("buildingName") or m.group(2)), "R25")
c = pd.read_csv(ext4 / "bengaluru-renter-copilot/dashboards/powerbi/data/listings.csv")
for _, r in c.dropna(subset=["lat", "lon", "bhk_int", "rent_monthly"]).iterrows():
    k = re.search(r"/([0-9a-f]{20,})/", str(r.source_url)); k = k.group(1) if k else "c%s" % r.listing_id
    if k not in seen: seen[k] = (r.lat, r.lon, r.bhk_int, r.rent_monthly, str(r.first_seen_at)[:7], title(r.locality), "R28")
write("bengaluru", [v for v in seen.values() if 1 <= v[2] <= 3 and 2000 <= v[3] <= 500000])
u = pd.read_csv(urban); u = u[(u.BHK == 1) & u.rooms_num.between(1, 3) & u.price.between(2000, 500000)]
for city, nm in (("pune", "Pune"), ("delhi_ncr", "Delhi")):
    g = u[u.city == nm]; write(city, [(r.latitude, r.longitude, r.rooms_num, r.price, "", title(r.location), "R23") for r in g.itertuples()])
