import json, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_news as bn


def test_parse_and_classify_fixture(tmp_path):
    items = bn.parse_rss((ROOT / "tests/fixtures/news_pune.xml").read_text())
    assert len(items) == 5 and items[0]["source"] == "Example Times" and not items[0]["title"].endswith("Times")
    assert bn.classify("Cooking festival in Baner")[0] is None
    assert bn.classify("New SEZ approved near Hinjewadi")[0] == "sez"
    assert bn.classify("IT park expansion near metro station")[0] == "it_hub"   # employment anchors outrank transit when both appear


def test_build_places_dedupes_and_scores(tmp_path):
    import datetime as dt
    res = bn.build({"pune": bn.parse_rss((ROOT / "tests/fixtures/news_pune.xml").read_text())}, dt.date(2026, 12, 19))
    p = res["cities"]["pune"]; assert len(p["items"]) == 3          # duplicate headline merged, irrelevant item dropped
    cat = {c["name"]: c["index"] for c in p["catalyst"]}
    assert cat["Hinjewadi"] > cat["Kharadi"] > 0 > cat["Wagholi"]   # IT hub fresh > older metro; withdrawn SEZ is negative
    assert all(-100 <= v <= 100 for v in cat.values())
    old = bn.build({"pune": [{"title": "Hinjewadi SEZ opens", "url": "u", "source": "s", "date": "2024-01-01"}]}, dt.date(2026, 12, 19))
    assert not old["cities"]["pune"]["items"]                       # older than keep_days is dropped


def test_shipped_news_file_valid():
    d = json.loads((ROOT / "web/data/news.json").read_text())
    assert set(d["cities"]) == set(bn.CFG["cities"])
    for c in d["cities"].values():
        for i in c["items"]: assert i["url"].startswith("http") and set(i) >= {"title", "url", "source", "date", "topic"}


def test_digest_ranks_by_impact_and_window(tmp_path):
    import datetime as dt, news_digest as nd
    today = dt.date(2026, 12, 19)
    data = bn.build({"pune": bn.parse_rss((ROOT / "tests/fixtures/news_pune.xml").read_text())}, today)
    rows, mv = nd.rank(data, today, days=14)
    assert [r["topic"] for r in rows][0] == "it_hub" and len(rows) == 2      # the September metro item is outside the window
    assert rows[0]["impact"] > rows[1]["impact"]
    sub, md, hh = nd.render(rows, mv, today, 14)
    assert "Hinjewadi" in md and "<ol>" in hh and "Wagholi" in hh


def test_relevance_gate_drops_other_cities_and_national_items():
    import datetime as dt
    t = dt.date(2026, 12, 19); mk = lambda title: {"title": title, "url": "u", "source": "s", "date": "2026-12-18"}
    pool = [mk("Siemens leases 2.44 lakh sq ft for GCC in Pune"), mk("GCCs to sustain India office demand in 2027"), mk("Leh airport new terminal opened"), mk("Hyderabad Metro secures loan")]
    res = bn.build({"hyderabad": pool, "pune": pool, "prayagraj": pool}, t)["cities"]
    assert [i["title"] for i in res["hyderabad"]["items"]] == ["Hyderabad Metro secures loan"]
    assert [i["title"] for i in res["pune"]["items"]] == ["Siemens leases 2.44 lakh sq ft for GCC in Pune"]
    assert not res["prayagraj"]["items"]


def test_noise_dupes_and_ambiguous_names():
    import datetime as dt
    t = dt.date(2026, 12, 19); mk = lambda title: {"title": title, "url": "u", "source": "s", "date": "2026-12-18"}
    res = bn.build({"pune": [mk("Pune Metro ticketing outage crowds stations"), mk("MahaMetro surveys metro link from Kalyani Nagar to Pune airport"), mk("MahaMetro surveys 3KM metro link from Kalyani Nagar to Pune Airport"), mk("Pune IT park near Hinjewadi expands")]}, t)["cities"]["pune"]
    assert len(res["items"]) == 2 and not any("outage" in i["title"] for i in res["items"])
    assert bn.is_noise("Metro services briefly affected after person enters tracks")


def test_same_story_different_words_and_incident_items():
    import datetime as dt
    t = dt.date(2026, 12, 19); mk = lambda title, d="2026-12-17": {"title": title, "url": "u", "source": "s", "date": d}
    res = bn.build({"pune": [mk("TCS leases four floors at Wagholi IT park in Pune"), mk("TCS signs long-term Wagholi IT park lease Pune"), mk("Falling cement damages a car near Baner metro construction Pune"), mk("Driver escapes unhurt as material falls at Baner Metro site Pune"), mk("Pune IT park lease at Wagholi expands", "2026-11-01")]}, t)["cities"]["pune"]
    assert len(res["items"]) == 2 and not any("car" in i["title"].lower() for i in res["items"])   # the later Wagholi item is a separate story (weeks apart)


def test_archive_is_append_only(tmp_path):
    import datetime as dt, build_news as b
    it = lambda t, d: {"title": t, "url": "https://x/" + t.replace(" ", ""), "source": "S", "date": d, "topic": "metro", "weight": 0.9, "places": [{"name": "Baner"}]}
    b.archive_update({"pune": [it("Metro line two opens in Baner", "2026-12-01")]}, dt.date(2026, 12, 2), tmp_path)
    b.archive_update({"pune": [it("Metro line two opens in Baner", "2026-12-01"), it("Airport terminal expansion cleared", "2026-12-10")]}, dt.date(2026, 12, 11), tmp_path)
    b.archive_update({"pune": []}, dt.date(2027, 6, 1), tmp_path)   # an empty or capped run never removes anything
    d = json.loads((tmp_path / "pune.json").read_text()); assert d["n"] == 2 and [i["date"] for i in d["items"]] == ["2026-12-10", "2026-12-01"] and d["items"][0]["first_seen"] == "2026-12-11"


def test_digest_future_section(tmp_path, monkeypatch):
    import datetime as dt, news_digest as nd
    d = tmp_path / "web/data/pune"; d.mkdir(parents=True)
    (d / "future_planned.json").write_text(json.dumps({"items": [{"name": "Old park", "stage": "approved", "added": "2026-01-01", "sources": []}, {"name": "New park", "stage": "approved", "added": "2027-01-02", "sources": [{"u": "http://x"}]}]}))
    (d / "future_feed.json").write_text(json.dumps({"items": [{"title": "Tender X", "source": "Pune Metro", "kind": "tender", "link": "http://t", "first_seen": "2027-01-03"}]}))
    monkeypatch.setattr(nd, "ROOT", tmp_path)
    fut = nd.future_items(dt.date(2027, 1, 4), 14)
    assert [r["title"] for r in fut] == ["New park", "Tender X"]
