"""Honest validation for scripts/price_model.py: nested CV (feature-set choice inside the folds), PCA-ridge vs ridge for collinear features,
bootstrap weight stability, and a growth test against a measurement-noise null. Writes config/price_model/<city>.json["validation"]."""
import json, sys, numpy as np
from pathlib import Path
from scipy.stats import spearmanr
sys_path = __import__("sys").path; sys_path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
ROOT = Path(__file__).resolve().parents[1]

def pca_ridge(X, y, var=0.9):
    U, S, Vt = np.linalg.svd(X, full_matrices=False); ev = S**2 / (S**2).sum(); k = int(np.searchsorted(np.cumsum(ev), var) + 1)
    V = Vt[:k].T; b, _ = pm.nnls(X @ V, y); return V @ b

def folds(rs, k, seed):
    names = sorted({r["area"] for r in rs}); perm = np.random.default_rng(seed).permutation(len(names)); fo = {names[j]: n % k for n, j in enumerate(perm)}
    return np.array([fo[r["area"]] for r in rs])

def sub(rs, allf, names):
    idx = [allf.index(f) for f in names if f in allf]; return [{**r, "z": r["z"][idx]} for r in rs], idx

def nested(rs, allf, k=5, reps=3):
    Xd_all = {}; res = {"selected_inside": [0, 0], "base": [0, 0], "all_ridge": [0, 0], "all_pca": [0, 0], "selected_pca": [0, 0]}; picks = {}
    for rep in range(reps):
        f = folds(rs, k, 100 + rep)
        for q in range(k):
            tr = [r for r, ff in zip(rs, f) if ff != q]; te = [r for r, ff in zip(rs, f) if ff == q]
            if len(te) < 5 or len(tr) < 30: continue
            best = None; sc = {}
            for g, names in pm.GROUPS.items():   # inner selection uses ONLY training areas
                rg, _ = sub(tr, allf, names); sc[g] = pm.cv_r2(rg, False, rep=1)
                if best is None or sc[g] > sc[best] + 0.005: best = g
            picks[best] = picks.get(best, 0) + 1
            def run(g, mode):
                _, idx = sub(tr, allf, pm.GROUPS[g]); a = [{**r, "z": r["z"][idx]} for r in tr]; b = [{**r, "z": r["z"][idx]} for r in te]
                Xa, ya, _, _ = pm.design(a, False); Xb, yb, _, _ = pm.design(b, False)
                w = pm.nnls(Xa, ya)[0] if mode == "ridge" else pca_ridge(Xa, ya)
                return ((yb - Xb @ w) ** 2).sum(), (yb ** 2).sum()
            for key, g, mode in (("selected_inside", best, "ridge"), ("selected_pca", best, "pca"), ("base", "base", "ridge"), ("all_ridge", "all", "ridge"), ("all_pca", "all", "pca")):
                e, t = run(g, mode); res[key][0] += e; res[key][1] += t
    return {k_: round(1 - v[0] / v[1], 3) for k_, v in res.items()}, picks

def stability(rs, feats, B=200):
    names = sorted({r["area"] for r in rs}); by = {}
    for r in rs: by.setdefault(r["area"], []).append(r)
    rng = np.random.default_rng(5); W = []; P = []
    for _ in range(B):
        pick = rng.choice(len(names), len(names)); samp = [r for j in pick for r in by[names[j]]]
        X, y, _, _ = pm.design(samp, False); W.append(pm.nnls(X, y)[0]); P.append(pca_ridge(X, y))
    W, P = np.array(W), np.array(P)
    def summ(A): return {f: {"median": round(float(np.median(A[:, i])), 3), "sign_agree": round(float(max((A[:, i] > 0).mean(), (A[:, i] < 0).mean())), 2)} for i, f in enumerate(feats)}
    return summ(W), summ(P)

def growth_null(rs, allf, feats_idx, nsim=3000):
    """Observed rho(out-of-fold residual at first year, later growth) vs the rho produced purely by measurement noise (resid = e0, growth = g + (e1-e0)/dt, g independent)."""
    sel = [{**r, "z": r["z"][feats_idx]} for r in rs]; X, y, yr, _ = pm.design(sel, False); f = folds(sel, 5, 11); oof = np.zeros(len(sel))
    for q in range(5):
        tr, te = f != q, f == q; w = pm.nnls(X[tr], y[tr])[0]; oof[te] = y[te] - X[te] @ w
    by = {}
    ay = {}
    for j, r in enumerate(sel): ay.setdefault((r["area"], r["year"]), []).append((r["ly"], oof[j]))
    for (a_, y_), v in ay.items(): by.setdefault(a_, []).append((y_, float(np.mean([q[0] for q in v])), float(np.mean([q[1] for q in v]))))
    P = []
    for a, v in by.items():
        v.sort()
        if len(v) >= 2 and v[-1][0] - v[0][0] >= 2: P.append(((v[-1][1] - v[0][1]) / (v[-1][0] - v[0][0]), v[0][2], v[-1][2], v[-1][0] - v[0][0]))
    if len(P) < 12: return None
    g = np.array([p[0] for p in P]); e0 = np.array([p[1] for p in P]); e1 = np.array([p[2] for p in P]); dt = np.array([p[3] for p in P])
    obs = float(spearmanr(e0, g)[0]); s0, s1 = e0.std(), e1.std()
    gv = max(g.var() - ((s0**2 + s1**2) / dt**2).mean(), 0); rng = np.random.default_rng(3); sims = []
    for _ in range(nsim):
        a0 = rng.normal(0, s0, len(P)); a1 = rng.normal(0, s1, len(P)); gt = rng.normal(0, gv**.5, len(P))
        sims.append(spearmanr(a0, gt + (a1 - a0) / dt)[0])
    sims = np.array(sims)
    phi = float(np.corrcoef(e0, e1)[0, 1]) if e0.std() and e1.std() else 0.0; phi = min(max(phi, 0.0), 0.95); sims2 = []   # persistent mispricing (not noise) shrinks the mechanical bias
    for _ in range(nsim):
        a0 = rng.normal(0, s0, len(P)); a1 = phi * a0 * s1 / s0 + (1 - phi**2) ** .5 * rng.normal(0, s1, len(P)); gt = rng.normal(0, gv**.5, len(P)); sims2.append(spearmanr(a0, gt + (a1 - a0) / dt)[0])
    sims2 = np.array(sims2); alt = {"persistence_phi": round(phi, 2), "null_rho_mean": round(float(sims2.mean()), 3), "null_rho_5_95": [round(float(np.percentile(sims2, 5)), 3), round(float(np.percentile(sims2, 95)), 3)], "excess_rho": round(obs - float(sims2.mean()), 3), "p_more_positive": round(float((sims2 >= obs).mean()), 3)}
    return {"with_persistence": alt, "n_areas": len(P), "observed_rho": round(obs, 3), "noise_only_rho_mean": round(float(sims.mean()), 3), "noise_only_rho_5_95": [round(float(np.percentile(sims, 5)), 3), round(float(np.percentile(sims, 95)), 3)],
            "p_more_positive_than_noise": round(float((sims >= obs).mean()), 3), "p_more_negative_than_noise": round(float((sims <= obs).mean()), 3),
            "excess_rho_over_noise": round(obs - float(sims.mean()), 3), "later_resid_vs_growth_rho": round(float(spearmanr(e1, g)[0]), 3)}

if __name__ == "__main__":
    for city in sys.argv[1:] or ["pune", "bengaluru", "hyderabad", "delhi_ncr"]:
        M = pm.load(city); rs = pm.rows(city, M); yrs = sorted({r["year"] for r in rs}); cnt = {y: sum(1 for r in rs if r["year"] == y) for y in yrs}
        rs = [r for r in rs if cnt[r["year"]] >= 12]; allf = list(M["feats"]); cfg = json.load(open(ROOT / f"config/price_model/{city}.json"))
        nest, picks = nested(rs, allf); idx = [allf.index(f) for f in cfg["features"]]; sel, _ = sub(rs, allf, cfg["features"])
        sw, sp = stability(sel, cfg["features"]); gn = growth_null(rs, allf, idx)
        cfg["validation"] = {"nested_cv_r2": nest, "feature_set_picks_in_folds": picks, "weight_stability_ridge": sw, "weight_stability_pca": sp, "growth_vs_noise_null": gn}
        json.dump(cfg, open(ROOT / f"config/price_model/{city}.json", "w"), indent=1)
        stable = [f for f, v in sw.items() if v["sign_agree"] >= 0.9]
        print(city, "nested", nest, "picks", picks, "| stable(>=90% sign) ridge:", len(stable), "/", len(sw), "| growth", gn, flush=True)
