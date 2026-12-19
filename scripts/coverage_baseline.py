"""Write config/coverage_baseline.json from the current web/data/capabilities.json (what each city has now).
tests/test_coverage_regression.py fails if a later build has less (a lost layer, fewer rent areas, a worse model). Run this deliberately when a drop is intended."""
import json
from pathlib import Path
R = Path(__file__).resolve().parents[1]; cap = json.load(open(R / "web/data/capabilities.json"))["cities"]
base = {c: {"flags": {k: bool(v.get(k)) for k in ("rent", "listings", "model", "corridors", "metro", "wards", "slums")}, "counts": {"rent_areas": v.get("rent_areas", 0), "societies": v.get("societies", 0), "point_layers": len(v.get("point_layers", {}))}, "model_r2": v.get("model_r2") or 0} for c, v in cap.items()}
(R / "config/coverage_baseline.json").write_text(json.dumps(base, indent=1)); print("baseline written for", list(base))
