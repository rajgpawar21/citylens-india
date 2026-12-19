"""Pune slum counts from Pune Municipal Corporation open data (OpenCity.in, licence shown as "Other (Public Domain)"; source opendata.punecorporation.org).
Three CSVs in config/external/pune_slums/:
  ward_wise_slums_pmc.csv      14 ward offices: ward area and population, slum area (ha), slum population, number of slums, declared slums, slum structures, densities.
  d25_zone_ward_slums_pmc.csv  "D-25" table by zone and ward name: notified and recognised slums, slum population (older; names and boundaries differ from the file above).
  prabhag_slums_pmc.csv        76 prabhags (older numbering) with ward office, slum area (unit not stated in the file) and slum households.
None carries a reference year or coordinates; ward populations (about 3.1 million in total) are at 2011 Census scale. They are counts by administrative unit, not polygons, and the three files use different ward systems, so
they are kept as separate tables and not joined to the 123-ward map layer. Output: web/data/pune/slum_wards.json (read by the Ask tables)."""
import csv, json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; D = ROOT / "config/external/pune_slums"
num = lambda s: None if s is None or str(s).strip() in ("", "N.A", "N.A.") else float(str(s).replace(",", ""))
wards = []
for r in csv.DictReader(open(D / "ward_wise_slums_pmc.csv", encoding="utf-8-sig")):
    if not r["Wards"].strip(): continue
    wp, sp = num(r["Ward Wise Population"]), num(r["Population of Slum"])
    wards.append({"n": r["Wards"].strip(), "ward_ha": num(r["Area of the Ward (Ha.)"]), "pop": wp, "slum_ha": num(r["Area under slum (Ha.)"]), "slum_pop": sp, "slum_share": round(100 * sp / wp, 1), "slums": num(r["Number of Slums"]),
                  "declared": num(r["Declared Slums"]), "structures": num(r["No. of Slum Structur-es"]), "pop_per_ha": num(r["Density (Population/Ha)"])})
zones = []
lines = list(csv.reader(open(D / "d25_zone_ward_slums_pmc.csv", encoding="utf-8-sig")))
hdr = next(i for i, l in enumerate(lines) if l and l[0].strip() == "City")
for l in lines[hdr + 1:]:
    if len(l) < 8 or l[0].strip() != "Pune" or not l[2].strip(): continue
    zones.append({"zone": int(l[1]), "n": l[2].strip(), "notified": num(l[4]), "recognised": num(l[5]), "slum_pop": num(l[7])})
pr = []
for r in csv.DictReader(open(D / "prabhag_slums_pmc.csv", encoding="utf-8-sig")):
    pr.append({"no": int(r["Prabhag_no"]), "office": r["Area"].strip(), "n": r["Prabhag Name"].strip(), "slum_area": num(r["slums_area"]), "slum_hh": num(r["slum_hh"])})
out = {"city": "pune", "sources": {"slum_wards": "Pune Municipal Corporation ward-wise slum data via OpenCity.in (Public Domain); undated, population at 2011 Census scale", "slum_zones": "Pune Municipal Corporation table D-25 via OpenCity.in (Public Domain); undated, older ward names", "slum_prabhags": "Pune Municipal Corporation slums by prabhag via OpenCity.in (Public Domain); area unit not stated"},
       "licence": "Other (Public Domain) as shown on data.opencity.in", "slum_wards": wards, "slum_zones": zones, "slum_prabhags": pr}
(ROOT / "web/data/pune/slum_wards.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
tp, ts = sum(w["pop"] for w in wards), sum(w["slum_pop"] for w in wards); print(len(wards), "ward offices,", len(zones), "zone rows,", len(pr), "prabhags;", f"slum pop {ts:,.0f} of {tp:,.0f} = {100*ts/tp:.1f}%")
