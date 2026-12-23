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


def test_rent_surface_survives_smooth_colours(server):
    """Regression: with 'Smooth colours' on, the cells are drawn on a small off-screen canvas; the rent surface must still land on the real canvas, at the same place and strength."""
    import io
    from PIL import Image
    def coloured(png):
        im = Image.open(io.BytesIO(png)).convert("RGB").crop((380, 80, 1000, 700)); px = list(im.getdata())
        return sum(1 for r, g, b in px if max(r, g, b) - min(r, g, b) > 60) / len(px)
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch()
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1100, "height": 760}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune&rent=actual&rb=2&ry=2025&rv=surface"); pg.wait_for_timeout(3000); pg.evaluate("document.getElementById('welcome').hidden = true")
        off = coloured(pg.screenshot()); pg.evaluate("document.getElementById('smooth').click()"); pg.wait_for_timeout(1200); on = coloured(pg.screenshot())
        b.close()
    assert not errs, errs
    assert off > 0.05, "surface not drawn at all"
    assert 0.6 < on / off < 1.6, (off, on)


def test_building_intelligence_workspace_four_cities(server):
    """Buildings is a separate tab; all four city grids and both display modes render without JS errors."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch()
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1280, "height": 850}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune"); pg.wait_for_timeout(1800)
        if not pg.locator("#welcome").evaluate("(e) => e.hidden"):
            pg.locator("#welcomeOk").click()
        pg.locator('#tabs [data-k="buildings"]').click()
        pg.wait_for_timeout(2200)
        pg.locator("#welcome").evaluate("(e) => e.hidden = true")
        assert not pg.locator("#buildingView").evaluate("(e) => e.hidden")
        assert pg.locator("#biMapCanvas .bi-grid > i").count() > 500
        assert "100 m" in pg.locator("#biResolution").inner_text()
        shots = ROOT / "artifacts" / "building-preview"
        shots.mkdir(parents=True, exist_ok=True)
        for city in ["pune", "delhi_ncr", "hyderabad", "bengaluru"]:
            if city != "pune":
                pg.locator("#biCity").select_option(city); pg.wait_for_timeout(1600)
            assert pg.locator("#biMapCanvas .bi-grid > i").count() > 500, city
            pg.locator("#biMode").select_option("2d"); pg.wait_for_timeout(350)
            pg.screenshot(path=str(shots / f"{city}-2d.png"), full_page=True)
            if city == "pune":
                pg.locator("#biMode").select_option("3d"); pg.wait_for_timeout(500)
                assert "is-3d" in (pg.locator("#biMapCanvas .bi-grid").get_attribute("class") or "")
                assert pg.locator("#biMapCanvas .bi-grid > i").first.evaluate("(e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0")
                pg.screenshot(path=str(shots / "pune-3d.png"), full_page=True)
                pg.locator("#biMode").select_option("2d")
        pg.locator('[data-bi-overlay="sez"]').uncheck(); pg.wait_for_timeout(200)
        assert not errs, errs
        b.close()
