"""Learn the Commercial POV pillar weights from asking rents. For each city and category (office, shop): regress ln(rent per sq ft) on the log of the four pillars
(jobs access, daily-life amenities, metro, people nearby) with non-negative coefficients, whole-locality cross-validation. The coefficients, normalised to sum to 100,
are offered in the app as "Learned from rents" weights (rent stays out of the score itself; it only informs the weights). Writes web/data/<city>/commercial_weights.json.
Usage: OMP_NUM_THREADS=1 python scripts/commercial_weights.py --city pune"""
import argparse, json, sys, numpy as np
from pathlib import Path
from scipy.optimize import nnls
sys.path.insert(0, str(Path(__file__).parent))
import price_model as pm, price_model_blend as pb
from commercial_model import q95
ROOT = Path(__file__).resolve().parents[1]

def pillars(M, city):
    P = json.load(open(ROOT / f"web/data/{city}/proximity.json")); D = json.load(open(ROOT / f"web/data/{city}/density.json")); yi = max(i for i, s in enumerate(M["sc"]) if not s); F = M["F"][yi]
    cw = P["category_defaults"]; life = sum(cw[c] * F[c] for c in cw) / (sum(cw.values()) or 1); pop = np.sqrt(np.minimum(1, np.array(D["pop_km2"], float) / q95(D["pop_km2"])))
    out = {"work": F["work"], "life": life, "pop": pop}
    if M["has_metro"]: out["metro"] = F["metro"]
    return {k: np.log(np.maximum(np.asarray(v, float), 0.02)) for k, v in out.items()}

def fit(X, y, sw):
    Xa = np.c_[X, np.ones(len(X))]; A = Xa * sw[:, None]; b = y * sw
    # non-negative on pillar coefficients, free intercept: centre first
    xm = (X * (sw ** 2)[:, None]).sum(0) / (sw ** 2).sum(); ym = (y * sw ** 2).sum() / (sw ** 2).sum()
    c, _ = nnls((X - xm) * sw[:, None], (y - ym) * sw); return c, xm, ym

def cv(X, y, sw, area, k=5, reps=4):
    sse = sst = 0.0
    for r in range(reps):
        f = pb.folds(area, k, 5 + r)
        for q in range(k):
            tr, te = f != q, f == q; c, xm, ym = fit(X[tr], y[tr], sw[tr]); p = (X[te] - xm) @ c + ym
            m = (y[tr] * sw[tr] ** 2).sum() / (sw[tr] ** 2).sum(); sse += (sw[te] ** 2 * (y[te] - p) ** 2).sum(); sst += (sw[te] ** 2 * (y[te] - m) ** 2).sum()
    return 1 - sse / sst

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); a = ap.parse_args(); city = a.city
    M = pm.load(city); C = json.load(open(ROOT / f"web/data/{city}/commercial.json")); L = pillars(M, city); keys = list(L); out = {"city": city, "pillars": keys, "categories": {}}
    for typ in ("office", "shop"):
        rows = [(x, x["s"][typ + ":rent"]["now"]) for x in C["areas"] if typ + ":rent" in x.get("s", {}) and x["s"][typ + ":rent"].get("now") and x["s"][typ + ":rent"]["now"]["n"] >= 3]
        if len(rows) < 30: continue
        idx = [pm.cell_of(M, x["x"], x["y"]) for x, _ in rows]; X = np.c_[[L[k][idx] for k in keys]].T; y = np.log([s["med"] for _, s in rows]); sw = np.sqrt(np.minimum([s["n"] for _, s in rows], 100) / 10.0); area = np.array([x["name"] for x, _ in rows])
        c, _, _ = fit(X, y, sw); r2 = cv(X, y, sw, area)
        eq = np.ones(len(keys)); xm = (X * (sw ** 2)[:, None]).sum(0) / (sw ** 2).sum(); r2_eq = cv(X @ eq[:, None] if False else X.mean(1, keepdims=True), y, sw, area)
        w = c / c.sum() * 100 if c.sum() > 0 else eq / len(eq) * 100
        out["categories"][typ] = {"n_areas": len(rows), "weights": {k: round(float(v), 1) for k, v in zip(keys, w)}, "cv_r2": round(float(r2), 3), "cv_r2_equal_weights": round(float(r2_eq), 3)}
        print(city, typ, out["categories"][typ], flush=True)
    json.dump(out, open(ROOT / f"web/data/{city}/commercial_weights.json", "w"), indent=1)
if __name__ == "__main__": main()
