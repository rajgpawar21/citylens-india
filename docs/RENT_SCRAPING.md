# Rent listing collector and rent history

## Where rent data comes from (as of 2026-12-21)
- R1, R3, R8, R22–R29: see `data/master/sources.csv`. R30 Anarock published micro-market rents (2019, 2022, 2023); R31 Bengaluru NoBroker dump (2021); R32 / R33 Housing.com / NoBroker collector (this file).
- Add history with `scripts/master_add_rent_history.py` (R30, R31) and `scripts/master_add_scraped.py` (R32, R33). Then `python scripts/export_rent.py --full` (never without `--full`), refit models, run the manifest, coverage, attribution, layer-date and baseline scripts, then `check_compliance.py` and the tests.

## The collector (`scripts/scrape_rent.py`)
- Run it in GitHub Actions (workflow "Scrape rent listings", manual) because the Claude workspace cannot reach these sites. Settings that work: mode `wayback`, years 2016 to 2026, limit 1000. Each job stops itself after 290 minutes and always uploads its files.
- **wayback** reads the Internet Archive index (CDX) for rent listing URLs of one city, keeps the earliest capture per listing (that date is about when it was listed), fetches the archived page and parses it. **live** reads the public sitemap. Live mode has not been run yet.
- Politeness: robots.txt is read first; at most one request starts every 4 seconds per host with jitter, 4 in flight; honest User-Agent; no login; a captcha, access-denied or "just a moment" page title, or HTTP 403/429, stops that host for the run. No bypass.
- Parse: BHK, size and locality come from the URL slug; rent from JSON-LD price, og:title, the first rupee amount, or "₹38 K / 1.2 L" forms. A listing is kept only if rent is 2,000–500,000, BHK 1–3 and the city matches.
- Output `data/raw/scraped/<site>_<mode>.jsonl` plus up to 6 sample pages without rent under `data/raw/scraped/debug/`.
- Ingest: localities are placed at the lat/lon of the same-named locality in the master table; unmatched names are skipped and counted. One row per (city, locality, BHK, year) with at least 3 listings, tier `unlicensed_scraped`, quality D.

## What the tests showed (2026-12-20/21)
- 100-page test: usable listings per 100 pages: NoBroker 78–90; Housing 30–73 (the rest are 4+ BHK or have no readable rent; Bengaluru Housing is weakest).
- Speed is limited by the archive (about 25 s per page single-file, about 2× faster with 4 workers). Expect roughly 500–800 listings per job in 290 minutes.
- Known failure modes fixed: wrong NoBroker URL pattern; block detection fired on reCAPTCHA scripts in listing pages (now judged by page title); archive index queries came back empty when all 8 jobs asked at once (now retried with backoff and start times staggered).
- Year coverage of the archived listings is not yet known.

## Caveats
Listing sites' terms of service probably forbid automated collection. This is for research use in a private repository; figures are removed on request. Asking prices are not transaction rents.

## Repeatable pipeline (since 2026-12-21)
1. **Scrape:** run the workflow "Scrape rent listings" (all 8 jobs) or "Scrape rent listings (one site and city)". Each job now also pushes its listings to the `scraped-data` branch (`listings/<site>_<city>_<mode>_<time>_<run>.jsonl`), so no artifact download is needed.
2. **Intake:** `python scripts/rent_intake.py --branch` (or `--zips <dir>` for downloaded artifact zips).
3. **Refresh:** `python scripts/rent_refresh.py` ingests (duplicates by URL removed, at least 3 listings per site, locality, BHK and year (`MIN_LISTINGS` env var; 3 after testing 2, 3 and 4, see below)), places localities from OpenStreetMap names, refits the models in the right order, exports the rents, rebuilds the manifests, runs the compliance check and the tests, and prints areas per year and model R² per city. `--no-models` skips the refit.
4. **Unplaced names:** `data/raw/scraped/unplaced.csv` lists localities that could not be placed. Ask Claude to estimate and cross-check them (two independent estimates must agree within 2.5 km; ambiguous names stay out) into `config/locality_geo_ai.json`, then run step 3 again.
5. Commit and push to `main`.

## Using every scraped listing (2026-12-21)
The model used to be fitted on 2 BHK rents only, so the 1 BHK and 3 BHK listings (all of the Pune NoBroker batch: 900 of 903 are 1 BHK) trained nothing, and that batch was briefly held out because it lowered Pune's score. The rent model now trains on all three sizes (docs/PRICE_MODEL.md, "All sizes, one model"), so the batch is back in `data/raw/scraped/` and nothing scraped is left unused.

Listing threshold per (site, locality, size, year) median, tested with the all-size model (honest R² all sizes / 2 BHK; 2 BHK areas in 2025 incl. estimates):

| Min listings | Pune | Bengaluru | Hyderabad | Delhi NCR |
|---|---|---|---|---|
| 4 | 0.36 / 0.36; 63 | 0.34 / 0.33; 19 | 0.49 / 0.60; 31 | 0.26 / 0.44; 83 |
| **3 (used)** | 0.33 / 0.38; 69 | 0.32 / 0.34; 27 | 0.50 / 0.54; 52 | 0.32 / 0.34; 87 |
| 2 | 0.41 / 0.46; 82 | 0.30 / 0.31; 40 | 0.48 / 0.47; 77 | 0.18 / 0.30; 110 |

3 adds areas over 4 without a visible loss; 2 adds more areas but cuts Delhi NCR's accuracy by half. Scores move by a few hundredths between refits because the estimator is re-chosen each time.
Housekeeping: a Pune 2016 NoBroker archive does not exist in usable form (earliest captures used are 2021).

## 2016-2018 were lost to a parser gap, not to the archive (2026-12-22)
The six saved debug pages from the Pune NoBroker run are real 2016 listings ("1 BHK in Chinchwad ... for Rs 12,000"). Old NoBroker pages write the rent as "Rs 12,000" with no rupee sign, and in the URL (`...-for-rs-12000/...`), so the parser rejected every one as "no rent". That is why the earlier runs showed nothing before 2019 (the 2019 rows came from other sources). `parse_listing` now reads the rent from the URL slug and the title (test `test_old_nobroker_page_without_rupee_sign_is_parsed`); the six saved pages parse to 9,000, 12,000, 10,000, 7,000, 11,000. **No old pages have been re-fetched yet**: run "Scrape rent listings" (all 8 jobs) with years 2016 to 2020, limit 1000, then follow the repeatable pipeline above. Housing pages from those years may use another layout; the run's "rejected" counts will show it. Until then the explorer says 2016-2018 and 2020 have no data.


## Current-year gap (2026-12-30)
`docs/COVERAGE_BY_YEAR.md` (from `scripts/coverage_audit.py`) showed 2026 rent for only 15 Pune, 13 Hyderabad and 2 Delhi NCR localities (Bengaluru 249), against 61-86 in 2025. A live-mode run of "Scrape rent listings" (limit 3000, 8 jobs) was started on 2026-12-30 to fill it; when it finishes: `rent_intake.py --branch`, `rent_refresh.py`, `coverage_audit.py`, commit. Old years (2016-2020, 2022-2023) depend on archive snapshots and can only be filled where the archive has pages; the current year can be topped up at any time, and a monthly live run is what will build real history from now on.

## Residential rent, live (2026-12-30): `scripts/scrape_nb_resi.py`, workflow "Scrape residential rent listings"
The old `scrape_rent.py live` mode reads the portals' sitemaps and found nothing (0 fetched in every job of run 52702526852), so 2026 rent stayed thin. The new scraper uses the same method as the commercial one: NoBroker locality pages `flats-for-rent-in-<locality>_<city>`, 25 listings per request, politely (robots.txt, 4 s delay, stop on 403/429). The state of that page is an escaped JSON string, so listings are read with regular expressions anchored on `"propertyCode"` (id, typeDesc = "2 BHK", locality, formattedPrice, buyerProperty, city, latitude), which survives nesting and escaping changes. Output rows have the same schema as `scrape_rent.py` (`site: nobroker`, `mode: live`, `seen` = today), so `rent_intake.py --branch` and `rent_refresh.py` take them unchanged. Locality is the portal's locality field (coarse for some listings, e.g. Pimpri-Chinchwad for an Akurdi building). Lessons from building it (6 test runs): save raw samples when a parse returns nothing, then fix against the real text; a page can hold the key after the data (the listings were before `listPageProperties`). Started for all four cities on 2026-12-30 (up to 200 min each). After they finish: `rent_intake.py --branch`, `rent_refresh.py`, `coverage_audit.py`, run `audit_locality_names.py`, commit.
