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


## Validation round 2: selection bias, overlapping weights, growth theory
`scripts/price_model_checks.py` (run after `price_model.py`; results in `config/price_model/<city>.json` under `validation`).

**Selection bias.** The feature set is now chosen *inside* each cross-validation fold (nested CV), so the held-out areas never influence the choice. Honest R² (share of rent differences explained on unseen areas):

| City | Base 10 | Chosen inside folds | All features, ridge | All features, PCA-ridge |
|---|---|---|---|---|
| Pune | 0.18 | 0.34 | 0.36 | 0.41 |
| Bengaluru | 0.25 | 0.31 | 0.33 | 0.25 |
| Hyderabad | 0.38 | 0.46 | 0.33 | 0.22 |
| Delhi NCR | 0.20 | 0.30 | 0.32 | 0.25 |

Pune and Delhi NCR drop from the earlier 0.38-0.44 / 0.38 to 0.34 / 0.30; Bengaluru and Hyderabad barely move. The gain over the base features is real everywhere. Bengaluru, Pune and Delhi NCR pick different sets in different folds, so their exact feature set is not settled. PCA-ridge helps only in Pune and is not adopted.

**Overlapping weights.** Bootstrap by area (200 resamples). Only 9-16 weights per city keep the same sign in at least 90% of resamples (Pune 11 of 42, Bengaluru 16 of 42, Hyderabad 11 of 20, Delhi NCR 9 of 23). The map shows only those; predictions use all weights, since the overlap hurts interpretation, not prediction.

**Growth theory.** Using the residual to predict later growth is biased negative: noise in the first-year rent sits in the residual and, with opposite sign, in the growth. Two simulated nulls bracket this (no true growth link): pure noise (ceiling on the bias) and noise plus the observed persistence of residuals between years (floor).

| City | Observed rho | Pure-noise null | Persistence null (90% range) |
|---|---|---|---|
| Pune (39 areas) | -0.07 | -0.50 | -0.04 (-0.32, +0.23) |
| Bengaluru (72) | -0.46 | -0.65 | -0.41 (-0.56, -0.23) |
| Delhi NCR (25) | +0.19 | -0.54 | +0.38 (+0.08, +0.66) |

Observed values sit inside the persistence-null range in all three cities. So the data neither support nor refute the theory: Bengaluru's strong negative correlation is what noise alone produces. Hyderabad has no area with two years of data. A real test needs the same source measured twice (e.g. repeated NoBroker or Anarock snapshots), which does not exist for 2022-2025.


## Final per-city models
`scripts/price_model_final.py` picks, per city, the best of seven candidates by grouped CV (ridge on each of the five feature sets, PCA-ridge on all features, elastic-net on all features; a bigger candidate must win by 0.01), refits on all rows and writes the weights. The score below is the nested CV of that whole procedure (selection included), so it is not inflated by the choice.

| City | Final model | Features | Honest R² | In-sample R² |
|---|---|---|---|---|
| Pune | ridge, all features | 42 | 0.34 | 0.57 |
| Bengaluru | ridge, base+poi | 25 | 0.28 | 0.40 |
| Hyderabad | ridge, base+connectivity | 20 | 0.41 | 0.68 |
| Delhi NCR | ridge, base+connectivity | 20 | 0.32 | 0.60 |

Elastic-net and PCA did not beat plain ridge on a feature group in any city once selection was nested.


## Slum features (added with the ward and slum layers)
Share of the 1.5 km disc covered by slum area and log distance to the nearest slum, for the three cities with a slum layer (Bengaluru, Hyderabad, Delhi NCR). They are part of the `base+poi` and `all` sets. Result: no measurable gain (Bengaluru base+poi 0.303 with and without, Hyderabad 0.298 to 0.307, Delhi NCR 0.381 to 0.364). They stay available but carry almost no weight; Delhi NCR's best set moved to base+connectivity. Slum layers are not available for Pune, Prayagraj or Jhansi.

## Banks and lakes (added with the geodata expansion)
Features from RBI bank branches (`banks` count in the POI group) and WRIS lakes (`d_lake`, `lake_ha`). Nested honest R2 after refit: pune 0.33, bengaluru 0.31, hyderabad 0.41, delhi_ncr 0.36. Banks and lakes helped Delhi NCR clearly in the plain CV (banks positive, lake distance negative) and were flat elsewhere. Banks are a proxy for commercial activity and may partly proxy density. District-level context (`web/data/context.json`: nightlights, built-up, airports) is regional only: districts are larger than the cities, so it is shown in the Compare cities table and not used as a within-city feature.

## Can the model be extrapolated to cities without rent data? (Dec 2026)

`scripts/pooled_loco.py` fits one pooled ridge on the four rent cities using only features every city has (work access, five amenity categories, jobs, density, built-up share; z-scored within city, rent demeaned within city-year) and predicts each city while it is held out. Result (`config/price_model/pooled_loco.json`): held-out R² Pune -0.04, Bengaluru 0.17, Hyderabad 0.26, Delhi NCR 0.05; Spearman 0.18, 0.42, 0.59, 0.39. The pooled weights do not carry over reliably, so **no extrapolated rent index is published for Prayagraj or Jhansi**. They stay without a price model until a rent source exists.

## Societies (Hyderabad)

`scripts/master_add_societies.py` builds named housing societies from the exported Hyderabad listing points: at least 3 two-BHK listings in the same year under the same society name, generic labels ("Standalone Building", "Apartment") dropped, same-name clusters more than 3 km wide dropped. 104 societies (all 2021, source R29). Restricted tier like the listings themselves.
