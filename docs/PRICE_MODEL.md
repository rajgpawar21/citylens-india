# Price model: fitting CityLens pillars to rents

`python scripts/price_model.py` fits one model per city (`config/price_model/<city>.json`); `scripts/export_rent.py --full` writes the expected rent of every area into `rent.full.json`; the Rents tab uses it under "Vs score → Expected rent from → Fitted price model".

## Theory being tested
1. Rent differences between places are driven by what a place offers today: jobs access (work), daily-life access, metro access, jobs reachable, density and built-up share.
2. Markets are forward-looking, so places expected to improve are already priced up. A fundamentals-only model should therefore **under-predict places that later grow fastest**: its residual (actual minus expected) is the market's growth premium. If that is right, (a) the residual at the base year predicts later growth and (b) a forward term (score change to the last known year, including the 2027 scenario year) gets a positive weight.

## Method
ln(2 BHK rent) is demeaned within rent-year (absorbs city-wide inflation and the level shift between sources), then regressed on z-scored pillars with ridge regression (signed weights; a negative weight is a penalty such as crowding or an old-core effect). Quality is measured by 5-fold cross-validation grouped by area, so it is out-of-sample. The growth test uses out-of-fold residuals on areas with two or more rent years.

## Results (full table, areas with at least 12 observations per year)
| City | Area-years | R² equal-weight score (in sample) | R² fitted (cross-validated) | Weights (z-scored pillars) | Residual vs later growth, Spearman |
|---|---|---|---|---|---|
| pune | 149 | 0.16 | 0.22 | work +0.04, life +0.12, metro -0.07, jobs +0.01, dens +0.03, built +0.06 | 0.164 (p=0.3172, n=39) |
| bengaluru | 354 | 0.05 | 0.25 | work +0.01, life +0.34, metro -0.02, jobs +0.01, dens -0.24, built -0.09 | -0.354 (p=0.0023, n=72) |
| hyderabad | 99 | 0.23 | 0.24 | work +0.12, life +0.28, metro -0.00, jobs -0.15, dens -0.08, built -0.11 | n/a (p=n/a, n=-) |
| delhi_ncr | 122 | 0.07 | 0.24 | work +0.18, life +0.06, metro +0.13, jobs +0.10, dens -0.07, built -0.30 | 0.154 (p=0.4616, n=25) |

## Reading the results
- The fitted per-city weights beat the equal-weight composite out of sample, but they still explain only about 20-25% of rent differences. Most of what drives rent here (building age, society quality, school catchments, builder brand, listing mix) is not in the pillars.
- The growth hypothesis is **not supported** by this data. Bengaluru's residual-vs-later-growth correlation is negative and significant (more expensive than expected in 2021 means slower growth to 2026), the opposite of the premium theory. Two caveats: a negative sign is partly mechanical when the base-year rent is measured with noise (the same noise sits in the residual and, inverted, in the growth), and the 2021 and 2026 rents come from different listing sources. The forward-term weight has inconsistent signs across cities. Treat the theory as untested, not refuted.
- To test it properly we need a same-source, same-method rent series over several years for the same places (an index, not scraped snapshots).

## Data caveats
Inputs are scraped listing medians (see `data/master/sources.csv`), unverified, with source changes between years. Years without at least 12 observed areas have no fitted expectation, and the map falls back to the single-score fit.
