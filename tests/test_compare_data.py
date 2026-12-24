import json, pathlib
D = json.load(open(pathlib.Path(__file__).resolve().parents[1] / "web" / "data" / "compare.json"))

def test_four_cities_and_one_ruler():
    assert len(D["cities"]) == 4
    for m in D["measures"]:
        assert m["lo"] is not None and m["hi"] > m["lo"], m["key"]

def test_every_locality_has_market_or_form_data():
    for c, v in D["cities"].items():
        assert len(v["localities"]) > 100, c
        assert sum(1 for l in v["localities"] if "price" in l["m"]) > 50, c
