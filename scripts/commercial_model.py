"""Commercial price model for one city: how well do location fundamentals predict commercial asking prices per sq ft?
Same features, same estimators and the same honesty rule as the residential model (scripts/price_model_blend.py): the score reported is a nested,
grouped cross-validation R2 (whole localities held out, the model choice itself re-made inside every training fold).
Also reports how well the hand-weighted Commercial POV score alone predicts price (one-variable fit, cross-validated).
Usage: OMP_NUM_THREADS=1 python scripts/commercial_model.py --city pune  -> config/commercial_model/<city>.json"""
import argparse, json, sys, numpy as np
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import price_model as pm, price_model_blend as pb
ROOT = Path(__file__).resolve().parents[1]
GRP = ["base", "base+neighbours", "everything"]; KIND = ["rr", "hgb", "blend"]

def wr2(y, p, sw): return pb.wr2(y, p, sw)

def q95(v):
    v = np.sort(np.array([x for x in v if x is not None and x > 0], float)); return float(v[min(len(v) - 1, int(len(v) * 0.95))]) if len(v) else 1.0

def pov_score(M, city, typ):
    """Hand-weighted Commercial POV score per cell, as in web/commercial_pov.js (latest non-scenario year)."""
    P = json.load(open(ROOT / f"web/data/{city}/proximity.json")); D = json.load(open(ROOT / f"web/data/{city}/density.json")); yi = max(i for i, s in enumerate(M["sc"]) if not s); F = M["F"][yi]
    W = {"office": dict(work=35, pop=30, metro=20, life=15), "shop": dict(pop=35, life=30, metro=20, work=15)}[typ]; cw = P["category_defaults"]; cats = list(cw)
    life = sum(cw[c] * F[c] for c in cats) / (sum(cw.values()) or 1); pop = np.sqrt(np.minimum(1, np.array(D["pop_km2"], float) / q95(D["pop_km2"]))); cut = P.get("metro_established_cut", 0) or 0
    s = np.zeros(len(life)); tw = np.zeros(len(life))
    for k, v in (("work", F["work"]), ("life", life), ("metro", F["metro"] if M["has_metro"] else None), ("pop", pop)):
        if v is None: continue
        w = W[k] * (1 - cut * np.clip(life, 0, 1)) if k == "metro" and cut else W[k]
        s += w * np.log(np.maximum(v, 0.02)); tw += w
    return np.exp(s / tw)

def nested(X, y, sw, area, cands, k=5, seed=11):
    f = pb.folds(area, k, seed); sse = sst = 0.0; picks = []
    for q in range(k):
        tr, te = f != q, f == q; best = None
        for name, (kind, cols) in cands.items():
            r = pb.gcv(kind, X[tr][:, cols], y[tr], sw[tr], area[tr], k=4, reps=1, seed=3)
            if best is None or r > best[0]: best = (r, name)
        kind, cols = cands[best[1]]; p = pb.fit_model(kind, X[tr][:, cols], y[tr], sw[tr])(X[te][:, cols]); picks.append(best[1])
        sse += (sw[te] ** 2 * (y[te] - p) ** 2).sum(); sst += (sw[te] ** 2 * y[te] ** 2).sum()
    return 1 - sse / sst, picks

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); a = ap.parse_args(); city = a.city
    M = pm.load(city); C = json.load(open(ROOT / f"web/data/{city}/commercial.json")); yi = max(i for i, s in enumerate(M["sc"]) if not s)
    allf = list(M["feats"]); out = {"city": city, "year_index": yi, "targets": {}}
    for key in ["office:rent", "shop:rent", "warehouse:rent", "office:sale", "shop:sale", "warehouse:sale"]:
        rows = [(x, x["s"][key]["now"]) for x in C["areas"] if key in x.get("s", {}) and x["s"][key].get("now") and x["s"][key]["now"]["n"] >= 3]
        if len(rows) < 30: out["targets"][key] = {"n_areas": len(rows), "note": "too few areas for a model"}; continue
        idx = [pm.cell_of(M, x["x"], x["y"]) for x, _ in rows]; Z = np.array([pm.zfeat(M, i, yi) for i in idx]); y = np.log(np.array([s["med"] for _, s in rows])); sw = np.sqrt(np.minimum(np.array([s["n"] for _, s in rows]), 100) / 10.0); area = np.array([x["name"] for x, _ in rows])
        mu = (sw ** 2 * y).sum() / (sw ** 2).sum(); yd = y - mu; cands = {}
        for g in GRP:
            cols = [allf.index(f) for f in pm.GROUPS[g] if f in allf]
            for kd in KIND: cands[f"{kd}:{g}"] = (kd, cols)
        r2, picks = nested(Z, yd, sw, area, cands)
        t = {"n_areas": len(rows), "nested_cv_r2_fundamentals": round(float(r2), 3), "picks": sorted(set(picks))}
        typ = key.split(":")[0]
        if typ in ("office", "shop"):   # one-variable fit on the hand-weighted POV score
            sc = pov_score(M, city, typ)[idx]; X1 = np.c_[np.log(np.maximum(sc, 1e-3))]; X1 = X1 - X1.mean(0)
            t["cv_r2_pov_score_only"] = round(float(pb.gcv("rr", X1, yd, sw, area, k=5, reps=3)), 3)
        out["targets"][key] = t; print(key, t, flush=True)
    (ROOT / "config/commercial_model").mkdir(parents=True, exist_ok=True); json.dump(out, open(ROOT / f"config/commercial_model/{city}.json", "w"), indent=1)

if __name__ == "__main__": main()
