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
