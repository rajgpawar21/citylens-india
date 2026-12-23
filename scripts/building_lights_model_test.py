"""Do the new fine-grid building features and the pixel-level night lights improve the rent model?
Same honest protocol as nightlights_model_test.py: grouped-by-area cross-validation (pm.cv_r2), the city's own best feature set as the base, then the base plus
  build_fsi   ln(1+FSI), mean of the 250-500 m cells within 1 km of the area centre
  build_cov   built-up share, same cells
  build_new   built-up share gained 2010 -> 2020 (percentage points / 100)
  build_vol   ln(1+ built volume per cell)
  lights_lvl  ln mean radiance 2023 (VIIRS, ~500 m pixels within 1 km)
  lights_chg  ln(radiance 2023 / radiance 2014), same pixels
Features are z-scored across the city's areas. They are time-invariant (one value per area), so they can only help rank areas, not explain year-to-year moves.
Also: do they rank which areas' rents GREW most (Spearman, areas with two or more rent years)?  Usage: python scripts/building_lights_model_test.py -> config/building_lights_model_test.json"""
import json, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.stats import spearmanr
sys.path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
ROOT = pm.ROOT; CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]; RADIUS_KM = 1.0
NAMES = ["build_fsi", "build_cov", "build_new", "build_vol", "lights_lvl", "lights_chg"]

def area_features(city, areas):
    B = json.load(open(ROOT / f"web/data/{city}/building_intelligence.json")); L = json.load(open(ROOT / f"web/data/{city}/lights_px.json"))
    arr = lambda k: np.array([np.nan if v is None else v for v in B[k]], float)
    bx = np.c_[np.array(B["x_m"]) / 1000, np.array(B["y_m"]) / 1000]; cov, fsi, vol = arr("coverage"), arr("fsi"), arr("volume_m3"); e10 = np.array([np.nan if v is None else v for v in B["coverage_epochs"]["2010"]], float)
    tb = cKDTree(bx); lx = np.c_[L["x"], L["y"]]; tl = cKDTree(lx); v0, v3 = np.array(L["v"][0], float) / 10, np.array(L["v"][-1], float) / 10
    out = []
    for a in areas:
        ib = tb.query_ball_point([a["x"], a["y"]], RADIUS_KM); il = tl.query_ball_point([a["x"], a["y"]], RADIUS_KM)
        if len(ib) < 2 or len(il) < 2: out.append(None); continue
        w = np.nan_to_num(cov[ib]); f = np.nanmean(np.log1p(fsi[ib])); n = np.nanmean(np.clip(cov[ib] - e10[ib], 0, None))
        out.append([f, float(np.nanmean(cov[ib])), n, np.nanmean(np.log1p(vol[ib])), np.log(v3[il].mean() + .1), np.log((v3[il].mean() + .1) / (v0[il].mean() + .1))])
    return out

def run(city):
    M = pm.load(city); rs = pm.rows(city, M); cnt = {}
    for r in rs: cnt[r["year"]] = cnt.get(r["year"], 0) + 1
    rs = [r for r in rs if cnt[r["year"]] >= 12]
    R = json.load(open(ROOT / f"web/data/{city}/rent.full.json")); af = area_features(city, R["areas"]); F = {pm._key(a["name"]): f for a, f in zip(R["areas"], af) if f is not None}
    mj = json.load(open(ROOT / f"config/price_model/{city}.json")); allf = list(M["feats"]); idx = [allf.index(f) for f in mj["features"] if f in allf]
    keep = [r for r in rs if r["area"] in F]; mat = np.array([F[k] for k in sorted({r["area"] for r in keep})]); mu, sd = mat.mean(0), mat.std(0) + 1e-9
    base = [{**r, "z": r["z"][idx]} for r in keep]; ext = [{**r, "z": np.r_[r["z"][idx], (np.array(F[r["area"]]) - mu) / sd]} for r in keep]; n0 = len(idx)
    out = {"city": city, "n_obs": len(keep), "n_areas": len({r["area"] for r in keep}), "base_features": mj["feature_set"], "cv_r2_base": round(pm.cv_r2(base, False, rep=6), 3)}
    sets = {"buildings (fsi, cover, new, volume)": [0, 1, 2, 3], "buildings: fsi only": [0], "lights (level, change)": [4, 5], "buildings + lights": list(range(6))}
    for nm, cols in sets.items():
        out["cv_r2_plus " + nm] = round(pm.cv_r2([{**r, "z": np.r_[r["z"][:n0], r["z"][n0:][cols]]} for r in ext], False, rep=6), 3)
    out["cv_r2_new_features_only"] = round(pm.cv_r2([{**r, "z": r["z"][n0:]} for r in ext], False, rep=6), 3)
    by = {}
    for r in keep: by.setdefault(r["area"], []).append((r["year"], r["ly"]))
    g = {a: (sorted(v)[-1][1] - sorted(v)[0][1]) / (sorted(v)[-1][0] - sorted(v)[0][0]) for a, v in by.items() if len(v) >= 2 and max(y for y, _ in v) - min(y for y, _ in v) >= 2}
    out["growth_n_areas"] = len(g); out["growth_spearman"] = {}
    for j, nm in enumerate(NAMES):
        a = [F[k][j] for k in g]; rho, p = spearmanr(a, [g[k] for k in g]); out["growth_spearman"][nm] = [round(float(rho), 2), round(float(p), 3)]
    lvl = {k: np.mean([y for _, y in by[k]]) for k in by}; out["level_spearman"] = {nm: round(float(spearmanr([F[k][j] for k in lvl], [lvl[k] for k in lvl])[0]), 2) for j, nm in enumerate(NAMES)}
    return out

if __name__ == "__main__":
    res = [run(c) for c in (sys.argv[1:] or CITIES)]
    for r in res: print(json.dumps(r))
    json.dump(res, open(ROOT / "config/building_lights_model_test.json", "w"), indent=1)
