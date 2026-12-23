"""Ingest scraped Housing.com price-trend pages (data/raw/scraped/housing_trends_*.jsonl) into data/master/master_prices_full.csv as source R34 purchase prices.
One row per (city, locality, year): average listing price per sq ft (all sizes: the pages carry no BHK split).
  - Older page layout (2018-19 captures) carries a quarterly history 2013-2018: each year's value is the mean of its quarters ("N quarters").
  - Newer layout gives one point value at capture: the capture year's value is the median of the captures in that year ("N captures").
  - When both exist for a year the quarterly mean wins (it uses more data).
Placement reuses the locality coordinates of the same-named rent area already in the master table (or config/locality_geo_ai.json); unplaced names are counted and written to data/raw/scraped/unplaced_buy.csv.
value_low / value_high = the page's price range per sq ft (median of captures), notes = "N properties; yoy x%". Tier unlicensed_scraped, quality D. Idempotent. Usage: python scripts/buy_intake.py"""
import csv, json, re, sys
from pathlib import Path
import numpy as np, pandas as pd
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(Path(__file__).resolve().parent))
P = ROOT / "data/master/master_prices_full.csv"; SID = "R34"; METRIC = "avg_listing_price_per_sqft"
def clean(s):
    s = re.sub(r"\b(for|at|rs|inr)\b.*$", "", str(s).lower()); s = re.sub(r"\b(bangalore|bengaluru|pune|hyderabad|delhi|gurgaon|gurugram|noida|ghaziabad|faridabad|greater noida|secunderabad|new|nagar)\b", " ", s)
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()
def strict(s): return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", str(s).lower())).strip()
files = [f for f in (ROOT / "data/raw/scraped").glob("housing_trends_*.jsonl")]
L = [json.loads(l) for f in files for l in open(f)]
if not L: raise SystemExit("no trend files")
old = list(csv.DictReader(open(P))); cols = list(old[0].keys()); keep = [r for r in old if r["source_id"] != SID]
m = pd.DataFrame([r for r in keep if r["lat"] not in ("", None)]); m["lat"] = pd.to_numeric(m.lat, errors="coerce"); m["lon"] = pd.to_numeric(m.lon, errors="coerce"); m = m.dropna(subset=["lat", "lon"])
m["k1"] = m.locality.map(strict); m["k2"] = m.locality.map(clean)
g1 = m.groupby(["city", "k1"])[["lat", "lon"]].median(); g2 = m.groupby(["city", "k2"])[["lat", "lon"]].median()
AI = json.load(open(ROOT / "config/locality_geo_ai.json"))["places"]
import yaml
sys.path.insert(0, str(ROOT / "scripts"))
from rent_geocode_areas import H, variants, PLACES
BB = {k: v["bbox"] for k, v in yaml.safe_load(open(ROOT / "config/cities.yaml"))["cities"].items()}
def inbox(city, lat, lon):
    b = BB[city]; return b[0] - .05 <= lon <= b[2] + .05 and b[1] - .05 <= lat <= b[3] + .05   # bbox order west, south, east, north
_osm = {}
def osm_index(city):   # OpenStreetMap place names -> (rank, lon, lat); cached because reading a city extract takes about a minute
    if city in _osm: return _osm[city]
    cf = ROOT / f"data/external_cache/osm_places_{city}.json"
    if cf.exists(): idx = json.load(open(cf))
    else:
        h = H(); h.apply_file(str(ROOT / f"data/{city}-latest.osm.pbf"), locations=True); idx = {}
        for nm, lon, lat, p in h.items:
            for v in variants(nm): idx.setdefault(v, []).append((PLACES[p], lon, lat))
        json.dump(idx, open(cf, "w"))
    _osm[city] = idx; return idx
SUBC = {"gurgaon": (28.4595, 77.0266), "gurugram": (28.4595, 77.0266), "noida": (28.5355, 77.3910), "greater_noida": (28.4744, 77.5040), "ghaziabad": (28.6692, 77.4538), "faridabad": (28.4089, 77.3178), "new_delhi": (28.6139, 77.2090), "delhi": (28.6139, 77.2090)}
def subcity(url):
    m = re.search(r"_(greater_noida|new_delhi|gurgaon|gurugram|noida|ghaziabad|faridabad|delhi)-P", url or "", re.I); return m.group(1).lower() if m else None
def pick(city, cands, sub):
    """Choose one OSM candidate. Same names recur (Sector 45, Ashok Nagar): use the sub-city named in the page URL, and refuse when candidates are more than 4 km apart and nothing disambiguates."""
    if sub in SUBC: la0, lo0 = SUBC[sub]; return min(cands, key=lambda t: (t[2] - la0) ** 2 + (t[1] - lo0) ** 2)
    if max(abs(a[1] - b[1]) + abs(a[2] - b[2]) for a in cands for b in cands) > 0.04: return None
    return min(cands)
def place(city, name, sub=None):
    """-> (lat, lon, locality, how). how: exact (same-named rent area), osm (OpenStreetMap place), parent (a known locality named inside it, e.g. '3rd Phase JP Nagar' -> JP Nagar)."""
    for g, k in ((g1, strict(name)), (g2, clean(name))):
        if k and (city, k) in g.index:
            la, lo = g.loc[(city, k)]; return (la, lo, name, "exact")
    for k in (strict(name), clean(name)):
        a = AI.get(city, {}).get(k)
        if a and a.get("lat") not in ("", None): return (a["lat"], a["lon"], name, "exact")
    idx = osm_index(city)
    for v in sorted(variants(name), key=len, reverse=True):
        c = [t for t in idx.get(v, []) if inbox(city, t[2], t[1])]
        if c:
            t = pick(city, c, sub)
            if t: return (t[2], t[1], name, "osm")
            return None
    toks = strict(name).split(); best = None
    for n in range(len(toks) - 1, 0, -1):   # longest trailing or leading run of words that names a known locality
        for i in (len(toks) - n, 0):
            cand = " ".join(toks[i:i + n])
            if len(cand) < 5: continue
            if (city, cand) in g1.index: la, lo = g1.loc[(city, cand)]; return (la, lo, cand.title(), "parent")
            c = [t for t in idx.get(cand, []) if inbox(city, t[2], t[1])]
            if c and best is None:
                t = pick(city, c, sub)
                if t: best = (t[2], t[1], cand.title(), "parent")
    return best
rows = []   # city, place, year, psf, n, lo, hi, yoy, kind; place carries its sub-city in Delhi NCR so Sector 45 (Gurgaon) and Sector 45 (Noida) stay apart
for r in L:
    cap = int(str(r["seen"])[:4]); sub = subcity(r.get("url")) if r["city"] == "delhi_ncr" else None; base = dict(city=r["city"], place=r["place"] + (f" ({sub.replace('_', ' ').title()})" if sub else ""), sub=sub, np=r.get("nprops"), lo=r.get("lo"), hi=r.get("hi"), yoy=r.get("yoy"))
    if r.get("series"):
        by = {}
        for y, mo, v in r["series"]: by.setdefault(int(y), []).append(v)
        for y, v in by.items(): rows.append({**base, "year": y, "psf": float(np.mean(v)), "kind": "q", "n": len(v), "lo": None, "hi": None, "yoy": None})
    rows.append({**base, "year": cap, "psf": float(r["psf"]), "kind": "p", "n": 1})
SUBN = {(r['city'], r['place']): r['sub'] for r in rows}
df = pd.DataFrame(rows); per = []; unplaced = {}; how = {}
for (city, pl, yr), g in df.groupby(["city", "place", "year"]):
    q = g[g.kind == "q"]; use = q if len(q) else g[g.kind == "p"]
    if (city, pl) not in how: how[(city, pl)] = place(city, re.sub(r" \(.*\)$", "", pl), SUBN.get((city, pl)))
    pos = how[(city, pl)]
    if pos is None: unplaced[(city, pl)] = unplaced.get((city, pl), 0) + 1; continue
    per.append(dict(city=city, place=pl, loc=pos[2], lat=pos[0], lon=pos[1], how=pos[3], year=int(yr), psf=float(use.psf.median()), lo=use.lo.dropna().median(), hi=use.hi.dropna().median(), yoy=use.yoy.dropna().median(),
                    nprop=use.np.dropna().median(), q=int(q.n.max()) if len(q) else 0, caps=len(use)))
pf = pd.DataFrame(per); new = []
for (city, loc, yr), g in pf.groupby(["city", "loc", "year"]):
    sub = g.place.nunique(); nprop = g.nprop.dropna()
    note = (f"{int(g.q.max())} quarters" if g.q.max() else f"{int(g.caps.sum())} captures") + (f"; {int(nprop.sum())} properties" if len(nprop) else "") + (f"; yoy {g.yoy.dropna().median():+.1f}%" if g.yoy.notna().any() else "") + (f"; median of {sub} sub-areas" if sub > 1 else "") + ("; placed at the parent locality" if (g.how == "parent").all() else "")
    new.append(dict(city=city, locality=loc, lat=round(float(g.lat.median()), 5), lon=round(float(g.lon.median()), 5), asset_class="flat_buy", metric=METRIC, unit="INR/sqft", value=round(float(g.psf.median())),
        value_low=round(float(g.lo.median())) if g.lo.notna().any() else "", value_high=round(float(g.hi.median())) if g.hi.notna().any() else "", period=int(yr), year=int(yr), basis="average listing price per sq ft, Housing.com price-trend page (Wayback capture)",
        source_id=SID, licence_tier="unlicensed_scraped", quality="D", imputed=0, impute_method="", notes=note))
with open(P, "w", newline="") as f:
    w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(keep + [{k: r.get(k, "") for k in cols} for r in new])
pd.DataFrame([{"city": c, "place": p, "years": n} for (c, p), n in sorted(unplaced.items())]).to_csv(ROOT / "data/raw/scraped/unplaced_buy.csv", index=False)
hw = pd.Series([v[3] for v in how.values() if v]).value_counts().to_dict()
print(f"{len(new)} locality-years written; placement {hw}; unplaced names {len(unplaced)} of {len(how)} -> data/raw/scraped/unplaced_buy.csv")
for c in sorted({r['city'] for r in new}):
    pr = [r for r in new if r["city"] == c]; print(f"  {c}: {len(pr)} rows, {len({r['locality'] for r in pr})} localities, years {sorted({r['year'] for r in pr})}")
