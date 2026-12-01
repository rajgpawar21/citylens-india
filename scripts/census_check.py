"""Check population rasters against census-based figures for Pune Municipal Corporation (PMC) and Pimpri Chinchwad (PCMC).

Ground truth used (all public, none is perfect):
  * City totals, Census of India 2001 and 2011: PMC 2,538,473 -> 3,124,458; PCMC 1,012,472 -> 1,727,692
    (citypopulation.de / census2011.co.in).
  * Ward pattern: PMC's 76 electoral wards of 2012 (boundaries traced by DataMeet Pune, CC BY-SA 2.5 IN; 2012 voter
    counts from DataMeet's pune-wards-info.csv). Voters are adults only, so voters x (3,124,458 / total voters) is a
    PROXY for each ward's 2011 population, noisy where the age mix differs.
  * PCMC has no ward populations here; only its city total is checked (polygons: DataMeet PCMC electoral wards).

Usage (clone https://github.com/datameet/Pune_wards first):
  python3 scripts/census_check.py [Pune_wards clone; default data/census] data/rasters/pune_pop.tif data/rasters/pune_pop_ghs2025.tif ...
Raster epoch is read from the file name: contains 2025 -> 2025, otherwise 2020.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
from shapely import contains_xy
from shapely.geometry import shape
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from traveltime.density import read_raster_points  # noqa: E402

PMC = {2001: 2_538_473, 2011: 3_124_458}
PCMC = {2001: 1_012_472, 2011: 1_727_692}


def _f(root, datameet, local):   # works on a DataMeet clone (GeoData/, CSVs/) or on the copies kept in data/census
    for c in (root / local, root / "GeoData" / datameet, root / datameet):
        if c.exists():
            return c
    raise FileNotFoundError(local)


def rank(a):
    return np.argsort(np.argsort(a)).astype(float)


def spearman(a, b):
    return float(np.corrcoef(rank(a), rank(b))[0, 1])


def band(year):
    """Plausible city total in `year`: PMC grows at its 2001-11 rate; PCMC between that rate and its own (faster) 2001-11 rate."""
    gp = (PMC[2011] / PMC[2001]) ** 0.1; gc = (PCMC[2011] / PCMC[2001]) ** 0.1
    n = year - 2011
    pmc = PMC[2011] * gp ** n
    return pmc + PCMC[2011] * gp ** n, pmc + PCMC[2011] * gc ** n


if __name__ == "__main__":
    root = Path(sys.argv[1]) if Path(sys.argv[1]).is_dir() else Path("data/census"); rasters = [a for a in sys.argv[1:] if a.endswith(".tif")]
    wards = json.load(open(_f(root, "pune-electoral-wards.geojson", "pune_wards_2012.geojson")))["features"]
    info = {int(r["wardnum"]): r for r in csv.DictReader(open(_f(root, "CSVs/pune-wards-info.csv", "pune_wards_2012_voters.csv"))) if r["wardnum"].isdigit()}
    polys = [shape(f["geometry"]) for f in wards]
    nums = [f["properties"]["wardnum"] for f in wards]
    pcmc = unary_union([shape(f["geometry"]) for f in json.load(open(_f(root, "pcmc-electoral-wards.geojson", "pcmc_wards.geojson")))["features"]])
    have = [i for i, n in enumerate(nums) if n in info and info[n]["voters"].isdigit()]
    voters = np.array([int(info[nums[i]]["voters"]) for i in have], float)
    proxy = voters * PMC[2011] / voters.sum()
    print(f"PMC wards with voters: {len(have)} of {len(polys)}; PCMC polygon area {pcmc.area * 111.2 * 105:.0f} km2")
    for path in rasters:
        import re; m = re.search(r"(20\d\d)", Path(path).name); year = int(m.group(1)) if m else 2020
        x, y, v = read_raster_points(path)
        per = np.array([v[contains_xy(polys[i], x, y)].sum() for i in have])
        pmc_tot = v[contains_xy(unary_union(polys), x, y)].sum(); pc_tot = v[contains_xy(pcmc, x, y)].sum()
        lo, hi = band(year)
        # scale each raster to the ward proxy's total so only the PATTERN is judged here
        sc = per * proxy.sum() / per.sum()
        err = np.abs(sc - proxy) / proxy
        print(f"\n{Path(path).name} (epoch {year})")
        print(f"  PMC total {pmc_tot:,.0f}  PCMC total {pc_tot:,.0f}  both {pmc_tot + pc_tot:,.0f}; plausible band {lo:,.0f}-{hi:,.0f}")
        print(f"  PMC ward pattern vs voter proxy: Pearson {np.corrcoef(per, proxy)[0, 1]:.2f}, Spearman {spearman(per, proxy):.2f}, "
              f"median abs ward error {np.median(err) * 100:.0f}% (after rescaling to equal totals)")
