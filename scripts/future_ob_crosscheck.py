#!/usr/bin/env python3
"""Cross-check of OSM first-seen years against Google Open Buildings 2.5D Temporal (2016-2023, ~1.1 km cells).
Adds to web/data/<city>/future_history.json: "ob" = per-cell built-up curves {cell:[lon,lat], n:[n_buildings 2016..2023], h:[height 2016, 2023]} for cells with real buildings, and
"crosscheck" = Spearman correlation per OSM category between the number of OSM objects that appeared 2017-2023 in a cell and the satellite growth of that cell (n_buildings 2023-2016) plus the share of cells where OSM shows growth the satellite does not.
Needs the obt_<year>.csv files of branch data/open-buildings in --obt dir.  usage: future_ob_crosscheck.py --city pune --obt /tmp/obt"""
import json, argparse, math
from pathlib import Path
import pandas as pd, numpy as np
from scipy.stats import spearmanr
ROOT = Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--obt", default="/tmp/obt"); a = ap.parse_args()
Y = list(range(2016, 2024)); fr = []
for y in Y: d = pd.read_csv(f"{a.obt}/obt_{y}.csv"); fr.append(d[d.city == a.city].set_index(["cx", "cy"]))
idx = fr[0].index; N = pd.DataFrame({y: f.reindex(idx).n_buildings for y, f in zip(Y, fr)}); H = pd.DataFrame({y: f.reindex(idx).height for y, f in zip(Y, fr)})
keep = N[2023] >= 50; N = N[keep]; H = H[keep]
p = ROOT / f"web/data/{a.city}/future_history.json"; doc = json.load(open(p))
cells = [{"c": [round((cx + .5) * .01, 4), round((cy + .5) * .01, 4)], "n": [int(round(v)) for v in N.loc[(cx, cy)]], "h": [round(H.loc[(cx, cy), 2016], 1) if not math.isnan(H.loc[(cx, cy), 2016]) else None, round(H.loc[(cx, cy), 2023], 1) if not math.isnan(H.loc[(cx, cy), 2023]) else None]} for cx, cy in N.index]
grow = (N[2023] - N[2016]); cur = {}
for o in doc["objects"]:
    if o["y0"] < 2017 or o["y0"] > 2023 or o["before"] and False: continue
    k = (int(o["ln"] * 100), int(o["la"] * 100)); cur.setdefault(o["c"], {}); cur[o["c"]][k] = cur[o["c"]].get(k, 0) + 1
rep = {}
for cat, m in cur.items():
    s = pd.Series({k: m.get(k, 0) for k in N.index}); ok = s.sum() > 0
    if not ok: continue
    r, pv = spearmanr(s.values, grow.values); mism = float(((s > 0) & (grow <= grow.quantile(.25))).sum() / max((s > 0).sum(), 1))
    rep[cat] = {"objects_2017_2023": int(s.sum()), "spearman_vs_satellite_growth": round(float(r), 3), "p": round(float(pv), 4), "share_of_cells_where_satellite_shows_little_growth": round(mism, 3)}
doc["ob"] = {"years": Y, "note": "Google Open Buildings 2.5D Temporal, ~1.1 km cells with at least 50 buildings in 2023: n_buildings per year and mean height 2016/2023. Independent of mapping lag.", "cells": cells}; doc["crosscheck"] = rep
json.dump(doc, open(p, "w"), ensure_ascii=False, separators=(",", ":"))
print(a.city, "cells", len(cells)); [print(" ", k, v) for k, v in sorted(rep.items(), key=lambda kv: -kv[1]["objects_2017_2023"])]
