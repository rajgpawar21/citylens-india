"""Curated market-growth corridors for Delhi NCR -> config/corridors/delhi_ncr.yaml, then run scripts/build_corridors.py delhi_ncr.
Corridor choice and the market facts in `public` come from Anarock's NCR Q1 2026 Residential Market Viewpoints (zones and micro-markets named, quoted rents and rates)
and a Dec 2025 NewsVoir/ANI piece (infrastructure named per corridor; advertorial, so used only for which corridors are discussed). Geometry: road corridors follow the OpenStreetMap
road of that name; area corridors are short spines through OpenStreetMap place anchors and are approximate (band 2 km each side)."""
import sys, yaml
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_osm_extra import osm_spines, ROOT
AN = "Anarock, NCR Q1 2026 Residential Market Viewpoints (zonal)"
ROADS = {
    "dwarka_expressway": ("Dwarka Expressway", "Dwarka Expressway", "Gurugram, emerging premium", 1.8, ["Dwarka Expressway"],
                          f"{AN}: Dwarka Expressway quoted rent 2 BHK Rs 25,000 to 37,000, about Rs 14,000/sq ft, +4% on the quarter; the corridor took 27% of 2025 NCR launches (Cushman and Wakefield via press release)."),
    "golf_course_ext": ("Golf Course Extension Road and SPR belt", "Golf Course Extension Road", "Gurugram, premium", 1.8, ["Golf Course Extension Road"],
                        f"{AN}: Golf Course Extension and Southern Peripheral Road listed in the Gurugram zone; New Gurugram quoted rent 2 BHK Rs 22,000 to 35,000, about Rs 13,300/sq ft, +4% on the quarter."),
    "sohna_road": ("Sohna Road", "Sohna Road", "Gurugram, mid-market", 1.6, ["Sohna Road|Sohnaroad"], f"{AN}: Sohna Road and Sohna listed in the Gurugram zone (62% of NCR launches in the quarter)."),
    "noida_expressway": ("Noida–Greater Noida Expressway", "Noida Expressway and Sector 150", "Noida, IT-office belt", 1.8, ["Noida-Greater Noida Expressway"],
                         f"{AN}: Noida Expressway and Sector 150 named; Sector 150 quoted rent 2 BHK Rs 23,000 to 35,000, about Rs 14,600/sq ft, +2% on the quarter."),
    "yamuna_expressway": ("Yamuna Expressway (Greater Noida)", "Yamuna Expressway", "Greater Noida, airport-linked", 2.0, ["Yamuna Expressway"], f"{AN}: Yamuna Expressway listed in the Greater Noida zone (17% of launches, 19% of sales)."),
    "mg_gurgaon_nh48": ("Delhi–Gurugram Expressway (NH48) and MG Road", "Delhi-Gurugram Expressway", "Gurugram, established core", 1.6, ["Delhi-Gurugram Expressway"], f"{AN}: MG Road and Golf Course Road named in the Gurugram zone (43% of NCR sales)."),
}
AREAS = {   # id: (name, type, spine lon/lat through OSM place anchors, half width, text)
    "greater_noida_west": ("Greater Noida West", "Greater Noida, large-format housing", [[77.4290, 28.5960], [77.4254, 28.6105], [77.4234, 28.6190], [77.4200, 28.6300]], 2.0,
                           f"{AN}: Greater Noida West quoted rent 2 BHK Rs 19,000 to 26,000, about Rs 10,000/sq ft, +3% on the quarter. Spine through the Gaur City anchors in OpenStreetMap (approximate)."),
    "ghaziabad_nh24": ("Ghaziabad east (Vaishali, Vasundhara, Siddharth Vihar, NH-24)", "Ghaziabad, established", [[77.3347, 28.6472], [77.3733, 28.6620], [77.4113, 28.6405]], 2.0,
                       f"{AN}: Indirapuram, Vasundhara, Vaishali, Siddharth Vihar and NH-24 named in the Ghaziabad zone; NH-24 quoted rent 2 BHK Rs 15,000 to 20,500, about Rs 7,000/sq ft, +2%. Spine through OpenStreetMap place anchors (approximate)."),
    "raj_nagar_ext": ("Raj Nagar Extension", "Ghaziabad, mid-market", [[77.4330, 28.6780], [77.4400, 28.6900], [77.4470, 28.7000]], 2.0,
                      f"{AN}: Raj Nagar Extension quoted rent 2 BHK Rs 16,000 to 23,000, about Rs 6,750/sq ft, +4% on the quarter. Spine drawn from the general location (approximate; no OpenStreetMap place anchor)."),
    "knowledge_park": ("Knowledge Park and Pari Chowk (Greater Noida)", "Greater Noida, education and office", [[77.4814, 28.4785], [77.5030, 28.4640]], 2.0,
                       "Knowledge Park corridor named for growing office and educational activity (ANI/NewsVoir press release, Dec 2025; promotional). Pari Chowk listed in the Greater Noida zone by Anarock. Spine through the Knowledge Park III anchor (approximate)."),
}
if __name__ == "__main__":
    sp = osm_spines("delhi_ncr", [v[4][0] for v in ROADS.values()], roads=("motorway", "trunk", "primary", "secondary"), clip={"Sohna Road|Sohnaroad": (76.98, 28.24, 77.12, 28.45)}); items = []
    for k, (name, short, typ, hw, names, public) in ROADS.items():
        if names[0] not in sp: print("no OSM geometry for", name); continue
        items.append({"id": k, "name": name, "type": typ, "spine": sp[names[0]], "half_width_km": hw, "public": public})
    for k, (name, typ, spine, hw, public) in AREAS.items(): items.append({"id": k, "name": name, "type": typ, "spine": spine, "half_width_km": hw, "public": public})
    (ROOT / "config/corridors/delhi_ncr.yaml").write_text(yaml.safe_dump({"city": "delhi_ncr", "sources": {"anarock": "https://websitemedia.anarock.com/media/NCR_Q1_2026_Residential_Market_Viewpoints_fdadfa9e4a.pdf", "anarock_dwarka": "https://websitemedia.anarock.com/media/Dwarka_Expressway_Micro_Market_Report_f0a36b2d33.pdf", "theprint": "https://theprint.in/ani-press-releases/connectivity-push-fuels-rise-of-high-potential-micro-markets-across-ncr/2944136/", "osm": "OpenStreetMap contributors, ODbL (road geometry and place anchors)"}, "corridors": items}, sort_keys=False, allow_unicode=True)); print(len(items), "corridors")
