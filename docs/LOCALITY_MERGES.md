# Locality name merges

One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in `traveltime/localities.py`, preferred spellings in `config/locality_aliases.json`). Merged places keep every year of history from all spellings.

A merge needs: within 1.5 km, the same name by sound (vowels, h, y, doubled letters, case and spacing ignored; Stage II = 2nd Stage; Village / Secunderabad / city suffixes and text after a comma dropped), and the same numbers and block letters. Sector 12 is never merged with Sector 13.

| City | Kept as | Merged spellings |
|---|---|---|


## Reviewed variants (2026-12-30)
Some true duplicates are too far apart for the automatic rule (over 1.5 km) or differ by a word the rule keeps (Road, Layout, Hobli, Main Road). They are listed by hand in `config/locality_aliases.json` under `same` and applied by `scripts/dedupe_localities.py` before the automatic merge. `scripts/audit_locality_names.py` finds the candidates across rent, buy, commercial and price points; it prints pairs, a person decides. This pass merged 12 Pune, 12 Bengaluru, 3 Delhi NCR and 16 Hyderabad variants and rebuilt the commercial files so their names follow. Pairs deliberately left apart: Sector 36 / 36A style sub-sectors, Raja Garden / Rajouri Garden, Shaniwar / Somwar / Raviwar Peth, Manjari Budruk / Khurd, Ambegaon Budruk / Khurd.
