"""Expected commercial rent from fundamentals, per area, out-of-fold (each area is predicted by a model that never saw it), for office and shop.
Output web/data/<city>/commercial_expected.json: {areas:{name:{office:{act,exp,ratio,n},shop:{...}}}, cv_r2:{office,shop}}; ratio = actual / expected (above 1 = asking rent higher than the area's fundamentals imply).
The model choice (feature set x estimator) is made by grouped CV on all data, then predictions are 5-fold grouped, averaged over 3 repeats. Usage: OMP_NUM_THREADS=1 python scripts/commercial_expected.py --city pune"""
import argparse, json, sys, numpy as np
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import price_model as pm, price_model_blend as pb
ROOT = Path(__file__).resolve().parents[1]
GRP = ["base", "base+neighbours", "everything"]; KIND = ["rr", "hgb", "blend"]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); a = ap.parse_args(); city = a.city
    M = pm.load(city); C = json.load(open(ROOT / f"web/data/{city}/commercial.json")); yi = max(i for i, s in enumerate(M["sc"]) if not s); allf = list(M["feats"]); out = {"city": city, "areas": {}, "cv_r2": {}, "model": {}}
    for typ in ("office", "shop"):
        rows = [(x, x["s"][typ + ":rent"]["now"]) for x in C["areas"] if typ + ":rent" in x.get("s", {}) and x["s"][typ + ":rent"].get("now") and x["s"][typ + ":rent"]["now"]["n"] >= 3]
        if len(rows) < 30: continue
        idx = [pm.cell_of(M, x["x"], x["y"]) for x, _ in rows]; Z = np.array([pm.zfeat(M, i, yi) for i in idx]); y = np.log(np.array([s["med"] for _, s in rows])); sw = np.sqrt(np.minimum(np.array([s["n"] for _, s in rows]), 100) / 10.0); area = np.array([x["name"] for x, _ in rows])
        mu = (sw ** 2 * y).sum() / (sw ** 2).sum(); yd = y - mu; best = None
        for g in GRP:
            cols = [allf.index(f) for f in pm.GROUPS[g] if f in allf]
            for kd in KIND:
                r = pb.gcv(kd, Z[:, cols], yd, sw, area, k=5, reps=2, seed=3)
                if best is None or r > best[0]: best = (r, kd, g, cols)
        _, kd, g, cols = best; pred = np.zeros(len(y)); cnt = np.zeros(len(y)); sse = sst = 0.0
        for r in range(3):
            f = pb.folds(area, 5, 20 + r)
            for q in range(5):
                tr, te = f != q, f == q; p = pb.fit_model(kd, Z[tr][:, cols], yd[tr], sw[tr])(Z[te][:, cols]); pred[te] += p; cnt[te] += 1
        pred = pred / cnt; r2 = 1 - (sw ** 2 * (yd - pred) ** 2).sum() / (sw ** 2 * yd ** 2).sum()
        out["cv_r2"][typ] = round(float(r2), 3); out["model"][typ] = f"{kd}:{g}"
        for (x, s), pr in zip(rows, pred):
            e = np.exp(pr + mu); out["areas"].setdefault(x["name"], {})[typ] = {"act": round(float(s["med"]), 1), "exp": round(float(e), 1), "ratio": round(float(s["med"] / e), 3), "n": int(s["n"])}
        print(city, typ, out["cv_r2"][typ], out["model"][typ], flush=True)
    json.dump(out, open(ROOT / f"web/data/{city}/commercial_expected.json", "w"))
if __name__ == "__main__": main()
