"""Add sourced growth-area corridors for Prayagraj to config/corridors/prayagraj.yaml (idempotent), then run scripts/build_corridors.py prayagraj.
Choice of areas: Prayagraj Master Plan 2031 coverage in The Realty Today (14 Sep 2025) names Naini, Jhunsi, Phaphamau and Rajrooppur as suburbs and says commercial use is allowed on 42 major roads (up from 29).
Rajrooppur has no OpenStreetMap place node in the extract, so it is not drawn. Geometry: short spines from the OSM place nodes (Naini 81.8591,25.3927; Jhunsi 81.9138,25.4281; Phaphamau 81.8563,25.5288) along the
nearest main road direction; approximate, half width 2 km. Ganga Expressway text adds the India TV News real-estate piece (25 May 2026): prices about Rs 7,900-8,000 per sq ft, experts expect 20-40% rise (opinion, not a forecast we endorse).
Jhansi: the BIDA Master Plan 2045 (62,599 acres, 33 villages of Jhansi tehsil; Indian Masterminds 16 Dec 2026, NBM&CW 3 Jun 2026) does not publish village names in the sources read, so no corridor is drawn for it."""
import yaml
from pathlib import Path
P = Path(__file__).resolve().parents[1] / "config/corridors/prayagraj.yaml"
MP = "Prayagraj Master Plan 2031 as reported by The Realty Today (14 Sep 2025): commercial use allowed on 42 major roads (29 under the 2021 plan); "
NEW = [
    ("naini", "Naini (south bank, industrial and residential)", "Master-plan suburb", [[81.8450, 25.4100], [81.8591, 25.3927], [81.8660, 25.3720]], MP + "Naini is named among the suburbs. Spine through the Naini place node in OpenStreetMap, approximate."),
    ("jhunsi", "Jhunsi (east of the Sangam)", "Master-plan suburb", [[81.8800, 25.4350], [81.9138, 25.4281], [81.9450, 25.4200]], MP + "Jhunsi is named among the suburbs. Spine through the Jhusi place node in OpenStreetMap, approximate."),
    ("phaphamau", "Phaphamau (north, Lucknow road)", "Master-plan suburb", [[81.8560, 25.5000], [81.8563, 25.5288], [81.8500, 25.5600]], MP + "Phaphamau is named among the suburbs. Spine through the Phaphamau place node in OpenStreetMap, approximate."),
]
d = yaml.safe_load(P.read_text()); cs = [c for c in d["corridors"] if c["id"] not in {n[0] for n in NEW}]
for c in cs:
    if c["id"] == "osm_ganga_expressway":
        c["public"] = "Highway corridor drawn from OpenStreetMap road geometry (ODbL). India TV News (25 May 2026): Prayagraj property averages about Rs 7,900-8,000 per sq ft, with industry experts expecting a 20-40% rise as the Ganga Expressway (Meerut to Prayagraj) opens; the expert expectation is opinion, not our estimate. A band along the road, not a market-growth assessment."
d["corridors"] = cs + [{"id": i, "name": n, "type": t, "spine": s, "half_width_km": 2.0, "public": p} for i, n, t, s, p in NEW]
d["sources"]["masterplan"] = "The Realty Today, Prayagraj Master Plan 2031 (14 Sep 2025); India TV News (25 May 2026)"
P.write_text(yaml.safe_dump(d, sort_keys=False, allow_unicode=True))
