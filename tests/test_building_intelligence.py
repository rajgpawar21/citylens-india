import numpy as np
import pytest
from traveltime.building_intelligence import aggregate_adaptive, aggregate_arrays, choose_supported_resolution, summary, write_export


def test_area_weighted_height_and_metrics():
    g=aggregate_arrays([50,60,150],[50,60,50],[2500,2500,1000],[12,18,np.nan],(0,0,200,100),100)
    assert g["coverage"][0,0]==pytest.approx(.5)
    assert g["height_m"][0,0]==pytest.approx(15)
    assert g["floors_est"][0,0]==pytest.approx(5)
    assert g["fsi_est"][0,0]==pytest.approx(2.5)
    assert g["volume_m3"][0,0]==pytest.approx(75000)
    assert np.isnan(g["height_m"][0,1])


def test_resolution_fallback():
    assert choose_supported_resolution({100:.04,250:.22,500:.8})==250
    assert choose_supported_resolution({100:.01,250:.02,500:.10})==1000


def test_shape_validation():
    with pytest.raises(ValueError):
        aggregate_arrays([1],[1,2],[1],[2],(0,0,100,100),100)


def test_summary_provenance_and_histogram():
    g=aggregate_arrays([50,150],[50,50],[2500,2500],[9,30],(0,0,200,100),100)
    s=summary("Pune",g,{"height":"GHSL GHS-BUILT-H"},2023)
    assert s["provenance"]["height"]=="GHSL GHS-BUILT-H"
    assert s["height_distribution_m"]["24+"]==1
    assert len(s["grid"]["height_m"])==1


def test_export_is_strict_json_and_preserves_missing_cells(tmp_path):
    from pathlib import Path
    import json
    g=aggregate_arrays([50,150],[50,50],[2500,1000],[9,np.nan],(0,0,200,100),100)
    path=tmp_path/"building.json"
    write_export(path,"Pune",g,{"height":"GHSL"})
    obj=json.loads(path.read_text())
    assert obj["grid"]["height_m"][0][1] is None


def test_adaptive_aggregation_uses_finest_supported_grid():
    g = aggregate_adaptive([50], [50], [2500], [12], (0, 0, 1000, 1000), minimum_valid_share=0.15)
    assert g["resolution_m"] == 500
    assert g["resolution_attempts"][100] == pytest.approx(0.01)
    assert g["resolution_attempts"][250] == pytest.approx(1 / 16)
    assert g["valid_cell_share"] == pytest.approx(0.25)


def test_adaptive_aggregation_falls_back_to_one_km():
    g = aggregate_adaptive([50], [50], [2500], [12], (0, 0, 1000, 1000), minimum_valid_share=1.1)
    assert g["resolution_m"] == 1000


def test_pixel_count_normalisation_removes_grid_aliasing():
    import numpy as np
    from traveltime.building_intelligence import aggregate_arrays
    # every 100 m pixel is exactly 50% built; output cells of 250 m catch 4 or 6 pixels depending on alignment
    xs, ys = np.meshgrid(np.arange(50, 1000, 100.0), np.arange(50, 1000, 100.0)); b = np.full(xs.size, 5000.0); h = np.full(xs.size, 9.0)
    g = aggregate_arrays(xs.ravel(), ys.ravel(), b, h, (0, 0, 1000, 1000), 250, pixel_area_m2=10000)
    assert np.allclose(g["coverage"], 0.5) and np.allclose(g["height_m"], 9.0)
    nominal = aggregate_arrays(xs.ravel(), ys.ravel(), b, h, (0, 0, 1000, 1000), 250)
    assert not np.allclose(nominal["coverage"], 0.5)   # the old nominal-area formula is biased
