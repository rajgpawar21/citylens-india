"""Check Bengaluru population rasters against the 2011 census for BBMP's 198 wards.

Inputs (all in data/census, from Open City Bengaluru): 'BBMP Ward Map - 2015.kml' (198 wards, placemark name 'Ward N')
and 'Bengaluru Data - Census 2011.csv' (Ward Num, Population). Ward numbers match between the two files.
Usage: python3 -I scripts/census_ward_check_bengaluru.py data/rasters/bengaluru_pop.tif data/rasters/bengaluru_pop_ghs2010.tif ...
Rasters are rescaled to the census total so only the PATTERN across wards is judged; raw totals are also printed.
The anchored raster matches the 2011 census by construction (1 km cells), so it is expected to score high and is not a test.
"""
import csv
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from shapely import contains_xy
from shapely.geometry import Polygon

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from traveltime.density import read_raster_points  # noqa: E402

D = Path("data/census")
NS = {"k": "http://www.opengis.net/kml/2.2"}


def load_wards():
    out = {}
    for pm in ET.parse(D / "BBMP Ward Map - 2015.kml").getroot().iter("{http://www.opengis.net/kml/2.2}Placemark"):
        m = re.match(r"Ward\s+(\d+)", pm.findtext("k:name", "", NS))
        if not m:
            continue
        polys = []
        for pg in pm.iter("{http://www.opengis.net/kml/2.2}Polygon"):   # outer ring minus inner rings
            def ring(tag):
                return [[tuple(map(float, t.split(",")[:2])) for t in c.text.split()]
                        for e in pg.iter("{http://www.opengis.net/kml/2.2}" + tag)
                        for c in e.iter("{http://www.opengis.net/kml/2.2}coordinates")]
            outer, inner = ring("outerBoundaryIs"), ring("innerBoundaryIs")
            if outer and len(outer[0]) >= 4:
                polys.append(Polygon(outer[0], [r for r in inner if len(r) >= 4]).buffer(0))
        out[int(m.group(1))] = polys
    return out


def rank(a):
    return np.argsort(np.argsort(a)).astype(float)


if __name__ == "__main__":
    wards = load_wards()
    cen = {int(r["Ward Num"]): int(r["Population"]) for r in csv.DictReader(open(D / "Bengaluru Data - Census 2011.csv"))}
    nums = sorted(set(wards) & set(cen))
    print(f"wards in KML {len(wards)}, in census {len(cen)}, matched {len(nums)}; census total {sum(cen[n] for n in nums):,}")
    pop = np.array([cen[n] for n in nums], float)
    area = np.array([sum(q.area for q in wards[n]) for n in nums]) * 111.2 * 108.4   # km2, equirectangular at 13N
    print("note: wards are drawn with near-equal populations (census 10th-90th pct %.0f-%.0f), so totals barely vary; "
          "the density rows (people/km2, log scale) are the meaningful test." % tuple(np.percentile(pop, [10, 90])))
    for path in sys.argv[1:]:
        x, y, v = read_raster_points(path)
        per = np.array([sum(v[contains_xy(p, x, y)].sum() for p in wards[n]) for n in nums])
        sc = per * pop.sum() / per.sum()
        err = np.abs(sc - pop) / pop
        print(f"\n{Path(path).name}: total in wards {per.sum():,.0f} ({per.sum() / pop.sum():.2f}x census)")
        print(f"  Pearson {np.corrcoef(per, pop)[0, 1]:.2f}, Spearman {np.corrcoef(rank(per), rank(pop))[0, 1]:.2f}, "
              f"median abs ward error {np.median(err) * 100:.0f}% (after rescaling), 90th pct {np.percentile(err, 90) * 100:.0f}%")
        ld, lc = np.log(per / area + 1), np.log(pop / area + 1)
        print(f"  density (log) Pearson {np.corrcoef(ld, lc)[0, 1]:.2f}, Spearman {np.corrcoef(rank(per / area), rank(pop / area))[0, 1]:.2f}, "
              f"median abs density error {np.median(np.abs(per * pop.sum() / per.sum() / pop - 1)) * 100:.0f}%")
        worst = np.argsort(-(sc - pop))[:3], np.argsort(sc - pop)[:3]
        print("  most over-counted wards: " + ", ".join(f"{nums[i]} ({sc[i] / pop[i]:.1f}x)" for i in worst[0]))
        print("  most under-counted wards: " + ", ".join(f"{nums[i]} ({sc[i] / pop[i]:.1f}x)" for i in worst[1]))
