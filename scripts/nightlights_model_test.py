"""Does night-light LEVEL and CHANGE improve the rent model? Honest test: same grouped (by area) cross-validation as price_model.py, with the city's own best feature set,
with and without three night-light features of the assembly constituency (AC) a map area sits in (nearest AC centre if outside every polygon):
  nl_level   ln(1+ mean radiance) in the rent year (Chen VIIRS-scale, 1992-2025; 2026 uses 2025)
  nl_chg5    ln of radiance in the rent year / 5 years earlier (past change only, so an improvement should lift and a decline lower the rent)
  nl_chg5_x  same change, only when it is negative (lets decline have its own slope)
Also: does nl change in the 5 years BEFORE the first rent year predict LATER rent growth (areas with two or more rent years)?
Usage: python scripts/nightlights_model_test.py  -> config/nightlights_model_test.json"""
import json, math, sys
from pathlib import Path
import numpy as np, geopandas as gpd
from scipy.spatial import cKDTree
from scipy.stats import spearmanr
sys.path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
from build_geodata_points import to_xy
from shapely.geometry import Point
ROOT = pm.ROOT; CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]

def nl_lookup(city):
    R = json.load(open(ROOT / f"web/data/{city}/restricted/nightlights.json")); fx = to_xy(city); acs = R["acs"]
    g = gpd.read_parquet(ROOT / "data/external_cache/Susewind_Assembly_Constituencies_2014.parquet"); g = g[g.geometry.notna()]
    polys = []
    for a in acs:
        m = g[(g.state == a["state"]) & (g.ac_name == a["name"])]
        polys.append(m.geometry.iloc[0] if len(m) else None)
    xy = np.array([[a["x"], a["y"]] for a in acs]); tree = cKDTree(xy)
    lon0, lat0 = json.load(open(ROOT / f"web/data/{city}/meta.json"))["lonlat0"]; kx = pm.np.cos(np.radians(lat0)) * 111.320
    def which(x, y):
        pt = Point(lon0 + x / kx, lat0 + y / 110.574)
        for i, p in enumerate(polys):
            if p is not None and p.contains(pt): return i
        return int(tree.query([x, y])[1])
    return acs, which

def nl_feats(a, year):
    yrs = a["years"]; v = dict(zip(yrs, a["chen"])); y = min(year, 2025); p = v.get(y), v.get(y - 5)
    if not p[0] or not p[1] or p[0] <= 0 or p[1] <= 0: return None
    c = math.log(p[0] / p[1]); return [math.log1p(p[0]), c, min(c, 0.0)]

def run(city):
    M = pm.load(city); rs = pm.rows(city, M); cnt = {}
    for r in rs: cnt[r["year"]] = cnt.get(r["year"], 0) + 1
    ys = [y for y in cnt if cnt[y] >= 12]; rs = [r for r in rs if r["year"] in ys]
    acs, which = nl_lookup(city); R = json.load(open(ROOT / f"web/data/{city}/rent.full.json")); loc = {pm._key(a["name"]): which(a["x"], a["y"]) for a in R["areas"]}
    mj = json.load(open(ROOT / f"config/price_model/{city}.json")); best = mj["feature_set"]; allf = list(M["feats"]); idx = [allf.index(f) for f in mj["features"] if f in allf]
    base, ext = [], []
    for r in rs:
        f = nl_feats(acs[loc[r["area"]]], r["year"])
        if f is None: continue
        z = r["z"][idx]; base.append({**r, "z": z}); ext.append({**r, "z": np.r_[z, f]})
    out = {"city": city, "n_obs": len(base), "n_acs": len(acs), "feature_set": best, "n_areas": len({r["area"] for r in base}), "n_distinct_acs_used": len(set(loc.values()))}
    out["cv_r2_base"] = round(pm.cv_r2(base, False, rep=4), 3)
    for name, cols in (("level", [0]), ("change", [1, 2]), ("level+change", [0, 1, 2])):
        n0 = len(base[0]["z"]); e = [{**r, "z": np.r_[r["z"][:n0], r["z"][n0:][cols]]} for r in ext]
        out[f"cv_r2_plus_{name}"] = round(pm.cv_r2(e, False, rep=4), 3)
    out["cv_r2_nl_only"] = round(pm.cv_r2([{**r, "z": r["z"][-3:]} for r in ext], False, rep=4), 3)
    Xd, yd, yr, _ = pm.design(ext, False); w, _ = pm.nnls(Xd, yd); out["weights_level_chg_chgneg"] = [round(float(x), 3) for x in w[-3:]]
    # later growth: nl change over the 5 years before an area's first rent year vs its later rent growth
    by = {}
    for r in ext: by.setdefault(r["area"], []).append((r["year"], r["ly"], r["z"][-2]))
    pr = [(v[0][2], (v[-1][1] - v[0][1]) / (v[-1][0] - v[0][0])) for v in (sorted(x) for x in by.values()) if len(v) >= 2 and v[-1][0] - v[0][0] >= 2]
    if len(pr) >= 12:
        rho, p = spearmanr([a for a, _ in pr], [b for _, b in pr]); out["growth_test"] = {"n_areas": len(pr), "spearman_nl_change_vs_later_rent_growth": round(float(rho), 3), "p": round(float(p), 4)}
    return out

if __name__ == "__main__":
    res = [run(c) for c in (sys.argv[1:] or CITIES)]
    for r in res: print(json.dumps(r))
    json.dump(res, open(ROOT / "config/nightlights_model_test.json", "w"), indent=1); json.dump({r["city"]: r for r in res}, open(ROOT / "web/data/nightlights_model_test.json", "w"), separators=(",", ":"))
