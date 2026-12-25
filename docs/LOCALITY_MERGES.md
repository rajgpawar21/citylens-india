# Locality name merges

One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in `traveltime/localities.py`, preferred spellings in `config/locality_aliases.json`). Merged places keep every year of history from all spellings.

A merge needs: within 1.5 km, the same name by sound (vowels, h, y, doubled letters, case and spacing ignored; Stage II = 2nd Stage; Village / Secunderabad / city suffixes and text after a comma dropped), and the same numbers and block letters. Sector 12 is never merged with Sector 13.

| City | Kept as | Merged spellings |
|---|---|---|
| bengaluru | Arekere | Arakere |
| bengaluru | BTM Layout | Btm Layout |
| bengaluru | Banashankari Stage I | Banashankari 1St Stage |
| bengaluru | CV Raman Nagar | Cv Raman Nagar |
| bengaluru | Chikkabanavara | Chikbanavara |
| bengaluru | Chinnapanna Halli | Chinnappanahalli |
| bengaluru | Devanahalli | Devannahalli |
| bengaluru | Devarachikkana Halli | Devarachikkanahalli |
| bengaluru | Doddakannelli | Doddakannalli |
| bengaluru | Doddanekkundi | Doddanakundi |
| bengaluru | Electronic City Phase 2 | Electronic City Phase 2, Electronic City, Electronic City Phase Ii |
| bengaluru | Ganga Nagar | Ganganagar |
| bengaluru | Gunjur | Gunjur Village |
| bengaluru | HSR Layout | Hsr Layout |
| bengaluru | Harlur | Haralur |
| bengaluru | J P Nagar | JP Nagar, Jp Nagar |
| bengaluru | Jeevanbheemanagar | Jeevan Bima Nagar |
| bengaluru | K R Puram | KR Puram, Kr Puram |
| bengaluru | Kalasipalayam | Kalasipalyam |
| bengaluru | Kartik Nagar | Karthik Nagar |
| bengaluru | Madivala | Madiwala |
| bengaluru | Malleshwaram | Malleswaram |
| bengaluru | Munnekollal | Munnekolala |
| bengaluru | Nagavara | Nagawara |
| bengaluru | Nayandahalli | Nayanda Halli |
| bengaluru | New Thippasandra | New Tippasandra |
| bengaluru | Sampangiram Nagar | Sampangi Rama Nagar |
| bengaluru | Sheshadripuram | Seshadripuram |
| bengaluru | Tc Palya | T C Palya |
| bengaluru | Ulsoor | Halasuru |
| bengaluru | Vijayanagar | Vijaya Nagar |
| bengaluru | Yeshwanthpur | Yeshwantpur |
| delhi_ncr | Arjun Nagar | Arjun Nagar, Safdarjung Enclave |
| delhi_ncr | Chhattarpur | Chattarpur, Chhatarpur |
| delhi_ncr | Dwarka | Dwarka Delhi |
| delhi_ncr | Dwarka Sector 13 | Sector 13 Dwarka |
| delhi_ncr | Greater Kailash I | Greater Kailash 1 |
| delhi_ncr | Maidangarhi | Maidan Garhi |
| delhi_ncr | Mundka | Mundka Village |
| delhi_ncr | Neeti Bagh | Niti Bagh |
| delhi_ncr | Rajokri | Rajokri Village |
| delhi_ncr | Sat Bari | Satbari |
| delhi_ncr | Sector 12 Dwarka | Dwarka Sector 12 |
| delhi_ncr | Sector 150 | Sector 150 Noida |
| delhi_ncr | Sohna Road Gurgaon | Sohna Road |
| delhi_ncr | South Extension Ii | South Extension 2 |
| hyderabad | Alwal | Alwal Secunderabad |
| hyderabad | Ameerpet | Ameerpet, Nh 9 |
| hyderabad | Beeramguda, Ramachandra Puram, Nh 9 | Beeramguda |
| hyderabad | Begumpet | Begampet |
| hyderabad | Bolarum | Bollaram |
| hyderabad | Chandanagar | Chanda Nagar, Chandanagar, Nh 9 |
| hyderabad | Chintal | Chinthal |
| hyderabad | Dd Colony | Dd Colony, Amberpet |
| hyderabad | Dilsuknagar | Dilsukh Nagar, Dilsukhnagar |
| hyderabad | Financial District | Financial District, Nanakram Guda |
| hyderabad | Gandamguda | Gandhamguda, Bairagiguda |
| hyderabad | Gandi Maisamma | Gandimaisamma |
| hyderabad | Ghatkesar | Ghatkesar, Nh 2 2 |
| hyderabad | Gopanapalli | Gopanpally |
| hyderabad | Himayath Nagar | Himayat Nagar, Himayatnagar |
| hyderabad | Hitech City | Hi Tech City, Hitec City |
| hyderabad | Khairatabad | Khairtabad |
| hyderabad | Kompally | Kkompally |
| hyderabad | Kowkoor | Kowkoor Secunderabad, Kowkur |
| hyderabad | Lb Nagar | L B Nagar, LB Nagar |
| hyderabad | Madeenaguda | Madinaguda, Madinaguda, Hafeezpet, Nh 9 |
| hyderabad | Malkajgiri | Malkajgiri Secunderabad |
| hyderabad | Medchal | Medchal Secunderabad |
| hyderabad | Mehdipatnam | Mehadipatnam |
| hyderabad | Mettuguda | Mettuguda Secunderabad |
| hyderabad | Nallagandla | Nalagandla, Nallagandla, Serilingampally |
| hyderabad | Nanakram Guda | Nanakaramguda, Nanakramguda |
| hyderabad | Old Malakpet | Old Malakpet, Nh 9 |
| hyderabad | Padmarao Nagar | Padmarao Nagar, Hyderabad-Karimnagar Highway |
| hyderabad | Panjagutta | Punjagutta |
| hyderabad | Pragathi Nagar | Pragati Nagar |
| hyderabad | Puppalaguda | Puppalguda |
| hyderabad | Rajendra Nagar | Rajendra Nagar, Outer Ring Road |
| hyderabad | Ramachandrapuram | Ramachandra Puram |
| hyderabad | Saroornagar | Saroor Nagar |
| hyderabad | Serilingampally | Serilingampalle |
| hyderabad | Suchithra | Suchitra |
| hyderabad | Suraram | Suraram Village |
| hyderabad | Tarnaka | Tarnaka Secunderabad |
| hyderabad | Tilak_Nagar | Tilak Nagar |
| hyderabad | Toli Chowki | Tolichowk |
| hyderabad | Trimalgherry | Trimulgherry |
| hyderabad | Upperpally | Upparpally |
| hyderabad | Vanasthalipuram | Vanasthalipuram, Nh 9 |
| hyderabad | Yapral | Yapral Secunderabad |
| pune | Ambegaon Budruk | Ambegaon Bk |
| pune | Dighi | Dighi Gaonthan Dighi |
| pune | Hinjawadi | Hinjawadi Village, Hinjewadi |
| pune | Lohegaon | Lohgaon |
| pune | Sahakar Nagar | Sahakarnagar |
| pune | Sus Gaon | Sus |
| pune | Yerawada | Yerwada |
