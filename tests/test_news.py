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
