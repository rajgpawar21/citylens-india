# Locality name merges

One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in traveltime/localities.py; config/locality_aliases.json for forced merges).
A village core (Aundh Gaon, Baner Gaon ...) is never merged into the urban locality, and names whose prices differ by more than 1.5x (each with 10+ listings) are kept apart.

| city | kept name | merged names |
|---|---|---|
| bengaluru | Arekere | Arakere |
| bengaluru | B Narayanapura | B Narayanapura, Mahadevapura |
| bengaluru | BTM Layout | Btm Layout |
| bengaluru | Banashankari 3Rd Stage | Stage 3Rd Banashankari |
| bengaluru | Banashankari Stage I | Banashankari 1St Stage |
| bengaluru | Bellandur | Bellandur, Outer Ring Road |
| bengaluru | Bikasipura | Bikasipura, Kanakapura Road |
| bengaluru | Binnipete | Binny Pete |
| bengaluru | Block 1St Koramangala | 1St Block Koramangala |
| bengaluru | Block 9Th Jayanagara | Jayanagar 9Th Block |
| bengaluru | CV Raman Nagar | Cv Raman Nagar |
| bengaluru | Challaghatta | Challaghatta, Airport Road |
| bengaluru | Chikkabanavara | Chikbanavara |
| bengaluru | Chinnapanna Halli | Chinnappanahalli |
| bengaluru | Chokkanahalli | Chokkanahalli, Thanisandra Main Road |
| bengaluru | Devanahalli | Devannahalli |
| bengaluru | Devarachikkana Halli | Devarachikkanahalli, Devarachiknahalli |
| bengaluru | Doddakallasandra | Doddakallasandra, Konanakunte |
| bengaluru | Doddakannelli | Doddakannalli |
| bengaluru | Doddanekkundi | Doddanakundi |
| bengaluru | Domlur, Domlur | Domlur Domlur |
| bengaluru | Electronic City Phase 2 | Electronic City Phase Ii |
| bengaluru | Electronics City Phase 1 | Phase 1 Electronics City |
| bengaluru | Garudachar Palya, Mahadevapura | Garudacharpalya |
| bengaluru | HSR Layout | Hsr Layout |
| bengaluru | Harlur | Haralur |
| bengaluru | Immadihalli, Whitefield | Immadihalli |
| bengaluru | Itpl | Itpl, Whitefield |
| bengaluru | Ittamadu, Banashankari, Outer Ring Road | Ittamadu |
| bengaluru | J P Nagar | Jp Nagar |
| bengaluru | Jagadish Nagar, Kaggadasapura | Jagadish Nagar |
| bengaluru | Jakkuru Layout, Jakkuru | Jakkuru Layout Jakkuru |
| bengaluru | Jalahalli | Jalahalli, Jalahalli, Outer Ring Road |
| bengaluru | Jayamahal | Jayamahal, Jayamahal |
| bengaluru | Jeevanbheemanagar | Jeevan Bima Nagar |
| bengaluru | Jp Nagar 9Th Phase | Phase 9Th Jp Nagar |
| bengaluru | K R Puram | Kr Puram |
| bengaluru | Kaggadasapura | Kaggadasapura, Indira Nagar |
| bengaluru | Kalasipalayam | Kalasipalyam |
| bengaluru | Kamakshipalya | Kamakshipalya, Outer Ring Road |
| bengaluru | Kartik Nagar | Karthik Nagar |
| bengaluru | Katamnallur | Kattamanallur |
| bengaluru | Kaval Byrasandra | Kaval Bairasandra |
| bengaluru | Kumaraswamy Layout | Kumaraswamy Layout, Kumaraswamy Layout |
| bengaluru | Kundalahalli | Kundalahalli, Brookefield |
| bengaluru | Lingarajapuram | Lingarajapuram, Lingarajapuram, Hennur Main Road |
| bengaluru | Lottegollahalli | Lottegollahalli, Rmv Extension Stage 2, Outer Ring Road |
| bengaluru | Madivala | Madiwala |
| bengaluru | Mahalakshmipuram Layout, Mahalakshmipuram | Mahalakshmipuram Layout Mahalakshmipuram |
| bengaluru | Mallathahalli | Mallathahalli, Outer Ring Road |
| bengaluru | Malleshpalya, Kaggadasapura | Malleshpalya |
| bengaluru | Malleshwaram | Malleswaram |
| bengaluru | Manjunatha Nagar-Bagalakunte, Bagalakunte | Manjunatha Nagar Bagalakunte Bagalakunte |
| bengaluru | Munnekollal | Munnekolala |
| bengaluru | Nagarbhavi | Naagarabhaavi |
| bengaluru | Nagavara | Nagawara |
| bengaluru | Nayandahalli | Nayanda Halli |
| bengaluru | Panduranga Nagar | Panduranga Nagar, Bannerghatta Main Road |
| bengaluru | Pulikeshi Nagar | Pulkeshi Nagar |
| bengaluru | Raghuvanahalli Bangalore City Municipal Corporation Layout | Raghuvanahalli City Municipal Corporation Layout |
| bengaluru | Ramagondanahalli-Whitefield, Whitefield | Ramagondanahalli Whitefield Whitefield |
| bengaluru | Rbi Layout, J P Nagar | Rbi Layout |
| bengaluru | Richards Town | Richards Town, Richards Town |
| bengaluru | Richmond Town | Richmond Town, Richmond Town |
| bengaluru | Sampangiram Nagar | Sampangi Rama Nagar |
| bengaluru | Sanjaynagar | Sanjayanagara |
| bengaluru | Sheshadripuram | Seshadripuram |
| bengaluru | Singasandra | Singasandra, Hosur Road |
| bengaluru | Tc Palya | T C Palya |
| bengaluru | Thubarahalli | Thubarahalli, Whitefield |
| bengaluru | Thyagaraja Nagar, Basavanagudi | Thyagaraja Nagar |
| bengaluru | Ulsoor | Halasuru |
| bengaluru | Vajarahalli | Vajarahalli Vajarahalli |
| bengaluru | Victoria Layout | Victoria Layout, Victoria Layout, Victoria Road |
| bengaluru | Vijayanagar | Vijaya Nagar |
| bengaluru | Vimanapura | Vimanapura, Airport Road |
| bengaluru | Yelachenahalli, Kumaraswamy Layout, Kanakapura Road | Yelachenahalli |
| bengaluru | Yemalur | Yemalur, Bellandur |
| bengaluru | Yeshwanthpur | Yeshwantpur, Yeswanthpur |
| delhi_ncr | Arjun Nagar, Safdarjung Enclave | Arjun Nagar |
| delhi_ncr | Chhattarpur | Chattarpur, Chhatarpur |
| delhi_ncr | Dwarka | Dwarka Delhi |
| delhi_ncr | Greater Kailash I | Greater Kailash 1 |
| delhi_ncr | Greater Kailash Ii | Greater Kailash 2 |
| delhi_ncr | Maidangarhi | Maidan Garhi |
| delhi_ncr | Moti Nagar, Kirti Nagar | Moti Nagar |
| delhi_ncr | Neeti Bagh | Niti Bagh |
| delhi_ncr | Pitampura | Pitam Pura |
| delhi_ncr | Rajpur Khurd Extension, Rajpur | Rajpur Khurd Extension Rajpur |
| delhi_ncr | Sarita Vihar | Sarita Vihar, Mathura Road |
| delhi_ncr | Sat Bari | Satbari |
| delhi_ncr | Sector 12 Dwarka | Dwarka Sector 12 |
| delhi_ncr | Sector 13 Dwarka | Dwarka Sector 13 |
| delhi_ncr | Sector 150 | Sector 150 Noida |
| delhi_ncr | Sohna Road Gurgaon | Sohna Road |
| hyderabad | Abids | Abids, Nh 7 |
| hyderabad | Alwal | Alwal Secunderabad |
| hyderabad | Ameerpet | Ameerpet, Nh 9 |
| hyderabad | Banjara Hills | Banjara Hills, Nh 9 |
| hyderabad | Basheer Bagh | Basheer Bagh, Nh 7 |
| hyderabad | Begumpet | Begampet |
| hyderabad | Boduppal | Boduppal, Nh 2 2 |
| hyderabad | Bolarum | Bollaram |
| hyderabad | Chandanagar | Chanda Nagar, Chandanagar, Nh 9 |
| hyderabad | Chikoti Gardens | Chikoti Gardens, Begumpet |
| hyderabad | Chintal | Chinthal |
| hyderabad | Dd Colony | Dd Colony, Amberpet |
| hyderabad | Dilsuknagar | Dilsukh Nagar, Dilsukhnagar |
| hyderabad | Erragadda | Erragadda, Nh 9 |
| hyderabad | Financial District, Nanakram Guda | Financial District |
| hyderabad | Gandamguda | Gandhamguda, Bairagiguda |
| hyderabad | Gandi Maisamma | Gandi Maisamma, Outer Ring Road, Gandimaisamma |
| hyderabad | Ghatkesar, Nh 2 2 | Ghatkesar |
| hyderabad | Gopanpally | Gopanapalli, Gopanpalle |
| hyderabad | Gundlapochampalli | Gundlapochampally, Outer Ring Road |
| hyderabad | Habsiguda | Habsiguda, Nh 2 2 |
| hyderabad | Hafeezpet | Hafeezpet, Nh 9 |
| hyderabad | Himayath Nagar | Himayat Nagar, Himayatnagar |
| hyderabad | Hitech City | Hi Tech City, Hitec City |
| hyderabad | Hyder Nagar | Hyder Nagar, Nh 9 |
| hyderabad | Hydershakote | Hyder Shah Kote, Chevella Road |
| hyderabad | Isnapur | Isnapur, Outer Ring Road |
| hyderabad | Karmanghat | Kharmanghat |
| hyderabad | Kavadiguda | Kavadiguda, Nh 7 |
| hyderabad | Khairatabad | Khairtabad |
| hyderabad | Kismatpur | Kismatpur, Outer Ring Road |
| hyderabad | Kokapet | Kokapet, Outer Ring Road |
| hyderabad | Kollur | Kollur, Outer Ring Road |
| hyderabad | Kompally | Kkompally |
| hyderabad | Kowkoor | Kowkoor Secunderabad, Kowkur |
| hyderabad | Kukatpally Housing Board Colony | Kukatpally Housing Board Colony, Nh 9 |
| hyderabad | Lakdikapul | Lakdikapul, Nh 9 |
| hyderabad | Lb Nagar | L B Nagar, LB Nagar, Lb Nagar, Nh 9 |
| hyderabad | Madeenaguda | Madinaguda, Madinaguda, Hafeezpet, Nh 9 |
| hyderabad | Malakpet | Malakpet, Nh 9 |
| hyderabad | Malkajgiri | Malkajgiri Secunderabad |
| hyderabad | Manchirevula | Manchirevula, Outer Ring Road |
| hyderabad | Mansoorabad | Mansoorabad, Nh 9 |
| hyderabad | Medchal | Medchal Secunderabad |
| hyderabad | Mehdipatnam | Mehadipatnam |
| hyderabad | Mettuguda | Mettuguda Secunderabad |
| hyderabad | Miyapur | Miyapur, Nh 9 |
| hyderabad | Moosapet | Moosapet, Nh 9 |
| hyderabad | Nalagandla | Nallagandla, Nallagandla, Serilingampally |
| hyderabad | Nanakramguda | Nanakaramguda, Nanakram Guda |
| hyderabad | Narsingi | Narsingi, Outer Ring Road |
| hyderabad | New Bowenpally | New Bowenpally, Nh 7 |
| hyderabad | Old Malakpet, Nh 9 | Old Malakpet |
| hyderabad | Padmarao Nagar | Padmarao Nagar, Hyderabad-Karimnagar Highway |
| hyderabad | Panjagutta | Punjagutta |
| hyderabad | Pocharam | Pocharam, Nh 2 2 |
| hyderabad | Pragathi Nagar | Pragathi Nagar, Kukatpally, Pragathinagar, Pragati Nagar |
| hyderabad | Puppalaguda | Puppalguda |
| hyderabad | Quthbullapur | Quthbullapur, Nh 7 |
| hyderabad | Rajendra Nagar | Rajendra Nagar, Outer Ring Road |
| hyderabad | Ramachandrapuram | Ramachandra Puram |
| hyderabad | Ramanthapur, Nh 2 2 | Ramanthapur |
| hyderabad | Ramnaresh Nagar, Hyder Nagar | Ramnaresh Nagar |
| hyderabad | Redhills | Red Hills, Lakdikapul, Nh 7 |
| hyderabad | Safilguda | Safilguda, Secunderabad |
| hyderabad | Sanath Nagar | Sanath Nagar, Nh 9 |
| hyderabad | Saroornagar | Saroor Nagar, Saroornagar, Nh 9 |
| hyderabad | Serilingampally | Serilingampalle |
| hyderabad | Suchithra | Suchitra |
| hyderabad | Tarnaka | Tarnaka Secunderabad |
| hyderabad | Tilak_Nagar | Tilak Nagar |
| hyderabad | Toli Chowki | Tolichowk |
| hyderabad | Trimalgherry | Trimulgherry |
| hyderabad | Uppal | Uppal, Nh 2 2 |
| hyderabad | Upperpally | Upparpally |
| hyderabad | Vittal Rao Nagar | Vittal Rao Nagar, Hitech City |
| hyderabad | Yapral | Yapral Secunderabad |
| hyderabad | Yousufguda | Yousufguda, Nh 9 |
| pune | Ambegaon Budruk | Ambegaon Bk |
| pune | Balewadi Phata | Balewadi Phata, Baner |
| pune | Bhawani Peth | Bhavani Peth, Kasba Peth |
| pune | Bhugaon | Bhugaon, Bavdhan |
| pune | Blue Ridge Town Pune | Blue Ridge Town |
| pune | Bopodi | Bopodi, Old Mumbai Pune-Highway |
| pune | Bund Garden | Bund Garden, Sangamvadi |
| pune | Charholi Budruk | Charholi Bk |
| pune | Chinchwad | Chinchwad, Pimpri Chinchwad |
| pune | Dahanukar Colony | Dahanukar Colony, Kothrud |
| pune | Dapodi | Dapodi, Pimpri Chinchwad |
| pune | Deccan Gymkhana | Deccan Gymkhana, F C Road |
| pune | Dhayari Phata | Dhayari Phata Dhayari, Dhayari Phata, Dhayari |
| pune | Gultekdi | Gultekadi |
| pune | Hinjawadi | Hinjewadi |
| pune | Karve Nagar | Karvenagar |
| pune | Kasarwadi | Kasarwadi, Pimpri Chinchwad |
| pune | Kaspate Vasti | Kaspate Wasti |
| pune | Kharadi Gaon, Kharadi | Kharadi Gaon Kharadi |
| pune | Kondhwa Budruk | Kondhwa Bk |
| pune | Lohegaon | Lohgaon |
| pune | Lulla Nagar | Lullanagar |
| pune | Manik Baug, Anand Nagar | Manik Baug |
| pune | Manjari Bk | Manjri Bk, Manjri Manjri Budruk |
| pune | Market Yard | Market Yard, Gultekdi |
| pune | Marunji | Marunji, Hinjawadi |
| pune | Model Colony, Shivaji Nagar | Model Colony |
| pune | Nerhe | Narhe |
| pune | Old Sangvi | Old Sangvi, Pimpri Chinchwad |
| pune | Panchawati, Pashan | Panchawati |
| pune | Pimple Gurav | Pimple Gurav, Pimpri Chinchwad |
| pune | Pimple Nilakh | Pimple Nilakh, Pimpri Chinchwad |
| pune | Pimple Saudagar | Pimple Saudagar, Pimpri Chinchwad |
| pune | Punawale | Punawale, Pimpri Chinchwad |
| pune | Rambaug Colony | Rambaug Colony, Kothrud |
| pune | Ravet | Ravet, Pimpri Chinchwad |
| pune | Sahakar Nagar | Sahakarnagar |
| pune | Sanewadi, Aundh | Sanewadi |
| pune | Shaniwar Peth | Shaniwar Peth, Narayan Peth |
| pune | Shivaji Nagar | Shivajinagar |
| pune | Thergaon | Thergaon, Pimpri Chinchwad |
| pune | Vadgaon Budruk | Vadgaon Bk |
| pune | Vadgaon Budruk | Wadgaon Bk |
| pune | Vishal Nagar | Vishal Nagar, Pimpri Chinchwad |
| pune | Vishrantwadi | Vishrantwadi, Airport Road |
| pune | Wadachi Wadi | Wadachi Wadi, Undri |
| pune | Yerawada | Yerwada |
| pune | Yewalewadi | Yewalewadi, Katraj |

## Kept apart (village cores and price-contradicting names)

| city | name | kept apart from | evidence |
|---|---|---|---|
| bengaluru | Agara Village | village core kept apart from Agara | name rule (Gaon / Village) |
| bengaluru | Basaveshwara Nagar | kept apart from Basaveshwar Nagar | price x1.52 |
| bengaluru | Chansandra | kept apart from Channasandra | price x2.14 |
| bengaluru | Cooke Town, Cooke Town | kept apart from Cooke Town | price x2.29 |
| bengaluru | Ganganagar | kept apart from Ganga Nagar | price x4.24 |
| bengaluru | Gunjur Village | village core kept apart from Gunjur | name rule (Gaon / Village) |
| bengaluru | Hoodi, Hoodi | kept apart from Hoodi | price x3.02 |
| bengaluru | Horamavu Agara, Hormavu | kept apart from Horamavu Agara | price x1.67 |
| bengaluru | Indiranagar | kept apart from Indira Nagar | price x2.28 |
| bengaluru | Mallasandra Village, T Dasarahalli | village core kept apart from Mallasandra | name rule (Gaon / Village) |
| bengaluru | Marathahalli Village, Marathahalli | village core kept apart from Marathahalli | name rule (Gaon / Village) |
| bengaluru | Nagavara Village, Nagavara | village core kept apart from Nagavara | name rule (Gaon / Village) |
| bengaluru | Nagavara Village, Nagavara | village core kept apart from Nagavara, Nagawara | name rule (Gaon / Village) |
| bengaluru | Rachenahalli, Thanisandra | kept apart from Rachenahalli | price x2.05 |
| bengaluru | Stage 2Nd Banashankari | kept apart from Banashankari Stage Ii | price x1.96 |
| bengaluru | Vajarahalli Village | village core kept apart from Vajarahalli, Vajarahalli Vajarahalli, Vajarahalli, Vajarahalli | name rule (Gaon / Village) |
| bengaluru | Vajarahalli Village | village core kept apart from Vajarahalli, Vajarahalli, Vajarahalli | name rule (Gaon / Village) |
| bengaluru | Vajarahalli, Vajarahalli | kept apart from Vajarahalli | price x1.94 |
| bengaluru | Yamare Village | village core kept apart from Yamare | name rule (Gaon / Village) |
| delhi_ncr | Mundka Village | village core kept apart from Mundka | name rule (Gaon / Village) |
| hyderabad | Alkapur Township, Manikonda, Outer Ring Road | kept apart from Alkapur Township | price x1.70 |
| hyderabad | Patighanpur, Outer Ring Road | kept apart from Patighanpur | price x1.51 |
| hyderabad | Somajiguda, Nh 9 | kept apart from Somajiguda | price x1.88 |
| hyderabad | Suraram Village | village core kept apart from Suraram | name rule (Gaon / Village) |
| pune | Aundh Gaon, Aundh | village core kept apart from Aundh | name rule (Gaon / Village) |
| pune | Balewadi Gaon, Balewadi | village core kept apart from Balewadi | name rule (Gaon / Village) |
| pune | Baner Gaon, Baner | village core kept apart from Baner | name rule (Gaon / Village) |
| pune | Chinchwad Gaon, Pimpri Chinchwad | village core kept apart from Chinchwad | name rule (Gaon / Village) |
| pune | Chinchwad Gaon, Pimpri Chinchwad | village core kept apart from Chinchwad, Chinchwad, Pimpri Chinchwad | name rule (Gaon / Village) |
| pune | Sus Gaon | village core kept apart from Sus | name rule (Gaon / Village) |
| pune | Wadgaon Bk | kept apart from Vadgaon Budruk | price x1.64 |
| pune | Wanawadi Gaon | village core kept apart from Wanwadi | name rule (Gaon / Village) |
| pune | Yerawada, Airport Road | kept apart from Yerawada | price x2.49 |
