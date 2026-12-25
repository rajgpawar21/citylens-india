"""One place, one name: no city's data files may hold two spellings of the same locality (Hinjawadi / Hinjewadi ...). Fix with scripts/dedupe_localities.py."""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT))
from traveltime.localities import same_name, clusters
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]


def test_matcher_merges_spellings_not_neighbours():
    for a, b in [("Hinjawadi", "Hinjewadi"), ("Hinjawadi", "Hinjawadi Village"), ("BTM Layout", "Btm Layout"), ("Dilsukh Nagar", "Dilsukhnagar"), ("Banashankari Stage I", "Banashankari 1St Stage"), ("Hitec City", "Hi Tech City")]:
        assert same_name(a, b), (a, b)
    for a, b in [("Sector 12", "Sector 13"), ("Block A", "Block D"), ("Phase 1 Kphb", "Phase 6 Kphb"), ("Baner", "Baner Road"), ("Wakad", "Wagholi"), ("Banashankari Stage I", "Banashankari Stage Ii")]:
        assert not same_name(a, b), (a, b)


def test_no_spelling_variants_left():
    left = []
    for c in CITIES:
        for f, key in (("buy", "areas"), ("rent.full", "areas"), ("prices", "points")):
            p = ROOT / f"web/data/{c}/{f}.json"
            if not p.exists(): continue
            A = json.load(open(p)).get(key, [])
            for g in clusters([(a["name"], a["x"], a["y"]) for a in A]):
                if len(g) > 1: left.append((c, f, [A[i]["name"] for i in g]))
    assert not left, f"unmerged spellings (run scripts/dedupe_localities.py): {left[:5]}"


def test_hinjawadi_is_one_place_with_full_history():
    B = [a for a in json.load(open(ROOT / "web/data/pune/buy.json"))["areas"] if a["name"].lower().startswith("hinj")]
    assert [a["name"] for a in B] == ["Hinjawadi"] and len(B[0]["p"]) >= 5


def test_compare_has_living_standard_for_hinjawadi():
    L = {x["name"]: x for x in json.load(open(ROOT / "web/data/compare.json"))["cities"]["pune"]["localities"]}
    assert "sol" in L["Hinjawadi"]["m"]
