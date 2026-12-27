"""The 250-500 m Buildings export must agree with the independent 1 km density package already in the explorer."""
import json
from pathlib import Path
import numpy as np
import pytest

WEB = Path(__file__).resolve().parents[1] / "web" / "data"
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]


def _load(c):
    f = WEB / c / "building_intelligence.json"
    if not f.exists(): pytest.skip("export not built")
    return json.loads(f.read_text()), json.loads((WEB / c / "density.json").read_text()), json.loads((WEB / c / "cells.json").read_text())


@pytest.mark.parametrize("c", CITIES)
def test_export_matches_density_package(c):
    B, D, C = _load(c)
    n = B["n"]; r = B["resolution_m"] / 1000
    assert n == len(B["x_m"]) == len(B["coverage"]) == len(B["height_m"]) == len(B["fsi"]) == len(B["volume_m3"])
    cov = np.array([np.nan if v is None else v for v in B["coverage"]], float)
    assert np.nanmin(cov) >= 0 and np.nanmax(cov) <= 1
    dx = np.array(C["x"]); dy = np.array(C["y"]); step = float(np.median(np.diff(np.unique(np.round(dx, 3)))))
    dens_total = np.nansum(np.array([np.nan if v is None else v for v in D["cover"]], float)) * step * step
    assert abs(np.nansum(cov) * r * r / dens_total - 1) < 0.05, "built-up total differs from the density package by more than 5%"
    ix = np.round((np.array(B["x_m"]) / 1000 - dx.min()) / step).astype(int); iy = np.round((np.array(B["y_m"]) / 1000 - dy.min()) / step).astype(int)
    key = {(int(round((x - dx.min()) / step)), int(round((y - dy.min()) / step))): i for i, (x, y) in enumerate(zip(dx, dy))}
    acc = {}
    for a, b, v in zip(ix, iy, cov):
        if (a, b) in key: acc.setdefault((a, b), []).append(v)
    p = [(np.mean(v), D["cover"][key[k]]) for k, v in acc.items() if D["cover"][key[k]] is not None]
    assert len(p) > 500 and np.corrcoef(*zip(*p))[0, 1] > 0.9


@pytest.mark.parametrize("c", CITIES)
def test_missing_height_is_null_not_zero(c):
    B, _, _ = _load(c)
    assert all(h is None or h > 0 for h in B["height_m"]) and all(f is None or f > 0 for f in B["fsi"])
    assert B["coverage_epochs"].keys() >= {"2010", "2015"}


def test_fabric_shares_add_up():
    import json
    from pathlib import Path
    root = Path(__file__).resolve().parents[1]
    for c in ["pune", "bengaluru", "hyderabad", "delhi_ncr", "prayagraj", "jhansi"]:
        d = json.load(open(root / f"web/data/{c}/fabric.json"))
        assert d["cells"], c
        for cell in d["cells"][:: max(1, len(d["cells"]) // 200)]:
            assert abs(sum(cell[k] for k in ("bui", "str", "oth", "wat", "gre", "far", "ope")) - 1000) <= 4, (c, cell)
        for l in d.get("localities", []):
            assert abs(sum(l[k] for k in ("buildings", "streets", "other_built", "water", "green", "farmland", "open")) - 100) <= 1.0, (c, l["locality"])
