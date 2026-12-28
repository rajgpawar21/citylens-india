# Price model: fitting CityLens pillars to rents

`python scripts/price_model.py` fits one model per city (`config/price_model/<city>.json`); `scripts/export_rent.py --full` writes the expected rent of every area into `rent.full.json`; the Rents tab uses it under "Vs score → Expected rent from → Fitted price model".

## All sizes, one model (2026-12-21)
**What changed.** Until this date the model was fitted on 2 BHK rents only and every other size was shown by scaling with one city-wide ratio, so thousands of 1 BHK and 3 BHK medians (the whole Pune NoBroker batch is 1 BHK) trained nothing. Now every reported 1, 2 and 3 BHK rent trains the same model, and any size can be predicted for any area.

**How.** (`scripts/price_model.py`, `scripts/price_model_sizes.py`, `scripts/export_rent.py`)
1. *One scale.* The price of a 1 BHK and a 3 BHK relative to a 2 BHK in the same area and year is measured on paired observations (location cancels out; per-year values are shrunk to the city value). Every rent is moved to a 2 BHK-equivalent log scale: ln(rent) minus the size offset.
2. *Weights by reliability.* Sizes that disagree more with the other sizes of the same area-year are noisier (3 BHK in Delhi NCR is the noisiest) and get less weight (1 / noise, capped 0.4 to 2).
3. *One fit.* Demean within rent-year, z-scored pillars, ridge (or the elastic-net / PCA candidate that wins nested CV in `price_model_final.py`), grouped CV by area, so a held-out area contributes none of its sizes to training.
4. *Expected rent per size.* `exp(year effect + size offset + w.z)` is exported as `x1`, `x2`, `x3` (`ex` = `x2`, kept for older readers).
5. *Estimating a missing size.* Where an area-year has a reported size but not the one asked for, the residuals of the reported sizes (actual versus expected, on the common scale) are combined into one area effect `u`, shrunk toward zero by their noise and by `tau` (the spread of area effects the location cannot explain): `u = sum(e/s^2) / (1/tau^2 + sum(1/s^2))`. The estimate is `d_b = x_b * exp(u)` (fields `d1`, `d2`, `d3`; `u` is stored). A reported value is never replaced, and the map marks estimates with a dashed outline.

| City | Rows (1/2/3 BHK) | Final model (features) | Honest R², all sizes pooled | R² from location alone: 1 / 2 / 3 BHK | 2 BHK only model, on 2 BHK | Size from the area's other sizes (hidden-size test) |
|---|---|---|---|---|---|---|
| Pune | 184 / 159 / 77 | enet:all (17) | 0.33 | 0.39 / 0.38 / 0.28 | 0.38 | R² 0.39 to 0.67; typical error 12% to 8% (n=290) |
| Bengaluru | 301 / 455 / 224 | ridge:base+poi (28) | 0.32 | 0.38 / 0.34 / 0.22 | 0.32 | R² 0.36 to 0.56; typical error 14% to 11% (n=696) |
| Hyderabad | 129 / 253 / 119 | ridge:all (47) | 0.50 | 0.55 / 0.54 / 0.41 | 0.51 | R² 0.48 to 0.67; typical error 13% to 11% (n=324) |
| Delhi NCR | 117 / 135 / 158 | ridge:all (47) | 0.32 | 0.10 / 0.34 / 0.40 | 0.37 | R² 0.43 to 0.69; typical error 21% to 13% (n=259) |

Size offsets and noise, from paired same-area same-year observations:

| City | 1 BHK vs 2 BHK (same area, year) | 3 BHK vs 2 BHK | Noise of 1 / 2 / 3 BHK (log sd) | Spread of true area effects (tau) |
|---|---|---|---|---|
| Pune | 67% | 140% | 0.157 / 0.055 / 0.15 | 0.217 |
| Bengaluru | 56% | 160% | 0.174 / 0.075 / 0.211 | 0.203 |
| Hyderabad | 60% | 158% | 0.13 / 0.101 / 0.186 | 0.181 |
| Delhi NCR | 65% | 158% | 0.201 / 0.089 / 0.327 | 0.39 |

**Reading it honestly.**
- Predicting a size from the area's other sizes works: on held-out area-years the R² rises from 0.37-0.48 (location alone) to 0.56-0.69 and the typical error drops by 2-8 points. That is why the map can now show a 2 BHK where only 1 or 3 BHK rents exist (2 BHK areas in 2025 with estimates: Pune 69 vs 39 reported, Delhi NCR 87 vs 30).
- The pooled model is about as good as the 2 BHK-only model on 2 BHK from location alone (Pune 0.38 vs 0.39, Bengaluru 0.34 vs 0.32, Hyderabad 0.54 vs 0.51, Delhi NCR 0.34 vs 0.37). The gain is coverage and the cross-size estimate, not a better location model. Delhi NCR 1 BHK is poorly predicted (R² 0.10).
- The headline honest R² (all sizes pooled, size-weighted, selection nested) is lower than the 2 BHK-only figures in the older tables below for Pune (0.33 vs 0.34-0.38 earlier fits) and Delhi NCR (0.32 vs 0.41) because the test set now includes the noisier sizes; do not compare it with the old table without that in mind. Test floors in `tests/test_model_guardrails.py` apply to the new figures.
- **Societies** (2 BHK, building level) are not used for training: adding them to the pool lowered accuracy on unseen areas in Bengaluru (-0.04 R²) and Hyderabad (-0.03). They are no longer shown or exported either (docs/RENT_LAYER.md). Switch: `price_model.INCLUDE_SOC`.
- Scraped listings enter at 3 or more listings per (site, locality, size, year); 4 gave fewer areas, 2 lowered Delhi NCR's accuracy (see docs/RENT_SCRAPING.md).
- Years with fewer than 12 observations across all sizes still get no fitted expectation, so no estimate is made for them (2019, 2022, 2023 for most cities).

**Tables below** (before this section's date) describe the earlier 2 BHK-only fits; they are kept as the record of the feature-set and validation work, not as the current accuracy.

## Theory being tested
1. Rent differences between places are driven by what a place offers today: jobs access (work), access to each of five daily-life categories (dining, nightlife, malls, cinemas, parks, each kept as its own feature), metro access, jobs reachable within 45 minutes, population density and built-up share: ten features.
2. Markets are forward-looking, so places expected to improve are already priced up. A fundamentals-only model should therefore **under-predict places that later grow fastest**: its residual (actual minus expected) is the market's growth premium. If that is right, (a) the residual at the base year predicts later growth and (b) a forward term (score change to the last known year, including the 2027 scenario year) gets a positive weight.

## Feature sets
`base` (10): work, five life categories, metro, jobs within 45 min, density, built-up share. `connectivity` (+10): time to nearest station, stations within 15 min, metro gain and relative gain, jobs reachable by road, connected-activity score, office mass, building height and floors, friction. `neighbours` (+9): the mean of work, life, metro, jobs and density over cells within 2 km and 5 km (neighbouring-locality scores). `poi` (+13): counts of SEZ, offices, work land, dining, nightlife, malls, cinemas, parks, hospitals and schools within 1.5 km, plus distance to the nearest airport, SEZ and hospital. Per city, the set with the best grouped cross-validated R² is used (extra features must beat the smaller set by 0.005), so some optimism is built into the reported R².

## Method
ln(rent) on the 2 BHK-equivalent scale (all sizes, see "All sizes, one model" above; before 2026-12-21: ln of 2 BHK rent only) is demeaned within rent-year (absorbs city-wide inflation and the level shift between sources), then regressed on z-scored pillars with ridge regression (signed weights; a negative weight is a penalty such as crowding or an old-core effect). Quality is measured by 5-fold cross-validation grouped by area, so it is out-of-sample. The growth test uses out-of-fold residuals on areas with two or more rent years.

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
| Pune | PCA-ridge, all features | 46 | 0.39 | 0.46 |
| Bengaluru | elastic-net | 19 | 0.28 | 0.39 |
| Hyderabad | elastic-net | 20 | 0.52 | 0.63 |
| Delhi NCR | ridge, all features | 48 | 0.31 | 0.62 |

Refitted 2026-12-25 on the merged Overture places (docs/PLACES.md; `poi_it_firms` added). Accuracy is unchanged within noise (before: 0.37, 0.31, 0.49, 0.30 by the same measure).


## Slum features (added with the ward and slum layers)
Share of the 1.5 km disc covered by slum area and log distance to the nearest slum, for the three cities with a slum layer (Bengaluru, Hyderabad, Delhi NCR). They are part of the `base+poi` and `all` sets. Result: no measurable gain (Bengaluru base+poi 0.303 with and without, Hyderabad 0.298 to 0.307, Delhi NCR 0.381 to 0.364). They stay available but carry almost no weight; Delhi NCR's best set moved to base+connectivity. Slum layers are not available for Pune, Prayagraj or Jhansi.

## Banks and lakes (added with the geodata expansion)
Features from RBI bank branches (`banks` count in the POI group) and WRIS lakes (`d_lake`, `lake_ha`). Nested honest R2 after refit: pune 0.33, bengaluru 0.31, hyderabad 0.41, delhi_ncr 0.36. Banks and lakes helped Delhi NCR clearly in the plain CV (banks positive, lake distance negative) and were flat elsewhere. Banks are a proxy for commercial activity and may partly proxy density. District-level context (`web/data/context.json`: nightlights, built-up, airports) is regional only: districts are larger than the cities, so it is shown in the Compare cities table and not used as a within-city feature.

## Can the model be extrapolated to cities without rent data? (Dec 2026)

`scripts/pooled_loco.py` fits one pooled ridge on the four rent cities using only features every city has (work access, five amenity categories, jobs, density, built-up share; z-scored within city, rent demeaned within city-year) and predicts each city while it is held out. Result (`config/price_model/pooled_loco.json`): held-out R² Pune -0.04, Bengaluru 0.17, Hyderabad 0.26, Delhi NCR 0.05; Spearman 0.18, 0.42, 0.59, 0.39. The pooled weights do not carry over reliably, so **no extrapolated rent index is published for Prayagraj or Jhansi**. They stay without a price model until a rent source exists.

## Societies (Hyderabad)

`scripts/master_add_societies.py` builds named housing societies from the exported Hyderabad listing points: at least 3 two-BHK listings in the same year under the same society name, generic labels ("Standalone Building", "Apartment") dropped, same-name clusters more than 3 km wide dropped. 104 societies (all 2021, source R29). Restricted tier like the listings themselves.


## 2026-12-28: blended estimator (scripts/price_model_blend.py)
Per city, every feature set x {signed ridge, ridge a=30, shallow HistGradientBoosting, 50/50 blend} is scored by grouped CV (whole localities held out); the best is refitted on all rows, and the honest accuracy is the nested CV of that whole choice. Trained on year-demeaned features with size weights as sample weights; deterministic (random_state=0). `export_rent.py` refits it at export for cities with `nonlinear: true`; `weights` holds a signed-ridge summary on the same factors for the Ask "What drives rent" table (predictions use the chosen estimator). New factors added to the candidate pool: night-light level and change, gyms, hotels, grocery, clinics, pharmacies ("everything" set).

| City | Before | Honest R2 | After | Honest R2 |
|---|---|---|---|---|
| pune | ridge:all | 0.356 | blend:all | 0.366 |
| bengaluru | ridge:all+fabric+growth | 0.279 | blend:all+fabric+growth | 0.297 |
| hyderabad | ridge:base | 0.58 | ridge:base+neighbours | 0.577 |
| delhi_ncr | ridge:all | 0.277 | blend:everything | 0.327 |

Reading: gains are modest (+0.01 Pune, +0.02 Bengaluru, +0.05 Delhi NCR; Hyderabad keeps the simple model). The lab figures in docs/PRICE_MODEL_LAB.json used size-scaled features and were somewhat optimistic; the numbers above are the shipped, honest ones. A single pooled cross-city model was tested and was worse than per-city fits (docs/PRICE_MODEL_LAB.json), so weights stay per city.
