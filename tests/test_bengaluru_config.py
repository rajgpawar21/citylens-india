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


def test_new_cities_cover_airports_and_follow_pattern():
    cities = yaml.safe_load(open(ROOT / "config" / "cities.yaml"))["cities"]
    airports = {"prayagraj": (81.7339, 25.4401), "delhi_ncr": (77.1031, 28.5562)}      # Bamrauli, Indira Gandhi International
    gurugram, noida, faridabad, ghaziabad = (77.03, 28.46), (77.39, 28.57), (77.31, 28.41), (77.43, 28.67)
    for k in ("delhi_ncr", "prayagraj", "jhansi"):
        c = cities[k]; w, s, e, n = c["bbox"]; sw, ss, se, sn = c["scan_margin"]
        assert sw < w < e < se and ss < s < n < sn, k
        assert (ROOT / c["proximity"]["metro_file"]).exists() and len(c["proximity"]["years"]) == 5
    for k, (x, y) in airports.items():
        w, s, e, n = cities[k]["bbox"]
        assert w + 0.05 < x < e - 0.05 and s + 0.05 < y < n - 0.05, k          # airport and its surroundings inside the mapped area
    w, s, e, n = cities["delhi_ncr"]["bbox"]
    for x, y in (gurugram, noida, faridabad, ghaziabad):
        assert w < x < e and s < y < n


def test_chain_order_follows_u_shaped_line_and_keeps_straight_lines():
    import numpy as np
    from traveltime.metro import chain_order
    straight = [(float(i), 0.0) for i in (3, 0, 4, 1, 2)]
    assert [straight[i][0] for i in chain_order(straight)] in ([0, 1, 2, 3, 4], [4, 3, 2, 1, 0])
    u = [(0, 0), (0, 1), (0, 2), (1, 2.1), (2, 2), (2, 1), (2, 0)]      # a U: ends (0,0) and (2,0)
    o = chain_order(u)
    assert o in (list(range(7)), list(range(7))[::-1])
    assert sum(np.hypot(u[a][0] - u[b][0], u[a][1] - u[b][1]) for a, b in zip(o[:-1], o[1:])) < 7.0
