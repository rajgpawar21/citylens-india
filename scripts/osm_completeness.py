"""OSM mapping completeness per ~1.1 km cell, judged against Overture (Nov 2026 release, data/external_cache/ovh + ovb_*).
python3 scripts/osm_completeness.py <city>...   -> data/external_cache/osm_completeness_<city>.parquet
Buildings: our OSM extract's building count vs ALL Overture buildings in the cell (Overture = OSM + Google + Microsoft, OSM first, so the total ~ every building).
Food/nightlife POIs: our OSM extract's restaurants/cafes/bars vs Overture dining + nightlife places (confidence >= 0.5).
ratio = OSM / reference (capped at 1.5). Low ratio = OSM under-mapped there, so OSM-derived scores must be read with a grain of salt."""
import glob, sys
from pathlib import Path
import numpy as np, osmium, pandas as pd
ROOT = Path(__file__).resolve().parents[1]; EC = ROOT / 'data/external_cache'
BOX = {'pune': [73.65, 18.32, 74.07, 18.72], 'bengaluru': [77.38, 12.70, 77.90, 13.20], 'hyderabad': [78.18, 17.18, 78.72, 17.66],
       'delhi_ncr': [76.75, 28.20, 77.68, 28.98], 'prayagraj': [81.54, 25.18, 82.12, 25.72], 'jhansi': [78.35, 25.25, 78.80, 25.65]}
FOOD = {'restaurant', 'cafe', 'fast_food', 'food_court', 'ice_cream'}; NIGHT = {'bar', 'pub', 'nightclub', 'biergarten'}


def cell(lon, lat): return int(np.floor(lon / 0.01)), int(np.floor(lat / 0.01))


def scan(pbf):
    b, f, n = [], [], []
    fp = osmium.FileProcessor(str(pbf)).with_locations()
    for o in fp:
        t = o.tags
        if o.is_way() and 'building' in t and t['building'] != 'no':
            try:
                locs = [(x.lon, x.lat) for x in o.nodes if x.location.valid()]
                if locs: b.append((np.mean([l[0] for l in locs]), np.mean([l[1] for l in locs])))
            except Exception: pass
        elif (o.is_node() or o.is_way()) and 'amenity' in t:
            a = t['amenity']
            if a in FOOD | NIGHT:
                try:
                    if o.is_node(): ll = (o.lon, o.lat)
                    else:
                        locs = [(x.lon, x.lat) for x in o.nodes if x.location.valid()]; ll = (np.mean([l[0] for l in locs]), np.mean([l[1] for l in locs]))
                    (n if a in NIGHT else f).append(ll)
                except Exception: pass
    return b, f, n


def run(city):
    w, s, e, nn = BOX[city]
    b, f, n = scan(ROOT / f'data/{city}-latest.osm.pbf')
    def cnt(pts, name):
        d = pd.DataFrame(pts, columns=['lon', 'lat']); d = d[d.lon.between(w, e) & d.lat.between(s, nn)]
        d['cx'] = np.floor(d.lon / 0.01).astype(int); d['cy'] = np.floor(d.lat / 0.01).astype(int); return d.groupby(['cx', 'cy']).size().rename(name)
    osm = pd.concat([cnt(b, 'osm_build'), cnt(f, 'osm_food'), cnt(n, 'osm_night')], axis=1)
    bd = sorted(glob.glob(str(EC / 'ovb_*/bcell_2026-11-18-0.csv.gz')))[-1]; B = pd.read_csv(bd); B = B[B.city == city]
    ov_b = B.groupby(['cx', 'cy']).n.sum().rename('ov_build_all'); ov_bo = B[B.dataset == 'OpenStreetMap'].groupby(['cx', 'cy']).n.sum().rename('ov_build_osm')
    P = pd.read_parquet(EC / 'ovh/places_2026-11-18-0.parquet'); P = P[P.lon.between(w, e) & P.lat.between(s, nn)]
    P['cx'] = np.floor(P.lon / 0.01).astype(int); P['cy'] = np.floor(P.lat / 0.01).astype(int)
    ov_f = P[P.layer == 'dining'].groupby(['cx', 'cy']).size().rename('ov_food'); ov_n = P[P.layer == 'nightlife'].groupby(['cx', 'cy']).size().rename('ov_night')
    D = pd.concat([osm, ov_b, ov_bo, ov_f, ov_n], axis=1).fillna(0).reset_index()
    D['ratio_build'] = (D.osm_build / D.ov_build_all.clip(lower=1)).clip(upper=1.5)
    D['ratio_poi'] = ((D.osm_food + D.osm_night) / (D.ov_food + D.ov_night).clip(lower=1)).clip(upper=1.5); D['city'] = city
    D.to_parquet(EC / f'osm_completeness_{city}.parquet', index=False)
    print(city, 'OSM buildings', len(b), 'Overture OSM-sourced', int(D.ov_build_osm.sum()), 'Overture all', int(D.ov_build_all.sum()), '| OSM food', len(f), 'night', len(n), 'vs Overture', int(D.ov_food.sum()), int(D.ov_night.sum()), flush=True)


if __name__ == '__main__':
    for c in sys.argv[1:]: run(c)
