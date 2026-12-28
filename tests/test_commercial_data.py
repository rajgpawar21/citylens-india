import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]

def test_commercial_schema_and_sanity():
    p = ROOT / "web/data/pune/commercial.json"
    if not p.exists(): return
    d = json.loads(p.read_text())
    assert d["n_listings"] > 1000 and d["areas"] and d["notes"] and d["sources"]
    lim = {"rent": (3, 600), "sale": (300, 200000)}
    for k, v in d["city_stats"].items():
        t, kind = k.split(":"); assert t in ("office", "shop", "warehouse") and kind in lim
        if "med" in v["now"]: assert lim[kind][0] <= v["now"]["med"] <= lim[kind][1], k
    names = [a["name"] for a in d["areas"]]; assert len(names) == len(set(names))
    for a in d["areas"]:
        assert a["n"] >= 1 and a["s"]
