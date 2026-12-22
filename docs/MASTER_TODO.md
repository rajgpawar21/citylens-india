# MASTER TO-DO (read this first after any pause or usage limit)

Owner: Raj. Standing rules: do everything yourself, ask little; trigger workflows yourself (gh workflow run, monitor with gh run list/view, pull results from branch `scraped-data`); commit to `main`; every commit ends with the Co-Authored-By and Claude-Session lines; never bypass portal blocks; update md files with every change.
Status key: [ ] open, [~] in progress, [x] done. Update this file after every step and push it.

## A. Buy data scraper (4 cities, all localities, all years, 1/2/3 BHK)
- [x] Sale sites added to scripts/scrape_rent.py (nobroker_sale, housing_sale, 99acres_sale), parse_sale, per-year stratified wayback sampling (--per-cap), --save-samples
- [~] Small test workflow "Scrape sale listings (small test)" dispatched 2026-12-23 (pune, bengaluru x 3 sites); read samples on branch scraped-data/samples, fix parsers
- [ ] Test hyderabad and delhi_ncr too (NoBroker/Housing/99acres slugs differ: hyderabad, delhi/gurgaon/noida...)
- [ ] Revise until each site/city yields prices with BHK, sqft, locality (reasons for rejects in log)
- [ ] Exhaustive per-city runs (one workflow run per city+site, wayback, years 2016-2026, per-cap), monitor, re-run partial ones
- [ ] Intake: scripts for sale JSONL -> master (new source ids R34+, asset_class flat_buy, metrics median_{1,2,3}bhk_price_per_sqft, tier unlicensed_scraped, quality D); exclude sale files from rent intake (master_add_scraped must skip *_sale_*)
- [ ] Re-run export_buy.py, rent_refresh.py, tests, compliance; docs/BUY.md; update RENT_SCRAPING, NEXT_SESSION, COVERAGE

## B. Rent scraper exhaustive
- [x] per-year, per-locality-cap sampling implemented (--per-cap)
- [ ] Run per city (nobroker, housing) all years 2016-2026 with per-cap incl. corrected 2016-18 parser; intake via rent_intake.py --branch; rent_refresh.py; AI-place unplaced names

## C. Buy tab UI
- [x] First version live (modes price/yield/growth/value rent/growth/both/allocation)
- [ ] Rebuild with scraped data; verify every number; add yield growth view; allocation checks; docs

## D. Night lights pixel view
- [x] Renderer lights_px.js, scripts/gee_viirs_lights.js, build_lights_pixels.py (KL fixed to 110.574)
- [~] Data source: evaluate GeoLibre (opengeos/GeoLibre) as Earth Engine alternative; else user exports GeoTIFFs from phone (steps given)
- [ ] When tifs arrive: python scripts/build_lights_pixels.py, view, tune colours, docs/LIGHTS.md

## E. UI/UX audit (desktop, Android, iOS)
- [x] Map-only switch and per-block hide toggles (first version)
- [ ] Test desktop + phone viewports (Playwright iPhone/Pixel emulation): every tab, every control, hide toggles, tab strip scroll, bottom sheet, overlap, contrast; fix; verify data against sources

## F. Deck update (after buy data + lights are done)
- [ ] Update /tmp ppt generator (build.js in session scratch; recreate if gone) with buy:rent, valuation, allocation slides and night-light views for the six areas; send with SendUserFile

## Open items on Raj's side
remote set-url; private-repo flags before going public; check 21 Dec digest; Codespaces cleared (done by user 2026-12-23).
