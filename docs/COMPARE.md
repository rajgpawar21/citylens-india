# Compare tab

Two localities, in any cities, on one absolute 0-100 ruler per measure. Data: `web/data/compare.json`, built by `python scripts/build_compare.py` (rerun after new rent/buy data).

- Each measure's position is where the value sits between the 5th and 95th percentile of every locality in every city (so the ruler is shared across cities). Higher means more of the thing, not better; metro uses minutes inverted.
- Measures: jobs within 30 min, metro closeness, population density, built-up share, building height, FSI, absolute standard of living, night lights, asking price, 2 BHK rent, gross yield.
- Access and density come from the nearest 1 km cell; buildings and lights are averaged within 1.5 km; price, rent and yield are the latest clean listing record. "no data" is shown, never zero.

## Headline score
A weighted mean of the bars, shown above the breakdown, with the weights editable in the tab. Defaults: jobs within 30 min 20, standard of living 20, affordability (100 minus price position) 25, metro closeness 15, gross yield 10, night lights 10. Density, height, FSI, built-up share and rent default to 0 because whether more of them is better depends on the buyer. The bars never change when weights change.


## Data rules (2026-12-25)
- **Living standard** exists only for map squares with at least 1,000 people per km². A locality whose nearest square is below that (an IT park such as Hinjawadi) now uses the mean of the scored squares within 1.5 km. If none, the value is blank.
- **Stale price captures**: a price record that repeats the previous year's average and range exactly is dropped (a stale archived copy of the same page).
- **Names**: spelling variants are merged before this file is built (see `docs/LOCALITY_MERGES.md`).
- **Price sources**: one source per area-year, never averaged: KONU, then Housing.com price-trend pages (average listing price, archived by the Internet Archive on different dates), then Anarock quoted prices. A line that crosses from one source to another (Sarjapur Road, Thanisandra Main Road in Bengaluru, 2022 to 2024) can jump because the measures differ.
- **Self-contradicting prices**: an average price outside its own listing range (for example Whitefield 2026: average 19,938 but range 21,492 to 32,611) is dropped by `export_buy.py` and `dedupe_localities.py` (191 area-years across four cities). Colour scale on the price, yield and rent maps: dark navy and purple are low, bright yellow is high.
