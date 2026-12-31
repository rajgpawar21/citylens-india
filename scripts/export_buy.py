"""Flat purchase prices per locality and year -> web/data/<city>/buy.json (for the Buy tab).
Reads data/master/master_prices_full.csv rows with asset_class flat_buy and unit INR/sqft:
  median_asking_price_per_sqft / quoted_price  -> price for any size ("a")
  median_{1,2,3}bhk_price_per_sqft             -> price by size
Adds, for every area-year, the 2 BHK rent nearby (reported or estimated from web/data/<city>/rent.full.json) and the gross yield
(12 x rent / (price per sqft x typical 2 BHK area)). Nothing is invented: an area-year without a nearby rent has no yield.
Run after export_rent.py --full. Usage: python scripts/export_buy.py [city ...]"""
import json, math, re, sys
from pathlib import Path
import numpy as np, pandas as pd
ROOT = Path(__file__).resolve().parents[1]; KL, KE = 110.574, 111.320; CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
SQFT2 = 1000          # typical 2 BHK built-up area used to turn price per sq ft into a price (Anarock quotes use the same 1,000 sq ft)
NEAR_KM = 2.0
PRIORITY = {"R27": 0, "R35": 0.5, "R34": 1, "R1": 2}   # KONU median asking (Hyderabad 2025-26), Housing.com price-trend average, Anarock quoted price
M = re.compile(r"median_(\d)bhk_price_per_sqft")

def rent_near(R, x, y, yr):
    v = []
    for a in R["areas"]:
        s = a["s"].get(str(yr))
        if not s or math.hypot(a["x"] - x, a["y"] - y) > NEAR_KM: continue
        r = s.get("r2") or s.get("d2")
        if r: v.append(r)
    if len(v) >= 2 or (len(v) == 1): return float(np.median(v)), "local", len(v)
    best = None
    for a in R["areas"]:
        s = a["s"].get(str(yr)); d = math.hypot(a["x"] - x, a["y"] - y)
        if s and s.get("ex") and d <= 4 and (best is None or d < best[0]): best = (d, s["ex"])
    return (float(best[1]), "model", 1) if best else (None, None, 0)

def build(city, df=None):
    m = pd.read_csv(ROOT / "data/master/master_prices_full.csv", low_memory=False) if df is None else df
    m = m[(m.city == city) & (m.asset_class == "flat_buy") & (m.unit == "INR/sqft")].copy()
    if m.empty: print(city, ": no purchase prices yet"); return None
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; kx = KE * math.cos(math.radians(lat0))
    rp = ROOT / f"web/data/{city}/rent.full.json"; R = json.load(open(rp)) if rp.exists() else {"areas": []}
    m = m.dropna(subset=["lat", "lon", "year"]); m["bh"] = m.metric.map(lambda s: (M.match(s).group(1) if M.match(s) else "a")); m = m[m.bh.notna()]
    A = {}
    for (loc, yr, bh), g in m.groupby(["locality", "year", "bh"]):
        g = g.assign(_p=g.source_id.map(PRIORITY).fillna(9)).sort_values("_p"); g = g[g._p == g._p.iloc[0]]   # one source per area-year, never an average across sources
        r0 = g.iloc[0]; a = A.setdefault(loc, {"name": loc, "x": round((r0.lon - lon0) * kx, 2), "y": round((r0.lat - lat0) * KL, 2), "p": {}, "srcs": set()})
        e = a["p"].setdefault(str(int(yr)), {}); v = float(g.value.mean())
        nt = str(g.notes.iloc[0]); mm = re.search(r"(\d+) properties", nt) or re.match(r"(\d+)", nt); n = int(mm.group(1)) if mm else None   # listings behind the figure (Housing: properties on the page; KONU: listings)
        e[bh] = round(v)
        if bh == "a":
            if g.value_low.notna().any(): e["lo"] = round(float(g.value_low.mean())); e["hi"] = round(float(g.value_high.mean()))
            if n: e["n"] = n
        a["srcs"].add(r0.source_id)
    for a in A.values():   # an average cannot lie outside its own listing range: such a record contradicts itself (a bad parse or mixed pages), so drop that area-year
        a["p"] = {y: e for y, e in a["p"].items() if not ("lo" in e and "hi" in e and e.get("a") and not (e["lo"] <= e["a"] <= e["hi"]))}
    A = {k: a for k, a in A.items() if a["p"]}
    out = []
    for a in A.values():
        for yr, e in a["p"].items():
            ps = e.get("2") or e.get("a")
            if not ps: continue
            r, how, k = rent_near(R, a["x"], a["y"], yr)
            if r:
                yl = 12 * r / (ps * SQFT2) * 100
                if 0.3 <= yl <= 15: e["r2"] = round(r); e["rs"] = how; e["yl"] = round(yl, 2)   # outside 0.3-15% the price or the nearby rent is not credible: no yield rather than a wrong one
        a["srcs"] = sorted(a["srcs"]); out.append(a)
    yrs = sorted({int(y) for a in out for y in a["p"]})
    d = {"city": city, "years": yrs, "sqft2": SQFT2, "areas": sorted(out, key=lambda a: a["name"]),
         "notes": "Asking (listing) prices per sq ft, not registered sale prices. Yield = 12 x nearby 2 BHK rent / (price per sq ft x 1,000 sq ft), gross, before costs and vacancy. rs=local: median rent of areas within 2 km; rs=model: the rent model's location-only expectation.",
         "sources": sorted({s for a in out for s in a["srcs"]})}
    (ROOT / f"web/data/{city}/buy.json").write_text(json.dumps(d, separators=(",", ":"))); print(f"{city}: {len(out)} areas, years {yrs} -> buy.json"); return d

if __name__ == "__main__":
    for c in (sys.argv[1:] or CITIES): build(c)
