# Future tab — plan (Pune first), 1 Jan 2027

Goal: a map tab showing what is coming to each part of Pune (bridges/flyovers, metro, roads, airport, IT parks, offices, housing, big tenders), with a status, a date, a source link, and a clear "how sure are we" label per item. No price forecasts are claimed; the tab shows evidence, and a score only after it is back-tested on our own price history.

## 1. What an item is (schema)
`web/data/pune/future.json`: one row per **project** (not per article).
id, name, aliases[], type (metro, flyover/grade separator, road/ring road, airport, rail, IT park/SEZ, office, residential, civic/water, tender-only), geometry (point or line; km coordinates like the rest of the app), localities[] (from our own locality list, with distance), stage, stage_history[] (date, stage, source), announced_date, target_date, target_slips (how many times the date moved), cost_cr, agency, contractor, source_tier, sources[] (url, title, date, outlet), confidence, last_seen.
Stages: proposed → approved/funded → tender floated → tender awarded → under construction → partly open → complete (plus stalled/cancelled, e.g. the Chandni Chowk–Bhugaon tender cancelled after bids exceeded the estimate).
Source tiers: A = official (agency site, tender portal, RERA, gazette, exchange filing); B = press with named officials and figures; C = single-outlet or rumour (shown greyed, never scored).

## 2. Sources (Pune)
| Need | Source | Access | Notes |
|---|---|---|---|
| Metro (Line 1/2 extensions, Line 3, Phase 2) | Maha Metro (punemetrorail.org tenders, corrigenda PDFs), PMRDA project pages (pmrda.gov.in), Pune IT City Metro | HTML/PDF | PMRDA page is prose only, with progress "as on Jan 2026" while the page itself was modified Dec 2026: status must carry its as-of date |
| Flyovers, grade separators, roads | PMC project department tenders and standing-committee/general-body resolutions; PCMC; PWD; MSIDC; NHAI | mahatenders.gov.in (may need captcha: never bypass), PMC/PCMC tender pages, committee agenda PDFs | tender notices carry location text, value, dates |
| Ring roads, HCMTR, Purandar airport, expressways, rail | MSRDC, PMRDA (inner ring road, development plan), NHAI, AAI/MADC, Railways (PIB press releases), Maharashtra budget speeches | HTML/PDF | big projects that move areas 10+ km away |
| Land-use and FSI changes (often the biggest driver) | PMRDA draft development plan (6-month deadline noted in the 2026-27 budget news), PMC DP/TOD zones along metro, UDCPR amendments, gazette notifications | PDF/maps | check the shapefile/KML availability in a probe |
| New residential and commercial supply | MahaRERA registered projects (location, type, units, possession date, promoter) | public search; check captcha in a probe | best source for "new residential/office development" with a locality and a possession date |
| IT parks / SEZ / industrial | MIDC notices (Hinjewadi phase 4, Chakan, Talegaon), Maharashtra IT/ITeS policy notices, Dept of Commerce SEZ notifications, company filings (BSE/NSE announcements for listed developers and IT firms), broker quarterly office-supply reports (press releases of Colliers, JLL, CBRE, Knight Frank, Anarock) | HTML/PDF | reports give micro-market pipelines, not exact sites |
| Ground truth for construction | OpenStreetMap tags (`construction`, `proposed`, `railway=construction`), via Overpass from Actions | API | independent check on whether a road/metro segment physically exists; also shows newly opened stations |
| News, English and Marathi | Free Press Journal, Punekar News, Hindustan Times Pune, TOI Pune, Indian Express, Pune Mirror, Sakal, Loksatta, Lokmat | RSS / sitemap, headline + link only | used as a lead generator and for slippage evidence, not as the fact base |
| Aggregators (tender mirrors like publicservicesmap.in) | only for leads | page states no reuse terms and names mahatenders.gov.in as source | go to the original; do not republish mirrors |

## 3. Pipeline
1. **Collectors** (GitHub Actions, daily, cron; robots.txt honoured, polite delay, no login, no captcha bypass, a 403/429 stops that host; same rules as the listing scrapers). Each writes raw rows to `data/raw/future/<source>_<date>.jsonl` on branch `scraped-data`.
2. **Candidate queue**: rule-based first pass (keywords: flyover, grade separator, metro, station, ring road, IT park, tower, RERA number, crore) plus a place gazetteer made from our ~500 Pune locality names and OSM names, so each row gets locality candidates.
3. **Classification and merge into projects** by a model in a working session (the Actions runners have no model access): I review new candidates when asked, merge them into `data/future/projects.yaml` (hand-curated registry with ids/aliases), and record why. Automation only fetches and queues; it never decides a stage.
4. **Export** `scripts/build_future.py` → `web/data/pune/future.json` + `future_by_locality.json`; PWA picks it up on the next update.
5. **Health page**: per source, last successful fetch, rows, refusals; a stale source turns its items grey.

## 4. The tab (phone first)
Filters row: All · Transport · Jobs (IT/office) · Homes · Civic/tenders, and a stage chip (Planned / Tendered / Building / Opening soon / Done).
Map: points and lines, colour by stage, ring = confidence. Tap → bottom sheet: one line of what, agency, cost, dates (announced vs now, with "date moved N times"), the localities affected, and source links.
Locality view (tap an area or use Find an area): "What's coming near Baner": list sorted by stage and distance. Later: a "Growth pipeline" score per locality once validated (section 6).
Compare/Ask integration: the Ask engine can answer "what is coming to Kharadi?" from the same file.

## 4b. Year slider and the Future Score (Raj's addition, 1 Jan 2027)
The tab uses the app's year bar. Years up to 2026 show realised data; 2027–2032 are marked "projected" (hatched bar, label "scenario, not a forecast"). Moving the slider shows which developments have opened by that year and how each locality's score changes.

**Score for a locality L in year Y** = the existing Explore score for L (work access, metro access, services/lights, price, etc.) recomputed for year Y with the projects that are open by Y, plus a pipeline term for projects still under way.
1. *Transport projects go through the existing model, not through invented weights.* Each metro station/line, ring-road link, flyover or airport has an opening year. For year Y the travel-time network includes everything open by Y, so the Explore "metro" and "work" ingredients recompute on their own (Line 3 in 2027 changes Baner/Balewadi/Hinjawadi; Purandar airport and ring road change the east and south).
2. *Jobs and housing supply change the other ingredients.* A new IT park or office campus adds to the jobs catchment from its delivery year (phased by RERA/possession dates); new housing adds supply, which can push rents down, so its effect is signed and small until back-tested.
3. *Pipeline term.* Projects not yet open add a discounted bonus: stage probability (proposed 0.15, approved/funded 0.35, tender 0.5, building 0.8, open 1.0; placeholders until calibrated) times distance decay, ramping in over the 2 years before opening (markets move on announcement and again on opening).
4. *Dates are uncertain, so there are two scenarios.* "Official dates" and "Slipped" (each project's date pushed by the average slip of similar past projects, e.g. Line 3 slipped about 3 years). The slider shows one at a time with a toggle; the difference between them is shown as the uncertainty.
5. *Growth colouring.* The growth map (blue falling, pale flat, orange to deep red rising, same ramp as Prices and Night lights) colours each locality by the annual change of the Future Score between the selected year and the previous one, plus a "vs 2026" view for the cumulative change. Only relative change between localities is meaningful.

Guard rails: prices already include some of what is announced (double counting), so the score is described as "connectivity and pipeline score", not a price prediction. It is back-tested first: the same method run on 2019–2026 using the real Line 1 and Line 2 opening years must rank localities' later rent/price growth better than the no-future baseline, otherwise the pipeline term is dropped and only the mechanical transport recompute (point 1) is shown. Weights and stage probabilities are tuned on the back-test, never by hand.

## 5. Tender relevance rule
A tender is "special" when value is at least ₹10 crore, or its type is transport/flyover/bridge/road-widening on an arterial, water/sewer trunk, metro/rail, IT/industrial estate, airport, or land acquisition for those; routine repairs and small works (for example a ₹9.99 lakh pothole job) are dropped. Each kept tender is tied to its parent project (for example a project-management-consultant tender for the Karvenagar flyover is stage "tender floated", and a later construction tender moves the same project forward).

## 6. Value model (after the data exists)
Not a prediction. Step 1: show stage-weighted proximity ("pipeline within 2 km") per locality. Step 2: back-test on our history: Pune Metro Line 1 and 2 openings (2022–24) against rent and buy growth near stations versus matched areas, using buy history (2013+) and rent (2021+). Publish the score only if it beats a location-only baseline on held-out areas; otherwise keep the tab descriptive. Slippage is a feature: projects that moved their date many times (Line 3 moved from Mar 2023 to Mar 2025 to Mar 2026 and was still reported as "likely" in late 2026) are discounted.

## 7. Gaps found in this plan (and what is done about each)
1. **Conflicting facts.** News on Line 3's opening ranged from April to June to 3 November 2026 to "opened" by year-end; PMRDA's page shows progress as of Jan 2026 on a page edited Dec 2026. → every fact stores as-of date and tier; the registry keeps stage_history; conflicts show the latest tier-A value.
2. **No model inside Actions.** Extraction cannot be fully automatic. → queue plus in-session curation; the tab works without it (tier-A structured sources such as RERA and tender lists are parsed by rules).
3. **Captchas / logins.** mahatenders.gov.in and MahaRERA may require a captcha; PMC documents are sign-in gated. → probe from Actions first (our standing rule); if captcha, do not automate that source and use agency pages, PDFs, committee agendas and RERA via whatever is open; tell Raj which sources stayed manual.
4. **Where is it?** Many items give a road or junction, not coordinates (Ambedkar Chowk Karvenagar, Paud Phata–Warje). → gazetteer + OSM junction names + manual pin for big items; lines for corridors; every pin flags "approximate".
5. **Same project, many names and agencies** (Hinjawadi–Shivajinagar = Line 3 = Maan–Hinjewadi metro; PMRDA, Tata-Siemens SPV and Maha Metro all speak about it). → registry with aliases; never one row per article.
6. **Copyright.** News text cannot be copied. → store headline, outlet, date, link and our own one-line fact; no article body.
7. **Mirrors of government tenders have no stated reuse terms.** → use originals; mirrors only for leads.
8. **Cancelled or stalled projects** (Chandni Chowk–Bhugaon tender cancelled) would look like progress. → explicit stalled/cancelled stages and a visible "last activity" date; items with no update in 12 months turn grey.
9. **Selection bias in the value story.** Announcements cluster in areas that are already expensive. → validate against baseline before scoring; show evidence only until then.
10. **Marathi sources.** Headlines need translation. → session-time translation of queued items; keep original link.
11. **Scope creep.** Bengaluru/Hyderabad/Delhi NCR reuse the same schema and collectors; only the source table changes (ADDING_A_CITY.md gets a section).
12. **Not testable from this sandbox:** MahaRERA, mahatenders, PMC and Maha Metro tender pages could not be opened here (session allowlist); their structure and captcha status must be probed from GitHub Actions in phase 0.

13. **Year slider needs a future transit graph.** The travel-time engine must accept a network per year (stations with opening dates). → phase 1b: add `opens` dates to the metro/road network files; recompute the Explore ingredients per year offline (`scripts/build_future_scores.py`) and ship per-year score files so the phone does no heavy work.
14. **Selection/double counting and hindsight.** The back-test can only use projects whose dates we can reconstruct (Line 1 and 2 openings are well documented; smaller projects are not). → back-test on metro first; everything else stays descriptive until there is evidence.
15. **Projected years could be mistaken for facts.** → hatched year bar, "scenario" label on the map, and the two-scenario toggle.

## 8. Phases
0. Probe run from Actions (read-only, robots honoured): for each source print status, content type, whether a captcha or login appears, and a sample of rows. Output decides which sources are automated.
1. Registry with the ~60 biggest Pune projects curated by hand from tier-A pages (metro lines and extensions, ring roads, HCMTR, Purandar airport, Pune–Bengaluru expressway, flyovers in tender, Hinjewadi phase 4, big IT/office parks) + the Future tab showing them.
2. Collectors for tender lists and RERA; candidate queue; weekly curation.
2b. Year slider: opening years on the transit network, per-year recomputed Explore scores, growth colouring, official/slipped toggle.
3. News leads feed; slippage tracking; locality "What's coming" view and Ask integration.
4. Back-test and, if it holds, the pipeline score; then repeat for the other cities.

## 9. Phase 0 probe result (1 Jan 2027, GitHub Actions, 47 sources, read only)
Method: `scripts/probe_sources.py` (robots.txt honoured, one page per source, markers for captcha/login/bot wall). Caveat: a "captcha" marker only means the word appears in the page (a form's reCAPTCHA script trips it), and "blocked by robots" can also be the transient robots.txt refusal seen on the listing scrapers; both need a second look before a source is written off.

| Class | Sources |
|---|---|
| **Open and readable (automate first)** | mahatenders latest-active-tenders page (HTTP 200; search on the portal is the captcha part), Pune Metro tenders, MIDC, NHAI, PMRDA pages (have RSS; "captcha" marker needs checking), MSRDC and DGIPR (marker needs checking), Lokmat Pune (Marathi 76%), TV9 Marathi (RSS), ABP Majha, Kesari, Loksatta e-paper page |
| **robots.txt disallows our bot (not fetched, not bypassed)** | MahaRERA home, data.gov.in, Google News RSS, Free Press Journal, Punekar News, Indian Express, Pune Mirror, Sakal, Loksatta site, Pudhari, Saam, Tarun Bharat, Navakal, Sakal/Lokmat/Pudhari e-papers |
| **Refused (HTTP 403/429)** | PIB, Times of India, Divya Marathi, GDELT (429: rate limit, retry later and slower) |
| **Unreachable from the US runner** | PCMC, MahaRERA search, IGR Maharashtra (timeouts, typical of India-only access), Overpass (network unreachable, retry), Punyanagari and Maharashtra Times e-paper (certificate errors), Prabhat (DNS) |
Manual vs automated, today: tender notices from mahatenders/Maha Metro/MIDC/NHAI and Lokmat/TV9/Loksatta-e-paper leads can be automated; PCMC, MahaRERA and IGR need an India-based runner before we know; a captcha is never solved by us, and a source that requires one stays manual or gets a different route (the same notice in a newspaper, an agency PDF, or a data request).
Next: (a) improve the probe to print the matching robots rule and re-test refusals once, (b) probe again from an India-based runner for the unreachable government sites, (c) first collectors for the open sources, (d) newspaper tender-notice route (Marathi e-paper PDFs/OCR where the paper permits it).


## 10. History of developments (past 5 to 10+ years) - sources tested 1 Jan 2027
Goal (Raj): the year slider also runs into the past, so every development on the map today (SEZ, IT park, office, mall, hospital, metro station, flyover, ...) gets a timeline: when it appeared and in which phases.
Probe of history sources from GitHub Actions (`config/future_sources.json`, kind `history`):
| Source | Result | Use |
|---|---|---|
| **OSM history via Overpass "attic" (`[date:"YYYY-01-01"]`)** | works (trial: Pune, 4 categories x 2 years = 648 rows) | first-seen year per object = the year it appears in the map; needs caveat: mapping lags building, early years are less complete, so read it as "by year X it existed" |
| Open Buildings 2.5D Temporal (Google, 2016-2023) | bucket readable (earlier probe) | building presence and height per year: independent of mapping lag, used as the cross-check |
| Internet Archive CDX | reachable but rate-limited | developer and park websites ("phase 2 launched"), price history |
| GHSL built-up epochs (JRC) | page reachable | coarse 5-year built-up layers as a third cross-check |
| Wikipedia / Wikidata APIs | refused by robots.txt for our bot | use the Wikipedia dumps or hand-curated lists instead (metro station opening dates are few) |
| SEZ India (notification dates), PCMC, IGR | unreachable from the US runner | need an India-based runner, or the official SEZ list PDF |
| STPI | 403 | not used |
| MahaRERA project registration dates (phases of residential projects) | search needs a captcha | manual route: you solve it, save the result; nothing automated |
Collector: `scripts/collect_osm_history.py` + `.github/workflows/collect-osm-history.yml` (categories: industrial/commercial/retail land, office and industrial buildings, IT-park-named places, malls, hospitals, universities, metro and rail stations, metro lines, flyovers, expressways, airport terminals, named apartments, construction and proposed tags). Full Pune run: yearly snapshots 2014-2026.
Next: turn first-seen years into a `web/data/<city>/future.json` timeline, cross-check with Open Buildings Temporal, then repeat for the other three cities.

## 11. First collector trial (1 Jan 2027): `scripts/collect_future_news.py`, workflow `collect-future-news.yml`
| Source | Trial result |
|---|---|
| **Pune Metro tenders page** | works: the table gives tender number, date, work name, submission and opening dates (e.g. Rajaram Pul to Khadakwasla elevated viaduct with 7 stations; Chandni Chowk / Katraj / Vitthalwadi extension OCS; 4,737 rows incl. old ones). Best single source for metro phases and dates |
| PMRDA RSS | works, English and Marathi notices (consultant appointments, e-tender cancellations) |
| TV9 Marathi Pune RSS | works, very noisy: only 1 of 60 items matched after tightening keywords |
| MSRDC RSS | it is a real-estate blog, not road notices: low value, 1 match |
| MIDC RSS | feed is not valid XML and the regex fallback found no items: needs its tender page instead |
Next: classify the metro tender rows into projects (corridor, stations, stage, dates), add the mahatenders latest-tenders page (structure still to inspect), Lokmat/ABP Pune pages, then the other cities' metro authorities.

## 12. Pune OSM history: full run result (1 Jan 2027)
Yearly snapshots 2014-2026, 18 categories: 6,172 objects in `web/data/pune/future_history.json` (built by `scripts/build_future_history.py`).
Reading it honestly: the curve is the **mapping** curve as much as the **building** curve. Visible bulk-mapping spikes: hospitals 2020-21 (about 420 added, a COVID-era mapping drive), apartments 2024 (417), industrial buildings 2022-25, flyovers and roads 2014/2019/2021. Metro lines and stations first appear 2023-25 although the construction began earlier. So before anything is shown as "built in year X":
1. use an object's own `start_date`/`opening_date` tag when it has one;
2. cross-check with Open Buildings Temporal (2016-2023 building presence and height) for buildings;
3. never show a year-to-year count chart of raw OSM appearances as if it were construction;
4. for transport, take dates from official sources (Maha Metro opening dates and tenders) instead of OSM.

**Required UI element (Raj, 1 Jan 2027):** the Future tab shows a disclaimer text block, visible whenever history years are shown (not hidden behind an info icon). Text is stored in the data as `disclaimer` in `web/data/<city>/future_history.json` (single source, set in `scripts/build_future_history.py`) and the tab renders that field verbatim.

**mahatenders (tried three ways, stopped):** direct URL returns "session expired"; with a cookie from the home page it still does; the home page has no link to the latest-tenders list we can follow. The public list sits behind the portal's interactive search (captcha). Verdict: manual/alternative route. Tender news comes instead from the departments' own pages (Pune Metro, PMRDA, MIDC) and the newspaper notices.

## 13. Pune Metro tenders as a phase timeline (2 Jan 2027)
`scripts/build_future_projects.py` turns the Maha-Metro tender rows into `web/data/pune/future_projects.json`: 158 tenders with number, year, work, class (construction, systems, consultancy, commercial, operations), stage (open / closed / result / archive), dates, km and from-to where the wording names them.
What it shows: tender years give the **phases**: 2017-2019 Phase 1 civil and underground packages, 2023-2025 Phase 1A extensions (Swargate-Katraj, PCMC side) and Phase 2 design consultancy, 2026 Phase 2 construction (Line 4A SNDT College to Manikbaug 6.465 km with 6 stations; Rajaram Pul to Khadakwasla 8.841 km with 7 stations; Vanaz-Chandni Chowk and Ramwadi-Wagholi/Vitthalwadi systems and stations; Swargate-Katraj traction). Open now (opening on or after 2 Jan 2027): 9 tenders, e.g. OCS for Chandni Chowk, Katraj and Vitthalwadi (opens 20 Jan 2027).
Limits: a tender is intent, not a finished line; station names are only present where the wording has them (manual mapping to map points still to do); archive rows carry no dates.

## 14. Future tab v0 built (2 Jan 2027)
A top-level **Future** tab (`web/future.js`, own map like the Studio). Year slider 2014 to 2032; layers: work and industry, living and services, transport, under construction or proposed; optional satellite built-up growth colour map (Open Buildings, to 2023); the disclaimer block is always visible; Pune also lists the official Maha-Metro tender pipeline. Pune and Bengaluru have data; other cities show a "not built yet" note.
Years after 2026 show only objects already mapped as under construction or proposed (white-ringed), which is a pipeline view, not a forecast. Not built yet: Future Score, colour map of score growth, geocoding of the metro tenders, Hyderabad and Delhi NCR history, MIDC tender page (the MIDC feed is broken and its home page only yields policy links), newspaper collectors (Lokmat and ABP index pages yield about one development link each; news sitemaps are being tried).
Open Buildings cross-check (`scripts/future_ob_crosscheck.py`): OSM appearances correlate with satellite growth per 1 km cell (Pune: hospitals 0.48, offices 0.26, apartments 0.25; Bengaluru: hospitals 0.54, universities 0.52, apartments 0.39, offices 0.36): a real but loose match, which is why the tab carries the disclaimer.

**Newspaper collectors, trial result (2 Jan 2027):** Lokmat and ABP index pages: 1 development link each. News sitemaps: Lokmat publishes none; ABP Majha has two (0 Pune development titles in the newest batch); Maharashtra Times 48-hour sitemap gave 1; Loksatta, Sakal and Pudhari refuse robots.txt for our bot, so they are skipped. Verdict: regional papers add little through automated index pages; their tender notices are in the print e-paper PDFs, which need OCR and a permission check, and remain the manual/next route.

## 15. Back-test of a pipeline term (2 Jan 2027, `scripts/future_backtest.py`)
Question: do localities that gained many new mapped developments (1.5 km, OSM history, growth-type categories) in a window see higher asking-price growth afterwards (to 2026)?
| City | Windows | Localities | Spearman |
|---|---|---|---|
| Pune | 2016-21, 2018-22, 2019-23 | 97-98 | +0.06, +0.05, +0.08 (p 0.46-0.65: no signal) |
| Bengaluru | same | 131-133 | -0.29, -0.30, -0.19 (p 0.001-0.03: **negative**) |
Reading: a raw count of new developments does not predict later price growth; in Bengaluru the already-developed, crowded localities grew less afterwards. So **no pipeline uplift is added to any score until a better-specified term passes this test** (for example stage-weighted transport access gains rather than counts, or only developments far from existing centres). Caveats: asking prices, ~100 to 130 localities with two usable years, mapping lag in the development counts. The Future Score stays unbuilt on purpose; the tab shows the timeline only.

**Second test, Raj's framing (developments now, growth *rate* rises later, with a lag):** `accel` = price growth per year after the window minus before it; developments counted inside the window; price level at start partialled out.
| City | Windows tried | Localities with 3 usable price points | Result |
|---|---|---|---|
| Pune | 4 | 24-36 | Spearman +0.04, +0.06, -0.17; partial (start price controlled) -0.17 to -0.23: no positive signal |
| Bengaluru | 4 | 24-65 | +0.15, +0.20, -0.18; partial -0.02 to -0.26: no reliable signal |
Verdict: **inconclusive, and underpowered**: only 24 to 65 localities have three price points far enough apart (the history before 2021 is thin everywhere). The idea is sound in principle (an infrastructure event should bend dp/dt after a lag), so the test should be re-run as soon as the Internet Archive price history and the rent history fill the 2016-2020 years. Re-run: `python3 scripts/future_backtest.py --city <c>`; results in `docs/future_backtest_<city>.json`.

## 16. Announced IT parks, SEZs and offices on the map (2 Jan 2027, Pune)
`web/data/pune/future_planned.json` (hand-collected from public news, the Gazette and developer listings, with source links; place-level locations, not plot boundaries): Purandar IT Park (MIDC, 309.56 ha across Chambli, Kodit Khurd and Kodit Budruk, land approved 20 Dec 2026, completion not announced), SEZ notifications (NDR Infrastructure Hinjewadi Phase II, Mar 2024; SEZ Bio-Tech Manjri additional area, Jul 2024; Serum Bio-Pharma Park Hadapsar additional area, Jun 2026; Qubix Hinjewadi Phase I part de-notified, Nov 2024), named office projects (Sanas 27 West Balewadi, possession Dec 2028 as advertised; Vascon Ascend Kharadi, Mar 2028; Omicron Business Landmarks Kharadi), and office-supply figures by micro-market. Shown as gold dots from the year they exist; the panel lists each with its sources.
Limits: news and developer pages, not verified on site; advertised possession dates are marketing; "notified SEZ" does not mean built; the list is a starting set, not a census. To extend: add entries to the JSON (same fields) and re-deploy. Not done for other cities yet.

## 17. Keeping it current (2 Jan 2027)
- **Automatic, weekly (Monday 07:15 IST):** `.github/workflows/future-refresh.yml` runs `collect_future_news.py`, then `future_refresh.py` (rebuilds `future_projects.json`, appends new notices to `future_feed.json`, append-only with `first_seen`), commits to main and republishes the site. Pune only: the other cities have no usable public tender feed yet.
- **Newsletter:** `news_digest.py` adds a Future section (see docs/NEWS.md) from `future_feed.json` and from `future_planned.json` items by `added` date, for all cities.
- **Curated, done in a session with a person checking sources:** `future_planned.json` per city (Pune, Bengaluru, Hyderabad, Delhi NCR). Add entries with an `added` date and they appear in the next digest.
- **Manual, yearly:** OSM history snapshots (`collect-osm-history.yml`, then `build_future_history.py`), after each year end.

## 18. Delhi NCR history added (2 Jan 2027)
OSM attic snapshots 2014-2026: 18,677 objects (2.8 MB). Open Buildings cross-check agrees weakly for most categories (Spearman near 0 to 0.1), so read Delhi NCR years as "on the map by then" even more cautiously than Pune or Bengaluru. Back-test of raw new-development counts vs later price growth: -0.25 (no support for a positive link). No Future Score added.
Known CI issue: the browser smoke tests that need WebGL (buildings, studio, surface mix) and the Explore insights test fail on shared GitHub runners; they pass locally. CI has had no green run recently, so rely on the local run until that is fixed.

## 19. Internet Archive price history: what exists (2 Jan 2027)
Housing.com price-trend captures in the Internet Archive, all runs so far, rows by capture year: nothing before 2019; 2019 to 2021 thin (Hyderabad 24, 33, 249); 2023 almost empty (Bengaluru 8, others 0); 2024 to 2026 fuller. So this source cannot fill 2016 to 2018, and the acceleration back-test stays underpowered until another source for those years is found. A new trial of the Bengaluru source on 1 Jan added only 13 rows. No more runs of this source are planned.

## 20. Pune Metro tenders on the map, and tender sources outside Pune (2 Jan 2027)
**Map:** `scripts/geocode_future_tenders.py` finds place names in each growth-relevant Pune Metro tender and places them at place level (OSM stations plus a hand list of Phase-2 corridor places; approximate). 48 of 71 construction, systems and consultancy tenders are placed; 14 construction tenders also get a red dashed line joining named places that are within 6 km of each other (a line is not an alignment). Output `web/data/pune/future_tenders_geo.json`; toggle "Pune Metro tenders" in the Future tab; dots appear from the tender's year, white-filled when the tender is still open. Re-run the script after each weekly refresh (not automatic yet).
**Other cities, probe of 18 agency sites from the Actions runner (robots honoured):** readable: BMRCL home (tenders path 404), NCRTC tenders page (with 2 RSS items), YEIDA home, UP e-tender (portal, 4 KB). Captcha wall: HMDA. Refused by robots.txt: Telangana tenders, DMRC tenders. Unreachable from the US runner (time out): Karnataka KPPP, KIADB, BDA, Hyderabad Metro, TSIIC, Noida, GNIDA, HSIIDC; DDA certificate error. Weekly refresh now reads BMRCL, NCRTC and YEIDA page links that match the tender or development keywords into `web/data/<city>/future_feed.json` (Bengaluru, Delhi NCR); this is a feed of notices, not geocoded tenders. Hyderabad has no reachable agency source; the route there is an India-based runner (needs Raj's OK) or news.

## 21. Future tab made readable (2 Jan 2027, from Raj's answers)
Asked via multiple choice: lead with "where is growth happening?"; keep dots but show few; extras wanted: play button, top-10 lists, confidence labels. Built: (1) **Top 10 areas** by new major developments (offices, IT parks, hospitals, universities, malls, stations, flyovers) in the chosen year and the one before, each item assigned to the nearest Prices-list locality within 3 km; after 2026 it ranks the pipeline (OSM under construction or proposed, plus announced projects); tap a name to fly there. It inherits the OSM caveat (bulk mapping inflates some areas, e.g. office-building drives), printed under the list. (2) **Major items only** by default; an untick shows every mapped building. (3) **Play** button steps the year by 1.1 s. (4) **Confidence label** on every pin and list item: Official (tender or Gazette), News or developer page, Map only (OpenStreetMap). (5) "today 2026" label replaced by "map data to 2026". Not answered: what the area card shows (question skipped), so no area card yet.
