# Buy data and the Buy tab

**Source (R34):** Housing.com price-trend pages (`housing.com/price-trends/<place>_<city>-P<id>`), read from Internet Archive captures by `scripts/scrape_rent.py wayback --site housing_trends` (robots.txt respected, polite delay, no logins, no block bypass). Each page gives the average listing price per sq ft for a locality, the price range, the number of properties and the year-on-year change. Pages from 2018-19 also embed a quarterly price history back to 2013.
**Not available:** a split by 1, 2 or 3 BHK (the pages give one figure for all sizes); registered sale prices. 99acres archived sale pages are empty script shells and Housing project pages carry no usable per-BHK figure, so neither is used.

**Pipeline**
1. Scrape per city (workflow "Scrape rent listings (one site and city)", `site=housing_trends`; one job per city, 6 hour GitHub limit: use `years_from/years_to` to split a city). Output goes to branch `scraped-data`.
2. `python scripts/rent_intake.py --branch` copies the files to `data/raw/scraped/`.
3. `python scripts/buy_intake.py` writes R34 rows to the master table. A year's value is the mean of that year's quarters (older layout) or the median of the captures. Places are placed by: same-named rent area, OpenStreetMap place name (cached in `data/external_cache/osm_places_<city>.json`), or the known locality named inside the place name (e.g. "3rd Phase JP Nagar" becomes JP Nagar; several sub-areas are merged by median). Ambiguous names (Sector 45) are resolved with the sub-city in the page URL (Delhi NCR) or refused when candidates are over about 4 km apart. Unplaced names are listed in `data/raw/scraped/unplaced_buy.csv`.
4. `python scripts/export_buy.py` writes `web/data/<city>/buy.json` (one source per area-year: KONU Hyderabad 2025-26, then Housing.com, then Anarock). Yields outside 0.3-15% are dropped as not credible.
5. The tab (`web/buy.js`) reads that file; nothing is hard-coded per city.

**Coverage (2026-12-24 run):** Pune 143 areas, Bengaluru 309, Hyderabad 426, Delhi NCR 308. Dense years are 2020-21 and 2025; 2013-2019 is thin (6-40 areas per year) because only some pages were captured in the older layout, and the Archive has few 2023 captures. The year selector shows the number of areas per year, the default is the latest reasonably full year, and growth uses each area's own first and last priced year.
**Cautions:** asking prices from listings, not sale prices; a price of an area is the average of whatever the page listed, so mixes of flat sizes and project types differ between areas; Delhi NCR 2013-16 rests on 5-11 localities and should not be read as the city.

## Map style (Dec 2026)
Purchase areas are no longer drawn as bubbles. Each ~1 km cell takes the colour of its nearest locality (web/areas.js), fading out beyond about 2.8 km where no locality is near. An *Area style* switch toggles **Colour fill** and **Locality cut-outs** (crisp regions, outlines where localities meet, names inside). Rents use the same painter. Display only; the values are unchanged.
