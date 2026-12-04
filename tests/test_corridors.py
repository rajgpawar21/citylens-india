import json
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
CITIES = ["pune", "bengaluru", "hyderabad"]


@pytest.mark.parametrize("city", CITIES)
def test_corridor_config_is_complete(city):
    cfg = yaml.safe_load((ROOT / f"config/corridors/{city}.yaml").read_text())
    ids = [c["id"] for c in cfg["corridors"]]
    assert len(ids) == len(set(ids)) >= 8
    for c in cfg["corridors"]:
        assert len(c["spine"]) >= 2 and c["half_width_km"] > 0
        assert c["public"], f"{c['id']} has no public-classification note"


@pytest.mark.parametrize("city", CITIES)
def test_corridor_export_matches_grid(city):
    base = ROOT / f"web/data/{city}"
    out = json.loads((base / "corridors.json").read_text())
    n = len(json.loads((base / "cells.json").read_text())["x"])
    for c in out["corridors"]:
        assert len(c["cells"]) >= 3 and len(c["ring"]) >= 20
        assert all(0 <= i < n and 0 < w <= 1 for i, w in c["cells"] + c["ring"])
        assert not {i for i, _ in c["cells"]} & {i for i, _ in c["ring"]}
