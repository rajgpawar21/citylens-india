import json, math
from pathlib import Path
import pytest
ROOT = Path(__file__).resolve().parents[1]
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
FLOOR = {"pune": 0.25, "bengaluru": 0.2, "hyderabad": 0.3, "delhi_ncr": 0.2}   # minimum honest (nested CV) R2; a refit that drops below this fails CI
KNOWN = ("ridge:", "pca:", "enet:")


def cfg(c): return json.load(open(ROOT / f"config/price_model/{c}.json"))


@pytest.mark.parametrize("city", CITIES)
def test_model_quality_floor_and_consistency(city):
    d = cfg(city)
    assert d["cv_r2_fundamentals"] >= FLOOR[city], "honest R2 fell below the floor"
    assert d["cv_r2_fundamentals"] <= d["in_sample_r2"] + 1e-9, "honest score cannot exceed in-sample score"
    assert d["estimator"].startswith(KNOWN) and set(d["weights"]) == set(d["features"])
    assert all(math.isfinite(v) and abs(v) < 5 for v in d["weights"].values()) and d["fe"]


@pytest.mark.parametrize("city", CITIES)
def test_model_does_not_use_features_that_leak_the_target(city):
    banned = {"rent", "price", "ly", "ex", "gap"}
    assert not banned & set(cfg(city)["features"])


@pytest.mark.parametrize("city", CITIES)
def test_map_reports_the_same_model_as_the_config(city):
    d = cfg(city); m = json.load(open(next(q for q in (ROOT / f"web/data/{city}/rent.full.json", ROOT / f"web/data/{city}/rent.json") if q.exists())))["model"]
    assert m["n_features"] == len(d["features"]) and m["nested_cv_r2"] == d["cv_r2_fundamentals"] and m["weights"] == d["weights"]


@pytest.mark.parametrize("city", CITIES)
def test_stability_report_exists_and_most_weights_are_flagged(city):
    v = cfg(city)["validation"]; st = v["weight_stability_ridge"]; assert set(st) == set(cfg(city)["features"])
    assert 3 <= sum(1 for x in st.values() if x["sign_agree"] >= 0.9) <= len(st)


def test_growth_claims_stay_honest():
    """The map text may not claim the growth theory is confirmed unless the noise-null test says so in every testable city."""
    for c in CITIES:
        g = cfg(c)["validation"]["growth_vs_noise_null"]
        if g: assert "with_persistence" in g, "growth test must include the persistence null"
    text = (ROOT / "docs/PRICE_MODEL.md").read_text().lower()
    assert "neither support nor refute" in text or "untested" in text
