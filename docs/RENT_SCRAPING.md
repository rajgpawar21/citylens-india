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
3. **Refresh:** `python scripts/rent_refresh.py` ingests (duplicates by URL removed, at least 4 listings per locality, BHK and year), places localities from OpenStreetMap names, refits the models in the right order, exports the rents, rebuilds the manifests, runs the compliance check and the tests, and prints areas per year and model R² per city. `--no-models` skips the refit.
4. **Unplaced names:** `data/raw/scraped/unplaced.csv` lists localities that could not be placed. Ask Claude to estimate and cross-check them (two independent estimates must agree within 2.5 km; ambiguous names stay out) into `config/locality_geo_ai.json`, then run step 3 again.
5. Commit and push to `main`.

## Held-out batch: Pune NoBroker (2026-12-21)
The single-site Pune NoBroker run (wayback, 2016-2026, limit 1000) returned 903 listings, but 900 are 1 BHK (3 are 2 BHK), mostly low-end localities, and the archive's captures there start in 2021 (2023: 179, 2024: 222, 2025: 459, 2026: 33). Ingested, they added no 2 BHK rents and lowered Pune's model R2 (0.349 to 0.305) and its 2025 area count (45 to 38). The file is kept, not deleted, in `data/raw/scraped_held/nobroker_pune_wayback_one.jsonl`; `master_add_scraped.py` reads only `data/raw/scraped/`, so it is not used. Move it back to `data/raw/scraped/` and run `scripts/rent_refresh.py` to include it, for example once rents are modelled per BHK.
Housekeeping: a Pune 2016 NoBroker archive does not exist in usable form (earliest captures used are 2021).
