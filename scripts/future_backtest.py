#!/usr/bin/env python3
"""Back-test for a future 'pipeline' term: do localities that gained many new mapped developments (OSM history) in years A..B see higher price growth afterwards?
Compares, per locality with buy prices in two years, (a) the number of new developments within R km during the window and (b) the later price growth (per year, log), with Spearman rank correlation.
Excludes objects that appear only through known bulk-mapping drives by using categories that matter for growth (offices, IT parks, industrial, apartments, metro/rail, flyovers, hospitals, universities).
usage: future_backtest.py --city pune [--r 1.5]"""
import json, math, argparse
from pathlib import Path
import numpy as np
from scipy.stats import spearmanr
ROOT = Path(__file__).resolve().parents[1]; ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--r", type=float, default=1.5); a = ap.parse_args()
meta = json.load(open(ROOT / f"web/data/{a.city}/meta.json")); lo0, la0 = meta["lonlat0"]; kx = 111.32 * math.cos(la0 * math.pi / 180); ky = 110.574
H = json.load(open(ROOT / f"web/data/{a.city}/future_history.json")); B = json.load(open(ROOT / f"web/data/{a.city}/buy.json"))
CATS = {"office_building", "it_park", "industrial_building", "apartments", "metro_station", "rail_station", "flyover", "hospital", "university", "mall", "commercial_land", "industrial_land"}
O = np.array([[(o["ln"] - lo0) * kx, (o["la"] - la0) * ky, o["y0"]] for o in H["objects"] if o["c"] in CATS and not o["before"]])
areas = [x for x in B["areas"] if x.get("p")]
def psf(x, y):
    v = x["p"].get(str(y)); return v["a"] if v and v.get("a") and v.get("n", 0) >= 3 else None
res = {}
for (ya, yb, yc) in [(2016, 2021, 2026), (2018, 2022, 2026), (2019, 2023, 2026)]:
    rows = []
    for x in areas:
        p0, p1 = None, psf(x, yc)
        for yy in range(ya, yb + 1): p0 = p0 or psf(x, yy)
        if not p0 or not p1: continue
        d = np.hypot(O[:, 0] - x["x"], O[:, 1] - x["y"]); n = int(((d <= a.r) & (O[:, 2] >= ya) & (O[:, 2] <= yb)).sum())
        rows.append((n, math.log(p1 / p0))) 
    if len(rows) >= 15:
        r = spearmanr([u for u, _ in rows], [v for _, v in rows]); res[f"new developments {ya}-{yb} vs price growth to {yc}"] = {"localities": len(rows), "spearman": round(float(r[0]), 3), "p": round(float(r[1]), 3)}
print(a.city, json.dumps(res, indent=1))
json.dump(res, open(ROOT / f"docs/future_backtest_{a.city}.json", "w"), indent=1)

# --- second test (Raj's framing): developments in a window should raise the RATE of price growth afterwards, with a lag (dp/dt goes up), not just the level of growth.
# accel = growth per year after the window minus growth per year before it; dev = new developments in the window; control = start price level (rank-partialled).
from scipy.stats import rankdata
acc = {}
for (y0, y1, y2, y3) in [(2016, 2019, 2022, 2026), (2016, 2020, 2023, 2026), (2017, 2020, 2022, 2026), (2018, 2021, 2023, 2026)]:
    rows = []
    for x in areas:
        def pick(lo, hi):
            for yy in range(lo, hi + 1):
                v = psf(x, yy)
                if v: return yy, v
            return None
        A = pick(y0, y1 - 1); Bm = pick(y1, y2); Cc = psf(x, y3)
        if not A or not Bm or not Cc or Bm[0] - A[0] < 1: continue
        g_before = math.log(Bm[1] / A[1]) / (Bm[0] - A[0]); g_after = math.log(Cc / Bm[1]) / (y3 - Bm[0])
        d = np.hypot(O[:, 0] - x["x"], O[:, 1] - x["y"]); n = int(((d <= a.r) & (O[:, 2] > A[0]) & (O[:, 2] <= Bm[0])).sum())
        rows.append((n, g_after - g_before, A[1], g_after))
    if len(rows) >= 15:
        n_, ac_, p0_, ga_ = (np.array(c, float) for c in zip(*rows)); r = spearmanr(n_, ac_)
        rn, ra, rp = rankdata(n_), rankdata(ac_), rankdata(p0_); bn = np.polyfit(rp, rn, 1); ba = np.polyfit(rp, ra, 1); pr = np.corrcoef(rn - np.polyval(bn, rp), ra - np.polyval(ba, rp))[0, 1]
        rg = spearmanr(n_, ga_)
        acc[f"developments {y0}-{y1}..{y2} vs change in growth rate to {y3}"] = {"localities": len(rows), "spearman_accel": round(float(r[0]), 3), "p": round(float(r[1]), 3), "partial_spearman_control_start_price": round(float(pr), 3), "spearman_vs_growth_after": round(float(rg[0]), 3)}
print(a.city, "acceleration test", json.dumps(acc, indent=1))
res["acceleration_test"] = acc; json.dump(res, open(ROOT / f"docs/future_backtest_{a.city}.json", "w"), indent=1)
