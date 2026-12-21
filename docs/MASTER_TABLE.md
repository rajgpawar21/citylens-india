# Master price table (branch `feature/master-price-table`)

One long table of every price observation we hold: `data/master/master_prices.csv` (open tiers, committed) and `master_prices_full.csv` (all tiers; committed since 2026-12-20 under the owner decision, see `docs/RENT_LAYER.md`). Source registry: `data/master/sources.csv`. Build: `python scripts/build_master.py --irs <india-realestate-signals clone> [--listings <dir with *_rent.csv>]`.

**Classes:** `flat_rent`, `flat_buy`, `land_buy`, `land_lease`, `comm_lease`, `comm_buy`.
**Licence tiers:** `gov_public`, `crowd_unverified`, `own` go in the public file. `copyright_research` (broker reports, private research use) and `unlicensed_scraped` (listing dumps of unknown origin) stay in the local full file only.
**Gap filling:** stage 2 only adds rows with `imputed=1` and a named method; it never overwrites an observation. Today it can only back-cast one year, because the only city series we hold is the NHB YoY for Oct–Dec 2025.

**Coverage today (1,187 rows full / 183 open):** Bengaluru has the only multi-period micro-market series (Anarock, 2024-Q1 to 2026-Q3); Pune and Hyderabad have one quarter; 2021 listing medians exist for the four big cities (unlicensed); bengaluru.rent medians for 2026; Karnataka guidance values for 2023-24; city index points from NHB and RBI.
**Empty:** `land_lease`, `comm_lease`, `comm_buy`, all of Delhi NCR beyond old indices, and anything between 2012 and 2021. See `sources.csv` for what was found and not yet extracted (CBRE, Knight Frank) or not found (state ready reckoners, land lease schedules).
