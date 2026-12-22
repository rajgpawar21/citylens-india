import json, glob, math
def test_buy_exports_are_consistent():
    files = glob.glob("web/data/*/buy.json"); assert files
    for f in files:
        d = json.load(open(f)); assert d["years"] == sorted(d["years"])
        for a in d["areas"]:
            for yr, e in a["p"].items():
                ps = e.get("2") or e.get("a")
                if "yl" in e:
                    assert abs(e["yl"] - 12 * e["r2"] / (ps * d["sqft2"]) * 100) < 0.02, (f, a["name"], yr)
                    assert 0.3 < e["yl"] < 15, (f, a["name"], yr, e["yl"])
                for k in ("a", "1", "2", "3"):
                    if k in e: assert 500 < e[k] < 150000
