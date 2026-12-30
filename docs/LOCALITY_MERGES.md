# Locality name merges

One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in `traveltime/localities.py`, preferred spellings in `config/locality_aliases.json`). Merged places keep every year of history from all spellings.

A merge needs: within 1.5 km, the same name by sound (vowels, h, y, doubled letters, case and spacing ignored; Stage II = 2nd Stage; Village / Secunderabad / city suffixes and text after a comma dropped), and the same numbers and block letters. Sector 12 is never merged with Sector 13.

| City | Kept as | Merged spellings |
|---|---|---|
