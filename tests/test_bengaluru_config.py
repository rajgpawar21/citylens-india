import csv
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_bengaluru_config_is_complete():
    cfg = yaml.safe_load(open(ROOT / "config" / "cities.yaml"))["cities"]
    b, p = cfg["bengaluru"], cfg["pune"]
    assert set(b["proximity"]) == set(p["proximity"]) and set(b["density"]) == set(p["density"])
    w, s, e, n = b["bbox"]; sw, ss, se, sn = b["scan_margin"]
    assert sw < w < e < se and ss < s < n < sn          # scan margin contains the mapped area


def test_bengaluru_metro_file():
    m = yaml.safe_load(open(ROOT / "config" / "metro" / "bengaluru.yaml"))
    assert m["city"] == "bengaluru" and {l["id"] for l in m["lines"]} == {"purple", "green", "yellow", "pink"}
    for l in m["lines"]:
        first = min([l["opened"], *l.get("station_open", {}).values()])
        assert first == l["opened"], l["id"]             # `opened` is the earliest station year


def test_bengaluru_prices_parse_and_optional_columns():
    rows = list(csv.DictReader(open(ROOT / "config" / "external" / "bengaluru_prices.csv", encoding="utf-8")))
    assert len(rows) == 5
    from traveltime.proximity import _opt
    assert _opt(rows[0]["price_qoq_pct"]) == 2.0 and _opt(rows[0]["price_yoy_pct"]) == 8.1
    assert _opt("") is None and _opt(None) is None and _opt("n/a") is None      # blank or missing optional cells give None


def test_bengaluru_work_hubs_file():
    rows = list(csv.DictReader(open(ROOT / "config" / "external" / "bengaluru_work_hubs.csv", encoding="utf-8-sig")))
    assert rows and all(float(r["headcount"]) > 0 and r["source"] for r in rows)        # every hub carries a source
    assert all(12.7 < float(r["lat"]) < 13.2 and 77.38 < float(r["lon"]) < 77.9 for r in rows)


def test_hyderabad_config_and_metro():
    cfg = yaml.safe_load(open(ROOT / "config" / "cities.yaml"))["cities"]["hyderabad"]
    w, s, e, n = cfg["bbox"]; sw, ss, se, sn = cfg["scan_margin"]
    assert sw < w < e < se and ss < s < n < sn
    m = yaml.safe_load(open(ROOT / "config" / "metro" / "hyderabad.yaml"))
    assert m["city"] == "hyderabad" and {l["id"] for l in m["lines"]} == {"red", "blue", "green"}
    for l in m["lines"]:
        assert min([l["opened"], *l.get("station_open", {}).values()]) == l["opened"], l["id"]
        assert l["stations"]


def test_hyderabad_prices_inside_area():
    cfg = yaml.safe_load(open(ROOT / "config" / "cities.yaml"))["cities"]["hyderabad"]
    w, s, e, n = cfg["bbox"]
    rows = list(csv.DictReader(open(ROOT / cfg["proximity"]["prices_csv"], encoding="utf-8")))
    assert len(rows) == 4 and all(w < float(r["lon"]) < e and s < float(r["lat"]) < n for r in rows)
    from traveltime.proximity import _opt
    assert _opt(rows[0]["price_yoy_pct"]) is None and _opt(rows[0]["price_qoq_pct"]) == 2.0
