"""Commercial (office / shop / warehouse) asking rent and sale rates per locality, from the scraped NoBroker listings (scripts/scrape_commercial.py).
Reads data/raw/scraped/*comm_*.jsonl (or paths given), writes web/data/<city>/commercial.json:
  city:  per type (office, shop, warehouse) and kind (rent INR/sqft/month, sale INR/sqft): n, median, p25, p75 for 'now' (live listings), 'vint' (by year the listing was first posted)
         and 'arch' (archived pages: what was live on the capture date), plus counts.
  areas: the same per named locality (the residential locality list), listings assigned to the nearest locality within 2.5 km; n < 3 means no figure is shown.
Asking prices, not closing prices; a listing posted in an earlier year and still live is a survivor, so 'vint' for old years is a weak signal (see notes in the file)."""
import json, sys, glob, argparse, collections, numpy as np
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT))
from traveltime.geo import Projection
LIM = {("rent", "office"): (8, 400), ("rent", "shop"): (8, 600), ("rent", "warehouse"): (3, 80), ("sale", "office"): (1500, 120000), ("sale", "shop"): (1500, 200000), ("sale", "warehouse"): (300, 40000)}
AREA = (60, 20000); MIN_N = 3; MAX_KM = 2.5

def q(v):
    v = np.asarray(v, float); return {"n": int(len(v)), "med": round(float(np.median(v)), 1), "p25": round(float(np.percentile(v, 25)), 1), "p75": round(float(np.percentile(v, 75)), 1)} if len(v) >= MIN_N else {"n": int(len(v))}

def load(paths):
    best = {}
    for p in paths:
        for l in open(p):
            try: r = json.loads(l)
            except ValueError: continue
            if r["type"] not in ("office", "shop", "warehouse") or not r.get("psf") or not r.get("area_sqft"): continue
            lo, hi = LIM[(r["kind"], r["type"])]
            if not (lo <= r["psf"] <= hi and AREA[0] <= r["area_sqft"] <= AREA[1]): continue
            key = (r["id"], r["capture"])
            best[key] = r
    return list(best.values())

def summarize(rows):
    out = {}
    for t in ("office", "shop", "warehouse"):
        for k in ("rent", "sale"):
            sub = [r for r in rows if r["type"] == t and r["kind"] == k]
            if not sub: continue
            live = {r["id"]: r for r in sub if r["capture"] == "live"}
            now = q([r["psf"] for r in live.values()])
            vint = {}; ids = {}
            for r in sub: ids.setdefault(r["id"], r)
            gy = collections.defaultdict(list)
            for r in ids.values():
                if r["listed"]: gy[r["listed"][:4]].append(r["psf"])
            vint = {y: q(v) for y, v in sorted(gy.items())}
            arch = {}
            for r in sub:
                if r["capture"] != "live": arch.setdefault(r["capture"][:4], []).append(r["psf"])
            out[f"{t}:{k}"] = {"now": now, "vint": {y: s for y, s in vint.items() if s["n"] >= MIN_N}, "arch": {y: q(v) for y, v in sorted(arch.items()) if len(v) >= MIN_N}}
    return out

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("files", nargs="*"); a = ap.parse_args()
    files = a.files or sorted(glob.glob(str(ROOT / f"data/raw/scraped/*comm_*{a.city}*.jsonl")) + glob.glob(str(ROOT / "data/raw/scraped/*comm_*.jsonl")))
    rows = [r for r in load(files) if r["city"] == a.city]; meta = json.load(open(ROOT / f"web/data/{a.city}/meta.json")); ll0 = meta["lonlat0"]; proj = Projection(ll0[0], ll0[1])
    rent = json.load(open(ROOT / f"web/data/{a.city}/rent.full.json")); names = [(x["name"], x["x"], x["y"]) for x in rent["areas"]]; ax = np.array([[n[1], n[2]] for n in names])
    ok = [r for r in rows if r.get("lat") and r.get("lng")]; xy = np.column_stack(proj.fwd(np.array([r["lng"] for r in ok]), np.array([r["lat"] for r in ok])))
    d = np.sqrt(((xy[:, None, :] - ax[None, :, :]) ** 2).sum(2)); j = d.argmin(1); dm = d.min(1)
    by = collections.defaultdict(list)
    for r, jj, dd in zip(ok, j, dm):
        if dd <= MAX_KM: by[names[jj][0]].append(r)
    areas = []
    for nm, x, y in names:
        s = summarize(by.get(nm, []))
        if s: areas.append({"name": nm, "x": x, "y": y, "n": len(by[nm]), "s": s})
    out = {"city": a.city, "unit": {"rent": "INR per sq ft per month (asking)", "sale": "INR per sq ft (asking)"}, "n_listings": len(rows), "n_assigned": sum(len(v) for v in by.values()), "city_stats": summarize(rows), "areas": areas,
           "sources": [{"id": "C2", "title": "MagicBricks commercial listings (own robots.txt-respecting collector, live result pages)", "url": "https://www.magicbricks.com/", "tier": "unlicensed_scraped"}, {"id": "C1", "title": "NoBroker commercial listings (own robots.txt-respecting collector; live pages and Internet Archive captures)", "url": "https://www.nobroker.in/", "tier": "unlicensed_scraped"}],
           "notes": ["Asking prices from listings, not registered deals.", "'now' = listings live when scraped. 'vint' groups every listing seen by the year it was first posted; older years contain only listings that stayed live, so read them as a weak trend. 'arch' = what archived pages showed on the capture date.",
                     f"Listings are assigned to the nearest residential locality within {MAX_KM} km; localities with fewer than {MIN_N} listings show no figure.", f"Filters: area {AREA[0]}-{AREA[1]} sq ft and plausible per sq ft ranges per type."]}
    json.dump(out, open(ROOT / f"web/data/{a.city}/commercial.json", "w"), separators=(",", ":"))
    print(a.city, "listings kept", len(rows), "assigned", out["n_assigned"], "areas with data", len(areas))
    for k, v in out["city_stats"].items(): print(" ", k, "now", v["now"], "vint", {y: s.get("med") for y, s in v["vint"].items()}, "arch", {y: s.get("med") for y, s in v["arch"].items()})
