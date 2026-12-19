"""Can a pooled model (fitted on Pune, Bengaluru, Hyderabad, Delhi NCR) rank rents in a city it never saw? Leave-one-city-out test.
Features: the within-city z-scored base pillars that exist for every city without a metro (work, five amenity categories, jobs, density, built-up).
Target: ln rent demeaned within city-year. Metric: R^2 and Spearman of the held-out city's area-year rents. If this fails, no extrapolated index may be shipped for Prayagraj/Jhansi.
  python scripts/pooled_loco.py  -> config/price_model/pooled_loco.json"""
import json, numpy as np, sys
from pathlib import Path
from scipy.stats import spearmanr
sys.path.insert(0, str(Path(__file__).resolve().parent)); import price_model as pm
ROOT = Path(__file__).resolve().parents[1]; FEAT = ["work"] + pm.CATS + ["jobs", "dens", "built"]
data = {}
for c in ["pune", "bengaluru", "hyderabad", "delhi_ncr"]:
    M = pm.load(c); idx = [M["feats"].index(k) for k in FEAT]; rs = pm.rows(c, M)
    X = np.array([r["z"][idx] for r in rs]); y = np.array([r["ly"] for r in rs]); yr = np.array([r["year"] for r in rs])
    for t in set(yr): m = yr == t; X[m] -= X[m].mean(0); y[m] -= y[m].mean()
    data[c] = (X, y, [r["area"] for r in rs])
out = {"features": FEAT, "cities": {}}
for held in data:
    Xtr = np.vstack([data[c][0] for c in data if c != held]); ytr = np.concatenate([data[c][1] for c in data if c != held])
    w, a = pm.nnls(Xtr, ytr); Xh, yh, _ = data[held]; p = Xh @ w
    r2 = 1 - ((yh - p) ** 2).sum() / (yh ** 2).sum(); rho = spearmanr(p, yh).statistic
    out["cities"][held] = {"r2": round(float(r2), 3), "spearman": round(float(rho), 3), "n": len(yh)}
Xa = np.vstack([d[0] for d in data.values()]); ya = np.concatenate([d[1] for d in data.values()]); w, a = pm.nnls(Xa, ya)
out["pooled_weights"] = {k: round(float(v), 3) for k, v in zip(FEAT, w)}
out["verdict"] = "transfers" if np.mean([v["spearman"] for v in out["cities"].values()]) >= 0.35 and min(v["r2"] for v in out["cities"].values()) > 0 else "does not transfer well enough to extrapolate"
(ROOT / "config/price_model/pooled_loco.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))
