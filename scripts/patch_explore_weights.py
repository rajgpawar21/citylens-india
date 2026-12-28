"""One-off, repeatable: bring the exported proximity files in line with traveltime/proximity.py after the 2026-12-28 scoring change (single viewpoint, metro weight that
shrinks where daily life is strong) without a multi-hour rebuild. The pillars themselves are unchanged by that change, so only the preset list and the constant are written.
The ranked cluster CSVs keep their "buyer" rows (computed with the previous weights until the next full rebuild) and lose the investor and commercial rows."""
import csv, json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from traveltime.proximity import PERSONAS, METRO_ESTABLISHED_CUT
ROOT = Path(__file__).resolve().parents[1]
for p in sorted((ROOT / "web/data").glob("*/proximity.json")):
    d = json.loads(p.read_text()); d["personas"] = PERSONAS; d["metro_established_cut"] = METRO_ESTABLISHED_CUT
    p.write_text(json.dumps(d, separators=(",", ":"))); print("patched", p.parent.name)
for c in sorted((ROOT / "outputs").glob("*_proximity.csv")):
    rows = list(csv.DictReader(open(c))); keep = [r for r in rows if r["persona"] in PERSONAS]
    if len(keep) != len(rows):
        with open(c, "w", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(keep)
        print("csv", c.name, len(rows), "->", len(keep))
