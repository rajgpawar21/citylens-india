"""Final per-city model: pick the best of {ridge on each feature group, PCA-ridge on all, elastic-net on all} by grouped CV, report the
honest nested-CV score of that whole procedure, refit on all rows and overwrite weights/features in config/price_model/<city>.json."""
import json, sys, numpy as np
from pathlib import Path
from sklearn.linear_model import ElasticNetCV
sys.path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
from price_model_checks import pca_ridge
ROOT = Path(__file__).resolve().parents[1]

def make_cands(allf):
    c = {}
    for g, names in pm.GROUPS.items(): c["ridge:" + g] = ("ridge", [allf.index(f) for f in names if f in allf])
    c["pca:all"] = ("pca", list(range(len(allf)))); c["enet:all"] = ("enet", list(range(len(allf)))); return c

def fit(kind, idx, X, y, area):
    w = np.zeros(X.shape[1]); Xs = X[:, idx]
    if kind == "ridge": w[idx] = pm.nnls(Xs, y)[0]
    elif kind == "pca": w[idx] = pca_ridge(Xs, y)
    else:
        u = sorted(set(area)); fo = {a: i % 5 for i, a in enumerate(np.random.default_rng(1).permutation(u))}; f = np.array([fo[a] for a in area])
        cv = [(np.where(f != q)[0], np.where(f == q)[0]) for q in range(5) if (f == q).any()]
        m = ElasticNetCV(l1_ratio=[.1, .5, .9], alphas=40, cv=cv, fit_intercept=False, max_iter=5000).fit(Xs, y); w[idx] = m.coef_
    return w

def fold_ids(area, k, seed):
    u = sorted(set(area)); fo = {a: i % k for i, a in enumerate(np.random.default_rng(seed).permutation(u))}; return np.array([fo[a] for a in area])

def score(cands, X, y, area, k=5, reps=2, seed=7):
    out = {n: [0.0, 0.0] for n in cands}
    for r in range(reps):
        f = fold_ids(area, k, seed + r)
        for q in range(k):
            tr, te = f != q, f == q
            if te.sum() == 0 or tr.sum() < 20: continue
            for n, (kind, idx) in cands.items():
                w = fit(kind, idx, X[tr], y[tr], area[tr]); out[n][0] += ((y[te] - X[te] @ w) ** 2).sum(); out[n][1] += (y[te] ** 2).sum()
    return {n: 1 - v[0] / v[1] for n, v in out.items()}

def choose(sc, cands):   # prefer the simpler candidate unless a bigger one wins by 0.01
    order = sorted(sc, key=lambda n: len(cands[n][1])); best = order[0]
    for n in order:
        if sc[n] > sc[best] + 0.01: best = n
    return best

if __name__ == "__main__":
    for city in sys.argv[1:] or ["pune", "bengaluru", "hyderabad", "delhi_ncr"]:
        M = pm.load(city); rs = pm.rows(city, M); cnt = {}
        for r in rs: cnt[r["year"]] = cnt.get(r["year"], 0) + 1
        rs = [r for r in rs if cnt[r["year"]] >= 12]; allf = list(M["feats"]); X, y, yr, ys = pm.design(rs, False); area = np.array([r["area"] for r in rs]); cands = make_cands(allf)
        full = score(cands, X, y, area, reps=3); best = choose(full, cands)
        nest = [0.0, 0.0]; picks = {}
        for rep in range(2):
            f = fold_ids(area, 5, 200 + rep)
            for q in range(5):
                tr, te = f != q, f == q
                if te.sum() == 0: continue
                sc = score(cands, X[tr], y[tr], area[tr], reps=1, seed=50 + q); b = choose(sc, cands); picks[b] = picks.get(b, 0) + 1
                w = fit(*cands[b], X[tr], y[tr], area[tr]); nest[0] += ((y[te] - X[te] @ w) ** 2).sum(); nest[1] += (y[te] ** 2).sum()
        nested = 1 - nest[0] / nest[1]
        w = fit(*cands[best], X, y, area); keep = [i for i in range(len(allf)) if abs(w[i]) > 1e-9]
        cfg = json.load(open(ROOT / f"config/price_model/{city}.json"))
        cfg.update({"estimator": best, "feature_set": best, "features": [allf[i] for i in keep], "weights": {allf[i]: round(float(w[i]), 4) for i in keep},
                    "in_sample_r2": round(float(1 - ((y - X @ w) ** 2).sum() / (y ** 2).sum()), 3), "cv_r2_fundamentals": round(float(nested), 3),
                    "cv_all_candidates": {n: round(float(v), 3) for n, v in full.items()}, "estimator_picks_in_nested_folds": picks})
        cfg["fe"] = {str(t): round(float(np.mean([r["ly"] - r["z"][keep] @ w[keep] for r in rs if r["year"] == t])), 4) for t in ys}
        json.dump(cfg, open(ROOT / f"config/price_model/{city}.json", "w"), indent=1)
        print(city, "BEST", best, "nfeat", len(keep), "nested", round(nested, 3), "picks", picks, {n: round(v, 2) for n, v in full.items()}, flush=True)
