"""Build web/data/compare.json: absolute, cross-city measures for every priced locality, on one common 0-100 ruler.

Each locality gets raw values (nearest ~1 km grid cell for access and density; mean within 1.5 km for buildings and night lights; latest clean price, rent and
yield from the scraped listings). The 0-100 position of a value is where it sits between the 5th and 95th percentile of ALL localities in ALL cities, so two
localities in different cities share one ruler. Higher always means more of the named thing, except 'Metro closeness' (minutes inverted)."""
import json, math, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]; W = ROOT / "web" / "data"
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
MEAS = [  # key, label, unit, group, note
    ("jobs30", "Jobs within 30 min", "jobs", "Access", "Jobs reachable within 30 minutes (model, latest year)"),
    ("metro", "Metro closeness", "min to station", "Access", "Minutes to the nearest metro station, inverted: closer is higher"),
    ("pop", "Population density", "people/km²", "Built form", "WorldPop"),
    ("cover", "Built-up share", "%", "Built form", "JRC GHSL built surface within 1.5 km"),
    ("height", "Building height", "m", "Built form", "JRC GHSL mean height within 1.5 km"),
    ("fsi", "Floor space index", "FSI", "Built form", "Built share times floors"),
    ("sol", "Standard of living (absolute)", "0 to 1", "Living", "Absolute standard-of-living score from density and floor space"),
    ("lights", "Night lights", "nW/cm²/sr", "Activity", "VIIRS, latest period within 1.5 km"),
    ("price", "Asking price", "₹/sq ft", "Market", "Latest clean listing mean"),
    ("rent", "2 BHK rent", "₹/month", "Market", "Latest rent record"),
    ("yield", "Gross yield", "%", "Market", "12 x rent / price"),
]
def load(c, f):
    try: return json.load(open(W / c / f))
    except Exception: return None
def clean_series(a):
    out = {}
    for y, e in (a.get("p") or {}).items():
        v = e.get("a")
        if v is None or ("lo" in e and "hi" in e and not (e["lo"] <= v <= e["hi"])): continue
        out[int(y)] = e
    # a capture that repeats the previous year's average AND range exactly is a stale copy of the same page, not a new reading: keep the first
    for y in sorted(out):
        prev = out.get(y - 1)
        if prev and all(prev.get(k) == out[y].get(k) for k in ("a", "lo", "hi")) and out[y].get("lo") is not None: del out[y]
    return out
out = {"measures": [dict(key=k, label=l, unit=u, group=g, note=n) for k, l, u, g, n in MEAS], "cities": {}}
for c in CITIES:
    cells, dens, prox, bld, lt = (load(c, f) for f in ("cells.json", "density.json", "proximity.json", "building_intelligence.json", "lights_px.json"))
    buy, rent, meta = load(c, "buy.json"), load(c, "rent.full.json"), load(c, "meta.json")
    if not (cells and buy): continue
    areas = {}
    for a in buy["areas"]: areas[a["name"]] = dict(name=a["name"], x=a["x"], y=a["y"], ser=clean_series(a))
    for a in (rent or {}).get("areas", []):
        if a["name"] not in areas: areas[a["name"]] = dict(name=a["name"], x=a["x"], y=a["y"], ser={})
    n = len(cells["x"]); L = []
    for a in areas.values():
        best, bd = -1, 1e9
        for i in range(n):
            if not cells["valid"][i]: continue
            d = math.hypot(cells["x"][i] - a["x"], cells["y"][i] - a["y"])
            if d < bd: bd, best = d, i
        if best < 0 or bd > 2.0: continue
        m = {}
        g = lambda arr: (arr[best] if arr and arr[best] is not None else None)
        m["jobs30"] = g(prox["jobs30"][-1]) if prox else None
        ts = g(prox["t_station"][-1]) if prox else None; m["metro"] = ts
        m["pop"], m["cover"], m["height"], m["fsi"], m["sol"] = (g(dens.get(k)) if dens else None for k in ("pop_km2", "cover", "height_m", "fsi", "sol_absolute"))
        if dens and dens.get("sol_absolute"):   # the score exists only for cells with >= 1,000 people/km2; an IT-park or edge locality can fall in an unscored cell, so use the scored cells within 1.5 km
            near = [dens["sol_absolute"][i] for i in range(n) if cells["valid"][i] and dens["sol_absolute"][i] is not None and math.hypot(cells["x"][i] - a["x"], cells["y"][i] - a["y"]) <= 1.5]
            m["sol"] = sum(near) / len(near) if near else None
        if m["cover"] is not None: m["cover"] *= 100
        if bld:
            idx = [i for i in range(bld["n"]) if math.hypot(bld["x_m"][i] / 1000 - a["x"], bld["y_m"][i] / 1000 - a["y"]) <= 1.5]
            if idx:
                mean = lambda k: (lambda v: sum(v) / len(v) if v else None)([bld[k][i] for i in idx if bld[k][i] is not None])
                m["cover"] = (mean("coverage") * 100) if mean("coverage") is not None else m["cover"]; m["height"] = mean("height_m") or m["height"]; m["fsi"] = mean("fsi") or m["fsi"]
        if lt:
            li = [i for i in range(len(lt["x"])) if math.hypot(lt["x"][i] - a["x"], lt["y"][i] - a["y"]) <= 1.5]
            if li: m["lights"] = sum(lt["v"][-1][i] for i in li) / len(li) / 10
        if a["ser"]:
            ys = sorted(a["ser"]); y = ys[-1]; e = a["ser"][y]; m["price"] = e["a"]; m["price_year"] = y
            if e.get("r2"): m["rent"] = e["r2"]
            if e.get("yl") is not None: m["yield"] = e["yl"]
            if "yield" not in m or "rent" not in m:
                for y2 in reversed(ys):
                    e2 = a["ser"][y2]
                    if "rent" not in m and e2.get("r2"): m["rent"] = e2["r2"]
                    if "yield" not in m and e2.get("yl") is not None: m["yield"] = e2["yl"]
        L.append(dict(name=a["name"], x=round(a["x"], 3), y=round(a["y"], 3), m={k: (round(v, 3) if isinstance(v, float) else v) for k, v in m.items() if v is not None}))
    out["cities"][c] = dict(name=(meta or {}).get("name", c), localities=sorted(L, key=lambda t: t["name"]))
# common ruler: p5 to p95 over every locality in every city
for ms in out["measures"]:
    k = ms["key"]; v = sorted((-t["m"][k] if k == "metro" else t["m"][k]) for c in out["cities"].values() for t in c["localities"] if k in t["m"])
    if len(v) < 20: ms["lo"] = ms["hi"] = None; continue
    ms["lo"], ms["hi"], ms["n"] = round(v[int(0.05 * (len(v) - 1))], 3), round(v[int(0.95 * (len(v) - 1))], 3), len(v)
json.dump(out, open(W / "compare.json", "w"), separators=(",", ":"))
print({c: len(v["localities"]) for c, v in out["cities"].items()}, [(m["key"], m["lo"], m["hi"]) for m in out["measures"]])
