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
