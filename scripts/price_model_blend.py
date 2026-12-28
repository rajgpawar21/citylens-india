"""Non-linear / blended rent model, per city. Candidates: every feature set in price_model.GROUPS x {lin (signed ridge, CV alpha), rr (ridge a=30),
hgb (shallow HistGradientBoosting), blend (50/50 rr+hgb)}. Chosen per city by grouped CV, honest accuracy = nested CV of the whole choice.
Trained on year-demeaned features/targets with size weights as sample weights (no feature rescaling). Everything is deterministic (random_state=0).
Usage: python3 scripts/price_model_blend.py [city ...]   -> rewrites estimator/features/weights/fe/cv in config/price_model/<city>.json.
`make_expected(city, cfg)` is what export_rent.py calls for cities whose config has nonlinear=true."""
import json, sys, numpy as np
from pathlib import Path
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
sys.path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
ROOT = Path(__file__).resolve().parents[1]
KINDS = ("lin", "rr", "hgb", "blend")

def fit_model(kind, X, y, sw):
    """Return predict(X) trained on (X, y) with weights sw (the size-noise weights; squared because the old design multiplied both sides by sw)."""
    w2 = sw ** 2
    if kind == "lin": c, _ = pm.nnls(X * sw[:, None], y * sw); return lambda Z: Z @ c
    if kind == "rr": m = Ridge(alpha=30.0, fit_intercept=False).fit(X, y, sample_weight=w2); return m.predict
    if kind == "hgb":
        m = HistGradientBoostingRegressor(max_depth=3, learning_rate=0.05, max_iter=150, min_samples_leaf=15, l2_regularization=1.0, random_state=0).fit(X, y, sample_weight=w2); return m.predict
    a, b = fit_model("rr", X, y, sw), fit_model("hgb", X, y, sw); return lambda Z: 0.5 * a(Z) + 0.5 * b(Z)

def prep(rs, idx):
    """Year-demeaned design on the selected feature columns. Returns X, y (demeaned), sw, years, area, per-year feature means."""
    yr = np.array([r["year"] for r in rs]); X = np.array([r["z"][idx] for r in rs]); y = np.array([r["ly"] for r in rs]); sw = np.array([r["sw"] for r in rs])
    Xd, yd, ym = X.copy(), y.copy(), {}
    for t in sorted(set(yr)): m = yr == t; ym[int(t)] = X[m].mean(0); Xd[m] -= ym[int(t)]; yd[m] -= y[m].mean()
    return Xd, yd, sw, yr, np.array([r["area"] for r in rs]), ym

def wr2(y, p, sw): return 1 - float((sw ** 2 * (y - p) ** 2).sum() / (sw ** 2 * y ** 2).sum())

def folds(area, k, seed):
    u = sorted(set(area)); fo = {a: i % k for i, a in enumerate(np.random.default_rng(seed).permutation(u))}; return np.array([fo[a] for a in area])

def gcv(kind, X, y, sw, area, k=5, reps=3, seed=7):
    sse = sst = 0.0
    for r in range(reps):
        f = folds(area, k, seed + r)
        for q in range(k):
            tr, te = f != q, f == q
            if te.sum() == 0 or tr.sum() < 20: continue
            p = fit_model(kind, X[tr], y[tr], sw[tr])(X[te]); sse += (sw[te] ** 2 * (y[te] - p) ** 2).sum(); sst += (sw[te] ** 2 * y[te] ** 2).sum()
    return 1 - sse / sst

def load_rows(city):
    M = pm.load(city); rs = pm.rows(city, M); cnt = {}
    for r in rs: cnt[r["year"]] = cnt.get(r["year"], 0) + 1
    return M, [r for r in rs if cnt[r["year"]] >= 12]

def fe_of(rs, idx, ym, pred):
    out = {}
    for t in sorted({r["year"] for r in rs}):
        sub = [r for r in rs if r["year"] == t]; Z = np.array([r["z"][idx] - ym[t] for r in sub]); out[str(t)] = round(float(np.mean([r["ly"] for r in sub] - pred(Z))), 4)
    return out

def make_expected(city, cfg):
    """expected(x, y, year) -> 2 BHK-equivalent expected rent (INR) for export_rent.py, from the stored (set, kind); refits deterministically."""
    import math
    M, rs = load_rows(city); allf = list(M["feats"]); idx = [allf.index(f) for f in cfg["features"]]; kind = cfg["estimator"].split(":")[0]
    X, y, sw, yr, area, ym = prep(rs, idx); pred = fit_model(kind, X, y, sw); fe = cfg["fe"]
    def expected(xv, yv, year):
        if str(year) not in fe: return None
        t = int(year); m = ym.get(t)
        if m is None: return None
        i = pm.cell_of(M, xv, yv); z = pm.zfeat(M, i, pm.prox_year(M, t))[idx]; return round(math.exp(fe[str(t)] + float(pred((z - m)[None, :])[0])))
    return expected

if __name__ == "__main__":
    import os
    for city in sys.argv[1:] or ["pune", "bengaluru", "hyderabad", "delhi_ncr"]:
        M, rs = load_rows(city); allf = list(M["feats"]); sets = {}
        for sn, names in pm.GROUPS.items():
            idx = [allf.index(f) for f in names if f in allf]
            if idx: sets[sn] = (idx, prep(rs, idx))
        cfgs = [(sn, k) for sn in sets for k in KINDS]
        def pick(sub, area_sub, k=4, reps=1):
            best, bs = None, -9
            for sn, kind in cfgs:
                X, y, sw, _, area, _ = sets[sn][1]; s = gcv(kind, X[sub], y[sub], sw[sub], area[sub], k=k, reps=reps)
                if best is None or s > bs + 0.005: best, bs = (sn, kind), s
            return best
        X0, y0, sw0, _, area0, _ = sets["base"][1]; allrows = np.ones(len(rs), bool)
        full = {f"{sn}|{k}": round(float(gcv(k, sets[sn][1][0], sets[sn][1][1], sets[sn][1][2], sets[sn][1][4], reps=3)), 3) for sn, k in cfgs}
        best = None
        for key, v in full.items():
            if best is None or v > full[best] + 0.005: best = key
        # honest nested accuracy of the whole choice
        sse = sst = 0.0; picks = {}
        for rep in range(2):
            f = folds(area0, 5, 200 + rep)
            for q in range(5):
                tr, te = f != q, f == q
                b = pick(tr, area0[tr]); picks["|".join(b)] = picks.get("|".join(b), 0) + 1
                X, y, sw, _, area, _ = sets[b[0]][1]; p = fit_model(b[1], X[tr], y[tr], sw[tr])(X[te]); sse += (sw[te] ** 2 * (y[te] - p) ** 2).sum(); sst += (sw[te] ** 2 * y[te] ** 2).sum()
        nested = 1 - sse / sst; sn, kind = best.split("|"); idx, (X, y, sw, yr, area, ym) = sets[sn]
        pred = fit_model(kind, X, y, sw); lin_w, _ = pm.nnls(X * sw[:, None], y * sw)   # signed ridge on the same set: the readable weights table
        cfg = json.load(open(ROOT / f"config/price_model/{city}.json"))
        cfg.update({"estimator": f"{'ridge' if kind == 'lin' else kind}:{sn}", "feature_set": sn, "nonlinear": kind in ("hgb", "blend", "rr"), "features": [allf[i] for i in idx], "weights": {allf[i]: round(float(c), 4) for i, c in zip(idx, lin_w)},
                    "weights_note": "signed ridge on the same factors: a readable summary; predictions use the chosen estimator" if kind in ("hgb", "blend") else None,
                    "in_sample_r2": round(wr2(y, pred(X), sw), 3), "cv_r2_fundamentals": round(float(nested), 3), "cv_all_candidates": full, "estimator_picks_in_nested_folds": picks,
                    "fe": fe_of(rs, idx, ym, pred), "n_obs": len(rs)})
        json.dump(cfg, open(ROOT / f"config/price_model/{city}.json", "w"), indent=1)
        print(city, "BEST", best, full[best], "nested", round(nested, 3), picks, flush=True)
