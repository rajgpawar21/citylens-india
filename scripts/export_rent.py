"""Export the master table's flat_rent rows to web/data/<city>/rent.json (areas + societies, by year, in the cells.json km frame).

  python scripts/export_rent.py            # PUBLIC build: master_prices.csv only (gov_public / crowd_unverified / own / public_filing). This is what gets committed and deployed.
  python scripts/export_rent.py --full     # LOCAL build: master_prices_full.csv incl. restricted tiers -> web/data/<city>/rent.full.json (git-ignored, never deploy)
Areas without coordinates are placed with data/rent/<city>_areas.csv (scripts/rent_geocode_areas.py, --full only). Societies at the same spot are merged by averaging."""
import json, math, re, sys
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]
KL, KE = 110.574, 111.320
PREF = {"R3": 0, "R1": 1, "R8": 3, "R26": 4, "R23": 3, "R25": 3, "R22": 5}
FULL = "--full" in sys.argv
AREA_M = {"median_1bhk_rent": "r1", "median_2bhk_rent": "r2", "median_3bhk_rent": "r3", "quoted_2bhk_rent_mid": "r2", "rent_implied_1000sqft": "r2"}
norm = lambda s: " ".join(re.sub(r"[^a-z0-9 ]", " ", re.sub(r"\(.*?\)", " ", str(s).lower())).split())
df = pd.read_csv(ROOT / ("data/master/master_prices_full.csv" if FULL else "data/master/master_prices.csv"))
df = df[df.asset_class == "flat_rent"]
srcs = pd.read_csv(ROOT / "data/master/sources.csv").set_index("id")
for city in sorted(df.city.unique()):
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; kx = KE * math.cos(math.radians(lat0))
    xy = lambda lon, lat: (round((lon - lon0) * kx, 2), round((lat - lat0) * KL, 2))
    geo = {}
    gp = ROOT / f"data/rent/{city}_areas.csv"
    if FULL and gp.exists():
        g = pd.read_csv(gp); geo = {norm(r["name"]): (r.lon, r.lat) for _, r in g.iterrows()}
    d = df[df.city == city]; areas = {}; socs = {}
    for _, r in d.iterrows():
        y = int(r.year); notes = str(r.notes)
        if r.metric == "society_median_2bhk_rent":
            if pd.isna(r.lat): continue
            k = (round(r.lon, 5), round(r.lat, 5)); s = socs.setdefault(k, {"names": [], "area": notes.split(" · ")[0] if "·" in notes else "", "v": {}, "lon": r.lon, "lat": r.lat})
            s["names"].append(r.locality); s["v"].setdefault(y, []).append(r.value); continue
        if r.metric not in AREA_M: continue
        k = norm(r.locality); a = areas.setdefault(k, {"name": r.locality, "lon": r.lon if pd.notna(r.lon) else None, "lat": r.lat if pd.notna(r.lat) else None, "s": {}, "pins": None})
        if a["lon"] is None and k in geo: a["lon"], a["lat"] = geo[k]
        m = re.match(r"(\d+) pins", notes)
        if m: a["pins"] = int(m.group(1))
        e = a["s"].setdefault((y, r.source_id), {"src": r.source_id, "implied": r.metric == "rent_implied_1000sqft" or bool(r.imputed), "v": {}}); e["v"].setdefault(AREA_M[r.metric], []).append(r.value)
    A = []
    for a in areas.values():
        if a["lon"] is None: continue
        x, y = xy(float(a["lon"]), float(a["lat"]))
        best = {}   # one source per area-year: bengaluru.rent first, then Anarock, then the rest (never mix sources inside a year)
        for (yr, sid), e in a["s"].items():
            if yr not in best or PREF.get(sid, 9) < PREF.get(best[yr][0], 9): best[yr] = (sid, e)
        s = {str(yr): {**{k: round(float(pd.Series(v).median())) for k, v in e["v"].items()}, "src": e["src"], **({"implied": 1} if e["implied"] else {})} for yr, (sid, e) in sorted(best.items())}
        A.append({"name": a["name"], "x": x, "y": y, "pins": a["pins"] or 0, "s": s})
    S = []
    for s in socs.values():
        x, y = xy(float(s["lon"]), float(s["lat"]))
        S.append({"name": " / ".join(dict.fromkeys(s["names"])), "area": s["area"], "x": x, "y": y, "s": {str(yr): {"r2": round(sum(v) / len(v))} for yr, v in sorted(s["v"].items())}})
    years = sorted({int(y) for a in A for y in a["s"]} | {int(y) for t in S for y in t["s"]})
    used = sorted({e["src"] for a in A for e in a["s"].values()})
    out = {"city": city, "full": FULL, "years": years, "areas": A, "societies": S,
           "sources": {i: {"title": srcs.loc[i, "source"], "url": srcs.loc[i, "url"], "tier": srcs.loc[i, "licence_tier"], "basis": "tenant-reported median" if i == "R3" else "see sources.csv"} for i in used if i in srcs.index}}
    p = ROOT / f"web/data/{city}/{'rent.full.json' if FULL else 'rent.json'}"
    json.dump(out, open(p, "w"), separators=(",", ":"), default=str)
    print(city, "years", years, "areas", len(A), "societies", len(S))
