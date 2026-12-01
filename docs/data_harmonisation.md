# Why the datasets disagree, and what basic transformations can fix

Written 2026-12-01 for Pune. Everything below marked "ours" was measured on the clips kept in `data/` and can be re-run
(`scripts/census_check.py`, `scripts/compare_population.py`, `scripts/harmonise_evidence.py`). What I read in full is
marked **read**; what I only saw as a title or abstract is marked **title only**: check those before quoting them.

## 1. Why they disagree

| cause | example here | effect |
|---|---|---|
| **Same name, different quantity (baseline).** | GHS-BUILT-H is the *average net height of building pixels*. Our Open Buildings clip is the mean of *all pixels with height > 0* in a 100 m cell, so empty or low pixels dilute it. | Open Buildings reads 0.66x GHSL at the median cell, 0.5x in the Peths (Kasba Peth 6 m vs 12 m). |
| **Different method and inputs.** | WorldPop: random-forest dasymetric disaggregation of census counts (**read**, R2025A release statement). GHS-POP: built volume and non-residential layers. | Same census, different spatial distribution. |
| **Different control totals.** | R2025A is aligned to UN WPP 2024 national totals (**read**). The 2020 file is an older release with its own totals. | City totals differ by up to 20%: Pune window 7.63 M (WorldPop 2020), 7.25 M (GHS-POP 2025), 6.28 M (WorldPop 2025) (ours). |
| **Known weakness in dense cores.** | The R2025A statement says outputs "may not capture high urban densities well" and that urban cores "deserve scrutiny" (**read**). | WorldPop 2025 puts 2.34 M people in PMC, fewer than its 2011 census count of 3.12 M (ours). |
| **Allocation between neighbouring units.** | GHS-POP gives PMC 4.0-4.5 M and PCMC 1.0-1.1 M in every epoch against census 3.12 M and 1.73 M (ours). | Total is plausible, split is not: a consistent method does not remove a consistent bias. |
| **Different epoch, some of them projections.** | Height 2018 (GHSL) vs 2023 (Open Buildings); GHS-POP 2025 and GHS-BUILT 2025 are modelled. | Differences partly real change, partly model. |
| **Different release grids.** | R2025A uses a new mastergrid, so cell-by-cell comparison with the 2020 release is misleading (**read**). Change estimates "can produce unnatural looking spatial discontinuities" (**read**). | Compare totals and patterns, not cells, across releases. |
| **No data conventions.** | Nodata is 65535 (BUILT-S), -200 (GHS-POP), -99999 (WorldPop), 0 vs missing differs. | Easy to average zeros into a mean: this is how the height dilution above arose. |
| **Units and projection.** | Mollweide 100 m equal-area pixels vs 0.0009 degree pixels. | Small; sum counts, average densities. We bin by cell centre. |

No dataset is a reference. In the GlobalBuildingAtlas paper (**read**, arXiv 2506.04106, Table 3) the Asia height RMSE against reference footprints is 5.7 m
for GHS-BUILT-H, 6.1 m WSF 3D, 6.0 m 3D-GloBFP and 5.8 m for their own product: all about 6 m, and Google 2.5D was not evaluated in Asia. It reports no bias correction and no India-specific result.

## 2. What the literature and repos say

- **Tripathy and Balakrishnan, IIHS (2024), "Gridded population data for India: accuracy assessment and a new benchmark"** (**abstract only**): against Census 2011
  towns and villages, GHS-POP largely beat GPW, WorldPop and HRSL in almost every state; a simple regression on a modified GHSL built-up layer did better still, and they argue for simple, explainable models. Our finding differs for the
  PMC/PCMC split, which is an intra-city test, not their town/village test.
- **Reed et al. (2018), *Data*, "Gridded population maps informed by different built settlement products"** (**read**): the built-area layer and model type (binary dasymetric, random forest, hybrid) move errors by
  roughly 5-15% (RMSE) and the best choice differs by country; outputs are "endogenous" to their covariates, so do not use them to study relationships with those covariates.
- **WorldPop Global2 R2025A release statement** (**read**): top-down, census-based, random-forest dasymetric weights, GHSL BUILT-S/V + Google Open Buildings + Microsoft footprints, constrained to UN WPP 2024. Cautions quoted above.
- **CIESIN, "Urbanization in India: population and urban classification grids for 2011"** (*Data* 2019, 4(1):35; **read**): Census 2011 Primary Census Abstract counts allocated proportionally
  over village boundaries to 1 km cells (population) and 250 m (urban classes), CC BY. Download: ciesin.columbia.edu/data/india-census-grids. **This is the best census-based 2011 ground truth for a Pune check** and should be the next anchor.
- **Kulkarni and Banerjee, "Life Style Levels"** (arXiv, **read**): 59 Indian cities from Open Buildings footprints only, on uniform 100 m grids, with percentile thresholds (bottom 5% red, 5-9% amber) so that no cross-dataset baseline is needed. Pune's red-grid delinquency ratio is 1.37. This is the same idea as our "relative" scoring.
- **"Global gridded population datasets systematically underrepresent rural population"** (Nature Communications 2025, **title only**) and **"The Missing Millions in Maps"** (*ISPRS IJGI* 2022, **title only**): both on systematic gridded-population error.
- **Repos and tools:** `pysal/tobler` (areal interpolation, `area_interpolate`, binary and `masked_area_interpolate` dasymetric mapping; **title only**) for census wards to raster; WorldPop `popRF` (R); `rasterstats`/`rioxarray` for zonal statistics.

## 3. Basic transformations, in order of effort

Implemented in `traveltime/harmonise.py` (tested). None is applied to the published layers.

1. **Rank or percentile scoring** (`rank01`): needs no baseline at all. The explorer's *relative* mode is this. Use it when only ordering matters.
2. **One scale factor / ratio to a control total** (`ratio_to_total`): fixes level, not pattern. Right for population when a trusted city total exists (PMC and PCMC from census, grown at 2001-11 rates).
3. **Zone rescaling** (`zone_rescale`): proportional adjustment inside wards so each ward matches a census total; keeps within-ward pattern. Needs real ward populations (the 2011 census wards or the CIESIN grid, not the voter proxy).
4. **Log-linear calibration** (`loglinear_calibrate`): level shift plus stretch, fitted against a reference on overlapping cells.
5. **Quantile mapping** (`quantile_map`): gives a dataset another dataset's baseline and spread while keeping its ranking.
6. **Ensemble median and spread** (`ensemble_median`): combine harmonised layers; the spread is a per-cell disagreement flag.

Split-sample test, Open Buildings 2023 mapped to GHS-BUILT-H 2018, 687 held-out 1 km cells (ours, `scripts/harmonise_evidence.py`):

| transformation | bias | median abs error | median ratio |
|---|---|---|---|
| raw | -1.66 m | 1.09 m | 0.66 |
| one scale factor (x1.12) | -1.29 m | 0.93 m | 0.74 |
| log-linear | -0.25 m | 0.75 m | 1.01 |
| quantile map | +0.14 m | 0.23 m | 1.00 |

Rank correlation of the two stays 0.84 under any monotone transformation. **This only makes the two agree with each other; it does not make either correct.**

## 4. Is either height dataset right? A sparse ground truth

3,940 buildings in OSM carry `building:levels` (1.4% of 288,683); at 3 m per level, 57 1 km cells have 15 or more tagged buildings (ours):

| | bias vs OSM-tagged height | median abs error | rank correlation |
|---|---|---|---|
| GHS-BUILT-H 2018 | -4.1 m | 4.2 m | 0.24 |
| Open Buildings 2023 | -9.7 m | 8.9 m | 0.64 |

Both read low there, Open Buildings much lower, but it orders cells better. **Caveats:** only 57 cells, and people tag levels on taller, newer apartment blocks, so this sample is biased tall. So the evidence says: GHSL has the better level, Open Buildings the better pattern. A quantile-mapped Open Buildings (its pattern, GHSL's level) is a sensible next candidate, but needs a bigger, unbiased height sample (building permits, PMC property records, a few hundred field or Street View heights) before it replaces the default.

## 4b. Against the census 2011 grid (CIESIN, 1 km, ours: `scripts/compare_to_census_grid.py`)

Census total in the Pune window 5.97 M, densest cell 63,656 people, 37 cells at 20,000 or more. Each raster summed into the census cells:

| raster | total (ratio to census) | Spearman | dense-cell median error* | densest cell (census 63,656) |
|---|---|---|---|---|
| GHS-POP 2010 | 6.20 M (1.04) | 0.69 | 42% | 56,615 |
| GHS-POP 2015 | 6.79 M (1.14) | 0.69 | 48% | 59,302 |
| **WorldPop 2020** | **7.63 M (1.28)** | **0.73** | **32%** | 26,453 |
| GHS-POP 2020 | 7.07 M (1.18) | 0.70 | 49% | 61,573 |
| WorldPop R2025A 2025 | 6.28 M (1.05) | 0.70 | 43% | 14,626 |
| GHS-POP 2025 | 7.25 M (1.21) | 0.70 | 50% | 63,003 |

*cells with 10,000+ census residents, after rescaling each raster to the census total. Pearson is 0.67-0.74 for all.

Reading: growth of about 28% in nine years fits PMC and PCMC's 2001-11 trend, so **WorldPop 2020's level is the most plausible**, and it has the best 1 km pattern. **WorldPop 2025 is back at 2011 levels (1.05), so it is wrong in level.** GHS-POP gets the dense core right (56-63k vs 64k) where WorldPop caps at 26k, but it under-grows (1.18 in 2020, 1.21 in 2025). The two are complementary: WorldPop for the overall level and pattern, GHS-POP for the peak densities. A census-anchored hybrid (rescale WorldPop 2020 inside each census cell, `zone_rescale`) would fix the core but would also freeze the 2011 pattern, losing the fast peripheral growth, so it is a choice for the owner, not made here.

## 5. Recommended next steps (in this order)

1. (Done, see 4b) CIESIN census 2011 grid compared at 1 km; WorldPop 2020 stays the default. Open decision: a census-anchored core correction.
2. Decide the population default with that result; then apply `zone_rescale` to match PMC and PCMC totals grown from census.
3. Collect height ground truth (see section 4); fit a quantile or log-linear map per dataset; use `ensemble_median` and expose the spread as an "uncertainty" layer.
4. Keep the explorer's relative mode as the default: it is the only view that is immune to baseline disagreements.
5. Keep the original datasets and the full chain (clips in `data/rasters`, manifest in `docs/data_manifest.csv`, sources in `docs/DATA_SOURCES.md`) so any of the above can be redone.
