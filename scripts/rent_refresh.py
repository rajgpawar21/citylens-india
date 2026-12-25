"""One command for the whole rent refresh, in the right order (the order matters: the model checks must run after the final model, and the export after both).
  python scripts/rent_intake.py --branch      (or --zips DIR)   first, to bring in new listings
  python scripts/rent_refresh.py              ingest, place localities, refit models, export rents, rebuild manifests, run checks, print a summary
  python scripts/rent_refresh.py --no-models  skip the (slow) model refit
Names that could not be placed are written to data/raw/scraped/unplaced.csv: give those to the AI placement step (config/locality_geo_ai.json) and run this again."""
import json, subprocess, sys
from collections import Counter
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]; CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
def run(*cmd):
    print(">", " ".join(cmd), flush=True); r = subprocess.run([sys.executable, *cmd], cwd=ROOT, capture_output=True, text=True)
    if r.returncode: print(r.stdout[-1500:], r.stderr[-1500:]); sys.exit(f"step failed: {' '.join(cmd)}")
    return r.stdout
run("scripts/master_add_scraped.py"); run("scripts/rent_geocode_areas.py")
run("scripts/export_rent.py", "--full")   # first pass: puts the new master rows into rent.full.json, which the models read
if "--no-models" not in sys.argv:
    for s in ("scripts/price_model.py", "scripts/price_model_final.py", "scripts/price_model_checks.py", "scripts/price_model_sizes.py"): run(s)
    run("scripts/export_rent.py", "--full")   # second pass: expected and derived rents from the refitted models
run("scripts/nightlights_model_test.py")
run("scripts/dedupe_localities.py"); run("scripts/build_compare.py")   # one place, one name; then the Compare tab data
for s in ("build_manifest", "build_coverage", "build_attribution", "build_layer_dates", "coverage_baseline"): run(f"scripts/{s}.py")
m = pd.read_csv(ROOT / "data/master/master_prices_full.csv", low_memory=False); u = m[m.source_id.isin(["R32", "R33"]) & m.lat.isna()].groupby(["city", "locality"]).size().reset_index(name="rows")
u.to_csv(ROOT / "data/raw/scraped/unplaced.csv", index=False); print(f"\n{len(u)} scraped localities still unplaced -> data/raw/scraped/unplaced.csv")
print("\nAreas with a 2 BHK rent (reported + derived from other sizes), by year")
for c in CITIES:
    A = json.load(open(ROOT / f"web/data/{c}/rent.full.json"))["areas"]; n = Counter(y for a in A for y, e in a["s"].items() if e.get("r2")); n2 = Counter(y for a in A for y, e in a["s"].items() if e.get("r2") or e.get("d2"))
    cfg = json.load(open(ROOT / f"config/price_model/{c}.json")); z = cfg.get("sizes", {}); lo = (z.get("leave_one_size_out") or {})
    print(f"  {c}: reported {dict(sorted(n.items()))} | with derived {dict(sorted(n2.items()))} | model R2 (all sizes) {cfg.get('cv_r2_fundamentals')}, 2 BHK {z.get('cv_r2_unweighted_out_of_area', {}).get('2bhk')}, size-from-other-sizes {lo.get('r2_location_only')} -> {lo.get('r2_location_plus_other_sizes')}")
print("\nchecks:"); print(subprocess.run([sys.executable, "scripts/check_compliance.py"], cwd=ROOT, capture_output=True, text=True).stdout.strip().splitlines()[-1])
print(subprocess.run([sys.executable, "-m", "pytest", "tests", "-q"], cwd=ROOT, capture_output=True, text=True).stdout.strip().splitlines()[-1])
