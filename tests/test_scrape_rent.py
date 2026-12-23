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
def test_recaptcha_script_in_body_is_not_a_block(monkeypatch):
    import io, urllib.request
    class R(io.BytesIO):
        headers = {}
        def __enter__(self): return self
        def __exit__(self, *a): pass
    page = b"<html><head><title>2 BHK for rent</title><script src='https://www.google.com/recaptcha/api.js'>captcha</script></head><body>ok</body></html>"
    monkeypatch.setattr(urllib.request, "urlopen", lambda *a, **k: R(page)); s._blocked.clear(); s._last.clear()
    assert s.get("https://web.archive.org/web/2020id_/https://housing.com/rent/x", 0.01) is not None and "web.archive.org" not in s._blocked


def test_old_nobroker_page_without_rupee_sign_is_parsed():
    """Pre-2019 NoBroker pages say 'for Rs 12,000' (no rupee sign): the rent is read from the URL slug or the title. These were all rejected as 'no rent' before, which is why 2016-2018 looked empty."""
    url = "http://www.nobroker.in/property/1-BHK-apartment-for-rent-in-Chinchwad-pune-for-rs-12000/ff80818152ab68e60152ad369d49190a/detail"
    html = "<html><head><title>1 BHK in Chinchwad near Near IDBI for Rs 12,000 available immediately | Mumbai | nobroker.in</title></head><body>x</body></html>"
    d = s.parse_listing(url, html); assert d["rent"] == 12000 and d["bhk"] == 1 and d["city"] == "pune" and d["locality"].lower().startswith("chinchwad") and s.valid(d, "pune")
    d2 = s.parse_listing(url, "<html><title>no price here</title></html>"); assert d2["rent"] == 12000   # slug alone is enough


def test_housing_price_trend_page_is_parsed():
    html = ("<div>Avg. Price / Sqft</div><div>₹4,947</div><div>-2.46</div><div>Y-o-Y</div><div>Price Range / Sqft</div><div>₹2,551</div> - <div>₹14,800</div>"
            "<a>See <!-- -->185<!-- --> Properties</a><h1>Property Rates in DSK Vishwa, Dhayari, Pune - 2019</h1>")
    u = "https://housing.com/price-trends/dsk_vishwa_dhayari_pune-P2uuikd3edqt05mfu"
    d = s.parse_trend(u, html)
    assert (d["psf"], d["yoy"], d["lo"], d["hi"], d["nprops"], d["city"]) == (4947, -2.46, 2551, 14800, 185, "pune") and s.valid_trend(d, "pune")
    assert s.slug_info(u) == (0, "dsk_vishwa_dhayari")
