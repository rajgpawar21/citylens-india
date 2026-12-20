"""Extra layers: provenance, licence gate, restricted files never tracked."""
import json, subprocess
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
REG = json.load(open(ROOT / "config/geodata_registry.json"))["layers"]
RESTRICTED = {"noncommercial", "unverified"}
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr", "prayagraj", "jhansi"]
tracked = lambda: subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split()


def test_restricted_layers_are_not_tracked():
    pol = json.load(open(ROOT / "config/release_policy.json"))
    bad = [f for f in tracked() if "/restricted/" in f]
    assert not bad or pol["allow_restricted_layers_in_site"], bad[:3]


def test_restricted_dir_is_gitignored():
    pol = json.load(open(ROOT / "config/release_policy.json"))
    assert pol.get("allow_restricted_layers_in_site") or "web/data/*/restricted/" in (ROOT / ".gitignore").read_text()   # owner may allow them in main (private repo); otherwise they must stay ignored


def test_every_restricted_layer_is_in_a_tier_the_check_knows():
    for n, l in REG.items():
        assert l["tier"] in {"open", "share_alike"} | RESTRICTED, n
        if l["tier"] in RESTRICTED: assert l["terms_verified"] is False, n
        if "NC" in l["licence"]: assert l["tier"] == "noncommercial", n
        if l["licence"] == "Unspecified" or "not an open licence" in l["licence"]: assert l["tier"] == "unverified", n


def test_public_points_layers_name_open_sources():
    for c in CITIES:
        for l in json.load(open(ROOT / f"web/data/{c}/points.json"))["layers"]:
            if l.get("ext"):
                assert l["ext"] in REG and REG[l["ext"]]["tier"] not in RESTRICTED, (c, l["id"])
                assert l["licence"] and l["source"], (c, l["id"])


def test_public_extra_tables_name_open_sources():
    n = 0
    for c in CITIES:
        p = ROOT / f"web/data/{c}/extra.json"
        if p.exists():
            d = json.load(open(p)); n += 1
            for k, src in d["ext"].items(): assert REG[src]["tier"] not in RESTRICTED, (c, k)
    assert n == len(CITIES)


def test_new_layers_have_sha_records():
    src = json.load(open(ROOT / "config/geodata_sources.json"))
    for n, l in REG.items():
        if l["tier"] in {"open", "share_alike"} and l["kind"] in ("points", "raster_points", "table") and any((ROOT / f"web/data/{c}/points.json").exists() for c in l["cities"]):
            assert n in src, n


def test_overture_credit_present_in_attribution():
    t = (ROOT / "ATTRIBUTION.md").read_text()
    assert "Overture" in t and "Foursquare" in t


def test_coverage_doc_is_current():
    r = subprocess.run(["python3", "scripts/build_coverage.py", "--check"], cwd=ROOT)
    assert r.returncode == 0, "run python scripts/build_coverage.py"


def test_osm_corridors_are_labelled_and_bounded():
    import numpy as np
    for c in ("prayagraj", "jhansi"):
        d = json.load(open(ROOT / f"web/data/{c}/corridors.json")); v = sum(json.load(open(ROOT / f"web/data/{c}/cells.json"))["valid"])
        osm = [k for k in d["corridors"] if k["id"].startswith("osm_")]; cur = [k for k in d["corridors"] if not k["id"].startswith("osm_")]
        assert d["corridors"] and all(k["type"] == "Highway corridor (OSM)" and "not a market-growth" in k["public"] for k in osm), c
        assert all("approximate" in k["public"] and ("Master Plan" in k["public"] or "(" in k["public"]) for k in cur), c   # curated corridors must cite a source and admit approximate geometry
        assert all(3 <= len(k["cells"]) <= 0.25 * v for k in d["corridors"]), c


def test_delhi_corridors_are_curated_and_sourced():
    d = json.load(open(ROOT / "web/data/delhi_ncr/corridors.json")); v = sum(json.load(open(ROOT / "web/data/delhi_ncr/cells.json"))["valid"])
    assert len(d["corridors"]) >= 8 and "anarock" in d["sources"]
    assert all(3 <= len(k["cells"]) <= 0.25 * v and "Anarock" in k["public"] or "Knowledge Park" in k["public"] for k in d["corridors"])
    assert any("approximate" in k["public"] for k in d["corridors"]), "approximate spines must say so"


def test_hyderabad_listings_have_sources_and_valid_rows():
    d = json.load(open(ROOT / "web/data/hyderabad/rent_listings.json"))
    assert len(d["rows"]) > 5000 and set(r[6] for r in d["rows"]) <= set(d["sources"])
    assert all(r[2] in (1, 2, 3) and 2000 <= r[3] <= 500000 for r in d["rows"])


def test_pune_slum_ward_counts():
    d = json.load(open(ROOT / "web/data/pune/slum_wards.json"))
    assert len(d["slum_wards"]) == 14 and len(d["slum_prabhags"]) == 76 and d["slum_zones"]
    for w in d["slum_wards"]: assert 0 < w["slum_share"] < 100 and w["slum_pop"] < w["pop"], w["n"]
    tot = sum(w["slum_pop"] for w in d["slum_wards"]) / sum(w["pop"] for w in d["slum_wards"])
    assert 0.2 < tot < 0.35 and "Public Domain" in d["licence"]
