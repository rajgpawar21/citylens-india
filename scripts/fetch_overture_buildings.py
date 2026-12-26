"""Overture buildings composition for the six CityLens boxes, one release per run (GitHub Actions; the sandbox cannot reach the mirror).
python3 scripts/fetch_overture_buildings.py <release> <outdir>
Writes <outdir>/bcomp_<release>.csv: release, city, dataset (first source), upd_year (year of that source's update_time, 'none' if missing), has_height, n.
Also bcell_<release>.csv: counts per city x ~1.1 km cell x dataset (for a built-up map by source)."""
import sys
from pathlib import Path
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_overture_history import BOXES, con, parts


def main(r, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    src, cols, xk, yk, cond = parts(r, 'buildings', 'building')
    case = ' '.join(f"WHEN bbox.{xk} BETWEEN {b[0]} AND {b[2]} AND bbox.{yk} BETWEEN {b[1]} AND {b[3]} THEN '{c}'" for c, b in BOXES.items())
    hh = "(height IS NOT NULL OR num_floors IS NOT NULL)" if 'num_floors' in cols else ("(height IS NOT NULL)" if 'height' in cols else "false")
    upd = "coalesce(substr(sources[1].update_time::VARCHAR, 1, 4), 'none')" if 'update_time' in cols['sources'] else "'none'"
    q = f"SELECT CASE {case} END city, coalesce(sources[1].dataset,'?') dataset, {upd} upd_year, {hh} has_height, count(*) n FROM {src} WHERE {cond} GROUP BY ALL"
    d = con.execute(q).df(); d.insert(0, 'release', r); d.to_csv(out / f'bcomp_{r}.csv', index=False); print(d.groupby(['city', 'dataset']).n.sum().to_string(), flush=True)
    q2 = (f"SELECT CASE {case} END city, floor((bbox.{xk}+0)/0.01)::INT cx, floor((bbox.{yk}+0)/0.01)::INT cy, coalesce(sources[1].dataset,'?') dataset, count(*) n "
          f"FROM {src} WHERE {cond} GROUP BY ALL")
    c = con.execute(q2).df(); c.insert(0, 'release', r); c.to_csv(out / f'bcell_{r}.csv.gz', index=False); print('cells', len(c), flush=True)


if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
