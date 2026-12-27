# OSM mapping completeness (checked 2026-12-27)

`scripts/osm_completeness.py <city>` writes `data/external_cache/osm_completeness_<city>.parquet` (~1.1 km cells; git-ignored): OSM buildings and OSM restaurants/cafes/bars from our current extract against Overture (Nov 2026): all buildings (OSM + Google + Microsoft) and the merged dining/nightlife places.

**Which OSM?** Ours and Overture's OSM subset are the same data: Pune 303,333 buildings (ours) vs 296,012 (Overture OSM-sourced), Bengaluru 835,979 vs 832,791, Hyderabad 799,937 vs 801,083. Ours is slightly fresher, keeps tags and has yearly snapshots, so keep ours. Overture's places contain no OSM at all, so for POIs there is no "OSM filtered from Overture".

**How complete is OSM?** Buildings: OSM holds ~35% of Pune's buildings (303 k of 857 k), 44% in Bengaluru, 45% in Hyderabad; median cell 8% / 3% / 11%, so a few areas are mapped and most are not. Restaurants/cafes/bars (OSM vs Overture): Pune 2,035 vs 9,479 (21%), Bengaluru 6,995 vs 13,076 (53%), Hyderabad 1,869 vs 8,035 (23%). Viman Nagar (3 km box): 22 of 465 (5%); Baner 39%, Wakad 54%, Koregaon Park 24%. Cells where OSM buildings are well mapped are not the cells where OSM POIs are well mapped (Spearman -0.03 in Pune, 0.3 in Bengaluru/Hyderabad), so completeness is judged per feature type.

**Mapping growth, not city growth:** Pune OSM restaurants+bars 563 (2019) -> 734 -> 1,029 -> 1,530 -> 1,918 (current); Viman Nagar 5 -> 4 -> 9 -> 15 -> 22 against ~465 in Overture today. The yearly OSM lifestyle series is mostly mapping effort.

**Use:** OSM stays for roads, rail, transit, land use (dense and checkable). POI levels come from Overture; OSM yearly POI trends are only read where a cell's completeness is high, and every OSM-derived cell carries its completeness ratio as a reliability flag.
