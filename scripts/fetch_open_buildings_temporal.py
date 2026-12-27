"""Google Open Buildings 2.5D Temporal (annual 2016-2023, Sentinel-2 based, CC-BY-4.0 / ODbL) aggregated to ~1.1 km cells for the six CityLens boxes.
python3 scripts/fetch_open_buildings_temporal.py <year> <outdir>   (runs on GitHub Actions: the sandbox cannot reach storage.googleapis.com)
Per tile (25,000 px x 0.5 m, three channels: building presence, height, fractional count) read in strips, block-averaged to 100 m, then summed to cells of
0.01 deg: n_buildings (sum of fractional counts), presence (mean), height (mean where presence >= 0.5), blocks. Output obt_<year>.csv."""
import json, os, re, sys, urllib.request, urllib.parse
from pathlib import Path
import numpy as np, pandas as pd, rasterio
from pyproj import Transformer
B = "https://storage.googleapis.com/open-buildings-temporal-data"
BOX = {'pune': [73.65, 18.32, 74.07, 18.72], 'bengaluru': [77.38, 12.70, 77.90, 13.20], 'hyderabad': [78.18, 17.18, 78.72, 17.66],
       'delhi_ncr': [76.75, 28.20, 77.68, 28.98], 'prayagraj': [81.54, 25.18, 82.12, 25.72], 'jhansi': [78.35, 25.25, 78.80, 25.65]}
BLK = 200   # px per block = 100 m


def get(u): return urllib.request.urlopen(u, timeout=300).read()


def manifests(year):
    keys, marker = [], ""
    while True:
        u = f"{B}?prefix=v1/manifests/&max-keys=1000" + (f"&marker={urllib.parse.quote(marker)}" if marker else "")
        x = get(u).decode(); keys += re.findall(r"<Key>([^<]+)</Key>", x)
        if "<IsTruncated>true" not in x: break
        marker = re.findall(r"<NextMarker>([^<]+)</NextMarker>", x)[0]
    return [k for k in keys if f"_{year}_06_30.json" in k and re.search(r"EPSG_(\d+)", k)]


def main(year, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True); rows = []
    mf = manifests(year); print("manifests", len(mf), flush=True)
    for city, (w, s, e, n) in BOX.items():
        zone = int((((w + e) / 2) + 180) // 6) + 1; epsg = 32600 + zone
        fw = Transformer.from_crs(4326, epsg, always_xy=True); bw = Transformer.from_crs(epsg, 4326, always_xy=True)
        xs, ys = zip(*[fw.transform(lo, la) for lo, la in ((w, s), (w, n), (e, s), (e, n))]); X0, X1, Y0, Y1 = min(xs), max(xs), min(ys), max(ys)
        seen, acc = set(), {}
        for k in [k for k in mf if f"EPSG_{epsg}_" in k]:
            m = json.loads(get(f"{B}/{k}")); names = [b.get("id") for b in m.get("bands", [])]
            if year == 2016 and not seen: print(city, "bands", names, flush=True)
            for ts in m["tilesets"]:
                for src in ts["sources"]:
                    t = src["affineTransform"]; wd, ht = src["dimensions"]["width"], src["dimensions"]["height"]
                    x0, y0 = t["translateX"], t["translateY"]; x1, y1 = x0 + wd * 0.5, y0 - ht * 0.5
                    if x1 < X0 or x0 > X1 or y0 < Y0 or y1 > Y1: continue
                    uri = m["uriPrefix"].replace("gs://open-buildings-temporal-data/", "") + src["uris"][0]
                    if uri in seen: continue
                    seen.add(uri); p = out / "tile.tif"; p.write_bytes(get(f"{B}/{uri}"))
                    with rasterio.open(p) as ds:
                        nb = ds.count; bi = {"presence": 1, "height": 2, "count": 3}
                        for i, nm in enumerate(names[:nb]):
                            if nm and "pres" in nm: bi["presence"] = i + 1
                            elif nm and "height" in nm: bi["height"] = i + 1
                            elif nm and "count" in nm: bi["count"] = i + 1
                        for r0 in range(0, ds.height, BLK * 5):
                            h = min(BLK * 5, ds.height - r0)
                            a = ds.read([bi["presence"], bi["height"], bi["count"]], window=rasterio.windows.Window(0, r0, ds.width, h)).astype("float32")
                            a = np.nan_to_num(a, nan=0.0, posinf=0.0, neginf=0.0); a[(a < 0) | (a > 1e5)] = 0.0; a[0] = np.clip(a[0], 0, 1); nbr, nbc = h // BLK, ds.width // BLK
                            if nbr == 0: continue
                            a = a[:, :nbr * BLK, :nbc * BLK].reshape(3, nbr, BLK, nbc, BLK)
                            pres = a[0].mean(axis=(1, 3)); cnt = a[2].sum(axis=(1, 3)); hh = np.where(a[0] >= 0.5, a[1], 0).sum(axis=(1, 3)); hn = (a[0] >= 0.5).sum(axis=(1, 3))
                            ii, jj = np.meshgrid(np.arange(nbr), np.arange(nbc), indexing="ij")
                            cx_ = x0 + (jj + 0.5) * BLK * 0.5; cy_ = y0 - (r0 // BLK + ii + 0.5) * BLK * 0.5
                            lon, lat = bw.transform(cx_.ravel(), cy_.ravel())
                            lon, lat = np.asarray(lon), np.asarray(lat); ok = (lon >= w) & (lon <= e) & (lat >= s) & (lat <= n)
                            if not ok.any(): continue
                            gx = np.floor(lon[ok] / 0.01).astype(int); gy = np.floor(lat[ok] / 0.01).astype(int)
                            for q in range(ok.sum()):
                                kk = (int(gx[q]), int(gy[q])); v = acc.setdefault(kk, [0.0, 0.0, 0.0, 0.0, 0])
                                v[0] += cnt.ravel()[ok][q]; v[1] += pres.ravel()[ok][q]; v[2] += hh.ravel()[ok][q]; v[3] += hn.ravel()[ok][q]; v[4] += 1
                    p.unlink(); print(city, year, "tile", uri, "cells so far", len(acc), flush=True)
        for (cx, cy), v in acc.items():
            rows.append(dict(year=year, city=city, cx=cx, cy=cy, n_buildings=round(v[0], 1), presence=round(v[1] / v[4], 4), height=round(v[2] / v[3], 2) if v[3] else 0.0, blocks=v[4]))
    pd.DataFrame(rows).to_csv(out / f"obt_{year}.csv", index=False); print("done rows", len(rows), flush=True)


if __name__ == "__main__": main(int(sys.argv[1]), sys.argv[2])
