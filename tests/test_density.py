import numpy as np
import pytest

from traveltime import density
from traveltime.geo import Projection
from traveltime.osm_scan import Scan, levels_of, workland_kind


def test_levels_and_workland_tags():
    assert levels_of({"building:levels": "5"}) == 5.0
    assert abs(levels_of({"height": "30 m"}) - 10.0) < 1e-9
    assert levels_of({"building": "yes"}) == 0.0
    assert workland_kind({"name": "EON IT Park", "landuse": "commercial"})[0] == "park"
    assert workland_kind({"landuse": "industrial"})[0] == "industrial"
    assert workland_kind({"landuse": "residential", "name": "Green Meadows"}) is None


def test_standard_of_living_geometric_and_missing_components():
    parts = {"a": np.array([0.8, 0.8, np.nan]), "b": np.array([0.8, 0.1, np.nan])}
    sol = density.standard_of_living(parts, {"a": 0.5, "b": 0.5})
    assert abs(sol[0] - 0.8) < 1e-9 and sol[1] < 0.4 and np.isnan(sol[2])
    only_a = density.standard_of_living({"a": np.array([0.5]), "b": np.array([np.nan])}, {"a": 0.5, "b": 0.5})
    assert abs(only_a[0] - 0.5) < 1e-9               # absent component is ignored, not treated as zero


def test_ramps():
    v = density.ramp_down(np.array([5000.0, 30000.0, 90000.0]), 10000.0, 50000.0)
    assert v[0] == 1.0 and abs(v[1] - 0.5) < 1e-9 and v[2] == 0.0


def test_measures_from_synthetic_rasters(tmp_path):
    rasterio = pytest.importorskip("rasterio")
    from rasterio.transform import from_origin
    proj = Projection(73.85, 18.52)
    grid = np.array([[0.0, 0.0], [1.0, 0.0]])
    cell = (1.0, 1.0)
    lon0, lat0 = proj.inv(-0.5, 0.5)
    step = 0.001   # ~100 m
    n = 20
    tr = from_origin(lon0, lat0, step, step)

    def write(name, val):
        p = tmp_path / name
        with rasterio.open(p, "w", driver="GTiff", height=n, width=n, count=1, dtype="float32", crs="EPSG:4326", transform=tr) as ds:
            ds.write(np.full((n, n), val, "float32"), 1)
        return p
    sc = Scan()
    m = density.measures(sc, proj, grid, cell, {"population": write("pop.tif", 300.0), "built_s": write("b.tif", 2500.0),
                                                "height": write("h.tif", 12.0)})
    assert m["provenance"]["height"] == "raster h.tif"
    assert 0.2 < m["cover"][0] < 0.3 and abs(m["floors"][0] - 4.0) < 1e-6
    assert m["pop_km2"][0] > 20000 and np.isfinite(m["space_pp"][0])
    c = density.components(m)
    assert 0 <= c["crowding"][0] <= 1 and c["residential"][0]


def test_no_rasters_leaves_gaps_not_made_up_numbers():
    proj = Projection(73.85, 18.52)
    sc = Scan(); sc.footprints = [(73.85, 18.52, 5000.0, 0.0)]
    m = density.measures(sc, proj, np.array([[0.0, 0.0]]), (1.0, 1.0))
    assert np.isnan(m["pop_km2"][0]) and np.isnan(m["floors"][0]) and np.isnan(m["cover"][0])   # no raster: gaps, not OSM-footprint guesses


def test_build_exports_both_scoring_bases(tmp_path):
    import json
    n = 6
    proj = type("P", (), {"fwd": staticmethod(lambda lo, la: (lo, la)), "inv": staticmethod(lambda x, y: (x, y))})()
    grid = np.array([[i, 0.0] for i in range(n)])
    amen = np.linspace(0.2, 0.9, n); act = np.linspace(0.9, 0.2, n)
    out = density.build("t", {"density": {"anchors": "relative"}}, proj, grid, (1.0, 1.0), np.ones(n, bool), None, amen, act,
                        tmp_path, tmp_path / "o", tmp_path)
    assert set(out["anchors"]) == {"relative", "absolute"} and out["default_mode"] == "relative"
    assert len(out["sol_relative"]) == len(out["sol_absolute"]) == n
    assert out["anchors"]["absolute"]["crowd_bad"] == 30000.0


def test_harmonise_helpers():
    from traveltime import harmonise as h
    x = np.array([1.0, 2.0, 3.0, np.nan])
    assert np.isclose(np.nansum(h.ratio_to_total(x, 12.0)), 12.0)
    z = h.zone_rescale(np.array([1.0, 1.0, 2.0, 2.0]), np.array([0, 0, 1, 1]), {0: 10.0, 1: 8.0})
    assert z.tolist() == [5.0, 5.0, 4.0, 4.0]
    rng = np.random.default_rng(0); ref = rng.gamma(2.0, 4.0, 3000); src = 0.5 * ref * rng.lognormal(0, 0.05, 3000)
    q = h.quantile_map(src, ref)
    assert abs(np.median(q) - np.median(ref)) < 0.5 and np.corrcoef(np.argsort(np.argsort(q)), np.argsort(np.argsort(src)))[0, 1] > 0.999
    cal, a, b = h.loglinear_calibrate(src, ref)
    assert abs(np.median(cal) / np.median(ref) - 1) < 0.1
    r = h.rank01(np.array([5.0, 1.0, 3.0, np.nan])); assert r[1] == 0 and r[0] == 1 and np.isnan(r[3])
    med, spread = h.ensemble_median([np.array([1.0, 2.0]), np.array([3.0, 2.0])]); assert med.tolist() == [2.0, 2.0] and spread.tolist() == [2.0, 0.0]
