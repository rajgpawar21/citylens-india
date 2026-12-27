# Places: one merged dataset, Overture's taxonomy

Every place on the Data points tab and the Studio highlights (restaurants, bars, offices, IT firms, hospitals, schools, malls, hotels, banks...) now comes from **one** dataset: Overture Maps Places (overture-places-india-2026-11-18, one GeoParquet per state via India Geodata). Overture is itself the merge of Meta, Microsoft, Foursquare, AllThePlaces and others, so we do not merge sources ourselves.

Replaced and retired: the OSM restaurant/bar/office/hospital/school/mall layers, the seven `Overture_*` category layers (`ov_*`), RBI bank branches, HOT schools and BPRD police stations. Nothing is drawn twice.

## How a place gets its layer
`config/places_taxonomy.json` lists Overture `category` values (the finest level; `basic_category` is the fallback) per layer. A category is in exactly one layer (tested). Categories not listed (shops, salons, repair...) are not shipped. Every point carries its Overture category, shown on hover.
Filters: confidence at least 0.5, not closed, same name within 25 m merged. Build: `python3 scripts/build_places.py [city]` (after `export_points.py`; the state zips are cached in `data/external_cache/ovp/`). Hashes: `config/places_build.json`.

## Counts
| Layer | Overture categories | pune | bengaluru | hyderabad | delhi_ncr | prayagraj | jhansi |
|---|---|---|---|---|---|---|---|
| `nightlife` Bars, pubs and clubs | bar, pub, dance_club, lounge, cocktail_bar, brewery ... | 743 | 1,196 | 541 | 1,684 | 47 | 8 |
| `dining` Restaurants, cafes and bakeries | restaurant, cafe, coffee_shop, bakery, fast_food_restaurant, ice_cream_shop ... | 8,423 | 11,216 | 7,183 | 18,457 | 625 | 182 |
| `offices` Offices and coworking | corporate_or_business_office, coworking_space, shared_office_space, business_consulting | 772 | 1,161 | 810 | 3,057 | 52 | 19 |
| `it_firms` IT and software companies | software_development, information_technology_company, it_consultant, b2b_science_and_technology_service, biotechnology_company | 1,160 | 1,841 | 1,047 | 2,910 | 38 | 9 |
| `malls` Malls and department stores | shopping_mall, department_store | 251 | 498 | 387 | 1,704 | 33 | 10 |
| `grocery` Supermarkets and grocery | grocery_store, indian_grocery_store, organic_grocery_store, convenience_store, warehouse_club_store, farmers_market | 708 | 1,166 | 988 | 3,116 | 114 | 32 |
| `cinemas` Cinemas, theatres and venues | movie_theater, theatre_venue, performing_arts_venue, music_venue, auditorium, amphitheater ... | 298 | 691 | 495 | 1,042 | 35 | 13 |
| `parks` Parks and gardens | park, botanical_garden, playground, nature_reserve, national_park, dog_park ... | 375 | 657 | 544 | 2,074 | 71 | 27 |
| `gyms` Gyms and sports facilities | gym, yoga_studio, sport_or_fitness_facility, swimming_pool, stadium_arena, football_stadium ... | 1,860 | 3,012 | 1,822 | 6,271 | 131 | 55 |
| `hospitals` Hospitals | hospital, childrens_hospital, emergency_department | 1,743 | 2,259 | 2,468 | 4,786 | 339 | 120 |
| `clinics` Clinics and dentists | dental_clinic, doctors_office, vision_or_eye_care_clinic, pediatric_clinic, walk_in_clinic, fertility_clinic ... | 3,010 | 3,581 | 3,295 | 8,173 | 337 | 84 |
| `pharmacies` Pharmacies | pharmacy | 551 | 1,259 | 1,483 | 2,621 | 132 | 16 |
| `education` Schools, colleges and universities | school, college_university, high_school, elementary_school, middle_school, private_school ... | 5,159 | 9,163 | 6,824 | 17,144 | 1,007 | 238 |
| `hotels` Hotels and resorts | hotel, resort, lodging, hostel, guest_house, inn ... | 3,658 | 5,757 | 3,756 | 11,935 | 609 | 134 |
| `banks` Banks | bank_or_credit_union, bank, credit_union | 2,235 | 3,905 | 3,168 | 8,465 | 348 | 124 |
| `atms` ATMs | atm | 1,429 | 2,137 | 1,584 | 3,472 | 132 | 31 |
| `fuel` Fuel and EV charging | gas_station, fueling_station, ev_charging_station | 408 | 568 | 550 | 895 | 88 | 30 |
| `govt` Government, police and post | government_office, post_office, police_station, fire_station, courthouse, community_and_government ... | 777 | 1,400 | 1,428 | 3,761 | 228 | 72 |

## Not places, so kept apart
SEZ atlas, curated hubs, IT-park/work-land polygons, airports, lakes, GatiShakti industrial parks, metro/rail, corridors.

## Downstream
- Layer ids keep the names the scores use (`offices`, `dining`, `nightlife`, `malls`, `cinemas`, `parks`, `hospitals`, `education`, `banks`); new: `it_firms`, `grocery`, `gyms`, `clinics`, `pharmacies`, `hotels`, `atms`, `fuel`, `govt`. Offices no longer carry a headcount proxy (Overture has none), so map dots are one size.
- Price models refitted on the new place counts (`price_model.py`, `_final`, `_checks`, `_sizes`; `poi_it_firms` added). Honest CV R2: Pune 0.39, Bengaluru 0.28, Hyderabad 0.52, Delhi NCR 0.31 (before: 0.37, 0.31, 0.49, 0.30), so no loss of accuracy.
- Ask engine words (pubs, hotels, pharmacies, petrol, IT companies, gyms...) map to the new ids.

## Known limits / open
- **The travel-time lifestyle and jobs pillars (`proximity.json`: dining, nightlife, malls..., `jobs`, `office_mass`) still read the OSM scan.** They need places *by year* (the timeline runs 2019 to 2025) and Overture has no history. The router is the built-in Python one, so routing is not the blocker; history is.
- **Decision (2026-12-26): no back-casting.** A trial that scaled today's Overture places by OSM growth per category was built and dropped (cost 0.05 to 0.07 honest R2 in Hyderabad and Delhi NCR, and it invents history). Real dating is wanted instead.
- **Foursquare dating was tried for real (2026-12-26) and does not work well enough.** A Foursquare OS Places India extract (release 2025-02-06, the newest copy reachable: the Source Cooperative mirror; Foursquare's own bucket lists no releases any more) was pulled for the six city boxes: 362,618 places, `date_created` 2009 to Feb 2025, 5,684 with `date_closed`. Findings:
  1. Overture's state files carry only the source *names* (`Overture|meta`, 574k of 672k Maharashtra places are Meta; Foursquare is 2%), not record ids, so Overture cannot be joined to Foursquare by id. Matching by normalised name within about 100 m dates only **12% of Pune's** and 4.5% of Jhansi's shipped places.
  2. `date_created` is when the place entered Foursquare's database, not when the business opened: 91% of Foursquare's Pune records are dated before 2020 (a bulk load in 2010 to 2013), so it shows almost no growth between 2019 and 2025. Only 1.6% of records carry a closure date, so closures are hugely under-recorded.
  So history from Foursquare would be flat and biased; it is not a usable replacement for the OSM year snapshots. The extract stays cached in `data/external_cache/fsq/` (git-ignored).
- **Open decision for the owner:** how the 2019-2025 timeline gets its places (OSM snapshots per year + Overture today / Overture today in every year / a back-cast). Nothing is rebuilt until that is chosen; the shipped pillars remain OSM-based.
- Overture bars/pubs are denser than OSM but thin in some areas; coverage differs by city.
- Licence: per-record CDLA-Permissive-2.0 / CC0 / Apache-2.0; Foursquare notice applies; credit Overture Maps Foundation and DataMeet (ATTRIBUTION.md).

## Overture history (26 real monthly releases, Feb 2024 - Nov 2026)

Pulled by GitHub Actions (`.github/workflows/overture-history.yml`, `scripts/fetch_overture_history.py`) from the Source Cooperative mirror into branch `data/overture-history` (per-release places for the six boxes, `panel.csv`, `extras.csv`). Unpacked locally to `data/external_cache/ovh/` (git-ignored).

Findings: raw monthly counts are dominated by Overture pipeline changes (Sep 2024, Mar 2025, Jul 2026 and one-month spikes), not by places opening or closing; the confidence filter makes it worse (Meta confidence was recalibrated). `scripts/overture_id_panel.py` builds an ID-based new/closed panel (per city x ~1.1 km cell x layer). Holdout on the last 6 months (releases from 2026-06-17): a trend model fitted on earlier clean transitions does NOT beat "no change" (median abs error of next-release counts per city x layer: 2.3-3.8% clean months for naive vs 2.5-4.0% trend; 9-10% in the two re-conflation months), and last month's new places in a cell predict next month's only weakly (Spearman 0.07-0.65, and cell size alone predicts as well or better in Oct-Nov 2026). So these 26 months give a real place snapshot per month but no usable growth signal for places; buildings are flat (~10 M, 9.99-10.76 M) and the address theme returned nothing.

### Overture buildings and addresses (checked 2026-12-27)

Addresses: zero rows in all six boxes in all 26 releases (theme covers ~41 countries, alpha, no stable IDs) - dropped.
Buildings (Jun 2025 / Dec 2025 / Nov 2026, `scripts/fetch_overture_buildings.py`, branch `data/overture-buildings`): total flat (~10.0 M) because ~73% come from frozen datasets (Google Open Buildings 53%, Microsoft ML 20%, both shrinking slightly by de-duplication); only OpenStreetMap-sourced buildings move: 2.61 M -> 2.77 M (+6.5%), concentrated in Bengaluru (+101 k, +14%; single ~1 km cells jump from 5 to 4,041 buildings) and Pune (+34 k, +13%), i.e. mapping drives in already-built areas, not new construction. Height recorded for only 0.2-0.3% of buildings. Not a growth signal. The Feb 2024 composition is re-running (that release has no source update_time).
Policy: tests/test_no_overture_history_in_scores.py keeps all Overture history out of scores and maps.
