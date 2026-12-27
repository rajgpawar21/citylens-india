"""Urban fabric shares per cell and per named locality (buildings, streets, other paved/built, green, water, farmland, bare/open).
python3 scripts/build_fabric.py [city ...]   input: data/external_cache/uf_all/fabric_<city>.csv (branch data/urban-fabric, scripts/fetch_urban_fabric.py)
Writes web/data/<city>/fabric.json (cells, shares in per-mille) and outputs/<city>_fabric_localities.csv.
Layers overlap (tree canopy over roads, WorldCover built-up includes yards), so shares are allocated in priority order and always sum to 1:
buildings > streets > other built/paved (WorldCover built-up not explained by buildings + streets) > water > green > farmland > bare/open."""
import json, sys
from pathlib import Path
import numpy as np, pandas as pd
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / 'scripts'))
from build_geodata import KL, KE
SEG = ['buildings', 'streets', 'other_built', 'water', 'green', 'farmland', 'open']
CITIES = ['pune', 'bengaluru', 'hyderabad', 'delhi_ncr', 'prayagraj', 'jhansi']


def segment(f):
    rem = pd.Series(1.0, index=f.index); out = {}
    want = {'buildings': f.f_buildings, 'streets': f.f_roads + f.f_paths}
    want['other_built'] = (f.wc_built - want['buildings'] - want['streets']).clip(lower=0)
    want['water'] = f.f_water; want['green'] = f.f_green; want['farmland'] = f.crop; want['open'] = rem * 0 + 1.0
    for k in SEG:
        v = np.minimum(want[k].clip(lower=0), rem); out[k] = v; rem = rem - v
    S = pd.DataFrame(out); return S.div(S.sum(axis=1).clip(lower=1e-9), axis=0)


def run(city):
    f = pd.read_csv(ROOT / f'data/external_cache/uf_all/fabric_{city}.csv'); f = f[f.cell_m2 > 0].reset_index(drop=True)
    S = segment(f); S = S.mul(1000).round().astype(int)
    cells = [dict(cx=int(a), cy=int(b), **{k[:3]: int(v) for k, v in row.items()}) for a, b, (_, row) in zip(f.cx, f.cy, S.iterrows())]
    (ROOT / f'web/data/{city}').mkdir(parents=True, exist_ok=True)
    bj = ROOT / f'web/data/{city}/buy.json'; rows = []
    if bj.exists():
        m = json.load(open(ROOT / f'web/data/{city}/meta.json')); lon0, lat0 = m['lonlat0']; kx = KE * np.cos(np.radians(lat0))
        Lc = (f.cx + .5) * .01; La = (f.cy + .5) * .01
        for a in json.load(open(bj))['areas']:
            lo = lon0 + a['x'] / kx; la = lat0 + a['y'] / KL; d = np.hypot((Lc - lo) * kx, (La - la) * KL); sel = d <= 1.2
            if d.min() > 1.5: continue   # locality lies outside the mapped grid: no honest share to report
            if sel.sum() < 1: sel = d <= d.min() + 0.01
            r = {'locality': a['name'], 'lon': round(lo, 4), 'lat': round(la, 4), 'cells': int(sel.sum())}
            r.update({k: round(float(S.loc[sel, k].mean()) / 10, 1) for k in SEG}); rows.append(r)
        pd.DataFrame(rows).to_csv(ROOT / f'outputs/{city}_fabric_localities.csv', index=False)
    json.dump({'seg': SEG, 'cell_deg': 0.01, 'note': 'shares in per-mille; priority allocation, see scripts/build_fabric.py; Overture buildings and streets, ESA WorldCover 2021',
               'city_mean_pct': {k: round(float(S[k].mean()) / 10, 1) for k in SEG}, 'localities': rows, 'cells': cells}, open(ROOT / f'web/data/{city}/fabric.json', 'w'), separators=(',', ':'))
    print(city, 'cells', len(f), 'city mean %', {k: round(float(S[k].mean()) / 10, 1) for k in SEG})


if __name__ == '__main__':
    for c in (sys.argv[1:] or CITIES): run(c)
