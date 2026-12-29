# Commercial property (offices and shops): scraping and data

Status 2026-12-29: Pune (NoBroker + MagicBricks, 18,386 listings kept, 133 localities) and Hyderabad (NoBroker) built into commercial.json. The NoBroker Bengaluru run ran 3.6 h and saved nothing (cause not yet found; the script printed nothing to the log). Delhi NCR not started. No UI yet. Residential stays the only thing in the Explore score.

## Sources
| Portal | State | How |
|---|---|---|
| NoBroker | works | `scripts/scrape_commercial.py live` : `commercial-properties-for-rent-in-<locality>_<city>`, `...for-sale-in...`, `commercial-shops-for-sale-in...`; each page embeds `listPageProperties` JSON (25 listings: price/rent, size, floor, furnishing, coordinates, created date). Wayback mode exists but archived commercial pages are mostly residential-type rows (low yield). |
| MagicBricks | works | `scripts/scrape_magicbricks.py`: `shops-for-rent-in-<city>-pppfr`, `office-space-for-sale-in-<locality>-<city>-pppfs`, `/page-N`; `window.SERVER_PRELOADED_STATE_.searchResult` (30 per page: price, area, price per sq ft, posted date, coordinates). |
| 99acres | probe ok, scraper not written | single-listing pages only; needs a different crawl (index pages or sitemap). |
| Housing, CommonFloor, SquareYards, Makaan, RealEstateIndia, PropTiger, Anarock | nothing usable | no archived commercial pages for these paths in the Wayback index (probe 2026-12-28). |

All collectors respect robots.txt (`scrape_rent.get`), wait 4-5 s between requests, never log in, and stop on 403/429/block pages. Probes: `scripts/commercial_probe.py`, `commercial_sample.py`, `portal_sample.py`.

## Running
`scrape-commercial.yml` (inputs: city, portal nobroker|magicbricks, mode live|wayback). Results appear only when a run ends, on branch `scraped-data`, `listings/<site>_<city>_<mode>_<stamp>.jsonl` (nbcomm = NoBroker, mbcomm = MagicBricks). Copy them to `data/raw/scraped/` (gitignored), then `python3 scripts/commercial_intake.py --city <c>` writes `web/data/<c>/commercial.json`.

## Output (`web/data/<city>/commercial.json`)
City and per-locality statistics for `office|shop|warehouse` x `rent|sale`: n, median, p25, p75 in INR per sq ft per month (rent) or INR per sq ft (sale). Series: `now` (live listings), `vint` (by year first posted) and `arch` (archive captures). Listings go to the nearest residential locality within 2.5 km; fewer than 3 listings means no figure. Filters: 60 to 20,000 sq ft and plausible per-type price ranges (`LIM` in `commercial_intake.py`).

## Pune numbers (NoBroker + MagicBricks, 2026-12-29)
Office rent median 73 INR/sq ft/month, shop 71, warehouse 20; office sale about 15,800 INR/sq ft, shop about 21,500. Hyderabad (NoBroker): shop rent 57, warehouse rent 23, office sale about 10,000, shop sale about 14,600.

## Earlier Pune numbers (NoBroker live only, 2026-12-28)
Office rent median 67 INR/sq ft/month (25th to 75th: 50 to 88); shop rent 68 (45 to 100); warehouse rent 20; office sale about 18,300 INR/sq ft; shop sale about 21,000. 11,615 listings kept, 10,679 assigned to 131 localities.

## Caveats
- Asking prices, not registered deals.
- `vint` for older years only contains listings that stayed live: a weak, survivor-biased trend. A real time series needs repeated scrapes (run monthly) or another source.
- Cross-portal duplicates are not merged yet (same unit on two portals counts twice).
- No UI yet; when a Commercial layer exists, the investor/commercial viewpoints can return to Explore.

## UI plan (agreed with Raj, 2026-12-29)
- **Prices tab filter, two rows.** Row 1: Rent | Buy. Row 2 (property type): Residential | Commercial (offices) | Shop | Warehouse. The map, list, click card and Find an area follow the pair (e.g. Rent + Shop = shop rent per sq ft per month; Buy + Warehouse = warehouse sale per sq ft). Types with no data for the city (or no sale data) are greyed out. On the phone both rows are scrolling chip rows.
- **Metrics and ratio insights** (commercial rent to residential rent, rent-to-sale yield, shop vs residential premium, warehouse belt) live in their own tab(s) under Explore, not in Prices.
- **Explore gets two sub-tabs: Residential POV and Commercial POV.** Residential POV is today's Overall score. Commercial POV scores offices (jobs/SEZ proximity, transit, commercial rent). Shop and warehouse POVs are optional: fold into Commercial POV or skip.
- The residential-only score applies to the Residential POV only. The Commercial POV has its own score built from commercial inputs (commercial rent/yield, jobs and SEZ proximity, transit, footfall).
- Labels: asking prices, not deals; trend lines faint/dotted (survivor-biased).
- Order of work: Option B (unify Explore area names with the Prices locality list), then Prices two-row filter, then the Explore Residential/Commercial POV tabs, then the metrics tab.

## Placement and commercial score (agreed 2026-12-29)
- Explore: top switch Residential POV | Commercial POV; sub-tabs under each: Overall, the pillar tabs, and **Insights** (own sub-tab, last; diagnostic, no score). Residential Insights: yield, under/over-priced. Commercial Insights: commercial premium, commercial yield, shop/office spread, gap to expected rent.
- Commercial score = pillars from fundamentals only (rent is NOT an input, to avoid circularity). Office: demand (jobs/SEZ/IT proximity, office density), talent catchment (population within 30/45 min by travel time), access (metro, centre), amenities, momentum (lights/built-up growth). Shop: 10-min catchment, footfall proxies (malls, metro), competition penalty, momentum. Warehouse: highway/ring-road access, airport/port time, low density, cheap land. Weights adapt like the residential metro weight.
- Rent comes in afterwards: occupier lens = potential vs rent; investor lens = yield + growth.
- Data-driven part: reuse scripts/price_model_blend.py per city and type on commercial rent psf (grouped CV by locality); use learned weights only if honest R2 is good, else keep hand-set weights; expected rent feeds Insights. Warehouse sale (n=74 in Pune) stays hand-weighted.
- Build order: Pune Office first, then Shop, Warehouse, other cities.

## Built so far (2026-12-29)
- Prices > Rents / Buy now have a Property row (Residential | Office | Shop | Warehouse) in `web/commercial_ui.js`. Residential is unchanged; other types replace the panel and map dots with `data/<city>/commercial.json` (rent per sq ft per month on the Rents tab, sale per sq ft on Buy). Now plus listing-year chips (survivor-biased, flagged), ranked list with expand and Find an area, thin areas (under 10 listings) ranked last with a dashed ring. Types without enough listings are greyed; cities without commercial.json (all but Pune and Hyderabad today) show no row.
- Still to do: Explore Residential/Commercial POV tabs, Insights tab, commercial score, Option B names.
- Explore: Residential POV | Commercial POV switch (`web/commercial_pov.js`). Commercial POV swaps `compositeAt` for a commercial score (Office: jobs 35, people nearby 30, metro 20, amenities 15; Shop: people nearby 35, amenities 30, metro 20, jobs 15; sliders adjustable; adaptive metro weight as in residential). Rent is not an input. Everything reading `P.comp` (map, clusters, Top areas, change over years, Find an area) follows. Not yet: warehouse, momentum pillar (lights/built-up growth), learned weights from the price model, Insights sub-tab.
- Explore > Insights sub-tab (`web/commercial_insights.js`, tab id `insights`, wired in ui.js/tabgroups.js): measures Commercial yield (rent x 12 / sale), Commercial vs homes (sale psf / home buy psf), Home yield (Buy data), Yield spread, Shop vs office rent; Office/Shop/Warehouse switch; map dots, ranked list with expand and Find an area, detail card. Home figures matched to the nearest Buy area within 1.5 km. Thin data (<10 listings, <5 home reports) flagged and ranked last. Disabled for cities without both datasets. No score of its own. Not yet: gap to expected rent (needs the commercial model), growth gap.

- 2026-12-29: MagicBricks Hyderabad run ended in 40 s with 0 listings (800 requests refused instantly, likely a temporary block when three MagicBricks runs started together; a sample fetch of the same URLs then worked). Rerun one MagicBricks city at a time. NoBroker Bengaluru/Delhi NCR and MagicBricks Bengaluru/Delhi NCR still running.

## Pune model scores (2026-12-29, `scripts/commercial_model.py`, config/commercial_model/pune.json)
Honest score = nested, grouped cross-validation R2 (whole localities held out; the model choice is re-made inside every training fold), same features and estimators as the residential model. Target = log asking price per sq ft, weighted by listing count.
| Target (Pune) | Areas | R2, fundamentals model | R2, hand-weighted Commercial POV score alone |
|---|---|---|---|
| Office rent | 123 | 0.37 | 0.11 |
| Shop rent | 130 | 0.48 | 0.26 |
| Warehouse rent | 95 | 0.38 | n/a (no POV score) |
| Office sale | 105 | 0.32 | 0.04 |
| Shop sale | 117 | 0.32 | 0.07 |
Residential (Pune rent, blend:all): 0.37 on the same honest basis (docs/PRICE_MODEL.md). Not strictly comparable: residential is year-demeaned across 2019 to 2026 rows, commercial is one cross-section of current asking prices.
Reading: the learned model explains roughly a third to a half of price differences between localities, in line with residential; the hand-weighted POV score on its own is a weak price predictor (it is not meant to predict rent, but the gap says its weights can be improved from the model). Next: use the model's learned weights (or a score from them) for the Commercial POV where the honest R2 beats the hand-weighted one, and feed the model's expected rent into Insights as "above or below what fundamentals imply".

## Revision 2026-12-29 evening (owner feedback)
- **Warehouse removed from every view** (Prices property row, Insights, Explore). The scraped warehouse rows stay in `commercial.json` and the model file but nothing shows them. Commercial = office + shop only.
- **Commercial POV is one score mixing two categories**, office and shop (`web/commercial_pov.js`). Each has its own pillar weights (office: jobs 35, people nearby 30, metro 20, amenities 15; shop: people nearby 35, amenities 30, metro 20, jobs 15). An "Office share" slider (default 50) blends them; the four pillar sliders then show the blended weights and can be fine-tuned. No office/shop toggle any more. Rent is not an input.
- **Overall in Commercial POV** colours the 1 km cells by that score with the same dark-navy to purple to pink to yellow scale as the residential Overall (cells under 0.3 are left clear; brighter = stronger).
- **Explore order:** Overall, Corridors, Insights, Jobs, Metro, Living standard, People nearby, Business hubs. The Residential/Commercial POV row shows only on Overall, Corridors and Insights; Jobs, Metro, Living standard and the two new tabs are stand-alone metrics.
- **"Where to live" chip row removed** (a single chip under both POVs). The "What matters to you?" block is just the weights; in Commercial POV it reads "What matters for a business?" with the office-share and pillar sliders.
- **Corridors** are named belts (metro lines, work clusters, places), not a re-cut of Overall: each is ranked on its own factor weights; "Overall score inside" and "Strength of surroundings" use whichever POV is active. Commercial POV swaps the factor set: Standard of living is hidden, People nearby is added, and the presets become Balanced, Office belts, Retail catchments, Momentum. A one-line note on the map says this.
- **Insights** reduced to a few measures that follow the POV. Residential: Home yield, Home price. Commercial: Commercial yield, Commercial vs homes, Shop vs office rent (office + shop together by default, or either alone). Dropped: yield spread and the warehouse variants.
- **Appendix tabs for Commercial POV** (stand-alone, like Jobs/Metro): People nearby (population density within each 1 km cell, square-root scaled) and Business hubs (work mass: offices, work land use, SEZ, curated hubs). Jobs and Metro already serve both POVs.
- **No dots** on commercial views: Prices (Office/Shop) and Insights colour the 1 km cells by the nearest area's value (within 2.5 km), `web/cellpaint.js`; hover and click still work. One-line explanatory notes appear on the map (`cpNote`).

## Ingest status 2026-12-29 18:35
Built into `web/data/<city>/commercial.json`: Pune (NoBroker + MagicBricks), Hyderabad (NoBroker + MagicBricks), Bengaluru (NoBroker + MagicBricks), Delhi NCR (MagicBricks only: 14,428 listings; NoBroker Delhi NCR run still going, re-run intake when it lands). Prices > Office/Shop and Explore > Insights/Commercial POV light up for each city that has the file (Insights home measures need Buy data, so Delhi NCR shows only commercial measures).

## Status 2026-12-30
NoBroker Delhi NCR live run of 2026-12-29 hit the job timeout (5 h 40 m) and saved nothing; the workflow now has `max_minutes` (default 240) so a long crawl still saves, and the run was relaunched. Wayback (archive) NoBroker runs finished for Hyderabad (485 rows) and Delhi NCR (4,487 rows) and are ingested; Bengaluru wayback saved nothing. Still pending: NoBroker Delhi NCR live (running), 99acres crawl (not written), monthly re-runs for history.

- 2026-12-30: the timed-out NoBroker Delhi NCR run did save a partial file (listings/nbcomm_delhi_ncr_live_20261229T1311_...); ingested. The relaunched run (max_minutes 240) is still going and will add more.

## Learned weights (2026-12-30, `scripts/commercial_weights.py`, `web/data/<city>/commercial_weights.json`)
Commercial POV has a "Hand-set weights | Learned from rents" switch. Learned = non-negative regression of ln asking rent per sq ft on the log of the four pillars (jobs access, amenities, metro, people nearby), whole-locality cross-validation, coefficients normalised to 100, per category (office, shop); the office-share slider blends them as before. Rent only informs the weights, it is not in the score.
| City | Office CV R2 (learned / equal weights) | Shop CV R2 (learned / equal weights) | Learned weights (office; shop) |
|---|---|---|---|
| Pune | 0.30 / 0.26 | 0.52 / 0.38 | jobs 63, metro 28, amenities 9; metro 70, jobs 30 |
| Hyderabad | 0.09 / 0.02 | 0.37 / 0.28 | jobs 79, amenities 21; amenities 100 |
| Bengaluru | 0.13 / 0.07 | 0.13 / 0.15 | jobs 92, metro 8; amenities 75, jobs 20, metro 6 |
| Delhi NCR | 0.04 / 0.01 | 0.08 / 0.06 | amenities 98; amenities 90 |
Reading: Pune's learned weights explain rents clearly better than the hand-set score (office 0.30 vs 0.11, shop 0.52 vs 0.26 for the hand-set score on the one-variable test). In the other three cities the pillars explain little of rent (Delhi NCR almost nothing), so the switch is offered but the hand-set weights stay the default. People nearby gets weight 0 everywhere: population density does not explain asking rent once jobs, metro and amenities are in. Rents reflect established hubs, so learned weights lean towards them.

## Rent vs fundamentals (2026-12-30, `scripts/commercial_expected.py`, `web/data/<city>/commercial_expected.json`)
Insights (Commercial POV) has a fourth measure: asking rent divided by the rent a model expects from the area's fundamentals, each area predicted out-of-fold (a model that never saw it). Above 1 = pricier than fundamentals imply (the list's "Highest" end), below 1 = cheaper ("Lowest", the places to look for value). Office + shop averaged by default.
Fit (grouped CV R2; model chosen on the same data, so slightly flattering vs the nested figures in the Pune table above): Pune office 0.48, shop 0.51; Hyderabad 0.58 / 0.60; Bengaluru 0.53 / 0.59; Delhi NCR 0.27 / 0.59. Examples: Pune Koregaon Park 1.74x, Model Colony 1.60x, Deccan 1.46x; Delhi NCR Greater Kailash II 1.79x.
