"""Numbers behind the flat-buyer map book (the deck): per-area compare metrics + headline score, price history, building and night-lights facts.
Reads the same files as the explorer, so the deck cannot drift from the app.   python scripts/deck_inputs.py OUT_DIR"""
import json, math, sys
import pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from traveltime.localities import same_name
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; W = ROOT / "web/data"
AREAS = {"pune": ["Hinjawadi", "Wagholi", "Wakad"], "bengaluru": ["Whitefield", "Sarjapur Road", "Thanisandra Main Road"]}
WT = {"jobs30": 20, "metro": 15, "sol": 20, "price": 25, "yield": 10, "lights": 10}   # same as CP_W in web/compare.js
MASTER = pd.read_csv(ROOT / "data/master/master_prices_full.csv", low_memory=False); MASTER = MASTER[(MASTER.asset_class == "flat_buy") & (MASTER.unit == "INR/sqft")]
PRIORITY = {"R27": 0, "R34": 1, "R1": 2}   # as scripts/export_buy.py: one source per area-year
SRC_NAME = {"R34": "Housing.com", "R1": "Anarock", "R27": "KONU"}
out = Path(sys.argv[1] if len(sys.argv) > 1 else "."); out.mkdir(parents=True, exist_ok=True)
C = json.load(open(W / "compare.json")); MS = {m["key"]: m for m in C["measures"]}
def pos(k, v):
    m = MS[k]; x = -v if k == "metro" else v
    return max(0.0, min(100.0, (x - m["lo"]) / (m["hi"] - m["lo"]) * 100))
cmp, facts = {}, {}
for city, names in AREAS.items():
    L = {x["name"]: x for x in C["cities"][city]["localities"]}; buy = {a["name"]: a for a in json.load(open(W / city / "buy.json"))["areas"]}
    bi = json.load(open(W / city / "building_intelligence.json")); lt = json.load(open(W / city / "lights_px.json"))
    for n in names:
        a = L[n]; m = a["m"]; ps = {k: round(pos(k, m[k])) for k in MS if k in m}
        num = den = 0
        for k, w in WT.items():
            if k in m: p = pos(k, m[k]); num += w * (100 - p if k == "price" else p); den += w
        cmp[f"{city}|{n}"] = {"m": m, "pos": ps, "score": num / den, "cover": den}
        ser = {}
        for y, e in (buy[n]["p"] or {}).items():
            v = e.get("a")
            if v is None or ("lo" in e and "hi" in e and not (e["lo"] <= v <= e["hi"])): continue
            ser[y] = {"a": v, "r2": e.get("r2"), "yl": e.get("yl"), "n": e.get("n"), "lo": e.get("lo"), "hi": e.get("hi")}
        mm = MASTER[(MASTER.city == city) & MASTER.locality.map(lambda t: same_name(t, n))]
        for y in ser:
            g = mm[mm.year == int(y)]
            if len(g): ser[y]["src"] = SRC_NAME.get(sorted(g.source_id, key=lambda q: PRIORITY.get(q, 9))[0], "other")
        for y in sorted(ser):   # drop a capture that repeats the previous year's average and range exactly (a stale copy of the same page)
            p = ser.get(str(int(y) - 1))
            if p and ser[y]["lo"] is not None and all(p[k] == ser[y][k] for k in ("a", "lo", "hi")): del ser[y]
        ix = [i for i in range(len(lt["x"])) if math.hypot(lt["x"][i] - a["x"], lt["y"][i] - a["y"]) <= 1.5]
        facts[f"{city}|{n}"] = {"city": city, "name": n, "ser": ser, "cov": m.get("cover", 0) / 100, "h": m.get("height"), "fsi": m.get("fsi"),
                                "lights": [round(sum(lt["v"][e][i] for i in ix) / len(ix) / 10, 2) for e in range(len(lt["v"]))] if ix else [], "epochs": lt.get("epochs") or lt.get("labels") or []}
json.dump(cmp, open(out / "cmp.json", "w")); json.dump(facts, open(out / "facts.json", "w"))
for k, v in cmp.items(): print(k, round(v["score"], 1), v["cover"], v["m"].get("price"), v["m"].get("price_year"), v["m"].get("sol"))
