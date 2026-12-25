"""The merged places dataset: one source, Overture's own taxonomy, no per-source duplicates."""
import json
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]
TAX = json.load(open(ROOT / "config/places_taxonomy.json"))
CITIES = list(TAX["states"])
PLACE_IDS = {l["id"] for l in TAX["layers"]}
RETIRED = {"edu_hot", "police", "ov_restaurants", "ov_hotels", "ov_pharmacies", "ov_atms", "ov_fuel", "ov_hospitals", "ov_govt"}


def test_a_category_is_in_exactly_one_layer():
    seen = {}
    for l in TAX["layers"]:
        for c in l["categories"]:
            assert c not in seen, (c, l["id"], seen[c]); seen[c] = l["id"]
    assert {"bar", "pub", "dance_club", "night_club"} & set(seen) >= {"bar", "pub", "dance_club"}
    assert seen["bar"] == "nightlife" and seen["restaurant"] == "dining" and seen["software_development"] == "it_firms"


@pytest.mark.parametrize("city", CITIES)
def test_one_dataset_no_retired_or_duplicate_layers(city):
    for folder in ("", "restricted/"):
        p = ROOT / f"web/data/{city}/{folder}points.json"
        if not p.exists():
            continue
        ids = [l["id"] for l in json.load(open(p))["layers"]]
        assert len(ids) == len(set(ids)), (city, folder)
        assert not RETIRED & set(ids), (city, folder, RETIRED & set(ids))
    layers = json.load(open(ROOT / f"web/data/{city}/points.json"))["layers"]
    places = [l for l in layers if l["id"] in PLACE_IDS]
    assert places and all(l.get("ext") == "Overture_Places" for l in places)
    assert not [l for l in layers if l["id"] not in PLACE_IDS and l.get("ext") == "Overture_Places"]
    assert not [l for l in layers if l["group"].startswith("Places (")], "old per-source group"
    for l in places:
        assert all(len(i) == 4 and i[2] and i[3] for i in l["items"]), l["id"]   # name and Overture category on every point


@pytest.mark.parametrize("city", ["pune", "bengaluru", "hyderabad", "delhi_ncr"])
def test_big_cities_have_the_core_categories(city):
    n = {l["id"]: len(l["items"]) for l in json.load(open(ROOT / f"web/data/{city}/points.json"))["layers"]}
    assert n["nightlife"] >= 300 and n["dining"] >= 3000 and n["it_firms"] >= 500 and n["hospitals"] >= 300 and n["education"] >= 1000, n


def test_no_place_counted_twice_across_layers():
    L = {l["id"]: l for l in json.load(open(ROOT / "web/data/pune/points.json"))["layers"]}
    a = {(i[0], i[1], i[2]) for i in L["dining"]["items"]}; b = {(i[0], i[1], i[2]) for i in L["nightlife"]["items"]}
    assert not a & b


def test_registry_has_one_places_source():
    reg = json.load(open(ROOT / "config/geodata_registry.json"))["layers"]
    assert "Overture_Places" in reg and not [k for k in reg if k.startswith("Overture_") and k != "Overture_Places"]
    assert not {"RBI_Bank_Branches", "HOT_Education_Facilities", "Police_Stations_BPRD"} & set(reg)
