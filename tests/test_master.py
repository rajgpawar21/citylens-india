import csv, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
OPEN = {"gov_public", "crowd_unverified", "own", "public_filing"}
CLASSES = {"flat_rent", "flat_buy", "land_buy", "land_lease", "comm_lease", "comm_buy"}


def rows():
    return list(csv.DictReader(open(ROOT / "data/master/master_prices.csv")))


def test_public_file_has_only_open_tiers_and_known_classes():
    r = rows(); assert r
    assert {x["licence_tier"] for x in r} <= OPEN
    assert {x["asset_class"] for x in r} <= CLASSES


def test_every_row_has_a_registered_source_and_numeric_value():
    ids = {x["id"] for x in csv.DictReader(open(ROOT / "data/master/sources.csv"))}
    for x in rows():
        assert x["source_id"] in ids
        float(x["value"])


def test_imputed_rows_name_their_method():
    for x in rows():
        if x["imputed"] == "1": assert x["impute_method"]


def test_public_rent_json_has_only_open_tiers():
    import json, glob
    for f in glob.glob(str(ROOT / "web/data/*/rent.json")):
        d = json.load(open(f))
        assert not d.get("full")
        assert all(s["tier"] in OPEN for s in d["sources"].values()), f
