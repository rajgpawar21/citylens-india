# Rent layer (Bengaluru) — experimental branch `feature/bengaluru-rent-layer`

**Source.** [bengaluru.rent](https://bengaluru.rent): tenant-reported, unverified rents. Only what its public pages show was used (read 2026-12-07): area medians by BHK (`/rent-in-bangalore`, 21 areas, "updated 21 Sep 2026") and society medians (`/societies`, 134 societies, 102 with a 2 BHK figure). The individual flat pins exist only on the site's live map, which the site rate-limits and rounds to ~100 m "against scraping"; they were **not** collected. If per-flat data is wanted, ask hi@bengaluru.rent for an export.

**Pipeline.** `config/external/bengaluru_rent_{areas,societies}.csv` (as read) → `scripts/rent_geocode.py` (matches names against OSM; unmatched or >7 km from the area are rejected, match type is kept; 20/21 areas and 102/134 societies placed) → `scripts/export_rent.py` → `web/data/bengaluru/rent.json` → `web/rent.js` (Data points → Rents).

**Expected rent.** A population-weighted log-linear fit of rent on the chosen score (overall, jobs, daily life, jobs within reach) across the dots; the gap is actual ÷ fitted − 1. The fit's R² is shown on the card.

**Finding.** The overall score does not explain Bengaluru rents: R² 0.09 across areas (the correlation is negative, −0.30) and 0.00 across societies. Old-core areas on the Green line (Jayanagar, Basavanagudi, Vijayanagar) score high and rent low; ORR and Sarjapur Road score lower and rent higher. Jobs and daily-life scores are near 1 for almost every placed area, so they cannot separate them either. Read the "gaps" as differences from a weak trend, not as bargains.

**Limits.** 20 area points and 77 societies; societies are mostly premium gated communities; the area medians are older than the pin data; 2 BHK only for societies; Malleshwaram is outside the extract.

## Rents by year, all cities (branch `feature/rent-timeline`)
The layer now reads the master table: `python scripts/export_rent.py` writes `web/data/<city>/rent.json` from the PUBLIC file (open licence tiers only). With a year slider/play button and three modes (actual, change since earliest year, vs expected). Cities appear as data exists; today the public file has Bengaluru 2026 only.
`python scripts/rent_geocode_areas.py && python scripts/export_rent.py --full` builds `rent.full.json` (now committed, see the 2026-12-20 note below) from the restricted full table (2021 listing dumps, Anarock): Bengaluru 2021/24/25/26, Pune and Hyderabad 2021 + 2026, Delhi NCR 2021. It is loaded in preference when present and the card says so; never commit or deploy it. Years come from different sources, so change is indicative only.

**Owner decision (2026-12-11):** `rent.full.json` (area medians from restricted-licence sources) is committed and deployed on this branch at the owner's explicit instruction, with an on-page data notice; the repo is to be made private. The raw rows (`data/master/master_prices_full.csv`) were git-ignored then; since 2026-12-20 they are committed too. **Status 2026-12-20:** by owner decision everything is committed to `main` and shown on the site (private repo planned); both release flags in `config/release_policy.json` are true. Set them to false and re-ignore the restricted files before the repo or site goes public. Revisit before making the repo or site public.
