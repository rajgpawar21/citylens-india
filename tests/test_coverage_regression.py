"""Coverage must not shrink silently: every layer a city had in config/coverage_baseline.json must still exist, counts may not fall by more than 5%, honest model R² by more than 0.03."""
import json
from pathlib import Path
R = Path(__file__).resolve().parents[1]
cap = json.load(open(R / "web/data/capabilities.json"))["cities"]; base = json.load(open(R / "config/coverage_baseline.json"))


def test_no_city_lost_a_layer():
    for c, b in base.items():
        assert c in cap, f"{c} disappeared from capabilities.json"
        lost = [k for k, v in b["flags"].items() if v and not cap[c].get(k)]
        assert not lost, f"{c} lost {lost}; if intended, run scripts/coverage_baseline.py"


def test_counts_and_model_not_degraded():
    for c, b in base.items():
        for k, v in b["counts"].items():
            now = cap[c].get(k, 0) if k != "point_layers" else len(cap[c].get("point_layers", {}))
            assert now >= v * 0.95, f"{c} {k} fell from {v} to {now}"
        assert (cap[c].get("model_r2") or 0) >= b["model_r2"] - 0.03, f"{c} model R2 fell below baseline"


def test_layer_dates_cover_every_city():
    d = json.load(open(R / "web/data/layer_dates.json"))["cities"]
    assert set(cap) <= set(d)
