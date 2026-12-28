"""Fit a per-city rent model from the CityLens pillars, and test whether it behaves like an efficient market.

Theory being tested (spelled out so it can be argued with):
  1. Rent today is driven by what a place offers today: jobs access (work), daily-life access (life), metro access (metro), jobs reachable (jobs).
  2. Prices are forward-looking: places expected to improve (a metro line due, a job cluster growing) are already priced up. So the fundamentals-only
     model should UNDER-predict places that later turn out to grow fast: the residual (actual minus fundamentals-expected) is the market's growth premium.
     If that holds, residual at t0 predicts later growth, and a forward term ('fut' = score change to the last known year, incl. scenario year) gets a positive weight.
Method: ln(2 BHK rent) demeaned within rent-year (absorbs city-wide inflation and the level shift between sources) regressed on z-scored pillars with
ridge regression (signed weights), grouped k-fold CV by area, then a growth test on areas with two or more rent years (out-of-fold residuals).
  python scripts/price_model.py [city ...]  -> config/price_model/<city>.json   (also imported by export_rent.py)
"""
import json, sys, math
from pathlib import Path
import numpy as np
from sklearn.linear_model import RidgeCV
from scipy.stats import spearmanr
ROOT = Path(__file__).resolve().parents[1]
CATS = ["dining", "nightlife", "malls", "cinemas", "parks"]   # kept as five separate features, not averaged
G_BASE = ["work"] + CATS + ["metro", "jobs", "dens", "built"]
G_CONN = ["t_station", "stn15", "gain", "rel_gain", "jobs_drive", "classic", "office_mass", "height", "floors", "fric"]
G_NBR = ["n2_work", "n2_life", "n2_metro", "n2_jobs", "n2_dens", "n5_work", "n5_life", "n5_metro", "n5_jobs"]
POI = ["sez", "offices", "it_firms", "workland", "dining", "nightlife", "malls", "cinemas", "parks", "hospitals", "education", "banks", "gyms", "hotels", "grocery", "clinics", "pharmacies"]
G_POI = [f"poi_{k}" for k in POI if k not in ("gyms", "hotels", "grocery", "clinics", "pharmacies")] + ["d_airport", "d_sez", "d_hospital", "d_lake", "lake_ha"]
G_POI2 = [f"poi_{k}" for k in ("gyms", "hotels", "grocery", "clinics", "pharmacies")]   # added 2026-12-28
G_LIGHT = ["light_lvl", "light_chg"]   # VIIRS night lights: level in the latest period and change since the first (500 m pixels, local mean within 0.75 km)
G_SLUM = ["slum_share", "d_slum"]   # only for cities with a slum layer (Bengaluru, Hyderabad, Delhi NCR)
G_FAB = ["fab_bui", "fab_str", "fab_oth", "fab_wat", "fab_gre", "fab_far"]   # urban-fabric shares (Overture footprints + road widths + WorldCover), 0.01 deg cells; "open" is the remainder and left out
G_OBT = ["ob_growth", "ob_level", "ob_height"]   # Google Open Buildings temporal: per-cell log growth 2016-2023 relative to the city, 2023 level, mean height
GROUPS = {"base": G_BASE, "base+connectivity": G_BASE + G_CONN, "base+neighbours": G_BASE + G_NBR, "base+poi": G_BASE + G_POI + G_SLUM, "all": G_BASE + G_CONN + G_NBR + G_POI + G_SLUM,
          # tested 2026-12-28, kept as candidates only: they lowered "all" in 3 of 4 cities, see docs/GROWTH_SIGNALS.md
          "base+fabric": G_BASE + G_FAB, "base+fabric+growth": G_BASE + G_FAB + G_OBT, "all+fabric+growth": G_BASE + G_CONN + G_NBR + G_POI + G_SLUM + G_FAB + G_OBT,
          "everything": G_BASE + G_CONN + G_NBR + G_POI + G_POI2 + G_SLUM + G_FAB + G_OBT + G_LIGHT}
NO_METRO = {"metro", "t_station", "stn15", "gain", "rel_gain", "n2_metro", "n5_metro"}


def nnls(X, y):   # signed ridge (alpha by CV); name kept so the call sites read the same. Negative weights are allowed: e.g. crowding or old-core effects.
    m = RidgeCV(alphas=[1, 3, 10, 30, 100, 300, 1000], fit_intercept=False).fit(X, y); return m.coef_, float(m.alpha_)


def load(city):
    from scipy.spatial import cKDTree
    P = json.load(open(ROOT / f"web/data/{city}/proximity.json")); C = json.load(open(ROOT / f"web/data/{city}/cells.json")); D = json.load(open(ROOT / f"web/data/{city}/density.json"))
    PT = json.load(open(ROOT / f"web/data/{city}/points.json"))
    yrs = [y["year"] for y in P["years"]]; sc = [bool(y["scenario"]) for y in P["years"]]
    cw = P["category_defaults"]; n = len(C["x"]); has_metro = bool(P.get("lines")); xy = np.c_[C["x"], C["y"]]; valid = np.array(C["valid"]).astype(bool)
    tree = cKDTree(xy[valid]); vidx = np.where(valid)[0]
    def lag(v, r):   # mean over valid cells within r km, excluding the cell itself
        out = np.zeros(n); nb = tree.query_ball_point(xy, r)
        for i, l in enumerate(nb):
            l = [vidx[j] for j in l if vidx[j] != i]; out[i] = v[l].mean() if l else v[i]
        return out
    pois = {}
    for l in PT["layers"]:
        if l["id"] in POI or l["id"] in ("airports", "lakes"):
            pts = np.array([[q[0], q[1]] for q in l["items"]], float).reshape(-1, 2); pois[l["id"]] = (pts, cKDTree(pts) if len(pts) else None)
    static = {"dens": np.log1p(np.array(D["pop_km2"], float)), "built": np.array(D["cover"], float), "office_mass": np.log1p(np.array(P["office_mass"], float)),
              "height": np.array(D["height_m"], float), "floors": np.array(D["floors"], float), "fric": np.array(C["fric"][0], float)}
    for k in POI:
        t = pois.get(k, (None, None))[1]; static[f"poi_{k}"] = np.log1p(np.array([len(x) for x in t.query_ball_point(xy, 1.5)], float)) if t else np.zeros(n)
    for k, key in (("d_airport", "airports"), ("d_sez", "sez"), ("d_hospital", "hospitals")):
        t = pois.get(key, (None, None))[1]; static[k] = np.log1p(t.query(xy)[0]) if t else np.zeros(n)
    sp = ROOT / f"web/data/{city}/slums.json"
    if sp.exists() and json.load(open(sp)).get("licence") != "ODbL-1.0":   # official slum layers only: the thin OSM-tagged layer (Pune) is an unofficial lower bound and would encode mapping effort, not slums. Share of the 1.5 km disc covered by slum area (centroid-based) and log distance to the nearest slum
        from shapely.geometry import Polygon
        meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; kx = 111.320 * np.cos(np.radians(lat0)); S_ = []
        for sl in json.load(open(sp))["slums"]:
            q = Polygon(sl["r"][0]); S_.append([(q.centroid.x - lon0) * kx, (q.centroid.y - lat0) * 110.574, sl.get("a") or q.area * kx * 110.574 * 1e6])
        S_ = np.array(S_); st = cKDTree(S_[:, :2]); share = np.zeros(n)
        for i, l in enumerate(st.query_ball_point(xy, 1.5)): share[i] = S_[l, 2].sum() / 1e6 / (np.pi * 1.5**2) if l else 0.0
        static["slum_share"] = np.sqrt(share); static["d_slum"] = np.log1p(st.query(xy)[0])
    meta = json.load(open(ROOT / f"web/data/{city}/meta.json")); lon0, lat0 = meta["lonlat0"]; kx0 = 111.320 * np.cos(np.radians(lat0))
    ck = list(zip(np.floor((lon0 + xy[:, 0] / kx0) * 100 + 1e-9).astype(int), np.floor((lat0 + xy[:, 1] / 110.574) * 100 + 1e-9).astype(int)))
    fp = ROOT / f"web/data/{city}/fabric.json"
    if fp.exists():
        FB = {(c["cx"], c["cy"]): c for c in json.load(open(fp))["cells"]}
        for k_, key in (("fab_bui", "bui"), ("fab_str", "str"), ("fab_oth", "oth"), ("fab_wat", "wat"), ("fab_gre", "gre"), ("fab_far", "far")):
            v = np.array([FB[c][key] / 1000 if c in FB else np.nan for c in ck], float); static[k_] = np.where(np.isnan(v), np.nanmean(v) if np.isfinite(v).any() else 0, v)
    lp = ROOT / f"web/data/{city}/lights_px.json"
    if lp.exists():
        L = json.load(open(lp)); lxy = np.c_[L["x"], L["y"]]; lt = cKDTree(lxy); v0 = np.array(L["v"][0], float); v1 = np.array(L["v"][-1], float)
        lv = np.zeros(n); lc = np.zeros(n)
        for i, l in enumerate(lt.query_ball_point(xy, 0.75)):
            if not l: l = [int(lt.query(xy[i])[1])]
            lv[i] = np.log1p(v1[l].mean() / 10.0); lc[i] = np.log((v1[l].mean() + 1.0) / (v0[l].mean() + 1.0))
        static["light_lvl"] = lv; static["light_chg"] = lc - np.median(lc[valid])
    op = ROOT / "data/external_cache/obt_all"
    if (op / "obt_2016.csv").exists() and (op / "obt_2023.csv").exists():
        import pandas as pd
        a = pd.read_csv(op / "obt_2016.csv"); b = pd.read_csv(op / "obt_2023.csv"); a = a[a.city == city].set_index(["cx", "cy"]); b = b[b.city == city].set_index(["cx", "cy"])
        g = {}; lv = {}; hh = {}
        for c in set(ck):
            if c in b.index:
                n1 = float(b.loc[c, "n_buildings"]); n0 = float(a.loc[c, "n_buildings"]) if c in a.index else 0.0
                g[c] = np.log((n1 + 5) / (n0 + 5)); lv[c] = np.log1p(n1); hh[c] = float(b.loc[c, "height"])
        if g:
            gm = np.median(list(g.values()))
            static["ob_growth"] = np.array([g.get(c, gm) for c in ck]) - gm; static["ob_level"] = np.array([lv.get(c, 0.0) for c in ck]); static["ob_height"] = np.array([hh.get(c, 0.0) for c in ck])
    lk = [l for l in PT["layers"] if l["id"] == "lakes"]   # nearest lake (log km) and lake area (ha) within 2 km
    if lk and lk[0]["items"]:
        L_ = np.array([[q[0], q[1], q[3]] for q in lk[0]["items"]], float); lt = cKDTree(L_[:, :2]); static["d_lake"] = np.log1p(lt.query(xy)[0])
        static["lake_ha"] = np.log1p(np.array([L_[l, 2].sum() if l else 0.0 for l in lt.query_ball_point(xy, 2.0)]))
    F = {}
    for yi in range(len(yrs)):
        f = {"work": np.array(P["work"][yi], float), **{c: np.array(P["life"][c][yi], float) for c in CATS}, "metro": np.array(P["metro"][yi], float) if has_metro else np.zeros(n),
             "jobs": np.log1p(np.array(P["jobs30"][yi], float)), "t_station": np.log1p(np.array(P["t_station"][yi], float)), "stn15": np.array(P["stn15"][yi], float),
             "gain": np.array(P["gain"][yi], float), "rel_gain": np.array(P["rel_gain"][yi], float), "jobs_drive": np.log1p(np.array(P["jobs30_drive"][yi], float)),
             "classic": np.array(P["classic_m"][yi], float), **static}
        f["life"] = sum(cw[c] * f[c] for c in CATS) / sum(cw.values())
        for r in (2, 5):
            for k in ("work", "life", "metro", "jobs") + (("dens",) if r == 2 else ()): f[f"n{r}_{k}"] = lag(f[k], r)
        F[yi] = {k: np.nan_to_num(v) for k, v in f.items()}
    ref = max(i for i, s_ in enumerate(sc) if not s_); keys = list(F[ref].keys())
    mu = {k: F[ref][k][valid].mean() for k in keys}; sd = {k: (F[ref][k][valid].std() or 1.0) for k in keys}
    drop = set() if has_metro else NO_METRO
    allf = [k for k in GROUPS["everything"] if k in F[ref] and k not in drop and F[ref][k][valid].std() > 1e-9]
    return dict(P=P, C=C, yrs=yrs, sc=sc, F=F, mu=mu, sd=sd, feats=allf, valid=valid, xy=xy, ref=ref, has_metro=has_metro)


def prox_year(M, year):   # latest non-scenario proximity year <= rent year (else the earliest)
    ok = [i for i, y in enumerate(M["yrs"]) if y <= year and not M["sc"][i]]
    return ok[-1] if ok else 0


def cell_of(M, x, y):
    d = (M["xy"][:, 0] - x) ** 2 + (M["xy"][:, 1] - y) ** 2; d[~M["valid"]] = 1e18; return int(d.argmin())


def zfeat(M, i, yi):
    return np.array([(M["F"][yi][k][i] - M["mu"][k]) / M["sd"][k] for k in M["feats"]])


def comp_z(M, i, yi):   # equal-weight work / life (average of the five categories) / metro, used only for the forward-change term
    z = lambda k: (M["F"][yi][k][i] - M["mu"][k]) / M["sd"][k]
    return float(np.mean([z("work"), z("life")] + ([z("metro")] if M["has_metro"] else [])))


def _key(t): return " ".join("".join(ch if ch.isalnum() else " " for ch in str(t).lower()).split())


def size_offsets(R):
    """How much a 1 BHK and a 3 BHK cost relative to a 2 BHK in the SAME area and year (paired log differences, so location cancels out).
    Used to put every size on one 2 BHK-equivalent scale, so that all sizes train one model. Per-year offsets are shrunk to the city-wide one (15 pseudo-pairs)."""
    d = {1: {}, 3: {}}
    for a in R["areas"]:
        for y, e in a["s"].items():
            if e.get("implied") or not e.get("r2"): continue
            for b in (1, 3):
                if e.get("r%d" % b): d[b].setdefault(y, []).append(math.log(e["r%d" % b] / e["r2"]))
    out = {"global": {"1": 0.0, "2": 0.0, "3": 0.0}, "by_year": {}, "n_pairs": {}}
    for b in (1, 3):
        allv = [v for l in d[b].values() for v in l]; g = float(np.median(allv)) if allv else (-0.35 if b == 1 else 0.35); out["global"][str(b)] = round(g, 4); out["n_pairs"][str(b)] = len(allv)
        for y, l in d[b].items(): out["by_year"].setdefault(y, {})[str(b)] = round((sum(l) + 15 * g) / (len(l) + 15), 4)
    return out


def size_noise(R, off):
    """Noise of each size on the common scale, from how much sizes of the SAME area-year disagree: Var(l1-l2)=s1+s2, Var(l3-l2)=s3+s2, Var(l1-l3)=s1+s3 (variances).
    Sizes that disagree more with the others (e.g. 3 BHK in Delhi NCR) get less weight in the fit. Falls back to equal weights when there are too few pairs."""
    D = {"12": [], "32": [], "13": []}
    for a in R["areas"]:
        for y, e in a["s"].items():
            if e.get("implied"): continue
            l = {b: math.log(e["r%d" % b]) - offset(off, y, b) for b in (1, 2, 3) if e.get("r%d" % b)}
            for k in D:
                i, j = int(k[0]), int(k[1])
                if i in l and j in l: D[k].append(l[i] - l[j])
    if min(len(v) for v in D.values()) < 15: return {"1": 0.15, "2": 0.15, "3": 0.15}
    a_, b_, d_ = (float(np.var(D[k])) for k in ("12", "32", "13")); s2 = (a_ + b_ - d_) / 2; s1, s3 = a_ - s2, b_ - s2
    return {k: round(max(v, 0.003) ** 0.5, 3) for k, v in zip("123", (s1, s2, s3))}


def offset(off, y, b):
    return 0.0 if int(b) == 2 else off["by_year"].get(str(y), {}).get(str(b), off["global"][str(b)])


INCLUDE_SOC = False   # society medians (2 BHK) lowered held-out accuracy when pooled in (Bengaluru -0.04, Hyderabad -0.03 R2; societies sit at building level, areas at locality level), so they stay a display and cross-check layer


def rows(city, M):
    """One row per (area or society, year, size) with ANY observed rent. `ly` is the log rent on the 2 BHK-equivalent scale (size offset removed), `ly_raw` the log rent itself."""
    R = json.load(open(ROOT / f"web/data/{city}/rent.full.json")); out = []; off = size_offsets(R); sg = size_noise(R, off); ref = float(np.median(list(sg.values())))
    last = len(M["yrs"]) - 1
    def add(name, x, y_, y, b, v, soc=False):
        i = cell_of(M, x, y_); yi = prox_year(M, int(y)); fut = comp_z(M, i, last) - comp_z(M, i, yi) if last > yi else 0.0
        out.append(dict(area=name, soc=soc, sw=min(2.0, max(0.4, ref / sg[str(b)])), year=int(y), bhk=b, ly=math.log(v) - offset(off, y, b), ly_raw=math.log(v), z=zfeat(M, i, yi), fut=fut, cell=i, yi=yi))
    for a in R["areas"]:
        for y, e in a["s"].items():
            if e.get("implied"): continue
            for b in (1, 2, 3):
                if e.get("r%d" % b): add(_key(a["name"]), a["x"], a["y"], y, b, e["r%d" % b])
    if INCLUDE_SOC:
        for t in R.get("societies", []):
            for y, e in t["s"].items():
                if e.get("r2"): add(_key(t.get("area") or t["name"]), t["x"], t["y"], y, 2, e["r2"], True)
    return out


def design(rs, use_fut, weighted=True):
    ys = sorted({r["year"] for r in rs}); y = np.array([r["ly"] for r in rs]); X = np.array([np.r_[r["z"], r["fut"]] if use_fut else r["z"] for r in rs])
    yr = np.array([r["year"] for r in rs]); Xd = X.copy(); yd = y.copy()
    for t in ys:
        m = yr == t; Xd[m] -= X[m].mean(0); yd[m] -= y[m].mean()
    if weighted and rs and "sw" in rs[0]: sw = np.array([r["sw"] for r in rs]); Xd = Xd * sw[:, None]; yd = yd * sw   # size weights (1 / noise of that size)
    return Xd, yd, yr, ys


def cv_r2(rs, use_fut, k=5, rep=4):
    names = sorted({r["area"] for r in rs}); rng = np.random.default_rng(7); sse = sst = 0.0; Xd, yd, yr, ys = design(rs, use_fut)
    for _ in range(rep):
        perm = rng.permutation(len(names)); fold = {names[j]: n % k for n, j in enumerate(perm)}; f = np.array([fold[r["area"]] for r in rs])
        for q in range(k):
            tr, te = f != q, f == q
            if te.sum() == 0 or tr.sum() < 10: continue
            w, _ = nnls(Xd[tr], yd[tr]); sse += ((yd[te] - Xd[te] @ w) ** 2).sum(); sst += (yd[te] ** 2).sum()
    return 1 - sse / sst if sst else float("nan")


def fit_city(city):
    M = load(city); rs = rows(city, M); yrs = sorted({r["year"] for r in rs}); cnt = {y: sum(1 for r in rs if r["year"] == y) for y in yrs}
    ys = [y for y in yrs if cnt[y] >= 12]; rs = [r for r in rs if r["year"] in ys]
    if len(ys) < 1 or len(rs) < 40: return None
    allf = list(M["feats"]); cvg = {}; best = None
    for g, names in GROUPS.items():   # which feature set generalises best in this city (grouped CV by area)
        idx = [allf.index(f) for f in names if f in allf]; rg = [{**r, "z": r["z"][idx]} for r in rs]; cvg[g] = (round(cv_r2(rg, False, rep=2), 3), len(idx))
        if best is None or cvg[g][0] > cvg[best][0] + 0.005: best = g   # small margin so extra features must earn their place
    idx = [allf.index(f) for f in GROUPS[best] if f in allf]; rs = [{**r, "z": r["z"][idx]} for r in rs]; M["feats"] = [allf[i] for i in idx]
    rep = {"city": city, "feature_set": best, "cv_by_feature_set": {g: {"cv_r2": v[0], "n_features": v[1]} for g, v in cvg.items()}, "n_obs": len(rs), "n_by_year": {str(y): cnt[y] for y in ys}, "features": M["feats"]}
    comp_only = np.array([[np.mean([r["z"][M["feats"].index("work")], np.mean([r["z"][M["feats"].index(c)] for c in CATS])] + ([r["z"][M["feats"].index("metro")]] if "metro" in M["feats"] else []))] for r in rs])
    Xd, yd, yr, _ = design(rs, False); cd = comp_only.copy()
    for t in ys: m = yr == t; cd[m] -= cd[m].mean()
    b = float((cd[:, 0] @ yd) / (cd[:, 0] @ cd[:, 0])); rep["r2_equal_weight_composite"] = round(1 - ((yd - b * cd[:, 0]) ** 2).sum() / (yd ** 2).sum(), 3)
    rep["cv_r2_fundamentals"] = round(cv_r2(rs, False), 3); rep["cv_r2_with_future_term"] = round(cv_r2(rs, True), 3)
    w, _ = nnls(Xd, yd); rep["weights"] = {k: round(float(v), 4) for k, v in zip(M["feats"], w)}; rep["in_sample_r2"] = round(1 - ((yd - Xd @ w) ** 2).sum() / (yd ** 2).sum(), 3)
    Xf, yf, _, _ = design(rs, True); wf, _ = nnls(Xf, yf); rep["weights_with_future"] = {k: round(float(v), 4) for k, v in zip(M["feats"] + ["future_change"], wf)}
    # year effects so that expected = exp(fe[year] + w.z)
    rep["fe"] = {str(t): round(float(np.mean([r["ly"] - r["z"] @ w for r in rs if r["year"] == t])), 4) for t in ys}
    # growth test with out-of-fold residuals
    names = sorted({r["area"] for r in rs}); rng = np.random.default_rng(11); fold = {n: i % 5 for i, n in enumerate(rng.permutation(names))}
    f = np.array([fold[r["area"]] for r in rs]); oof = np.zeros(len(rs))
    for q in range(5):
        tr, te = f != q, f == q
        if te.sum() and tr.sum() > 10: wq, _ = nnls(Xd[tr], yd[tr]); oof[te] = yd[te] - Xd[te] @ wq
    by = {}; cell_of_name = {r["area"]: r["cell"] for r in rs}
    ay = {}
    for j, r in enumerate(rs): ay.setdefault((r["area"], r["year"]), []).append((r["ly"], oof[j], r["fut"]))   # several sizes of one area-year count once (their mean)
    for (a_, y_), v in ay.items(): by.setdefault(a_, []).append((y_, float(np.mean([q[0] for q in v])), float(np.mean([q[1] for q in v])), float(np.mean([q[2] for q in v]))))
    pairs = []
    for a, v in by.items():
        v.sort()
        if len(v) >= 2 and v[-1][0] - v[0][0] >= 2: pairs.append((a, (v[-1][1] - v[0][1]) / (v[-1][0] - v[0][0]), v[0][2], v[0][3], v[0][0], v[-1][0]))
    if len(pairs) >= 12:
        g = np.array([p[1] for p in pairs]); g = g - np.median(g); e0 = np.array([p[2] for p in pairs]); fu = np.array([p[3] for p in pairs])
        r2, p2 = spearmanr(fu, g) if fu.std() > 0 else (float("nan"), float("nan"))
        # own-area residual vs own growth is biased negative (noise in the base-year level appears in both), so also test on 3 km zones where that noise averages out
        zone = {}
        for p_, gg, ee in zip(pairs, g, e0):
            k = (int(M["xy"][cell_of_name[p_[0]]][0] // 3), int(M["xy"][cell_of_name[p_[0]]][1] // 3)); zone.setdefault(k, []).append((gg, ee))
        zz = [(np.mean([a for a, _ in v]), np.mean([b for _, b in v])) for v in zone.values() if len(v) >= 3]
        rz, pz = spearmanr([b for _, b in zz], [a for a, _ in zz]) if len(zz) >= 6 else (float("nan"), float("nan"))
        r1, p1 = spearmanr(e0, g)
        rep["growth_test"] = {"n_areas": len(pairs), "span": f"{min(p[4] for p in pairs)}-{max(p[5] for p in pairs)}", "spearman_residual_vs_later_growth": round(float(r1), 3), "p": round(float(p1), 4), "zone_level": None if np.isnan(rz) else {"n_zones": len(zz), "spearman": round(float(rz), 3), "p": round(float(pz), 4)},
                              "spearman_future_score_change_vs_growth": None if np.isnan(r2) else round(float(r2), 3), "p_future": None if np.isnan(p2) else round(float(p2), 4)}
    return rep


def expected_ln(city_model, z):   # used by export_rent: ln expected 2 BHK rent
    w = np.array([city_model["weights"][k] for k in city_model["features"]]); return float(np.asarray(z) @ w)


if __name__ == "__main__":
    only = sys.argv[1:] or ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
    (ROOT / "config/price_model").mkdir(parents=True, exist_ok=True)
    for c in only:
        r = fit_city(c)
        if not r: print(c, "not enough rent data"); continue
        json.dump(r, open(ROOT / f"config/price_model/{c}.json", "w"), indent=1); print(json.dumps(r))
