"""City context table (web/data/context.json) from district-level sources: nightlights trend, built-up surface growth, nearest-airport traffic.
District data is regional context, not a within-city measurement, so it is shown in a comparison table and never used as a within-city model feature."""
import json, math, sys
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_geodata import ROOT, REG, CACHE, fetch
CITY = json.load(open(ROOT / "config/city_districts.json"))
NAMES = {k: v["name"] for k, v in CITY.items() if not k.startswith("_")}

def hav(lon1, lat1, lon2, lat2):
    p = math.pi / 180; a = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2; return 12742 * math.asin(math.sqrt(a))

if __name__ == "__main__":
    prov = json.load(open(ROOT / "config/geodata_sources.json")); paths = {}
    for n in ("Nightlights_District_Panel", "GHSL_Built_Up_District", "AAI_Airport_Traffic"):
        spec = REG["layers"][n]
        if n == "Nightlights_District_Panel":
            import hashlib; p = CACHE / spec["file"]; h = hashlib.sha256(p.read_bytes()).hexdigest()
        else: p, h = fetch(n)
        paths[n] = p; prov[n] = {"file": spec["file"], "sha256": h, "rows": int(len(gpd.read_parquet(p)) if p.suffix == ".parquet" else len(pd.read_csv(p)))}
    nl = pd.read_csv(paths["Nightlights_District_Panel"]); bu = pd.read_csv(paths["GHSL_Built_Up_District"]); ap = gpd.read_parquet(paths["AAI_Airport_Traffic"]); out = {}
    for key, name in NAMES.items():
        ids = CITY[key]["districts"]; lon0, lat0 = json.load(open(ROOT / f"web/data/{key}/meta.json"))["lonlat0"]
        n = nl[nl.district_id.isin(ids)]; yrs = sorted(n.year.unique()); mean = []
        for y in yrs:
            s = n[n.year == y]; w = s.valid_pixel_count.fillna(1.0); mean.append(round(float((s["mean"] * w).sum() / w.sum()), 3))
        b = bu[bu.district_id.isin(ids)].groupby("year").built_km2.sum(); ap2 = ap.assign(d=[hav(lon0, lat0, g.x, g.y) for g in ap.geometry]).sort_values("d")
        ap2 = ap2[ap2["passengers_2025"].fillna(0) >= 100000].iloc[0]
        i13, i24 = yrs.index(2013), yrs.index(2024)
        out[key] = {"name": name, "districts": [str(x) for x in n.drop_duplicates("district_id").district_name], "n_districts": len(ids),
                    "nightlights": {"years": [int(y) for y in yrs], "mean_radiance": mean, "cagr_2013_2024": round((mean[i24] / mean[i13]) ** (1 / 11) - 1, 4)},
                    "built_up": {"years": [int(y) for y in b.index], "km2": [round(float(v), 1) for v in b.values], "growth_2000_2020": round(float(b[2020] / b[2000] - 1), 3), "growth_1990_2020": round(float(b[2020] / b[1990] - 1), 3)},
                    "airport": {"name": str(ap2["name"]), "distance_km": round(float(ap2["d"]), 1), "passengers_2025_26": int(ap2["passengers_2025"]), "passengers_2024_25": int(ap2["passengers_2024"]) if pd.notna(ap2["passengers_2024"]) else None}}
    import hashlib; bp = CACHE / REG["layers"]["WorldPop_Building_Change_District"]["file"]; prov["WorldPop_Building_Change_District"] = {"file": bp.name, "sha256": hashlib.sha256(bp.read_bytes()).hexdigest()}
    bc = json.load(open(bp)); yrs_b = bc["years"]
    for key in out:
        tot = np.array([r["series"] for i in CITY[key]["districts"] for r in [bc["regions"].get(f"district-census2011:{i:03d}")] if r], float).sum(0)   # years x [count, surface m2, volume]
        out[key]["buildings"] = {"years": yrs_b, "count": [int(v) for v in tot[:, 0]], "growth_count_2016_2023": round(float(tot[-1, 0] / tot[0, 0] - 1), 3), "growth_volume_2016_2023": round(float(tot[-1, 2] / tot[0, 2] - 1), 3)}
    used = ["Nightlights_District_Panel", "GHSL_Built_Up_District", "AAI_Airport_Traffic", "WorldPop_Building_Change_District"]
    json.dump({"cities": out, "sources": [{"id": u, "attribution": REG["layers"][u]["attribution"], "licence": REG["layers"][u]["licence"]} for u in used],
               "caveat": "District-level context. Districts are much larger than the cities (Delhi NCR sums 13 districts), so these describe the region around each city, not the built-up city itself."}, open(ROOT / "web/data/context.json", "w"), separators=(",", ":"))
    json.dump(prov, open(ROOT / "config/geodata_sources.json", "w"), indent=1)
    for k, v in out.items(): print(k, v["nightlights"]["cagr_2013_2024"], v["built_up"]["growth_2000_2020"], v["airport"]["name"], v["airport"]["distance_km"], v["airport"]["passengers_2025_26"])
