#!/usr/bin/env bash
# Order that works after new scraped data is ingested into the master (each step reads the previous one's output):
# exports from the master (names unmerged) -> ONE merge pass -> commercial (assigned to the merged localities) -> indexes.
set -e; cd "$(dirname "$0")/.."; export OMP_NUM_THREADS=1
python3 scripts/export_rent.py --full
for c in pune bengaluru hyderabad delhi_ncr; do python3 scripts/export_buy.py $c; done
python3 scripts/dedupe_localities.py
for c in pune bengaluru hyderabad delhi_ncr; do python3 scripts/commercial_intake.py --city $c $(ls data/raw/scraped/*comm_${c}_*.jsonl); python3 scripts/commercial_weights.py --city $c; python3 scripts/commercial_expected.py --city $c; done
for s in build_compare build_manifest build_coverage build_attribution build_layer_dates coverage_baseline; do python3 scripts/$s.py; done
