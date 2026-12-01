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


def test_bengaluru_prices_parse_with_yoy_only():
    rows = list(csv.DictReader(open(ROOT / "config" / "external" / "bengaluru_prices.csv", encoding="utf-8")))
    assert len(rows) == 5 and all(r["price_qoq_pct"] if "price_qoq_pct" in r else True for r in rows)
    from traveltime.proximity import _opt
    assert _opt(rows[0].get("price_qoq_pct")) is None and _opt(rows[0]["price_yoy_pct"]) == 8.1
