"""Nightlights tab data for the four main cities, from India Geodata's audited nightlights releases (https://yashveeeeeeer.github.io/india-geodata/nightlights/).
 Open  -> web/data/<city>/nightlights.json : the city's district(s), Census 2011 (harmonized 1992-2025: Li et al. DMSP-scale and Chen et al. VIIRS-scale, annual VIIRS 2012-2025, monthly + Jan-Oct partial-year 2026).
 Restricted (CC BY-NC-SA, Susewind boundaries; git-ignored) -> web/data/<city>/restricted/nightlights.json : assembly constituencies (AC) whose centre lies in the city box, their parliamentary constituencies (PC),
          the same series per constituency, and the median 2-BHK rent and rent change of the map areas inside each AC.
 Inputs are cached under data/external_cache/nl/ (download URLs in config/nightlights_sources.json). Usage: python scripts/build_nightlights.py [city ...]"""
import json, math, sys
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_geodata import ROOT, city_box
from build_geodata_points import to_xy
from shapely.geometry import box as sbox
from shapely.ops import transform
NL = ROOT / "data/external_cache/nl"; CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
F = {k: NL / v for k, v in {"dh": "nightlights_district_harmonized.parquet", "dm": "nightlights_district-census2011_viirs-monthly-2026.parquet", "dp": "nightlights_district-census2011_viirs-partial-2026.parquet",
     "ah": "nightlights_ac_harmonized.parquet", "am": "nightlights_susewind-ac_viirs-monthly-2026.parquet", "ap": "nightlights_susewind-ac_viirs-partial-2026.parquet",
     "ph": "nightlights_susewind-pc_harmonized.parquet", "pm": "nightlights_susewind-pc_viirs-monthly-2026.parquet"}.items()}
r1 = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 2)

def wmean(g, col, w):
    g = g.dropna(subset=[col, w]); return float((g[col] * g[w]).sum() / g[w].sum()) if len(g) and g[w].sum() > 0 else None

def series(h, m, p, ids, kind):
    """h harmonized, m monthly 2026, p partial 2026 -> dict of per-year arrays (pixel-weighted when several regions are pooled)."""
    h = h[h.region_id.isin(ids)]; yrs = sorted(h.year.unique())
    li = [r1(wmean(h[h.year == y], "dmsp_like_mean", "dmsp_like_grid_pixels")) for y in yrs]
    chen = [r1(wmean(h[h.year == y], "viirs_like_mean", "viirs_like_grid_pixels")) for y in yrs]
    mm = m[m.region_id.isin(ids)]; months = sorted(mm.month.unique())
    mon = [r1(wmean(mm[mm.month == k], "mean", "valid_pixels")) for k in months]
    pp = p[p.region_id.isin(ids)]
    out = {"years": [int(y) for y in yrs], "li": li, "chen": chen, "months_2026": [str(k) for k in months], "monthly_2026": mon, "partial_2026": r1(wmean(pp, "mean", "valid_pixels")) if len(pp) else None,
           "area_km2": r1(h.drop_duplicates("region_id").area_km2.sum())}
    c = [(y, v) for y, v in zip(yrs, chen) if v is not None]; d = dict(c)
    if 2013 in d and 2025 in d and d[2013] > 0: out["cagr_2013_2025"] = round(((d[2025] / d[2013]) ** (1 / 12) - 1) * 100, 1)
    mv = [v for v in mon if v is not None]
    if mv: out["latest_month"] = str(months[len(mon) - 1 - next(i for i, v in enumerate(reversed(mon)) if v is not None)])
    return out

def main(cities):
    for k, f in F.items():
        if not f.exists(): raise SystemExit(f"missing {f.name}: see config/nightlights_sources.json")
    dh, dm, dp = (pd.read_parquet(F[k]) for k in ("dh", "dm", "dp")); ah, am, ap = (pd.read_parquet(F[k]) for k in ("ah", "am", "ap")); ph, pm = pd.read_parquet(F["ph"]), pd.read_parquet(F["pm"])
    acg = gpd.read_parquet(ROOT / "data/external_cache/Susewind_Assembly_Constituencies_2014.parquet"); acg = acg[acg.geometry.notna()]
    cd = json.load(open(ROOT / "config/city_districts.json"))
    for city in cities:
        base = ROOT / f"web/data/{city}"; fx = to_xy(city); did = [f"district-census2011:{int(i):03d}" for i in cd[city]["districts"]]
        have = set(dh.region_id)
        did = [i for i in did if i in have]
        per = []
        for i in did:
            s = series(dh, dm, dp, [i], "d"); nm = dh[dh.region_id == i].iloc[0]; per.append({"name": nm.region_name, "state": nm.state_name, **s})
        op = {"city": city, "districts": per, "pooled": series(dh, dm, dp, did, "d"), "source": "Nightlights by district: India Geodata (yashveeeeeeer/india-geodata) from Earth Observation Group VIIRS (CC BY 4.0), Li et al. 2020 and Chen et al. 2021 harmonization (CC BY 4.0), Census 2011 districts (DataMeet, CC BY 2.5 India). Aggregation MIT.",
              "notes": "li = DMSP-style digital number 0-63 (comparable 1992-2024); chen = VIIRS-style radiance nW/cm2/sr (comparable 1992-2025); 1992-2012 chen is a model estimate, not a measurement. 2026 is partial (Jan-Oct monthly VIIRS)."}
        (base).mkdir(parents=True, exist_ok=True); json.dump(op, open(base / "nightlights.json", "w"), separators=(",", ":"))
        # constituencies whose centre lies in the city box
        bb = sbox(*city_box(city, 0.0)); sel = acg[acg.geometry.representative_point().within(bb)]
        rent = json.load(open(base / "rent.full.json")) if (base / "rent.full.json").exists() else None
        acs = []; pcs = {}
        for r in sel.itertuples():
            rid = f"ac-susewind2014:{r.state}:{int(r.ac):03d}"
            if rid not in set(ah.region_id): continue
            s = series(ah, am, ap, [rid], "a"); poly = transform(lambda x, y, z=None: fx(x, y), r.geometry); rp = r.geometry.representative_point(); x, y = fx(rp.x, rp.y)
            row = {"name": r.ac_name, "pc": r.pc_name, "state": r.state, "x": x, "y": y, **s}
            if rent:
                ar = [a for a in rent["areas"] if poly.contains(__import__("shapely.geometry", fromlist=["Point"]).Point(a["x"], a["y"]))]
                v = {}
                for a in ar:
                    for yr, e in a["s"].items():
                        if e.get("r2"): v.setdefault(yr, []).append(e["r2"])
                ys = sorted(v)
                if ys: row["rent2"] = {yr: round(float(np.median(v[yr]))) for yr in ys}; row["rent_areas"] = len(ar)
            acs.append(row); pcs.setdefault((r.state, int(r.pc)), r.pc_name)
        plist = []
        for (st, n), nm in sorted(pcs.items(), key=lambda t: t[1]):
            rid = f"susewind-pc:{st}:{n}"
            if rid in set(ph.region_id): plist.append({"name": nm, "state": st, **series(ph, pm, pm.iloc[0:0], [rid], "p")})
        rp = {"city": city, "acs": sorted(acs, key=lambda a: -(a["chen"][-1] or 0)), "pcs": plist, "source": "Assembly and parliamentary constituency nightlights: Susewind (CC BY-NC-SA 4.0) via India Geodata; EOG VIIRS, Li and Chen harmonization (CC BY 4.0). Non-commercial use only.",
              "notes": "Constituency boundaries are the 2014 Susewind set, applied to all years. Rent columns are the median 2-BHK rent of map areas whose centre lies in the constituency (few areas in some years)."}
        (base / "restricted").mkdir(parents=True, exist_ok=True); json.dump(rp, open(base / "restricted" / "nightlights.json", "w"), separators=(",", ":"))
        print(city, "districts", len(per), "ACs", len(acs), "PCs", len(plist), "pooled CAGR", op["pooled"].get("cagr_2013_2025"))

if __name__ == "__main__": main(sys.argv[1:] or CITIES)
