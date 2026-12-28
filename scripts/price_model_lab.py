"""Model lab (2026-12-28): which feature set and which model family predicts held-out localities best, per city and pooled over cities?
Same target and scoring as scripts/price_model.py: log rent on the 2 BHK-equivalent scale, demeaned within each year, R2 on localities held out in 5-fold grouped CV (4 repeats).
Families: nnls (the shipped one), ridge (signed weights), hgb (gradient boosting, shallow). Pooled models stack the four cities with features z-scored within each city.
Writes docs/PRICE_MODEL_LAB.json. Nothing here changes the shipped model; the winner is adopted in price_model.py by hand."""
import json, os, sys, warnings
from pathlib import Path
import numpy as np
from scipy.optimize import nnls
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
sys.path.insert(0, str(Path(__file__).resolve().parent)); import price_model as pm
warnings.filterwarnings("ignore")
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
SETS = dict(pm.GROUPS)   # every candidate set in price_model.py
KINDS = ("nnls", "ridge", "hgb", "blend")
def data(city):
    M = pm.load(city); rs = pm.rows(city, M); cnt = {}
    for r in rs: cnt[r["year"]] = cnt.get(r["year"], 0) + 1
    rs = [r for r in rs if cnt[r["year"]] >= 12]; return M, rs
def mats(M, rs, names):
    idx = [M["feats"].index(f) for f in names if f in M["feats"]]; sub = [{**r, "z": r["z"][idx]} for r in rs]; Xd, yd, yr, ys = pm.design(sub, False); return Xd, yd, np.array([r["area"] for r in rs]), np.array([r["year"] for r in rs]), idx
def fit_pred(kind, Xtr, ytr, Xte):
    if kind == "nnls": w, _ = nnls(Xtr, ytr); return Xte @ w
    if kind == "ridge": m = Ridge(alpha=30.0).fit(Xtr, ytr); return m.predict(Xte)
    if kind == "blend": return 0.5 * fit_pred("ridge", Xtr, ytr, Xte) + 0.5 * fit_pred("hgb", Xtr, ytr, Xte)
    m = HistGradientBoostingRegressor(max_depth=3, learning_rate=0.05, max_iter=150, min_samples_leaf=15, l2_regularization=1.0, random_state=0).fit(Xtr, ytr); return m.predict(Xte)
def gcv(kind, X, y, groups, k=5, rep=3, mask=None):
    names = sorted(set(groups)); rng = np.random.default_rng(7); sse = sst = 0.0; per = {}
    for _ in range(rep):
        perm = rng.permutation(len(names)); fold = {names[j]: n % k for n, j in enumerate(perm)}; f = np.array([fold[g] for g in groups])
        for q in range(k):
            tr, te = f != q, f == q
            if te.sum() == 0 or tr.sum() < 10: continue
            p = fit_pred(kind, X[tr], y[tr], X[te]); e = ((y[te] - p) ** 2); t = y[te] ** 2
            sse += e.sum(); sst += t.sum()
            if mask is not None:
                for c in set(mask[te]): m = mask[te] == c; a, b = per.get(c, (0.0, 0.0)); per[c] = (a + e[m].sum(), b + t[m].sum())
    return (1 - sse / sst if sst else float("nan")), {c: round(1 - a / b, 3) for c, (a, b) in per.items() if b}
def nested(city, M, rs, k=5, seed=3):
    """Honest accuracy of the whole procedure 'pick the best (feature set, model) by inner grouped CV, then predict held-out localities'."""
    import os; kinds = os.environ.get("LAB_KINDS", ",".join(KINDS)).split(","); cfgs = [(sn, kind) for sn in SETS for kind in kinds]; mats_ = {sn: mats(M, rs, SETS[sn]) for sn in SETS}
    X0, y0, g0, yr0, _ = mats_["base"]; names = sorted(set(g0)); rng = np.random.default_rng(seed); perm = rng.permutation(len(names)); fold = {names[j]: n % k for n, j in enumerate(perm)}; f = np.array([fold[g] for g in g0])
    sse = sst = 0.0; chosen = []
    for q in range(k):
        tr, te = f != q, f == q; best = None; bs = -9
        for sn, kind in cfgs:
            X, y, g, _, _ = mats_[sn]; sc = gcv(kind, X[tr], y[tr], g[tr], k=4, rep=1)[0]
            if best is None or sc > bs + 0.005: best, bs = (sn, kind), sc
        X, y, g, _, _ = mats_[best[0]]; p = fit_pred(best[1], X[tr], y[tr], X[te]); sse += ((y[te] - p) ** 2).sum(); sst += (y[te] ** 2).sum(); chosen.append("|".join(best))
    return round(1 - sse / sst, 3), chosen
if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "nested":
    res = {}
    for c in CITIES:
        M, rs = data(c); r, ch = nested(c, M, rs); res[c] = {"nested_r2": r, "chosen_per_fold": ch}; print(c, r, ch, flush=True)
        json.dump(res, open(Path(__file__).resolve().parents[1] / ("docs/PRICE_MODEL_NESTED" + os.environ.get("LAB_TAG", "") + ".json"), "w"), indent=1)
    sys.exit()
if __name__ == "__main__":
    out = {"per_city": {}, "pooled": {}}; D = {c: data(c) for c in CITIES}
    for c in CITIES:
        M, rs = D[c]; out["per_city"][c] = {}
        for sn, names in SETS.items():
            X, y, g, yr, idx = mats(M, rs, names)
            for kind in KINDS: out["per_city"][c][f"{sn}|{kind}"] = round(gcv(kind, X, y, g)[0], 3)
        print(c, len(rs), {k: v for k, v in out["per_city"][c].items()}, flush=True)
    for sn in ("all", "everything"):
        Xs = []; ys = []; gs = []; cs = []
        for c in CITIES:
            M, rs = D[c]; names = [f for f in SETS[sn] if f in M["feats"]]; X, y, g, yr, idx = mats(M, rs, names)
            full = [f for f in SETS[sn]]   # union columns; missing ones (no metro, no slum layer) become zeros
            col = {f: j for j, f in enumerate(names)}; Z = np.zeros((len(y), len(full)))
            for j, f in enumerate(full):
                if f in col: Z[:, j] = X[:, col[f]]
            Xs.append(Z); ys.append(y); gs += [f"{c}:{a}" for a in g]; cs += [c] * len(y)
        X = np.vstack(Xs); y = np.concatenate(ys); gs = np.array(gs); cs = np.array(cs)
        for kind in ("ridge", "hgb"):
            r, per = gcv(kind, X, y, gs, mask=cs); out["pooled"][f"{sn}|{kind}"] = {"overall": round(r, 3), "by_city": per}; print("pooled", sn, kind, round(r, 3), per, flush=True)
    json.dump(out, open(Path(__file__).resolve().parents[1] / "docs/PRICE_MODEL_LAB.json", "w"), indent=1)
