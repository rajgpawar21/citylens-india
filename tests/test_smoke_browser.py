import functools, http.server, threading
from pathlib import Path
import pytest
pw = pytest.importorskip("playwright.sync_api")
ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def server():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT / "web")); h.log_message = lambda *a, **k: None
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start(); yield f"http://127.0.0.1:{s.server_address[1]}"; s.shutdown()


@pytest.mark.parametrize("city,rent", [("pune", "actual"), ("bengaluru", "gap"), ("hyderabad", "actual"), ("delhi_ncr", "actual"), ("prayagraj", None), ("jhansi", None)])
def test_city_loads_without_errors(server, city, rent):
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch()
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city={city}" + (f"&rent={rent}" if rent else "")); pg.wait_for_timeout(2500)
        assert pg.evaluate("!!document.getElementById('geoGroup')"), "city geography group missing"
        pg.evaluate("GE.wOn = true; GE.sOn = !!GE.slums; requestDraw()"); pg.wait_for_timeout(500)
        if rent: assert pg.evaluate("RT.on === true"), "Rents tab did not activate"
        b.close(); assert not errs, errs
