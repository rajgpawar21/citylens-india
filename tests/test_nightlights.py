import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr"]
def test_open_nightlights_for_four_cities():
    for c in CITIES:
        d = json.load(open(ROOT / f"web/data/{c}/nightlights.json")); p = d["pooled"]
        assert p["years"][0] == 1992 and p["years"][-1] == 2025 and len(p["chen"]) == len(p["years"]) and len(p["li"]) == len(p["years"])
        assert any(v for v in p["li"]) and any(v for v in p["chen"]) and len(p["monthly_2026"]) >= 9
        assert "CC BY" in d["source"] and d["districts"]
def test_constituency_nightlights_stay_in_restricted_folder():
    for c in CITIES:
        f = ROOT / f"web/data/{c}/restricted/nightlights.json"
        if f.exists():
            r = json.load(open(f)); assert r["acs"] and "NC-SA" in r["source"]
            assert all(len(a["chen"]) == len(a["years"]) for a in r["acs"])
        assert "acs" not in json.load(open(ROOT / f"web/data/{c}/nightlights.json"))
