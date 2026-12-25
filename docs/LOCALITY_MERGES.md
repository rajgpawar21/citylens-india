# Locality name merges

One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in `traveltime/localities.py`, preferred spellings in `config/locality_aliases.json`). Merged places keep every year of history from all spellings.

A merge needs: within 1.5 km, the same name by sound (vowels, h, y, doubled letters, case and spacing ignored; Stage II = 2nd Stage; Village / Secunderabad / city suffixes and text after a comma dropped), and the same numbers and block letters. Sector 12 is never merged with Sector 13.

| City | Kept as | Merged spellings |
|---|---|---|
| bengaluru | Banashankari Stage I | Banashankari 1St Stage |
| bengaluru | Chinnapanna Halli | Chinnappanahalli |
| bengaluru | Devarachikkana Halli | Devarachikkanahalli |
| bengaluru | Doddakannelli | Doddakannalli |
| bengaluru | Electronic City Phase 2 | Electronic City Phase 2, Electronic City |
| bengaluru | Ganga Nagar | Ganganagar |
| bengaluru | Harlur | Haralur |
| bengaluru | Kartik Nagar | Karthik Nagar |
| bengaluru | Madivala | Madiwala |
| bengaluru | Munnekollal | Munnekolala |
| bengaluru | Nayandahalli | Nayanda Halli |
| bengaluru | Sampangiram Nagar | Sampangi Rama Nagar |
| bengaluru | Sheshadripuram | Seshadripuram |
| bengaluru | Tc Palya | T C Palya |
| bengaluru | Ulsoor | Halasuru |
| bengaluru | Yeshwanthpur | Yeshwantpur |
| delhi_ncr | Arjun Nagar | Arjun Nagar, Safdarjung Enclave |
| delhi_ncr | Chhattarpur | Chattarpur, Chhatarpur |
| delhi_ncr | Dwarka Sector 13 | Sector 13 Dwarka |
| delhi_ncr | Greater Kailash I | Greater Kailash 1 |
| delhi_ncr | Neeti Bagh | Niti Bagh |
| delhi_ncr | Sector 150 | Sector 150 Noida |
| hyderabad | Chandanagar | Chanda Nagar, Chandanagar, Nh 9 |
| hyderabad | Dilsuknagar | Dilsukhnagar |
| hyderabad | Financial District | Financial District, Nanakram Guda |
| hyderabad | Gandamguda | Gandhamguda, Bairagiguda |
| hyderabad | Ghatkesar | Ghatkesar, Nh 2 2 |
| hyderabad | Hitech City | Hi Tech City, Hitec City |
| hyderabad | Khairatabad | Khairtabad |
| hyderabad | Lb Nagar | LB Nagar |
| hyderabad | Madeenaguda | Madinaguda, Hafeezpet, Nh 9 |
| hyderabad | Nallagandla | Nalagandla, Nallagandla, Serilingampally |
| hyderabad | Old Malakpet | Old Malakpet, Nh 9 |
| hyderabad | Padmarao Nagar | Padmarao Nagar, Hyderabad-Karimnagar Highway |
| hyderabad | Puppalaguda | Puppalguda |
| hyderabad | Rajendra Nagar | Rajendra Nagar, Outer Ring Road |
| hyderabad | Ramachandrapuram | Ramachandra Puram |
| hyderabad | Saroornagar | Saroor Nagar |
| hyderabad | Serilingampally | Serilingampalle |
| hyderabad | Trimalgherry | Trimulgherry |
| hyderabad | Vanasthalipuram | Vanasthalipuram, Nh 9 |
| pune | Ambegaon Budruk | Ambegaon Bk |
| pune | Hinjawadi | Hinjawadi Village, Hinjewadi |
| pune | Lohegaon | Lohgaon |
| pune | Sus Gaon | Sus |
| pune | Yerawada | Yerwada |
