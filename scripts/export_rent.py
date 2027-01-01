"""Export the master table's flat_rent rows to web/data/<city>/rent.json (areas + societies, by year, in the cells.json km frame).

  python scripts/export_rent.py            # PUBLIC build: master_prices.csv only (gov_public / crowd_unverified / own / public_filing). This is what gets committed and deployed.
  python scripts/export_rent.py --full     # LOCAL build: master_prices_full.csv incl. restricted tiers -> web/data/<city>/rent.full.json (git-ignored, never deploy)
Areas without coordinates are placed with data/rent/<city>_areas.csv (scripts/rent_geocode_areas.py, --full only). Societies at the same spot are merged by averaging."""
import json, math, re, sys
from pathlib import Path
import pandas as pd
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
ROOT = Path(__file__).resolve().parents[1]
KL, KE = 110.574, 111.320
PREF = {"R3": 0, "R31": 2, "R32": 2, "R33": 2, "R30": 4, "R1": 1, "R8": 3, "R26": 4, "R23": 3, "R25": 3, "R22": 5}
FULL = "--full" in sys.argv
AREA_M = {"median_1bhk_rent": "r1", "median_2bhk_rent": "r2", "median_3bhk_rent": "r3", "quoted_2bhk_rent_mid": "r2", "rent_implied_1000sqft": "r2"}
norm = lambda s: " ".join(re.sub(r"[^a-z0-9 ]", " ", re.sub(r"\(.*?\)", " ", str(s).lower())).split())
import difflib


def merge_duplicates(A):
    """One dot per place: spelling variants and prefix names (Hinjawadi / Hinjewadi, Talegaon / Talegaon Dabhade) within 1 km are merged; years are unioned."""
    A = sorted(A, key=lambda a: -len(a["s"])); out = []
    for a in A:
        na = norm(a["name"])
        for q in out:
            nq = norm(q["name"])
            near = math.hypot(a["x"] - q["x"], a["y"] - q["y"]) < 1.0
            if near and (difflib.SequenceMatcher(None, na, nq).ratio() >= 0.85 or na.startswith(nq + " ") or nq.startswith(na + " ")):
                for yr, e in a["s"].items(): q["s"].setdefault(yr, e)
                q["pins"] = max(q["pins"], a["pins"]); break
        else: out.append(a)
    return out


df = pd.read_csv(ROOT / ("data/master/master_prices_full.csv" if FULL else "data/master/master_prices.csv"))
df = df[df.asset_class == "flat_rent"]
srcs = pd.read_csv(ROOT / "data/master/sources.csv").set_index("id")
def ward_rollup(city, A, lon0, lat0, kx):
    """Per ward and year: [areas with data, median 2 BHK rent, mean gap vs the fitted model (fraction, None if no model)]. Index = position in wards.json."""
    wp = ROOT / f"web/data/{city}/wards.json"
    if not wp.exists(): return {}
    from shapely.geometry import Polygon, Point; from shapely.strtree import STRtree
    W = json.load(open(wp))["wards"]; polys = [[Polygon(r) for r in w["r"]] for w in W]; flat = [(i, q) for i, ps in enumerate(polys) for q in ps]; tree = STRtree([q for _, q in flat]); acc = {}
    for a in A:
        pt = Point(lon0 + a["x"] / kx, lat0 + a["y"] / KL); hit = [flat[j][0] for j in tree.query(pt) if flat[j][1].contains(pt)]
        if not hit: continue
        for yr, e in a["s"].items():
            v2 = e.get("r2") or e.get("d2")   # observed 2 BHK, else the 2 BHK derived from the area's other sizes
            if v2: acc.setdefault(hit[0], {}).setdefault(yr, []).append((v2, e.get("ex")))
    out = {}
    for i, ys in acc.items():
        out[str(i)] = {yr: [len(v), round(float(np.median([r for r, _ in v]))), (round(float(np.mean([r / x - 1 for r, x in v if x])), 3) if any(x for _, x in v) else None)] for yr, v in ys.items()}
    return out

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
            continue   # society medians are not exported: too few (Bengaluru 2026, Hyderabad 2021 only) to show or to train on; they stay in the master table
            k = (round(r.lon, 5), round(r.lat, 5)); s = socs.setdefault(k, {"names": [], "area": notes.split(" · ")[0] if "·" in notes else "", "v": {}, "lon": r.lon, "lat": r.lat})
            s["names"].append(r.locality); s["v"].setdefault(y, []).append(r.value); continue
        if r.metric not in AREA_M: continue
        k = norm(r.locality); a = areas.setdefault(k, {"name": r.locality, "lon": r.lon if pd.notna(r.lon) else None, "lat": r.lat if pd.notna(r.lat) else None, "s": {}, "pins": None})
        if a["lon"] is None and k in geo: a["lon"], a["lat"] = geo[k]
        m = re.match(r"(\d+) pins", notes)
        if m: a["pins"] = int(m.group(1))
        e = a["s"].setdefault((y, r.source_id), {"src": r.source_id, "implied": r.metric == "rent_implied_1000sqft" or bool(r.imputed), "v": {}}); e["v"].setdefault(AREA_M[r.metric], []).append(r.value)
    MODEL = None; mp = ROOT / f"config/price_model/{city}.json"
    if FULL and mp.exists() and json.load(open(mp)).get("sizes"):   # a model without the size block is from before the all-size model: skipped until scripts/price_model_sizes.py has run
        MODEL = json.load(open(mp)); SZ = MODEL.get("sizes"); PM = pm.load(city); PM["feats"] = MODEL["features"]; mw = np.array([MODEL["weights"][k] for k in MODEL["features"]])
    if MODEL and MODEL.get("nonlinear"):
        import price_model_blend as pb; expected = pb.make_expected(city, MODEL)   # ridge/HistGB blend, refitted deterministically
    else:
      def expected(xv, yv, year):   # ln-model expected 2 BHK rent for a point and rent year, or None
        if not MODEL or str(year) not in MODEL["fe"]: return None
        i = pm.cell_of(PM, xv, yv); z = pm.zfeat(PM, i, pm.prox_year(PM, int(year))); return round(math.exp(MODEL["fe"][str(year)] + float(z @ mw)))
    A = []
    for a in areas.values():
        if a["lon"] is None: continue
        x, y = xy(float(a["lon"]), float(a["lat"]))
        best = {}   # one source per area-year: bengaluru.rent first, then Anarock, then the rest (never mix sources inside a year)
        for (yr, sid), e in a["s"].items():
            if yr not in best or PREF.get(sid, 9) < PREF.get(best[yr][0], 9): best[yr] = (sid, e)
        s = {str(yr): {**{k: round(float(pd.Series(v).median())) for k, v in e["v"].items()}, "src": e["src"], **({"implied": 1} if e["implied"] else {})} for yr, (sid, e) in sorted(best.items())}
        for yr, e in s.items():
            ex = expected(x, y, yr)
            if not ex or e.get("implied"): continue
            e["ex"] = ex   # 2 BHK expected from location (kept under this name for older readers)
            seen = {b: e["r%d" % b] for b in (1, 2, 3) if e.get("r%d" % b)}; ex_b = {b: ex * math.exp(pm.offset(SZ["offsets"], yr, b)) for b in (1, 2, 3)}
            for b in (1, 2, 3): e["x%d" % b] = round(ex_b[b])   # expected rent of each size from location alone
            if seen:   # area effect from the sizes that ARE reported here, shrunk towards 0 (price_model_sizes.py): fills the sizes nobody reported
                res = [math.log(v / ex_b[b]) for b, v in seen.items()]; sd = [SZ["noise_sd"][str(b)] for b in seen]; tau = SZ["tau"]
                u = sum(r_ / q ** 2 for r_, q in zip(res, sd)) / (1 / tau ** 2 + sum(1 / q ** 2 for q in sd)); u = max(-math.log(4), min(math.log(4), u)); e["u"] = round(u, 3)   # an estimate never strays beyond 4x the location-only expectation (ultra-prime areas such as Jor Bagh)
                for b in (1, 2, 3):
                    if b not in seen: e["d%d" % b] = round(ex_b[b] * math.exp(u))
        A.append({"name": a["name"], "x": x, "y": y, "pins": a["pins"] or 0, "s": s})
    A = merge_duplicates(A)
    S = []
    for s in socs.values():
        x, y = xy(float(s["lon"]), float(s["lat"]))
        S.append({"name": " / ".join(dict.fromkeys(s["names"])), "area": s["area"], "x": x, "y": y, "s": {str(yr): {"r2": round(sum(v) / len(v)), **({"ex": expected(x, y, yr)} if expected(x, y, yr) else {})} for yr, v in sorted(s["v"].items())}})
    years = sorted({int(y) for a in A for y in a["s"]} | {int(y) for t in S for y in t["s"]})
    used = sorted({e["src"] for a in A for e in a["s"].values()})
    mdl = None if not MODEL else {"weights": MODEL["weights"], "cv_r2": MODEL["cv_r2_fundamentals"], "feature_set": MODEL.get("feature_set"), "n_features": len(MODEL["features"]), "cv_by_feature_set": MODEL.get("cv_by_feature_set"), "equal_weight_r2": MODEL["r2_equal_weight_composite"], "n_obs": MODEL["n_obs"], "years": sorted(MODEL["fe"]), "growth_test": MODEL.get("growth_test"), "nested_cv_r2": MODEL["cv_r2_fundamentals"], "stable": [k for k, v in ((MODEL.get("validation") or {}).get("weight_stability_ridge") or {}).items() if v["sign_agree"] >= 0.9], "growth_null": (MODEL.get("validation") or {}).get("growth_vs_noise_null"), "sizes": MODEL.get("sizes")}
    wstats = ward_rollup(city, A, lon0, lat0, kx)
    out = {"city": city, "full": FULL, "model": mdl, "years": years, "areas": A, "societies": S, "ward_stats": wstats,
           "sources": {i: {"title": srcs.loc[i, "source"], "url": srcs.loc[i, "url"], "tier": srcs.loc[i, "licence_tier"], "basis": "tenant-reported median" if i == "R3" else "see sources.csv"} for i in used if i in srcs.index}}
    p = ROOT / f"web/data/{city}/{'rent.full.json' if FULL else 'rent.json'}"
    json.dump(out, open(p, "w"), separators=(",", ":"), default=str)
    print(city, "years", years, "areas", len(A), "societies", len(S))
