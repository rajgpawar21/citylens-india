"""Download night-light rasters for the four city boxes without any account.
Source: 'Global NPP-VIIRS-like nighttime light data (2000-2023)', Chen et al., Harvard Dataverse doi:10.7910/DVN/YGIVCD (annual, 500 m, CC0 / open).
It is DMSP-calibrated to look like VIIRS, so values are comparable across years (good for growth) but not raw VIIRS radiance.
Reads only the window of each city from the remote GeoTIFF (HTTP range reads), writes data/raw/lights/<city>_viirs.tif with one band per year.
usage: python scripts/fetch_lights_dataverse.py list | fetch"""
import json, re, sys, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; DOI = "doi:10.7910/DVN/YGIVCD"; YEARS = [2014, 2018, 2022, 2023]
BOX = {"pune": (73.695, 18.376, 74.025, 18.684), "bengaluru": (77.475, 12.796, 77.805, 13.104), "hyderabad": (78.275, 17.275, 78.625, 17.565), "delhi_ncr": (76.845, 28.295, 77.585, 28.885)}
def files():
    u = f"https://dataverse.harvard.edu/api/datasets/:persistentId/?persistentId={DOI}"
    d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "citylens-india/1.0 (research; github.com/rajgpawar21/citylens-india)", "Accept": "application/json"}), timeout=60)); return [(f["dataFile"]["id"], f["dataFile"]["filename"], f["dataFile"].get("filesize")) for f in d["data"]["latestVersion"]["files"]]
def pick(fs):
    out = {}
    for fid, name, size in fs:
        m = re.search(r"(20\d\d)", name)
        if m and int(m.group(1)) in YEARS and name.lower().endswith((".tif", ".tiff")): out[int(m.group(1))] = (fid, name, size)
    return out
if __name__ == "__main__":
    fs = files()
    if sys.argv[1] == "list":
        for f in fs: print(f)
        print("picked:", pick(fs))
    else:
        import rasterio, numpy as np
        from rasterio.windows import from_bounds
        from rasterio.transform import from_origin
        P = pick(fs); (ROOT / "data/raw/lights").mkdir(parents=True, exist_ok=True)
        for city, (w, s, e, n) in BOX.items():
            bands = []; tr = None
            for y in YEARS:
                if y not in P: print("missing year", y); continue
                url = f"/vsicurl/https://dataverse.harvard.edu/api/access/datafile/{P[y][0]}"
                with rasterio.Env(GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="3", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.tiff,"):
                    with rasterio.open(url) as r:
                        win = from_bounds(w, s, e, n, r.transform); a = r.read(1, window=win, boundless=True, fill_value=0).astype("float32"); tr = r.window_transform(win); nd = r.nodata
                        if nd is not None: a[a == nd] = 0
                        bands.append(a); print(city, y, a.shape, float(a.max()), flush=True)
            if bands:
                with rasterio.open(ROOT / f"data/raw/lights/{city}_viirs.tif", "w", driver="GTiff", height=bands[0].shape[0], width=bands[0].shape[1], count=len(bands), dtype="float32", crs="EPSG:4326", transform=tr) as o:
                    for i, b in enumerate(bands): o.write(b, i + 1)
