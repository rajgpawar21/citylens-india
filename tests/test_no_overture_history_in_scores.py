"""Overture monthly history (data/external_cache/ovh, branch data/overture-history) is pipeline noise for places (see docs/PLACES.md):
no score, model or map-building code may read it. Only the scripts that fetch or analyse it may mention it."""
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
ALLOWED = {"scripts/overture_id_panel.py", "scripts/fetch_overture_history.py", "scripts/fetch_overture_buildings.py",
           "scripts/osm_completeness.py"}  # diagnostic: reads only the single Nov 2026 snapshot, never the monthly history
NEEDLES = ("external_cache/ovh", "overture-history", "overture_id_panel", "id_panel.parquet")


def test_scores_do_not_read_overture_history():
    bad = []
    for sub in ("traveltime", "scripts", "web"):
        for f in (ROOT / sub).rglob("*"):
            if f.suffix not in {".py", ".js", ".json"} or "node_modules" in f.parts: continue
            rel = f.relative_to(ROOT).as_posix()
            if rel in ALLOWED: continue
            if any(n in f.read_text(errors="ignore") for n in NEEDLES): bad.append(rel)
    assert not bad, f"Overture history referenced outside its fetch/analysis scripts: {bad}"
