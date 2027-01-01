# MASTER TO-DO (read this first after any pause or usage limit)

Owner: Raj. Standing rules: do everything yourself, ask little; trigger workflows yourself (gh workflow run, monitor with gh run list/view, pull results from branch `scraped-data`); commit to `main`; every commit ends with the Co-Authored-By and Claude-Session lines; never bypass portal blocks; update md files with every change.
Status key: [ ] open, [~] in progress, [x] done. Update this file after every step and push it.

## 0. Places merge (2026-12-25)
- [x] One merged places dataset (Overture taxonomy) in Data points/Studio; old layers retired; price models refitted; tests added (tests/test_places.py)
- [ ] BLOCKED ON DATA: date places with Foursquare OS Places date_created/date_closed (host not reachable; see NEXT_SESSION.md), then re-point proximity lifestyle/jobs pillars and the neighbourhood-winner score to the merged places and rebuild all cities + compare.json (no back-casting)

## A. Buy data scraper (4 cities, all localities, all years, 1/2/3 BHK)
- [x] Sale sites added to scripts/scrape_rent.py (nobroker_sale, housing_sale, 99acres_sale), parse_sale, per-year stratified wayback sampling (--per-cap), --save-samples
- [x] Small sale test run 2026-12-23: Wayback holds almost no individual sale-listing pages (NoBroker sale search pages ~13 URLs/city; Housing project pages; 99acres whole-domain CDX regex times out). Conclusion: need price-trend/locality pages instead (probe of housing.com/price-trends, 99acres property-rates-and-price-trends, magicbricks property-rates running)
- [ ] Test hyderabad and delhi_ncr too (NoBroker/Housing/99acres slugs differ: hyderabad, delhi/gurgaon/noida...)
- [ ] Revise until each site/city yields prices with BHK, sqft, locality (reasons for rejects in log)
- [ ] Exhaustive per-city runs (one workflow run per city+site, wayback, years 2016-2026, per-cap), monitor, re-run partial ones
- [ ] Intake: scripts for sale JSONL -> master (new source ids R34+, asset_class flat_buy, metrics median_{1,2,3}bhk_price_per_sqft, tier unlicensed_scraped, quality D); exclude sale files from rent intake (master_add_scraped must skip *_sale_*)
- [ ] Re-run export_buy.py, rent_refresh.py, tests, compliance; docs/BUY.md; update RENT_SCRAPING, NEXT_SESSION, COVERAGE

## B. Rent scraper exhaustive
- [x] per-year, per-locality-cap sampling implemented (--per-cap)
- [~] 2026-12-23 dispatched NoBroker rent, 4 cities, 2016-2026, limit 350/yr, per-cap 6 (runs 51244234579, 51244246507, 51244257936, 51244269297). Then Housing per city. Run per city (nobroker, housing) all years 2016-2026 with per-cap incl. corrected 2016-18 parser; intake via rent_intake.py --branch; rent_refresh.py; AI-place unplaced names

## C. Buy tab UI
- [x] First version live (modes price/yield/growth/value rent/growth/both/allocation)
- [ ] Rebuild with scraped data; verify every number; add yield growth view; allocation checks; docs

## D. Night lights pixel view
- [x] Renderer lights_px.js, scripts/gee_viirs_lights.js, build_lights_pixels.py (KL fixed to 110.574)
- [x] GeoLibre evaluated: viewer with an Earth Engine panel (needs Raj's Google sign-in, no built-in VIIRS data) so no real alternative; Dataverse open dataset returns 403 to CI (not bypassed). Need Raj's Earth Engine GeoTIFF export (phone steps given)
- [ ] When tifs arrive: python scripts/build_lights_pixels.py, view, tune colours, docs/LIGHTS.md

## E. UI/UX audit (desktop, Android, iOS)
- [x] Map-only switch and per-block hide toggles (first version)
- [ ] Test desktop + phone viewports (Playwright iPhone/Pixel emulation): every tab, every control, hide toggles, tab strip scroll, bottom sheet, overlap, contrast; fix; verify data against sources

## F. Deck update (after buy data + lights are done)
- [ ] Update /tmp ppt generator (build.js in session scratch; recreate if gone) with buy:rent, valuation, allocation slides and night-light views for the six areas; send with SendUserFile

## Open items on Raj's side
remote set-url; private-repo flags before going public; check 21 Dec digest; Codespaces cleared (done by user 2026-12-23).


## 2026-12-23 buy-scraper status
- Housing price-trends parser works for both layouts (old 2018-19 captures carry quarterly history 2013-2018 per locality; newer give point psf/YoY/range/count). 99acres sale dropped (empty JS), Housing project pages (housing_sale) parse poorly -> not used.
- Exhaustive housing_trends runs dispatched for 4 cities (2018-2026, limit 350/yr, per_cap 1). NEXT: collect from branch scraped-data listings/, write buy intake (series -> quarterly rows, source R34), geocode, export_buy, Buy tab, docs/BUY.md.
- NoBroker rent exhaustive runs finished: intake pending (scripts/rent_intake.py --branch).
- Tell user: GeoLibre verdict + phone steps for Earth Engine export.

- 2026-12-23 LIGHTS DONE: 4 VIIRS GeoTIFFs (from branch nighttime-patch-1, 4 bands p2014/p2018/p2022/p2023, 500 m) built into web/data/<city>/lights_px.json; per-city percentile colour scale; map opens unwarped on Lights. Remaining: PPT update with lights + buy views.

- 2026-12-23 BUILDINGS TAB DONE (branch feat/buildings-tab, from feat/building-density-3d logic): vendored MapLibre, sparse 250/500 m export, aliasing fix, validation tests, two-row header on laptops. See docs/BUILDING_INTELLIGENCE.md.

- 2026-12-24: buy data in (R34, 4 cities, see docs/BUY.md); buy_intake.py + export_buy priority + year labels done. Re-runs dispatched for Delhi 2023-26 and Bengaluru/Hyderabad 2026. TODO: intake those, AI-place unplaced_buy.csv names, NoBroker rent intake (master_add_scraped), dispatch Housing rent per city, PPT update, Studio tab (make-your-own-map, registry-driven, helper block), full UI audit.
- 2026-12-24: Housing rent exhaustive runs dispatched (4 cities, 2016-2026, per_cap 6). After they finish: rent_intake --branch, rent_refresh, export_buy, tests, push.


## 2026-12-24 update
- DONE: Studio tab (web/studio.js, docs/STUDIO.md, browser test for 4 cities); shared `mlBase` map base in buildings.js.
- DONE: housing_trends re-runs and 4 Housing rent runs ingested (rent_refresh needs `data/external_cache/Susewind_Assembly_Constituencies_2014.parquet`, absent after a sandbox reset: nightlights_model_test step skipped by running the later steps by hand).
- OPEN: AI-place unplaced names (data/raw/scraped/unplaced.csv, unplaced_buy.csv 782); update PPT with buy:rent + lights/buildings views; UI/UX audit of remaining tabs on phone; user-side items unchanged.

## 2026-12-24 (later) status after the usage limit
- DONE and pushed: area colouring + Colour fill / Locality cut-outs toggle (Rents, Buy); Daily life tab retired; Buildings metrics 6 to 4; phone overlap fix; Compare tab (docs/COMPARE.md); Studio; deck.
- IN PROGRESS, item 6 (AI placement of unplaced buy names, data/raw/scraped/unplaced_buy.csv, 782 names): estimator A done (data/raw/ai_placement/A_<city>.json; 406 of 782 got coordinates, rest null = skipped). Verifier B (blind, public sources via Nominatim/Wikipedia, input B_in_<city>.json) NOT finished: hit the 5-hour limit. Next: run B, keep a name only where A and B agree within 2.5 km and neither is low; add to config/locality_geo_ai.json; rerun scripts/buy_intake.py, export_buy.py, build_compare.py; tests.
- NOT STARTED, item 8: merge 12 tabs into 5 (Explore, Prices = Rents+Buy with Rent/Buy/Yield switch, Land = Buildings+Lights, Compare, Studio). User approved the 5-tab plan.
- Item 4: Data points menu is already per-city (Delhi flood/localities exist only in Delhi data); add a test that each city menu lists only layers in its own points.json.

## 2026-12-25
- DONE: 5 top-level tabs (web/tabgroups.js: Explore, Prices, Land, Compare, Studio; edit TOPS to regroup); AI placement batch merged (297 localities, two blind estimates agree within 2.5 km); data-points per-city test.
- OPEN: phone check on a real iOS device (user), update PPT again only if asked; consider merging Rents "Areas/Wards" row and Buy/Rents duplicated controls; Compare: optional weighted headline score.

- 2026-12-25: Compare headline flat-buyer score shipped (editable weights, test added); flat_buyers_map_book deck (33 slides) delivered; repo declared feature-complete. Remaining items are owner-side, see docs/NEXT_SESSION.md section A.
- 2026-12-25: one-place-one-name merge (98 groups over 4 cities) with test and pipeline step; Hinjawadi living standard fixed (averaged scored squares within 1.5 km); Pink Line status corrected in deck; price-source notes added.


## 2026-12-28 / 29
- [x] Phone layout (bottom tab bar, sheet, menus), Tools tab (Compare, Studio, Ask), single Explore viewpoint, adaptive metro weight (docs/EXPLORE_SCORE.md, docs/MOBILE.md)
- [x] Night lights: pixel view only, "Era colours"; Surface mix view; Year bar fixed above a scrolling panel; Map shape in map options; new map defaults; city-specific Ask FAQ; expandable lists with Find an area
- [x] Price model: per-city ridge/HistGB blend, extra factors, honest nested accuracy (docs/PRICE_MODEL.md)
- [~] Commercial scrapers (docs/COMMERCIAL.md): NoBroker Pune built into commercial.json; MagicBricks Pune and NoBroker Hyderabad ingested; NoBroker Bengaluru run saved nothing (investigate: add progress logging, rerun). [ ] Delhi NCR (both portals), MagicBricks Bengaluru/Hyderabad, 99acres crawl, intake for each city, dedupe across portals, monthly re-run for history, Commercial layer in Prices, then bring back investor/commercial Explore viewpoints
- [ ] REMINDER (Raj asked): "Option B" unify Explore area names with the Prices locality list (Kothrud missing in Explore today). Raise it once the commercial intake is done. Interim: Option C (Explore search also matches Prices names).
- [ ] Optional: GitHub CI browser tests time out (pass locally); owner-side real-phone check
- [ ] Commercial UI (spec in docs/COMMERCIAL.md 'UI plan'): Prices two-row filter (Rent|Buy / Residential|Commercial|Shop|Warehouse); metrics/ratios tab under Explore; Explore sub-tabs Residential POV / Commercial POV. Scrapers relaunched 2026-12-29 13:00 (NoBroker Bengaluru+Delhi NCR, MagicBricks Bengaluru/Hyderabad/Delhi NCR).
- [x] 2026-12-29 evening: Explore order, POV row scope, mixed office+shop commercial score, Corridors per POV, standardised Insights, People nearby / Business hubs tabs, warehouse hidden everywhere, no dots on commercial views (docs/COMMERCIAL.md)
- [ ] Next: commercial score from learned weights (nested R2 in docs/COMMERCIAL.md), expected-rent gap in Insights, Option B (Explore names = Prices list), other cities once scrapes land
- [x] 2026-12-30 Option B done: Explore area names now use the Prices locality list first, OSM places fill gaps (placeList in web/lens.js); Kothrud etc. now have rows; Pune 158 to 197 named areas. Explore rankings by area shift accordingly.

- [x] 2026-12-30: Rent vs fundamentals Insights metric; responsive audit (phone/tablet/desktop) with tablet top-bar and list-style fixes.
- [ ] First-run welcome tip is wider than the screen on 820 px tablets (cosmetic).

## 2026-12-30 (afternoon)
- [x] Phone: stray text strip beside the Explore map (the map caption) fixed; tag 20261230e.
- [x] Locality-name audit across rent, buy, commercial, prices (`scripts/audit_locality_names.py`); 43 reviewed variants merged via `config/locality_aliases.json` `same`; commercial files rebuilt; learned weights and expected rents refreshed.
- [x] Prices: Growth view (rent and buy) now shows growth per year on a colour-blind-safe blue / pale / orange-red ramp, like the night-lights change map; place names redrawn with a heavy halo (`web/readable_labels.js`).
- [x] Coverage audit by city and year (`scripts/coverage_audit.py`, `docs/COVERAGE_BY_YEAR.md`); live rent scrape started to fill 2026 (Pune 15, Hyderabad 13, Delhi NCR 2 localities).
- [x] CI browser-smoke was red since 2026-12-29: Studio registry was built before buy/building data arrived on slow runners; rebuilt after the city load, test waits and WebGL flags added.
- [ ] Ingest the live rent run, re-run `coverage_audit.py`, repeat until the current year is within ~20% of the best year for each city.
- [ ] Explore tab trim (proposal sent to Raj: Overall, Corridors, Insights, Ingredients).
- [ ] Monthly live scrape to build real price history.
- 2026-12-30: NoBroker Delhi NCR live run (run 52631714164) ingested (+18 rows only; the earlier partial file already had nearly everything); Delhi NCR weights and expected rents refreshed (office R2 0.28, shop 0.59).
- [x] Explore trimmed to Overall, Corridors, Insights, Ingredients (chips follow the POV: residential Jobs/Metro/Living standard; commercial Business hubs/People nearby/Metro/Jobs). Tag 20261230f.
- [x] New residential live rent scraper and workflow (the sitemap-based live mode found nothing); started for 4 cities.
- [ ] Ingest the four residential runs, refresh, re-run coverage_audit.py; repeat monthly.
- [ ] CI browser-smoke: diagnostics added; read the next failure's message (buildings never ready / Studio buy+buildings) and fix.

## 2026-12-31
- [x] Residential live rent ingested (four NoBroker runs, 5,761 listings). 2026 localities with rent: Pune 15 to 50, Hyderabad 13 to 62, Delhi NCR 2 to 26, Bengaluru 249 to 294. Delhi NCR is still thin (only 415 listings; check the slug list and re-run). Hyderabad: Kukatpally Housing Board Road merged.
- [x] Installable, offline, self-updating app (docs/APP.md): service worker, install and offline items in the menu, publish-time stamping, install.html for peers, browser test.
- [ ] Re-run the residential scrape monthly (and Delhi NCR with more localities); then coverage_audit.py.
- [ ] CI browser-smoke still red on GitHub (buildings/Studio never get their data on the runner); diagnostics added, read the next failure.
- [ ] Optional: store apps via Capacitor (Google Play $25 once; iOS needs $99/yr and a cloud build).
- [x] 31 Dec: place names hidden under fills on Prices / Insights fixed (rlTop outermost). Still possible: fade roads/grey cells further in painted views.
- [ ] 31 Dec: Pune completeness drive. Runs dispatched (MB rent, MB sale, MB + NB commercial, history). NEXT: ingest per docs/PUNE_GAPS.md, rerun scripts/pune_gap_audit.py, targeted re-runs for localities still thin, then report any area that stays thin.
- [ ] Future tab (news/tenders/RERA developments map), Pune first: plan in docs/FUTURE_TAB_PLAN.md, awaiting Raj's go-ahead; phase 0 = probe sources from Actions.
