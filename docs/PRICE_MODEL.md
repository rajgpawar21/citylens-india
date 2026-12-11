# Price model: fitting CityLens pillars to rents

`python scripts/price_model.py` fits one model per city (`config/price_model/<city>.json`); `scripts/export_rent.py --full` writes the expected rent of every area into `rent.full.json`; the Rents tab uses it under "Vs score → Expected rent from → Fitted price model".

## Theory being tested
1. Rent differences between places are driven by what a place offers today: jobs access (work), access to each of five daily-life categories (dining, nightlife, malls, cinemas, parks, each kept as its own feature), metro access, jobs reachable within 45 minutes, population density and built-up share: ten features.
2. Markets are forward-looking, so places expected to improve are already priced up. A fundamentals-only model should therefore **under-predict places that later grow fastest**: its residual (actual minus expected) is the market's growth premium. If that is right, (a) the residual at the base year predicts later growth and (b) a forward term (score change to the last known year, including the 2027 scenario year) gets a positive weight.

## Feature sets
`base` (10): work, five life categories, metro, jobs within 45 min, density, built-up share. `connectivity` (+10): time to nearest station, stations within 15 min, metro gain and relative gain, jobs reachable by road, connected-activity score, office mass, building height and floors, friction. `neighbours` (+9): the mean of work, life, metro, jobs and density over cells within 2 km and 5 km (neighbouring-locality scores). `poi` (+13): counts of SEZ, offices, work land, dining, nightlife, malls, cinemas, parks, hospitals and schools within 1.5 km, plus distance to the nearest airport, SEZ and hospital. Per city, the set with the best grouped cross-validated R² is used (extra features must beat the smaller set by 0.005), so some optimism is built into the reported R².

## Method
ln(2 BHK rent) is demeaned within rent-year (absorbs city-wide inflation and the level shift between sources), then regressed on z-scored pillars with ridge regression (signed weights; a negative weight is a penalty such as crowding or an old-core effect). Quality is measured by 5-fold cross-validation grouped by area, so it is out-of-sample. The growth test uses out-of-fold residuals on areas with two or more rent years.

## Results (full table, areas with at least 12 observations per year)
| City | Area-years | R² equal-weight score (in sample) | Chosen feature set (n) | R² chosen (CV) | R² base 10 (CV) | Six largest weights | Residual vs later growth, Spearman |
|---|---|---|---|---|---|---|---|
| pune | 149 | 0.16 | all (42) | 0.38 | 0.25 | d_airport -0.05, height +0.03, floors +0.03, metro -0.03, stn15 -0.03, poi_workland +0.03 | -0.071 (p=0.669) |
| bengaluru | 354 | 0.05 | all (42) | 0.31 | 0.25 | dens -0.07, built -0.07, poi_dining +0.06, n2_dens -0.05, poi_nightlife +0.05, d_sez -0.04 | -0.457 (p=0.0001) |
| hyderabad | 99 | 0.22 | base+connectivity (20) | 0.50 | 0.42 | dining +0.33, malls -0.26, metro +0.19, t_station +0.18, parks +0.16, classic -0.15 | n/a (p=n/a) |
| delhi_ncr | 122 | 0.07 | base+poi (23) | 0.38 | 0.21 | parks -0.26, d_airport -0.23, built -0.20, d_sez +0.16, work +0.15, jobs +0.15 | 0.186 (p=0.3739) |

## Reading the results
- The five life categories are correlated, so individual weights (and some signs) are unstable; ridge shrinks them, but read the group, not one category. Splitting them out raised cross-validated R² for Hyderabad (0.24 to 0.40) and Pune (0.22 to 0.24) and left Bengaluru and Delhi NCR unchanged.
- The fitted per-city weights beat the equal-weight composite out of sample (roughly 30-50% of rent differences, up from 20-25% with the ten base features). Neighbour scores alone add little; connectivity and point-of-interest features add the most. Most of what drives rent here (building age, society quality, school catchments, builder brand, listing mix) is not in the pillars.
- The growth hypothesis is **not supported** by this data. Bengaluru's residual-vs-later-growth correlation is negative and significant (more expensive than expected in 2021 means slower growth to 2026), the opposite of the premium theory. Two caveats: a negative sign is partly mechanical when the base-year rent is measured with noise (the same noise sits in the residual and, inverted, in the growth), and the 2021 and 2026 rents come from different listing sources. The forward-term weight has inconsistent signs across cities. Treat the theory as untested, not refuted.
- To test it properly we need a same-source, same-method rent series over several years for the same places (an index, not scraped snapshots).

## Data caveats
Inputs are scraped listing medians (see `data/master/sources.csv`), unverified, with source changes between years. Years without at least 12 observed areas have no fitted expectation, and the map falls back to the single-score fit.
