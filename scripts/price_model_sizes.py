"""How rents of the three sizes (1, 2, 3 BHK) inform each other. Run after price_model_final.py / price_model_checks.py.

The city model (config/price_model/<city>.json) is fitted on ALL sizes at once: every 1, 2 and 3 BHK rent is put on one 2 BHK-equivalent scale with the
size offset measured on same-area-same-year pairs, then weighted by how noisy that size is (scripts/price_model.py: size_offsets, size_noise).
This script adds what is needed to PREDICT any size for any area:
  * expected rent of each size from location alone:      exp(fe[year] + offset[size] + w.z)
  * area effect u from the sizes that ARE observed in that area-year (shrunk, BLUP): u = sum(e_k / s_k^2) / (1/tau^2 + sum(1/s_k^2)),  e_k = residual of size k,
    s_k = noise of size k, tau = spread of true area effects that the location model cannot explain
  * derived rent of a size nobody reported in that area-year:  exp(fe + offset + w.z + u)
It measures, on areas the weights never saw (grouped CV): accuracy per size, accuracy of the all-size model on 2 BHK vs a 2 BHK-only model, and accuracy of
predicting one size from the other sizes of the same area-year (leave-one-size-out). Writes config/price_model/<city>.json["sizes"].
  python scripts/price_model_sizes.py [city ...]"""
import json, sys, math, numpy as np
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import price_model as pm
import price_model_final as pf
ROOT = Path(__file__).resolve().parents[1]


def fold_of(rs, k, seed):
    names = sorted({r["area"] for r in rs}); fo = {n: i % k for i, n in enumerate(np.random.default_rng(seed).permutation(names))}; return np.array([fo[r["area"]] for r in rs])


def r2(res, y): return round(float(1 - (res ** 2).sum() / (y ** 2).sum()), 3) if len(y) and (y ** 2).sum() else None


def blup(e, s, tau):   # e: residuals of the observed sizes, s: their noise sd
    e, s = np.asarray(e, float), np.asarray(s, float); return float((e / s ** 2).sum() / (1 / tau ** 2 + (1 / s ** 2).sum()))


for city in sys.argv[1:] or ["pune", "bengaluru", "hyderabad", "delhi_ncr"]:
    M = pm.load(city); R = json.load(open(ROOT / f"web/data/{city}/rent.full.json")); cfg = json.load(open(ROOT / f"config/price_model/{city}.json"))
    off = pm.size_offsets(R); sg = pm.size_noise(R, off); rs = pm.rows(city, M); cnt = {}
    for r in rs: cnt[r["year"]] = cnt.get(r["year"], 0) + 1
    rs = [r for r in rs if cnt[r["year"]] >= 12]; allf = list(M["feats"]); idx = [allf.index(f) for f in cfg["features"]]; rs = [{**r, "z": r["z"][idx]} for r in rs]
    kind = cfg["estimator"].split(":")[0]; allidx = list(range(len(idx))); cand = (kind, [allf.index(f) for f in cfg["features"]] and allidx)
    X, y, yr, ys = pm.design(rs, False); Xu, yu, _, _ = pm.design(rs, False, weighted=False); area = np.array([r["area"] for r in rs]); bh = np.array([r["bhk"] for r in rs])
    if cfg.get("nonlinear"):   # ridge/HistGB blend: train on the unscaled year-demeaned design with size weights, as price_model_blend does
        import price_model_blend as pb; kind_ = cfg["estimator"].split(":")[0]; swa = np.array([r["sw"] for r in rs])
        def fitpred(Xw, yw, Xt, yt, ar, tr, te):
            sw_ = swa if len(yw) == len(swa) else np.ones(len(yw)); return pb.fit_model(kind_, Xt[tr], yt[tr], sw_[tr])(Xt[te])
    else:
        def fitpred(Xw, yw, Xt, yt, ar, tr, te): return Xt[te] @ pf.fit(cand[0], cand[1], Xw[tr], yw[tr], ar[tr])
    # --- out-of-area residuals (unweighted, 2 BHK-equivalent scale), 3 repeats
    oof = np.zeros((3, len(rs)))
    for rep in range(3):
        f = fold_of(rs, 5, 300 + rep)
        for q in range(5):
            tr, te = f != q, f == q
            if te.sum() == 0 or tr.sum() < 20: continue
            oof[rep, te] = yu[te] - fitpred(X, y, Xu, yu, area, tr, te)
    cv = {"all_sizes": r2(oof.ravel(), np.tile(yu, 3))}
    for b in (1, 2, 3): m = bh == b; cv[f"{b}bhk"] = r2(oof[:, m].ravel(), np.tile(yu[m], (3, 1)).ravel()) if m.any() else None
    cv["n_rows_by_size"] = {str(b): int((bh == b).sum()) for b in (1, 2, 3)}
    # --- 2 BHK-only baseline: same estimator, trained and tested on 2 BHK rows only
    m2 = bh == 2; rs2 = [r for r, k in zip(rs, m2) if k]; X2, y2, _, _ = pm.design(rs2, False, weighted=False); a2 = np.array([r["area"] for r in rs2]); base = np.zeros((3, len(rs2)))
    for rep in range(3):
        f = fold_of(rs2, 5, 300 + rep)
        for q in range(5):
            tr, te = f != q, f == q
            if te.sum() == 0 or tr.sum() < 20: continue
            base[rep, te] = y2[te] - fitpred(X2, y2, X2, y2, a2, tr, te)
    cv["2bhk_only_model_on_2bhk"] = r2(base.ravel(), np.tile(y2, 3))
    # --- tau: spread of area effects the location model cannot explain (total residual variance minus the size noise)
    e_mean = oof.mean(0); V = np.mean([np.var(e_mean[bh == b]) for b in (1, 2, 3) if (bh == b).sum() > 20]); tau = float(max(0.06, (max(V - np.mean([v ** 2 for v in sg.values()]), 0)) ** 0.5))
    # --- leave-one-size-out: predict one size of an area-year from the other sizes' residuals
    ay = {}
    for j, r in enumerate(rs): ay.setdefault((r["area"], r["year"]), []).append(j)
    hold, loc, withu = [], [], []
    for js in ay.values():
        if len(js) < 2: continue
        for j in js:
            oth = [k for k in js if k != j]; u = blup([e_mean[k] for k in oth], [sg[str(bh[k])] for k in oth], tau)
            hold.append(yu[j]); loc.append(e_mean[j]); withu.append(e_mean[j] - u)
    hold, loc, withu = np.array(hold), np.array(loc), np.array(withu)
    loso = {"n_held_out": int(len(hold)), "r2_location_only": r2(loc, hold), "r2_location_plus_other_sizes": r2(withu, hold),
            "median_abs_error_location_only_pct": round(float(np.median(np.abs(np.expm1(loc)))) * 100, 1), "median_abs_error_with_other_sizes_pct": round(float(np.median(np.abs(np.expm1(withu)))) * 100, 1)} if len(hold) >= 20 else None
    cfg["sizes"] = {"offsets": off, "noise_sd": sg, "tau": round(tau, 3), "weights_note": "rows weighted by 1/noise of their size; societies excluded from training (see price_model.INCLUDE_SOC)",
                    "cv_r2_unweighted_out_of_area": cv, "leave_one_size_out": loso}
    json.dump(cfg, open(ROOT / f"config/price_model/{city}.json", "w"), indent=1); print(city, json.dumps(cfg["sizes"]["cv_r2_unweighted_out_of_area"]), "| tau", round(tau, 3), "| loso", json.dumps(loso), flush=True)
