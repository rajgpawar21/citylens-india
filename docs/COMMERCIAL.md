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
