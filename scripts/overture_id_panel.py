"""ID-based new/closed panel from the 26 real Overture releases (data/external_cache/ovh, from the data/overture-history branch).
For each consecutive pair of releases: per city x ~1.1 km cell x layer, places present (n), new IDs, gone IDs, kept IDs.
A transition is 'clean' when >=95% of last release's IDs survive (no pipeline re-conflation). Writes id_panel.parquet and prints the holdout test."""
import glob, sys
from pathlib import Path
import numpy as np, pandas as pd
D = Path(__file__).resolve().parents[1] / 'data/external_cache/ovh'
BOX = {'pune': [73.65, 18.32, 74.07, 18.72], 'bengaluru': [77.38, 12.70, 77.90, 13.20], 'hyderabad': [78.18, 17.18, 78.72, 17.66],
       'delhi_ncr': [76.75, 28.20, 77.68, 28.98], 'prayagraj': [81.54, 25.18, 82.12, 25.72], 'jhansi': [78.35, 25.25, 78.80, 25.65]}
R = sorted(Path(f).name[7:-8] for f in glob.glob(str(D / 'places_*.parquet')))


def load(r):
    d = pd.read_parquet(D / f'places_{r}.parquet')
    d = d[d.layer.notna()].drop_duplicates('h').copy(); d['city'] = None
    for c, b in BOX.items():
        m = d.city.isna() & d.lon.between(b[0], b[2]) & d.lat.between(b[1], b[3]); d.loc[m, 'city'] = c
    d['cx'] = np.floor(d.lon / 0.01).astype(int); d['cy'] = np.floor(d.lat / 0.01).astype(int)
    return d.dropna(subset=['city'])


rows, prev, ret = [], None, {}
for r in R:
    d = load(r); cur = set(d.h)
    if prev is not None:
        pd_, ph = prev; ret[r] = len(cur & ph) / len(ph)
        key = ['city', 'cx', 'cy', 'layer']
        n = d.groupby(key).size().rename('n')
        new = d[~d.h.isin(ph)].groupby(key).size().rename('new')
        gone = pd_[~pd_.h.isin(cur)].groupby(key).size().rename('gone')
        p = pd.concat([n, new, gone], axis=1).fillna(0).astype(int).reset_index(); p['release'] = r; p['n_prev'] = p.set_index(key).index.map(pd_.groupby(key).size()).fillna(0).astype(int)
        rows.append(p)
    prev = (d, cur)
P = pd.concat(rows, ignore_index=True); P['clean'] = P.release.map(ret) >= 0.95
P.to_parquet(D / 'id_panel.parquet', index=False)
print('panel rows', len(P), 'transitions', P.release.nunique()); print('retention by transition', {k: round(v, 3) for k, v in ret.items()})

# ---- holdout: last 6 months = releases >= 2026-06-17. Fit rates on everything before, predict each next release's count per city x layer
HO = [r for r in R if r >= '2026-06-17'][1:]
tot = P.groupby(['release', 'city', 'layer'])[['n', 'new', 'gone', 'n_prev']].sum().reset_index()
train = tot[(tot.release < '2026-06-17') & tot.release.map(ret).ge(0.95)]
rate = train.assign(net=(train.new - train.gone) / train.n_prev.clip(lower=1)).groupby(['city', 'layer']).net.median().rename('net_rate')
out = []
for r in HO:
    t = tot[tot.release == r].merge(rate, on=['city', 'layer'], how='left'); t = t[t.n_prev >= 50]
    t['naive'] = t.n_prev; t['trend'] = t.n_prev * (1 + t.net_rate.fillna(0))
    e = lambda c: (abs(t[c] - t.n) / t.n).median()
    out.append(dict(release=r, retention=round(ret[r], 3), clean=ret[r] >= 0.95, cells=len(t), naive_medAPE=round(e('naive'), 4), trend_medAPE=round(e('trend'), 4),
                    actual_net_pct=round(((t.n - t.n_prev).sum() / t.n_prev.sum()) * 100, 2)))
print('\nCITY x LAYER holdout (median abs % error of next-release place count)'); print(pd.DataFrame(out).to_string(index=False))

# cell level: does last clean transition's new-place count predict the next one's? (rank correlation per layer group)
cl = P[P.clean].sort_values('release'); rel = sorted(cl.release.unique()); pairs = [(a, b) for a, b in zip(rel[:-1], rel[1:]) if R.index(b) == R.index(a) + 1]
res = []
for a, b in pairs:
    x = cl[cl.release == a].set_index(['city', 'cx', 'cy', 'layer']); y = cl[cl.release == b].set_index(['city', 'cx', 'cy', 'layer'])
    j = x[['new', 'gone', 'n_prev']].join(y[['new', 'gone']], rsuffix='_next', how='inner'); j = j[j.n_prev >= 3]
    if len(j) > 200: res.append(dict(a=a, b=b, cells=len(j), rho_new=round(j.new.corr(j.new_next, method='spearman'), 3), rho_new_vs_size=round(j.n_prev.corr(j.new_next, method='spearman'), 3)))
print('\nCELL x LAYER: new places t -> new places t+1 (spearman) vs just cell size'); print(pd.DataFrame(res).to_string(index=False))
