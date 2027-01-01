# Locality name merges

One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in traveltime/localities.py; config/locality_aliases.json for forced merges).
A village core (Aundh Gaon, Baner Gaon ...) is never merged into the urban locality, and names whose prices differ by more than 1.5x (each with 10+ listings) are kept apart.

| city | kept name | merged names |
|---|---|---|

## Kept apart (village cores and price-contradicting names)

| city | name | kept apart from | evidence |
|---|---|---|---|
| bengaluru | Agara Village | village core kept apart from Agara | name rule (Gaon / Village) |
| bengaluru | Basaveshwara Nagar | kept apart from Basaveshwar Nagar | price x1.52 |
| bengaluru | Chansandra | kept apart from Channasandra | price x2.14 |
| bengaluru | Cooke Town, Cooke Town | kept apart from Cooke Town | price x2.29 |
| bengaluru | Ganganagar | kept apart from Ganga Nagar | price x4.24 |
| bengaluru | Gunjur Village | village core kept apart from Gunjur | name rule (Gaon / Village) |
| bengaluru | Hoodi, Hoodi | kept apart from Hoodi | price x3.33 |
| bengaluru | Horamavu Agara, Hormavu | kept apart from Horamavu Agara | price x1.67 |
| bengaluru | Indiranagar | kept apart from Indira Nagar | price x1.85 |
| bengaluru | Mallasandra Village, T Dasarahalli | village core kept apart from Mallasandra | name rule (Gaon / Village) |
| bengaluru | Marathahalli Village, Marathahalli | village core kept apart from Marathahalli | name rule (Gaon / Village) |
| bengaluru | Nagavara Village, Nagavara | village core kept apart from Nagavara | name rule (Gaon / Village) |
| bengaluru | Stage 2Nd Banashankari | kept apart from Banashankari Stage Ii | price x1.96 |
| bengaluru | Vajarahalli Village | village core kept apart from Vajarahalli | name rule (Gaon / Village) |
| bengaluru | Yamare Village | village core kept apart from Yamare | name rule (Gaon / Village) |
| delhi_ncr | Ambience Island, Sector 24, Delhi Gurgaon Expressway | kept apart from Ambience Island | price x2.66 |
| delhi_ncr | Maharani Bagh, New Friends Colony | kept apart from Maharani Bagh | price x1.80 |
| delhi_ncr | Mayfield Garden, Sector 51 | kept apart from Mayfield Garden | price x2.01 |
| delhi_ncr | Mundka Village | village core kept apart from Mundka | name rule (Gaon / Village) |
| delhi_ncr | Palam Village | village core kept apart from Palam | name rule (Gaon / Village) |
| hyderabad | Alkapur Township, Manikonda, Outer Ring Road | kept apart from Alkapur Township | price x1.70 |
| hyderabad | Patighanpur, Outer Ring Road | kept apart from Patighanpur | price x1.51 |
| hyderabad | Somajiguda, Nh 9 | kept apart from Somajiguda | price x1.88 |
| hyderabad | Suraram Village | village core kept apart from Suraram | name rule (Gaon / Village) |
| pune | Aundh Gaon, Aundh | village core kept apart from Aundh | name rule (Gaon / Village) |
| pune | Balewadi Gaon, Balewadi | village core kept apart from Balewadi | name rule (Gaon / Village) |
| pune | Baner Gaon, Baner | village core kept apart from Baner | name rule (Gaon / Village) |
| pune | Chinchwad Gaon, Pimpri Chinchwad | village core kept apart from Chinchwad | name rule (Gaon / Village) |
| pune | Sus Gaon | village core kept apart from Sus | name rule (Gaon / Village) |
| pune | Wanawadi Gaon | village core kept apart from Wanwadi | name rule (Gaon / Village) |
