"""Real Overture history for the CityLens boxes from the Source Cooperative mirror (one monthly release per run).
python3 scripts/fetch_overture_history.py <release> <outdir>
Writes <outdir>/places_<release>.parquet (confidence >= 0.5: h = hash of GERS id, lon, lat, cat, conf, ds, layer),
panel_<release>.csv (release, city, layer, ds, conf_ge_05, n) and extras_<release>.csv (buildings / addresses counts per city).
Runs on GitHub Actions (open internet); the sandbox cannot reach data.source.coop."""
import json, sys, time, traceback
from pathlib import Path
import boto3, duckdb, pandas as pd
from botocore import UNSIGNED
from botocore.config import Config

ROOT = Path(__file__).resolve().parents[1]
BOXES = {'pune': [73.65, 18.32, 74.07, 18.72], 'bengaluru': [77.38, 12.70, 77.90, 13.20], 'hyderabad': [78.18, 17.18, 78.72, 17.66],
         'delhi_ncr': [76.75, 28.20, 77.68, 28.98], 'prayagraj': [81.54, 25.18, 82.12, 25.72], 'jhansi': [78.35, 25.25, 78.80, 25.65]}
TAX = json.load(open(ROOT / 'config/places_taxonomy.json'))
EXACT, SUFFIX = {}, []
for l in TAX['layers']:
    for c in l['categories']: EXACT.setdefault(c, l['id'])
    for s in l.get('suffix', []): SUFFIX.append((s, l['id']))
con = duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET s3_endpoint='data.source.coop'; SET s3_url_style='path'; SET s3_use_ssl=true;")
sc = boto3.client('s3', region_name='us-west-2', endpoint_url='https://data.source.coop', config=Config(signature_version=UNSIGNED, retries={'max_attempts': 5}))


def urls(r, theme, typ):
    keys, tok = [], None
    while True:
        kw = dict(Bucket='fused', Prefix=f'overture/{r}/theme={theme}/type={typ}/', MaxKeys=1000)
        if tok: kw['ContinuationToken'] = tok
        x = sc.list_objects_v2(**kw); keys += [o['Key'] for o in x.get('Contents', []) if o['Key'].endswith('.parquet')]
        if not x.get('IsTruncated'): break
        tok = x['NextContinuationToken']
    return ['s3://fused/' + k for k in keys]


def parts(r, theme, typ):
    u = urls(r, theme, typ)
    if not u: return None
    src = f"read_parquet({u}, union_by_name=true)"
    cols = {c[0]: c[1] for c in con.execute(f"DESCRIBE SELECT * FROM {src} LIMIT 1").fetchall()}
    bb = cols['bbox']; xk = 'xmin' if 'xmin' in bb else 'minx'; yk = 'ymin' if 'ymin' in bb else 'miny'
    cond = ' OR '.join(f"(bbox.{xk} BETWEEN {b[0]} AND {b[2]} AND bbox.{yk} BETWEEN {b[1]} AND {b[3]})" for b in BOXES.values())
    return src, cols, xk, yk, cond


def layer(cat):
    if not isinstance(cat, str): return None
    if cat in EXACT: return EXACT[cat]
    for s, i in SUFFIX:
        if cat.endswith(s): return i
    return None


def main(r, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True); t = time.time()
    src, cols, xk, yk, cond = parts(r, 'places', 'place')
    opts = []
    if 'taxonomy' in cols and 'primary' in cols['taxonomy']: opts.append("taxonomy.primary")
    if 'categories' in cols: opts.append("categories.primary" if 'primary' in cols['categories'] else "categories.main")
    if 'basic_category' in cols: opts.append("basic_category")
    cat = "coalesce(" + ", ".join(opts) + ")"
    df = con.execute(f"SELECT hash(id)::UBIGINT h, bbox.{xk}::FLOAT lon, bbox.{yk}::FLOAT lat, {cat} cat, confidence::FLOAT conf, sources[1].dataset ds FROM {src} WHERE {cond}").df()
    df['layer'] = df.cat.map(layer); rows = []
    for city, b in BOXES.items():
        d = df[(df.lon >= b[0]) & (df.lon <= b[2]) & (df.lat >= b[1]) & (df.lat <= b[3])]
        for (ly, ds, ok), g in d.assign(ok=d.conf >= 0.5).groupby([d.layer.fillna('_other'), d.ds.fillna('?'), 'ok']):
            rows.append(dict(release=r, city=city, layer=ly, ds=ds, conf_ge_05=bool(ok), n=len(g)))
    pd.DataFrame(rows).to_csv(out / f'panel_{r}.csv', index=False)
    k = df[df.conf >= 0.5]; k.to_parquet(out / f'places_{r}.parquet', compression='zstd', index=False)
    print(r, 'places rows', len(df), 'kept', len(k), 'layer-matched', round(df.layer.notna().mean(), 3), 'secs', int(time.time() - t), flush=True)
    print(r, 'top categories', df.cat.value_counts().head(20).to_dict(), flush=True)
    ex = []
    for theme, typ in (('buildings', 'building'), ('addresses', 'address')):
        try:
            P = parts(r, theme, typ)
            if not P: continue
            s2, c2, x2, y2, cond2 = P
            case = ' '.join(f"WHEN bbox.{x2} BETWEEN {b[0]} AND {b[2]} AND bbox.{y2} BETWEEN {b[1]} AND {b[3]} THEN '{c}'" for c, b in BOXES.items())
            extra = ", count(height) n_height" if 'height' in c2 else ""
            d = con.execute(f"SELECT CASE {case} END city, count(*) n{extra} FROM {s2} WHERE {cond2} GROUP BY 1").df()
            for _, row in d.iterrows(): ex.append(dict(release=r, theme=theme, city=row.city, n=int(row.n), n_height=int(row.get('n_height', 0) or 0)))
            print(r, theme, 'done', int(d.n.sum()), flush=True)
        except Exception: print(r, theme, 'EXTRAS FAILED', traceback.format_exc()[-400:], flush=True)
    pd.DataFrame(ex, columns=['release', 'theme', 'city', 'n', 'n_height']).to_csv(out / f'extras_{r}.csv', index=False)


if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
