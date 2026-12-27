"""Urban fabric per ~1.1 km cell for one CityLens city (GitHub Actions): what covers the ground.
python3 scripts/fetch_urban_fabric.py <city> <outdir>  ->  fabric_<city>.csv
 buildings  : Overture buildings footprint area (all sources, Nov 2026 release) per cell
 streets    : Overture transportation segments, length x assumed carriageway width by class (m), per cell, split into roads / paths
 land cover : ESA WorldCover 10 m 2021 v200 class fractions per cell (tree, shrub, grass, crop, built, bare, water, wetland)
Fractions are of the cell's area; 'other' = what is left. WorldCover 'built' is kept as a cross-check (buildings + streets + yards)."""
import sys, math
from pathlib import Path
import numpy as np, pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_overture_history import BOXES, con, parts
REL = '2026-11-18-0'
WIDTH = {'motorway': 20, 'trunk': 16, 'primary': 14, 'secondary': 11, 'tertiary': 9, 'residential': 6, 'living_street': 5, 'unclassified': 6, 'service': 4,
         'pedestrian': 4, 'footway': 2, 'steps': 1.5, 'path': 2, 'cycleway': 2.5, 'track': 3, 'bridleway': 2, 'unknown': 5}
PATHS = ('pedestrian', 'footway', 'steps', 'path', 'cycleway', 'track', 'bridleway')


def cellarea_m2(lat): return (0.01 * 111320) * (0.01 * 111320 * math.cos(math.radians(lat)))


def main(city, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True); w, s, e, n = BOXES[city]
    con.execute("INSTALL spatial; LOAD spatial;")
    # buildings: footprint area in m2 (degrees^2 x metres per degree, with cos(lat))
    src, cols, xk, yk, _ = parts(REL, 'buildings', 'building')
    b = con.execute(f"""SELECT floor(bbox.{xk}/0.01)::INT cx, floor(bbox.{yk}/0.01)::INT cy, sum(ST_Area(ST_GeomFromWKB(geometry)) * 111320*111320*cos(radians(bbox.{yk}))) bld_m2, count(*) bld_n
                        FROM {src} WHERE bbox.{xk} BETWEEN {w} AND {e} AND bbox.{yk} BETWEEN {s} AND {n} GROUP BY ALL""").df()
    print(city, 'building cells', len(b), 'total m2', int(b.bld_m2.sum()), flush=True)
    # streets
    src, cols, xk, yk, _ = parts(REL, 'transportation', 'segment')
    cond = f"bbox.{xk} BETWEEN {w} AND {e} AND bbox.{yk} BETWEEN {s} AND {n}"
    sg = con.execute(f"""SELECT floor(bbox.{xk}/0.01)::INT cx, floor(bbox.{yk}/0.01)::INT cy, coalesce(class,'unknown') cls,
                         sum(ST_Length(ST_GeomFromWKB(geometry)) * 111320 * cos(radians(bbox.{yk}))) len_m
                         FROM {src} WHERE subtype='road' AND {cond} GROUP BY ALL""").df()
    sg['area'] = sg.len_m * sg.cls.map(WIDTH).fillna(5)
    sg['grp'] = np.where(sg.cls.isin(PATHS), 'path_m2', 'road_m2')
    st = sg.pivot_table(index=['cx', 'cy'], columns='grp', values='area', aggfunc='sum').fillna(0).reset_index()
    print(city, 'street cells', len(st), flush=True)
    # land cover (WorldCover tiles are 3x3 degrees, named by their south-west corner)
    import rasterio
    from rasterio.windows import from_bounds
    lc = {}
    names = {10: 'tree', 20: 'shrub', 30: 'grass', 40: 'crop', 50: 'wc_built', 60: 'bare', 80: 'water', 90: 'wetland'}
    for la0 in range(int(math.floor(s / 3) * 3), int(math.floor(n / 3) * 3) + 1, 3):
        for lo0 in range(int(math.floor(w / 3) * 3), int(math.floor(e / 3) * 3) + 1, 3):
            tag = f"{'N' if la0 >= 0 else 'S'}{abs(la0):02d}{'E' if lo0 >= 0 else 'W'}{abs(lo0):03d}"
            url = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{tag}_Map.tif"
            with rasterio.open(url) as ds:
                bw, bs, be, bn = max(w, lo0), max(s, la0), min(e, lo0 + 3), min(n, la0 + 3)
                win = from_bounds(bw, bs, be, bn, ds.transform); a = ds.read(1, window=win); t = ds.window_transform(win)
                ii, jj = np.indices(a.shape); lon = t.c + (jj + 0.5) * t.a; lat = t.f + (ii + 0.5) * t.e
                df = pd.DataFrame({'cx': np.floor(lon.ravel() / 0.01).astype(int), 'cy': np.floor(lat.ravel() / 0.01).astype(int), 'v': a.ravel()})
                for k, nm in names.items():
                    g = df[df.v == k].groupby(['cx', 'cy']).size(); lc.setdefault(nm, []).append(g)
                lc.setdefault('_all', []).append(df.groupby(['cx', 'cy']).size()); print(city, tag, a.shape, flush=True)
    L = pd.concat({k: pd.concat(v).groupby(level=[0, 1]).sum() for k, v in lc.items()}, axis=1).fillna(0)
    for k in names.values(): L[k] = L[k] / L['_all'].clip(lower=1)
    L = L.drop(columns='_all').reset_index().rename(columns={'level_0': 'cx', 'level_1': 'cy'})
    D = L.merge(b, on=['cx', 'cy'], how='outer').merge(st, on=['cx', 'cy'], how='outer').fillna(0)
    D['cell_m2'] = [cellarea_m2((cy + .5) * 0.01) for cy in D.cy]
    D['f_buildings'] = (D.bld_m2 / D.cell_m2).clip(upper=1); D['f_roads'] = (D.get('road_m2', 0) / D.cell_m2).clip(upper=1); D['f_paths'] = (D.get('path_m2', 0) / D.cell_m2).clip(upper=1)
    D['f_green'] = (D.tree + D.shrub + D.grass).clip(upper=1); D['f_water'] = (D.water + D.wetland).clip(upper=1); D['f_crop'] = D.crop; D['f_bare'] = D.bare
    D['f_other'] = (1 - D[['f_buildings', 'f_roads', 'f_paths', 'f_green', 'f_water']].sum(axis=1)).clip(lower=0)
    D.insert(0, 'city', city); D.to_csv(out / f'fabric_{city}.csv', index=False); print(city, 'cells', len(D), D[['f_buildings', 'f_roads', 'f_paths', 'f_green', 'f_water', 'f_other']].mean().round(3).to_dict(), flush=True)


if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
