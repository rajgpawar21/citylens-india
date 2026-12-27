"""Second probe of the public Open Buildings 2.5D Temporal bucket: manifests for the UTM zones over our cities, and one geotiff folder."""
import json, re, urllib.request, urllib.parse
B = "https://storage.googleapis.com/open-buildings-temporal-data"
def get(u): return urllib.request.urlopen(u, timeout=120).read()
def ls(prefix, maxk=1000, marker=""):
    u = f"{B}?prefix={urllib.parse.quote(prefix)}&max-keys={maxk}" + (f"&marker={urllib.parse.quote(marker)}" if marker else "")
    x = get(u).decode(); return re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", x), x
keys = []; marker = ""
while True:
    k, x = ls("v1/manifests/", marker=marker); keys += k
    if "<IsTruncated>true" not in x: break
    marker = re.findall(r"<NextMarker>([^<]+)</NextMarker>", x)[0]
zones = sorted({re.search(r"EPSG_(\d+)", a).group(1) for a, _ in keys if "EPSG_" in a}); print("manifest utm zones:", zones)
ours = [a for a, _ in keys if re.search(r"EPSG_3264[3-5]_2023", a)]; print("India-area manifests 2023:", ours)
for a in ours[:1]:
    m = json.loads(get(f"{B}/{a}")); print(a, type(m), (list(m.keys())[:10] if isinstance(m, dict) else len(m)))
    print(json.dumps(m, indent=0)[:2500])
k, x = ls("v1/geotiffs/00824_2023_06_30/", maxk=30); print("geotiff folder:", k[:30])
