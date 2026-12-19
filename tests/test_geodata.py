import json, math
from pathlib import Path
import pytest
ROOT = Path(__file__).resolve().parents[1]
MIN_WARDS = {"pune": 100, "bengaluru": 200, "hyderabad": 120, "delhi_ncr": 250, "prayagraj": 80, "jhansi": 50}
SLUM_CITIES = {"bengaluru", "hyderabad", "delhi_ncr"}


def meta(c): return json.load(open(ROOT / f"web/data/{c}/meta.json"))["lonlat0"]


@pytest.mark.parametrize("city", sorted(MIN_WARDS))
def test_wards_are_complete_and_inside_the_city(city):
    d = json.load(open(ROOT / f"web/data/{city}/wards.json")); w = d["wards"]; lon0, lat0 = meta(city)
    assert d["source"] and d["licence"] and len(w) >= MIN_WARDS[city]
    assert sum(1 for x in w if x["n"]) / len(w) > 0.95, "ward names missing"
    for x in w:
        for ring in x["r"]:
            assert len(ring) >= 4 and ring[0] == ring[-1], "ring must be closed"
            for lon, lat in ring: assert abs(lon - lon0) < 1.0 and abs(lat - lat0) < 1.0, f"{x['n']} outside {city}"
    assert (ROOT / f"web/data/{city}/wards.json").stat().st_size < 700_000


def test_slums_only_where_a_source_exists():
    have = {p.parent.name for p in ROOT.glob("web/data/*/slums.json")}; assert have == SLUM_CITIES | {"pune"}   # Pune: thin OSM-tagged layer only
    for c in have:
        d = json.load(open(ROOT / f"web/data/{c}/slums.json")); assert d["source"] and d["licence"] and len(d["slums"]) > (0 if c == "pune" else 100)
        if c == "pune": assert d["licence"] == "ODbL-1.0" and d["share_alike"] and "lower bound" in d["source"]
        assert all(s["r"] for s in d["slums"]) and all((s.get("a") or 1) > 0 for s in d["slums"])


@pytest.mark.parametrize("city", ["pune", "bengaluru", "hyderabad", "delhi_ncr"])
def test_ward_rent_rollup_indexes_are_valid(city):
    n = len(json.load(open(ROOT / f"web/data/{city}/wards.json"))["wards"]); r = json.load(open(next(q for q in (ROOT / f"web/data/{city}/rent.full.json", ROOT / f"web/data/{city}/rent.json") if q.exists())))["ward_stats"]
    for i, ys in r.items():
        assert 0 <= int(i) < n
        for y, (cnt, med, gap) in ys.items(): assert cnt >= 1 and med > 0 and (gap is None or math.isfinite(gap))


def test_registered_downloads_have_hashes():
    src = json.load(open(ROOT / "config/geodata_sources.json"))
    for k, v in src.items(): assert len(v["sha256"]) == 64 and v.get("rows", 1) > 0, k
