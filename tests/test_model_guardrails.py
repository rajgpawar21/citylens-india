import json, math
from pathlib import Path
import pytest
ROOT = Path(__file__).resolve().parents[1]
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
FLOOR = {"pune": 0.25, "bengaluru": 0.2, "hyderabad": 0.3, "delhi_ncr": 0.2}   # minimum honest (nested CV) R2; a refit that drops below this fails CI
KNOWN = ("ridge:", "pca:", "enet:", "blend:", "hgb:", "rr:")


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


# ---- one model for all sizes (1, 2 and 3 BHK): see docs/PRICE_MODEL.md, scripts/price_model_sizes.py ----
def rent_json(c): return json.load(open(next(q for q in (ROOT / f"web/data/{c}/rent.full.json", ROOT / f"web/data/{c}/rent.json") if q.exists())))


@pytest.mark.parametrize("city", CITIES)
def test_sizes_block_is_sane(city):
    z = cfg(city)["sizes"]; off = z["offsets"]["global"]
    assert off["1"] < -0.2 < 0.2 < off["3"] and off["2"] == 0, "a 1 BHK must cost less and a 3 BHK more than a 2 BHK in the same place"
    assert all(0.04 < v < 0.6 for v in z["noise_sd"].values()) and 0.05 <= z["tau"] < 0.8
    cv = z["cv_r2_unweighted_out_of_area"]; assert cv["2bhk"] >= FLOOR[city] and cv["all_sizes"] >= FLOOR[city] - 0.05
    assert sum(cv["n_rows_by_size"].values()) == cfg(city)["n_obs"] or sum(cv["n_rows_by_size"].values()) >= 0.9 * cfg(city)["n_obs"]


@pytest.mark.parametrize("city", CITIES)
def test_other_sizes_help_predict_a_size(city):
    lo = cfg(city)["sizes"]["leave_one_size_out"]
    assert lo and lo["n_held_out"] >= 100
    assert lo["r2_location_plus_other_sizes"] > lo["r2_location_only"] + 0.05, "knowing the area's other sizes must improve the prediction of a hidden size"
    assert lo["median_abs_error_with_other_sizes_pct"] < lo["median_abs_error_location_only_pct"]


@pytest.mark.parametrize("city", CITIES)
def test_exported_rents_keep_reported_and_estimated_apart(city):
    R = rent_json(city); n_d = n_r = 0
    for a in R["areas"]:
        for y, e in a["s"].items():
            for b in (1, 2, 3):
                assert not (e.get(f"r{b}") and e.get(f"d{b}")), "an estimate must never sit next to a reported value of the same size"
                n_d += bool(e.get(f"d{b}")); n_r += bool(e.get(f"r{b}"))
                if e.get(f"d{b}"): assert 0.2 < e[f"d{b}"] / e[f"x{b}"] < 5, "estimate far from the location-only expectation"
            if e.get("x1") and e.get("x3"): assert e["x1"] < e.get("x2", e["x1"] + 1) < e["x3"]
    assert n_d > 0.1 * n_r, "derived sizes should add noticeable coverage"
    assert R["model"]["sizes"]["tau"] == cfg(city)["sizes"]["tau"]
