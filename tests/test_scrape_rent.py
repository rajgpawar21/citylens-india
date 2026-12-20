import sys; from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import scrape_rent as s
HTML = '<html><meta property="og:title" content="2 BHK for rent in Koramangala at ₹38,000"><body>Semi-furnished <b>₹38,000</b> 1,200 sq.ft</body></html>'
def test_parse_housing():
    d = s.parse_listing("https://housing.com/rent/18505827-1200-sqft-2-bhk-apartment-on-rent-in-koramangala-bengaluru", HTML)
    assert d["bhk"] == 2 and d["sqft"] == 1200 and d["rent"] == 38000 and d["locality"] == "Koramangala" and d["city"] == "bengaluru" and s.valid(d, "bengaluru")
def test_rejects_wrong_city_and_bad_rent():
    d = s.parse_listing("https://housing.com/rent/1-900-sqft-2-bhk-apartment-on-rent-in-kothrud-pune", "<b>₹250</b>")
    assert not s.valid(d, "pune") and not s.valid(d, "bengaluru")
def test_robots_blocks(monkeypatch):
    class R:
        def can_fetch(self, ua, u): return False
    monkeypatch.setitem(s._robots, "housing.com", R()); assert not s.allowed("https://housing.com/rent/x")
def test_parse_nobroker_and_k_rent():
    d = s.parse_listing("https://www.nobroker.in/property/2-bhk-apartment-for-rent-in-koramangala_bangalore/ff8081/detail", "<div>Rent ₹38 K</div>")
    assert d["bhk"] == 2 and d["locality"] == "Koramangala" and d["city"] == "bengaluru" and d["rent"] == 38000
