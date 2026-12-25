# Compare tab

Two localities, in any cities, on one absolute 0-100 ruler per measure. Data: `web/data/compare.json`, built by `python scripts/build_compare.py` (rerun after new rent/buy data).

- Each measure's position is where the value sits between the 5th and 95th percentile of every locality in every city (so the ruler is shared across cities). Higher means more of the thing, not better; metro uses minutes inverted.
- Measures: jobs within 30 min, metro closeness, population density, built-up share, building height, FSI, absolute standard of living, night lights, asking price, 2 BHK rent, gross yield.
- Access and density come from the nearest 1 km cell; buildings and lights are averaged within 1.5 km; price, rent and yield are the latest clean listing record. "no data" is shown, never zero.

## Headline score
A weighted mean of the bars, shown above the breakdown, with the weights editable in the tab. Defaults: jobs within 30 min 20, standard of living 20, affordability (100 minus price position) 25, metro closeness 15, gross yield 10, night lights 10. Density, height, FSI, built-up share and rent default to 0 because whether more of them is better depends on the buyer. The bars never change when weights change.
