# Handoff for the next session

Read this first, then `README.md`. State as of 2026-12-25 (sections 0 to 5 below are the older brief for the master price table, still valid for method and rules; section A is current). Repo: `rajgpawar21/citylens-india` (renamed from `pune-traveltime-maps`). Live explorer: `https://rajgpawar21.github.io/citylens-india/explorer/`.

## A. Current state (2026-12-25)

Everything below is on `main` and live. Nothing is half-merged.

**Places (2026-12-25):** all places in the Data points tab and Studio come from ONE dataset (Overture Places, classified by Overture categories; `config/places_taxonomy.json`, `scripts/build_places.py`, docs/PLACES.md). Old OSM/`ov_*`/RBI/HOT/BPRD layers are retired. Price models were refitted on it. OPEN (blocked on data): the proximity lifestyle/jobs pillars (`proximity.json`) still use the OSM scan, because they need places by year and Overture has no history. Plan: date places with Foursquare OS Places `date_created`/`date_closed` (join via Overture `sources` record_id = fsq_place_id), then re-point the pillars (`traveltime/osm_scan.py` lists -> places, per year) and rebuild all six cities (about 4 hours, Delhi NCR about 2). (Tried 2026-12-26: the extract was fetched via a Colab notebook + Drive and dates only about 12% of places with a flat 2010-2013 date_created distribution, so it is not a good history source, see docs/PLACES.md; owner to decide the timeline source.) Previously thought to need one of: (a) the host `fsq-os-places-us-east-1.s3.amazonaws.com` allowed in the sandbox (paid plan: Settings > Capabilities; the free plan cannot), or (b) a Foursquare India extract (`country = IN`, columns fsq_place_id, name, latitude, longitude, date_created, date_closed, fsq_category_labels) placed in `data/external_cache/fsq/`. A back-cast from OSM growth was tried and dropped on purpose.

**The explorer has five tabs** (web/tabgroups.js; each has a switch for its views at the top of the side panel):
- **Explore**: Overall, Jobs, Metro, Living standard, Corridors. (Daily life was retired as a tab; its score still feeds Overall and is available in Studio.)
- **Prices**: Rents and Buy, painted as coloured ground (web/areas.js) with a Colour fill / Locality cut-outs switch. Buy has price, yield, growth and allocation views.
- **Land**: Buildings (built-up share, height, FSI, new built-up; 2D or exaggerated 3D; plus a **Surface mix** view: buildings, streets, other built, water, green, farmland per 1 km cell and per locality, `web/fabric.js`) and Night lights (500 m pixels).
- **Compare**: two localities, any cities, on one absolute 0-100 ruler, a headline flat-buyer score with editable weights and the full breakdown (docs/COMPARE.md).
- **Studio**: make-your-own map; every measure and highlight layer is discovered from the loaded data (docs/STUDIO.md).

**Data pipelines** (all documented in docs/): rent (RENT_SCRAPING, RENT_LAYER, PRICE_MODEL), buy (BUY), buildings (BUILDING_INTELLIGENCE), lights (LIGHTS), compare (COMPARE), master table (MASTER_TABLE). Rebuild order after new scrape data: `scripts/rent_intake.py --branch`, `scripts/buy_intake.py`, `scripts/rent_refresh.py`, `scripts/export_buy.py`, `scripts/build_compare.py`, then `pytest`, `scripts/check_compliance.py`, `scripts/build_attribution.py`.

**AI placement of unplaced localities**: `config/locality_geo_ai.json` holds names placed by two blind estimates (knowledge, then public sources) that agree within 2.5 km; raw answers in `data/raw/ai_placement/`. Anything doubtful stays unplaced on purpose (`data/raw/scraped/unplaced_buy.csv`, about 480 names).

**Tests**: `pytest -q --ignore=tests/test_smoke_browser.py` (fast) and the full browser suite `pytest -q tests/test_smoke_browser.py` (about 5 minutes). Browser tests need `playwright install chromium`.

**Known limits**: rent_refresh's night-lights model step needs `data/external_cache/Susewind_Assembly_Constituencies_2014.parquet` (re-download if the cache is lost); Prayagraj and Jhansi have no rent, buy or building data; listing prices are asking prices and thin before 2019; Whitefield 2026 and some Thanisandra years are inconsistent in the source and dropped.

**Waiting on Raj**: set `origin` to the new repo name; make the repo private (then set the restricted-layer flags per release_policy.json); choose a code licence; decide on Git LFS (history rewrite); export the RBI HPI city series (DBIE) if wanted; delete stale branches (`feat/building-density-3d`, `feat/buildings-tab`, `nighttime-patch-1` after its TIFFs are copied, `feature/uniformity`, `feature/mobile`, the merged `feature/*` ones, `fix/news-relevance`); merge or close the dependabot branches; verify the biweekly digest e-mail secrets.

## 0. How to work so usage is not burnt (the 5-hour limit was hit repeatedly)

What used it up, in order of size: (1) four research agents launched at once, each running 40+ search/fetch calls and ~60-80k tokens, and they died on the limit with partial, mostly empty results; (2) one very long conversation, whose whole history is re-read every turn; (3) large fetch/search results and `extended` searches; (4) repeated full browser sweeps. Rules:
- **One agent at a time, hard cap 30 tool calls, a narrow question, and a skip list** (what is already sourced, below). Never launch agents in parallel. Do not retry a failed agent; use SendMessage to continue it, once, after the limit resets.
- Prefer direct `WebFetch` on one known URL over open-ended search. Use `standard` search mode. Ask the page for specific tables, not "everything".
- Write findings to a file in the repo as soon as they exist (`data/master/sources.csv`, `docs/`), so nothing is re-researched.
- Start a fresh conversation for each work package below; do not carry this one on.
- Run the Playwright sweep (`scratchpad/sweep.js`, recreate from README "viewer checks") only after viewer changes, one city at a time.

## 1. Branches

| Branch | What | State |
|---|---|---|
| `main` | Redesigned viewer, corridors, data-point layers, light/dark theme, new README, `legacy/pune-cartogram/`, Pages root redirect | live |
| `feature/bengaluru-rent-layer` | `web/rent.js`, `scripts/rent_geocode.py`, `scripts/export_rent.py`, `web/data/bengaluru/rent.json`, preview workflow (`/preview/bengaluru-rent/`) | experimental, not merged. Finding: overall score does not explain rents (R² 0.09 across 20 areas) |
| `feature/master-price-table` | `scripts/build_master.py`, `data/master/sources.csv`, open-tier `master_prices.csv` (183 rows), `tests/test_master.py`, `docs/MASTER_TABLE.md` | first wave only |
| `feature/urban-intelligence-suite`, `-ux` | Compare / time scenarios / equity gaps (not by us) | reviewed, not adopted. Critique: compare picker is a 1,100-4,500 option dropdown; "largest declines" lists smallest gains; equity query finds 3-5 cells because density and access correlate (rho 0.64-0.74); re-renders on every slider tick (31-320 ms); heavy CI preview workflows. Reusable: shortlist and share link, Escape/focus handling |
| `gh-pages` | published site (explorer + preview folders + legacy Pune site) | do not edit by hand |

Gotcha: the git stop hook reports "unpushed commits" for new branches because this clone fetches only `main`. Check with `git ls-remote --heads origin <branch>`; add `+refs/heads/<b>:refs/remotes/origin/<b>` to `remote.origin.fetch` if it nags.

## 2. Open to-dos, in priority order

1. **Merge decisions.** Decide whether the rent layer (branch 2) ships, given the weak score-to-rent link; if yes, relabel "Rent vs expected" as "difference from a weak trend" (already on the card) and merge.
2. **Master price table (branch 3): finish the source search**, one agent per work package, in this order. Skip list in section 4.
   - A. **City index series for imputation.** DONE so far (branch `feature/master-price-table`): NHB city YoY for 7 quarters 2022-2026, RBI all-India HPI 2026. STILL NEEDED: the RBI city series (Bengaluru, Delhi, Hyderabad, Pune; 18 cities) exists only on the DBIE portal, which the sandbox cannot use. **Raj should export it** (data.rbi.org.in/DBIE > Statistics > Real Sector > Prices and Wages > House Price Index, city-wise, CSV/Excel) to `data/master/raw/rbi_hpi_city.csv`; then write the loader. NHB releases for 2018-2021 and 2023Q4-2024Q4 are not read yet (the fetch tool only opens URLs a search just returned, so search first). Original brief: RBI HPI city series (DBIE, base 2022-23, 18 cities incl. Hyderabad and Pune), NHB RESIDEX archived releases (city index values; note `nhb.org.in` press releases carry YoY text only), MoSPI CPI-Urban housing, IIMB CPRI. Goal: quarterly city series back to 2010-2015 for the four cities.
   - B. **Residential panels 2012-2024** (GitHub/Zenodo/Harvard Dataverse/HuggingFace; Kaggle is only reachable through search results). Verify licence and years.
   - C. **Land buy and lease.** Maharashtra IGR ready reckoner (PMC/PCMC), Telangana registration values, Delhi and UP circle rates, MHADA/HMDA/BDA/DDA/YEIDA/KIADB/MIDC/TSIIC auction and allotment lists. Check for GitHub repos that already parsed them. Expect many PDF-only or login-gated.
   - D. **Commercial lease/buy.** REIT disclosures (Embassy, Mindspace, Brookfield India, Knowledge Realty, Nexus Select: in-place and market rents, cap rates), JLL/Colliers/C&W/Vestian/Savills/Knight Frank INR/sqft tables. The public CBRE Q2 2026 PDF gives only rent-movement % ranges (already loaded).
3. **Ingest each verified source** as a loader in `scripts/build_master.py` (one function per source, `source_id` from `data/master/sources.csv`, never mix licence tiers). Add a test per loader.
4. **Gap filling** (method in section 3). Currently only a one-year back-cast exists because only the NHB YoY (Oct-Dec 2025) is held.
5. **Trend view in the explorer**: per-locality rent/price over time, with imputed points drawn hollow and a quality grade.
6. Housekeeping: add a code licence (none today); decide on Git LFS for `data/` (.git is ~840 MB; needs a history rewrite, so ask first); optional `corridors` for Delhi NCR.

## 3. Methodology (how to build and fill the master table)

Long table, one row per observation: `city, locality, lat, lon, asset_class, metric, unit, value, value_low, value_high, period, year, basis, source_id, licence_tier, quality, imputed, impute_method, notes`. Classes: `flat_rent, flat_buy, land_buy, land_lease, comm_lease, comm_buy`. Basis matters and must not be mixed silently: quoted/asking vs registered vs guidance/circle value vs index vs tenant-reported.

Licence tiers: `gov_public`, `crowd_unverified`, `own` go in the committed `master_prices.csv`. `copyright_research` (broker reports, "private research use") and `unlicensed_scraped` (listing dumps of unknown origin) go only in `master_prices_full.csv`. Owner decision 2026-12-20: that file is now committed too (private repo planned); re-ignore it before going public.

Gap filling, in this order, always adding new rows flagged `imputed=1` with the method named, never overwriting:
1. **Chain-link a city index** (RBI HPI / NHB RESIDEX) to give each city a dense quarterly series; rebase all to one base period.
2. **Project each locality anchor** along its city index: `value_t = anchor x I_city(t) / I_city(t_anchor)`. Use the index of the matching class (buy index for buy prices, CPI-housing or rent index for rent).
3. **Shrink toward neighbours** when a locality has few points: partial pooling (empirical Bayes) of the locality's log-ratio to its city index toward the mean of its corridor or nearest neighbours; weight by number of observations.
4. **Temporal disaggregation** (Chow-Lin or Denton) only when an annual series must be split into quarters using a related quarterly indicator.
5. **Rent from price or price from rent** only through an observed yield for the same micro-market and period; flag as derived.
6. Quality grades: A official index/registered; B research report or guidance value; C crowd-reported; D listings or any imputed value. Report ranges, not points, in the viewer for D.
Validate by hold-out: hide one observed locality-year at a time, fill it, and report median absolute percentage error per class. Do not publish an imputed class whose hold-out error is above ~25%.

## 4. Already sourced (do not research again)

Registered in `data/master/sources.csv` (R1-R15): Anarock quarterly micro-markets via `rajgpawar21/india-realestate-signals` (Bengaluru 2024-Q1..2026-Q3 rent and price; Pune and Hyderabad one quarter); Karnataka IGR 2023-24 guidance values; bengaluru.rent (21 area and 102 society medians, public pages only; per-flat pins deliberately not collected); NHB RESIDEX Dec 2025 city YoY; RBI HPI 2012 bulletin (9 cities, base 2008-09, no Pune or Hyderabad); CBRE Q2 2026 (rent-movement ranges only); Knight Frank H1 2026 PDF (found, not extracted); `Prashanttiwari0412/House-Rent-Prices-prediction-of-Metropolitan-Cities-in-India` (about 90k listings, ~2021, no licence, no coordinates); `Abhimanyu-arya/Price-Predictor` (Delhi, Mumbai, Pune with lat/lon, no data licence). Raj's repo also holds `data/sources/SOURCES.csv` (S1-S17) with licence notes. The listing dumps are about 45% below 2026 levels (Bengaluru 2 BHK median ₹18,000 vs ₹32,000 now): use them for relative locality patterns only.
Not found as open data: Maharashtra/Telangana/Delhi/UP ready-reckoner tables, land-lease schedules, commercial INR/sqft series, any city index before 2022 for Pune and Hyderabad.

## 5. Rules that must hold

- Listing portals are read only through the polite scraper (scripts/scrape_rent.py: Wayback or live, robots.txt respected, delay with jitter, no login, no captcha or block bypass; a 403/429/block page stops that host). Never bypass blocks or logins. `bengaluru.rent` map pins are protected "against scraping": ask hi@bengaluru.rent for an export instead.
- The sandbox shell can reach only the package registries and GitHub; use `WebFetch`/`WebSearch` for everything else. Housing.com pages are refused.
- Commits end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and the `Claude-Session:` line from the session reminder. `data/` and `outputs/` are git-ignored, so use `git add -f`.
- After any pipeline or viewer change: `python -m pytest -q`, `python3 -I scripts/make_manifest.py`, then the viewer sweep on the changed city.
- Findings that disappoint get reported plainly (e.g. score vs rent R² 0.09); do not tune the model until it flatters the idea.

## Open items (2026-12-21)
- Rent history run (workflow "Scrape rent listings", wayback 2016-2026, limit 1000) in progress: when done, read the job logs, ingest the zips with `master_add_scraped.py`, rebuild the rent exports and models, check year counts per city. Then test `live` mode with limit 40.
- Pixel-level night-lights layer (colour composite of 2013, 2018, 2023 as in rajgpawar21/night-time-lights) waits for a raw VIIRS export from Earth Engine.
- Lights score is not part of the rent model: tested, no gain at constituency resolution (`config/nightlights_model_test.json`).
- Prayagraj and Jhansi: no rent or model data (no source).
- Before the repo or site goes public: set `allow_restricted_layers_in_site` and `allow_restricted_rent_in_site` to false in `config/release_policy.json` and re-add `web/data/*/restricted/` and `data/master/master_prices_full.csv` to `.gitignore`.

- Rent model now trains on 1, 2 and 3 BHK together; missing sizes are estimated from the area's other sizes (docs/PRICE_MODEL.md). All scraped batches, including Pune NoBroker (903 listings, 1 BHK), are in use. Refresh order is in `scripts/rent_refresh.py`: export, models (`price_model.py`, `_final`, `_checks`, `_sizes`), export again.
- Weak spots of the all-size model: Delhi NCR 1 BHK (R² 0.10), years with fewer than 12 observations get no estimate (2019, 2022, 2023 mostly), societies are not in training. Ideas: size-specific location weights, a smoothed year effect for sparse years.
- Further Pune breadth must come from live mode (never run) or 2 BHK-rich sources.

## Open items (2026-12-22)
- Re-run the scrape for 2016-2020 (parser fixed, see docs/RENT_SCRAPING.md), then intake and refresh. Check areas per year and that the missing-year note in the Rents tab disappears for years that now have data.
- News: `web/data/news_archive/<city>.json` is the append-only archive (seeded 2026-12-21 with 344 items); the News panel has Latest and Archive views. Digest e-mail runs every 14 days from 2026-12-21 (next: 2027-01-04).
- Societies are out of the map and export (docs/RENT_LAYER.md).


## Rule: one place, one name (added 2026-12-25)
Listing sites spell places differently (Hinjawadi / Hinjewadi / Hinjawadi Village). After ANY export of rent or buy data run `python scripts/dedupe_localities.py` (rent_refresh.py does) and `python scripts/build_compare.py`. `tests/test_locality_names.py` fails if two spellings of one place remain. Rules: `traveltime/localities.py`; preferred spellings: `config/locality_aliases.json`; what was merged: `docs/LOCALITY_MERGES.md`. If a merge is wrong, tighten the rule in `traveltime/localities.py` and add a case to `tests/test_locality_names.py`.


## Open items (2026-12-28)
- Done: lifestyle and jobs pillars read the merged Overture places in every year (docs/PLACES.md); OSM completeness (docs/OSM_COMPLETENESS.md); growth signals audit (docs/GROWTH_SIGNALS.md); urban fabric shares per cell and locality (`scripts/build_fabric.py`, `web/data/<city>/fabric.json`, `outputs/<city>_fabric_localities.csv`).
- Next: (1) Fabric tab (map of buildings/streets/other built/water/green/farmland per cell, locality bars) and Studio family; (2) add fabric shares and Open Buildings per-cell growth (`data/open-buildings` branch, relative to city) as price-model features and test; (3) export night lights for Prayagraj and Jhansi; (4) CI browser tests fail on GitHub (Buildings tab and Studio in pune/bengaluru/delhi_ncr...) though they pass locally: find out why; (5) data branches: data/overture-history, data/overture-buildings, data/open-buildings, data/urban-fabric (GitHub Actions workflows overture-history, overture-buildings, open-buildings-temporal, urban-fabric).


## Status 2026-12-28 (project wrap-up)
Done and on main: lifestyle/jobs pillars from merged Overture places (no history), Overture history study (no growth signal), OSM completeness maps, Open Buildings temporal (annual 2016-2023, validated against night lights), urban fabric data for six cities, Surface mix view in the Buildings tab and in the Studio, price-model feature test (fabric and building growth add little; kept as candidates only). Ongoing data rules: docs/GROWTH_SIGNALS.md.
Still open, none blocking: Surface mix is unreachable for Prayagraj and Jhansi (no satellite building grid, so the Buildings tab is off); night-light exports for Prayagraj and Jhansi; GitHub CI browser-test timeouts on the Buildings tab (pass locally); NDAP electricity lead; owner decision on today's places used in every year.

## 2026-12-28 later: phone layout, Tools tab, Explore weights
Done: phone layout (docs/MOBILE.md), Tools = Compare + Studio + Ask, Night lights shows pixels only (Seats view retired; Composite renamed Era colours), Explore has one viewpoint and an adaptive metro weight (docs/EXPLORE_SCORE.md).
Queued by the owner, not started: (1) commercial property scrapers, offices and shops, rent and sale, all four cities (Pune first, then Bengaluru), every locality, with history; (2) rebuild the price/score model with all features (fabric, height, night-light level and change, POIs, metro), per city or pooled, whichever validates better; (3) real-phone check by the owner.

## 2026-12-28 (later): price model and commercial scrapers
- Price model: blended estimator shipped (docs/PRICE_MODEL.md). Honest R2 Pune .366, Bengaluru .297, Hyderabad .577, Delhi NCR .327.
- Commercial (office/shop) scraping: NoBroker works (robots allow; each page embeds 25 listings in `listPageProperties`). `scripts/scrape_commercial.py live|wayback --city <c>`, workflow `scrape-commercial.yml`; output goes to branch `scraped-data` as `listings/nbcomm_<city>_<mode>_*.jsonl` when a run ends (no partial push; logs of a running job are not readable). Pune live run 52290206458 and Wayback run 52290578734 were started 2026-12-28.
- Next: read those files, build `scripts/commercial_intake.py` (locality assignment by coordinates, rent/sale per sq ft by locality and year, outlier trimming), then a Commercial layer in the UI (investor/commercial viewpoints return only then). Run Bengaluru, Hyderabad, Delhi NCR. Re-probe 99acres, Housing and MagicBricks with narrower CDX prefixes (first probe timed out for them).

## 2026-12-29: commercial data (Pune) is in
- Scraped: 21,011 live office/shop/warehouse listing rows (14,892 unique ids) plus archived pages. Raw files live on branch `scraped-data` (listings/nbcomm_*.jsonl, ~11 MB; not in main). `python3 scripts/commercial_intake.py --city pune [files]` -> `web/data/pune/commercial.json` (city and per-locality asking rent INR/sqft/month and sale INR/sqft for office, shop, warehouse; 131 localities).
- Pune medians now: office rent 67, shop rent 68, warehouse rent 20 (INR/sqft/month); office sale ~18,300, shop sale ~21,000 (INR/sqft). History by listing year is flat-ish and survivor-biased; Wayback gave few usable commercial captures (2022-2023 mostly residential-type rows), so a real time series needs another source or repeated live scrapes (run scrape-commercial monthly).
- Bengaluru live run started 2026-12-29 (run via scrape-commercial.yml). Next: UI (Commercial layer in Prices; investor/commercial viewpoints return), Hyderabad and Delhi NCR runs, retry 99acres/Housing/MagicBricks probe output (probes/commercial_probe_pune.json on scraped-data).
- Probe result (2026-12-29): 99acres and MagicBricks serve office/shop pages (robots allow the sampled paths; ~1 MB pages with JSON-LD and prices; e.g. `magicbricks.com/shops-for-rent-in-<locality>-pune-pppfr`, 99acres `shop-for-rent-lease-in-<locality>-pune-...`). Housing, CommonFloor, SquareYards, Makaan, RealEstateIndia, PropTiger, Anarock returned nothing in the archive index for these paths. Next scrapers: MagicBricks, then 99acres (one live page per locality first, parse JSON-LD, same output schema as scrape_commercial.py).
- 2026-12-29: MagicBricks scraper added (`scripts/scrape_magicbricks.py`, workflow input portal=magicbricks; parses `window.SERVER_PRELOADED_STATE_`, 30 listings per page, city-wide pages then per locality). Runs started: NoBroker live Bengaluru and Hyderabad, MagicBricks live Pune. Still to start: Delhi NCR (NoBroker + MagicBricks), MagicBricks for Bengaluru/Hyderabad, then rerun `commercial_intake.py --city <c>` for each (needs the raw files copied from branch scraped-data listings/ into data/raw/scraped/).

## 2026-12-29 housekeeping
- Docs refreshed: COMMERCIAL.md (new), MOBILE.md (current state), INDEX.md, MASTER_TODO.md, PRICE_MODEL.md (blend section).
- Reminder owed to Raj: Option B (Explore area names = Prices locality list). Memory file /areas/citylens-india-open-items.md holds the same note.
- Queue: collect finished scrape runs from branch scraped-data -> commercial_intake per city -> tests -> push; start Delhi NCR runs; write 99acres crawl.

## 2026-12-30 update
Done: Rent vs fundamentals (see COMMERCIAL.md), tablet/list fixes (MOBILE.md). Next: ingest NoBroker Delhi NCR run 52631714164 when finished (copy listings/nbcomm_delhi_ncr_live_* from origin/scraped-data, rerun commercial_intake, commercial_weights, commercial_expected for delhi_ncr, tests, push); 99acres crawler; momentum pillar.
