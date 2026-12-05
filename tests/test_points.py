import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
CITIES = ["pune", "bengaluru", "hyderabad", "jhansi", "prayagraj", "delhi_ncr"]


@pytest.mark.parametrize("city", CITIES)
def test_points_inside_the_grid(city):
    base = ROOT / f"web/data/{city}"
    cells = json.loads((base / "cells.json").read_text())
    x0, x1, y0, y1 = min(cells["x"]) - 2, max(cells["x"]) + 2, min(cells["y"]) - 2, max(cells["y"]) + 2
    layers = {l["id"]: l for l in json.loads((base / "points.json").read_text())["layers"]}
    assert {"offices", "dining", "parks", "hospitals", "airports"} <= set(layers)
    for l in layers.values():
        assert l["items"], l["id"]
        assert all(x0 <= p[0] <= x1 and y0 <= p[1] <= y1 for p in l["items"]), l["id"]
    assert all(p[2] for p in layers["airports"]["items"])


def test_prayagraj_airport_is_a_data_point():
    names = [p[2] for l in json.loads((ROOT / "web/data/prayagraj/points.json").read_text())["layers"] if l["id"] == "airports" for p in l["items"]]
    assert any("Prayagraj" in n or "Bamrauli" in n or "Allahabad" in n for n in names), names
