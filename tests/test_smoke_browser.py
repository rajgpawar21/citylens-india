import json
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
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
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
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1100, "height": 760}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune&rent=actual&rb=2&ry=2025&rv=surface"); pg.wait_for_timeout(3000); pg.evaluate("document.getElementById('welcome').hidden = true")
        off = coloured(pg.screenshot()); pg.evaluate("document.getElementById('smooth').click()"); pg.wait_for_timeout(1200); on = coloured(pg.screenshot())
        b.close()
    assert not errs, errs
    assert off > 0.05, "surface not drawn at all"
    assert 0.6 < on / off < 1.6, (off, on)


@pytest.mark.parametrize("city", ["pune", "bengaluru", "hyderabad", "delhi_ncr"])
def test_buildings_tab_opens_and_extrudes(server, city):
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1280, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        diag = []; pg.on("console", lambda m: diag.append("console:" + m.type + ":" + m.text[:160])); pg.on("crash", lambda: diag.append("PAGE CRASHED")); pg.on("requestfailed", lambda r: diag.append("failed:" + r.url[:140])); pg.on("response", lambda r: diag.append(f"http{r.status}:" + r.url[:140]) if r.status >= 400 else None)
        pg.goto(f"{server}/?city={city}"); pg.wait_for_timeout(3000)
        pg.evaluate("document.getElementById('welcome').hidden = true")
        try:   # slow runners: selecting the tab before the building data has loaded is ignored, so select again until the map is ready
            for _ in range(90):
                pg.evaluate("if (!BD.ready) selectTab('buildings')")
                if pg.evaluate("!!BD.ready"): break
                pg.wait_for_timeout(1000)
            pg.wait_for_function("BD.ready", timeout=5000)
        except Exception: raise AssertionError("buildings never ready; state=%s; diag=%s; errs=%s" % (pg.evaluate("[!!BD.data, BD.city, !!BY.data, !!RT.data, !!S.vec, !!S.meta, S.meta && S.meta.key, typeof S.loading !== 'undefined' ? S.loading : null]"), diag[:14], errs[:5]))
        assert pg.evaluate("BD.data && BD.data.n > 3000 && BD.ready"), "Buildings data or map did not load"
        assert pg.evaluate("document.body.classList.contains('bd-on') && !document.getElementById('buildSec').hidden")
        assert pg.evaluate("document.querySelector('.tab.on').dataset.k") == "buildings"
        pg.evaluate("bdSetMode('3d')"); pg.wait_for_timeout(800)
        assert pg.evaluate("BD.map.getLayoutProperty('bd-ext','visibility')") == "visible" and pg.evaluate("BD.map.getLayoutProperty('bd-fill','visibility')") == "none"
        for k in ("height", "fsi", "volume", "growth", "floors", "coverage"):
            pg.evaluate(f"BD.metric='{k}'; bdApply()"); assert pg.evaluate("document.querySelectorAll('#bdMetric button').length") >= 4
        pg.evaluate("selectTab('composite')"); pg.wait_for_timeout(500)
        assert pg.evaluate("!document.body.classList.contains('bd-on')"), "map did not switch back to the main canvas"
        b.close(); assert not errs, errs


@pytest.mark.parametrize("city", ["pune", "bengaluru", "hyderabad", "delhi_ncr"])
def test_studio_tab_renders_every_family_and_covers_every_tab(server, city):
    """The Studio discovers its measures and highlight layers from the loaded data; every explorer tab must be covered (or explicitly exempt)."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1280, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city={city}"); pg.wait_for_timeout(3000)
        pg.wait_for_function("BY.data && BD.data", timeout=90000)   # slow runners: wait for the purchase and building data before opening the Studio
        pg.evaluate("document.getElementById('welcome').hidden = true; selectTab('studio')"); pg.wait_for_function("ST.ready && ST.reg", timeout=20000); pg.wait_for_timeout(1500)
        try: pg.wait_for_function("stUnc().length === 0", timeout=30000)   # slow runners (CI) finish loading the buy / building data after the Studio first opens
        except Exception: pass
        assert pg.evaluate("stUnc()") == [], "tabs with nothing in the Studio: add a family in web/studio.js or list the tab in ST_NO_MAP"
        assert pg.evaluate("document.body.classList.contains('st-on') && !document.getElementById('studioSec').hidden")
        assert "How to use the Studio" in pg.inner_text("#studioSec")
        for fam in pg.evaluate("ST.reg.fams.map(f => f.id)"):
            pg.evaluate(f"(() => {{ const f = stFam('{fam}'), pk = stPick(f), m = pk.m; ST.rec = {{...stDefault(), f: {{fam: f.id, key: m.key, yi: pk.yi}}, ov: ST.reg.ovs.slice(0, 3).map(o => o.id), emph: true, names: true}}; stRefresh(true) }})()")
            pg.wait_for_timeout(800)
            assert pg.evaluate("ST.map.getSource('st-d')._data.features.length") > 5, fam
        assert len(pg.evaluate("ST.reg.ovs")) >= 5
        h = pg.evaluate("stHash()"); pg.evaluate("ST.rec = stDefault()"); pg.evaluate(f"location.hash = {h!r}; stFromHash()")
        assert pg.evaluate("ST.rec.emph") is True, "share link did not restore the recipe"
        pg.evaluate("selectTab('composite')"); pg.wait_for_timeout(500)
        assert pg.evaluate("!document.body.classList.contains('st-on')")
        b.close(); assert not errs, errs


def test_compare_tab_two_cities_on_one_ruler(server):
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1200, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune"); pg.wait_for_timeout(2500)
        pg.evaluate("document.getElementById('welcome').hidden = true; selectTab('compare')"); pg.wait_for_function("CP.data && CP.a", timeout=15000); pg.wait_for_timeout(500)
        assert CP_CITIES(pg) >= 4, "compare data should cover four cities"
        assert pg.evaluate("document.querySelectorAll('.cp-row').length") >= 10
        pg.evaluate("CP.b = {city: 'delhi_ncr', name: CP.data.cities.delhi_ncr.localities[0].name}; cpRender()")
        assert pg.evaluate("CP.a.city !== CP.b.city") and "clearly higher" in pg.inner_text(".cp-sum")
        b.close(); assert not errs, errs


def CP_CITIES(pg): return pg.evaluate("Object.keys(CP.data.cities).length")


@pytest.mark.parametrize("city", ["pune", "hyderabad", "delhi_ncr"])
def test_four_top_tabs_and_city_specific_data_points(server, city):
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1280, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city={city}"); pg.wait_for_timeout(2500)
        pg.evaluate("document.getElementById('welcome').hidden = true")
        assert pg.evaluate("[...document.querySelectorAll('#tabs .tab.grp')].map(b => b.innerText.trim())") == ["Explore", "Prices", "Land", "Tools", "Future"]
        pg.evaluate("selectTab('rents')"); pg.wait_for_timeout(800)
        assert pg.evaluate("[...document.querySelectorAll('#subtabs button')].map(b => b.innerText)") == ["Rents", "Buy"]
        # Data points lists only this city's own layers (Delhi flood and localities must not leak into other cities)
        ids = lambda c: {l["id"] for l in json.load(open(ROOT / "web" / "data" / c / "points.json"))["layers"]}
        only_elsewhere = set().union(*(ids(c) for c in ("pune", "bengaluru", "hyderabad", "delhi_ncr") if c != city)) - ids(city)
        shown = set(pg.evaluate("dpLayers().map(l => l.id)"))
        assert not (shown & only_elsewhere), shown & only_elsewhere
        b.close(); assert not errs, errs


def test_compare_headline_score(server):
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune"); pg.wait_for_timeout(2500); pg.evaluate("selectTab('compare')"); pg.wait_for_timeout(2000)
        assert pg.locator(".cp-hl").count() == 2
        assert pg.locator(".cp-hl").first.inner_text().strip()[:1].isdigit()
        b.close(); assert not errs, errs


@pytest.mark.parametrize("city", ["pune", "hyderabad"])
def test_surface_mix_view(server, city):
    """Buildings tab > Surface mix: the map switches to the fabric cells, every metric draws, a locality tap selects a cell, and switching back restores the satellite grid."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1200, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city={city}"); pg.wait_for_timeout(2500); pg.evaluate("document.getElementById('welcome').hidden = true"); pg.evaluate("selectTab('buildings')"); pg.wait_for_timeout(2000)
        n_sat = pg.evaluate("BD.data.n"); pg.click("#fbView button[data-v=fab]"); pg.wait_for_timeout(1500)
        assert pg.evaluate("BD.gj.features.length") == pg.evaluate("FB.data.cells.length")
        for k in ["bui", "str", "oth", "wat", "gre", "far", "ope", "mix"]:
            pg.click(f"#fbMetric button[data-v={k}]"); pg.wait_for_timeout(600)
        pg.click(".fbloc >> nth=0"); pg.wait_for_timeout(800); assert pg.evaluate("BD.sel") is not None
        pg.click("#fbView button[data-v=sat]"); pg.wait_for_timeout(1000); assert pg.evaluate("BD.gj.features.length") == n_sat
        b.close(); assert not errs, errs


@pytest.mark.parametrize("size", [(390, 844), (360, 780), (320, 568)])
def test_phone_layout(server, size):
    """Phones: bottom tab bar, draggable bottom sheet that snaps, no sideways scroll, data-points filter works, more menu opens."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        ctx = b.new_context(viewport={"width": size[0], "height": size[1]}, is_mobile=True, has_touch=True); pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune"); pg.wait_for_timeout(3000); pg.evaluate("document.getElementById('welcome').hidden = true")
        assert pg.evaluate("document.body.classList.contains('mob')")
        nav = pg.evaluate("(() => { const r = document.getElementById('tabs').getBoundingClientRect(); return [r.bottom, r.top, getComputedStyle(document.getElementById('tabs')).position]; })()")
        assert nav[2] == "fixed" and abs(nav[0] - size[1]) < 2, nav
        for k in ["peek", "half", "full", "hidden"]:
            pg.evaluate(f"mbGo('{k}', false)"); pg.wait_for_timeout(100); h = pg.evaluate("document.getElementById('panel').getBoundingClientRect().height")
            assert (k != "full" or h > size[1] * 0.6) and (k != "hidden" or h < 60), (k, h)
        pg.evaluate("mbGo('half', false)")
        for g in ["prices", "land", "tools", "explore"]:
            pg.click(f"#tabs .tab[data-g={g}]"); pg.wait_for_timeout(900)
            assert pg.evaluate("document.documentElement.scrollWidth") <= size[0], g
        pg.click("#dataBtn"); pg.wait_for_timeout(300); n0 = pg.evaluate("document.querySelectorAll('#dataList .dtog:not([hidden])').length")
        pg.fill("#dataFilter", "metro"); pg.wait_for_timeout(200); n1 = pg.evaluate("document.querySelectorAll('#dataList .dtog:not([hidden])').length"); assert 0 < n1 < n0
        pg.click(".pop-x >> nth=0"); pg.wait_for_timeout(200); assert pg.evaluate("document.getElementById('dataMenu').hidden")
        pg.click("#moreBtn"); assert not pg.evaluate("document.getElementById('moreMenu').hidden")
        b.close(); assert not errs, errs


def test_commercial_property_row(server):
    """Prices > Rent/Buy get a Property row; Office takes over the panel with listing-based figures, Residential restores the old panel; no row for cities without data."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1100, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune&rent=actual"); pg.wait_for_timeout(3000)
        assert pg.evaluate("!document.getElementById('cmType').hidden")
        pg.evaluate("document.querySelector('#cmType button[data-t=office]').click()"); pg.wait_for_timeout(600)
        assert pg.evaluate("document.getElementById('rentSec').hidden && !document.getElementById('cmSec').hidden")
        assert pg.evaluate("document.querySelectorAll('#cmList li').length") >= 10
        pg.evaluate("document.querySelector('#subtabs button[data-k=buy]').click()"); pg.wait_for_timeout(600)
        assert pg.evaluate("cmKind()") == "sale" and pg.evaluate("document.querySelectorAll('#cmList li').length") >= 10
        pg.evaluate("document.querySelector('#cmType button[data-t=res]').click()"); pg.wait_for_timeout(500)
        assert pg.evaluate("!document.getElementById('buySec').hidden && document.getElementById('cmSec').hidden")
        pg.goto(f"{server}/?city=prayagraj"); pg.wait_for_timeout(2000)
        assert pg.evaluate("!document.getElementById('cmType') || document.getElementById('cmType').hidden")
        b.close(); assert not errs, errs


def test_explore_commercial_pov(server):
    """Explore has Residential | Commercial POV; Commercial swaps the Overall score for a fundamentals-only commercial one and restores cleanly."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1100, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune"); pg.wait_for_timeout(3000)
        assert pg.evaluate("!document.getElementById('povRow').hidden")
        a = pg.evaluate("P.comp[7].reduce((x, y) => x + y, 0)")
        pg.evaluate("document.querySelector('#povRow button[data-p=com]').click()"); pg.wait_for_timeout(600)
        assert pg.evaluate("document.querySelectorAll('#comSl .sl').length") == 5 and pg.evaluate("P.comp[7].reduce((x, y) => x + y, 0)") != a
        pg.evaluate("document.querySelector('#povRow button[data-p=res]').click()"); pg.wait_for_timeout(600)
        assert abs(pg.evaluate("P.comp[7].reduce((x, y) => x + y, 0)") - a) < 1e-3
        b.close(); assert not errs, errs


def test_explore_insights_tab(server):
    """Explore order is Overall, Corridors, Insights, Jobs, Metro, Living standard, ...; Insights follows the POV with a few measures; POV row only on Overall/Corridors/Insights."""
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1100, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city=pune"); pg.wait_for_timeout(3000)
        assert pg.evaluate("[...document.querySelectorAll('#subtabs button')].map(b => b.dataset.k)") == ["composite", "corridors", "insights", "ing"]
        for k in ["work", "metro", "sol"]:
            pg.evaluate(f"selectTab('{k}')"); pg.wait_for_timeout(400)
            assert pg.evaluate("document.getElementById('povRow').hidden"), k
            assert pg.evaluate("document.querySelector('#subtabs button.on').dataset.k") == "ing" and pg.evaluate("[...document.querySelectorAll('#ingRow button')].map(b => b.dataset.k)") == ["work", "metro", "sol"]
        pg.evaluate("document.querySelector('#subtabs button[data-k=composite]').click()"); pg.wait_for_timeout(400)
        pg.evaluate("document.querySelector('#povRow button[data-p=com]').click()"); pg.wait_for_timeout(500)
        pg.evaluate("document.querySelector('#subtabs button[data-k=ing]').click()"); pg.wait_for_timeout(500)
        assert pg.evaluate("[...document.querySelectorAll('#ingRow button')].map(b => b.dataset.k)") == ["hubs", "catch", "metro", "work"] and pg.evaluate("activeTab()") == "hubs"
        for k in ["catch", "hubs"]:
            pg.evaluate(f"document.querySelector('#ingRow button[data-k={k}]').click()"); pg.wait_for_timeout(400)
            assert pg.evaluate("document.getElementById('povRow').hidden"), k
        pg.evaluate("document.querySelector('#subtabs button[data-k=composite]').click()"); pg.wait_for_timeout(400)
        pg.evaluate("document.querySelector('#povRow button[data-p=res]').click()"); pg.wait_for_timeout(400)
        pg.evaluate("document.querySelector('#subtabs button[data-k=insights]').click()"); pg.wait_for_timeout(600)
        try: pg.wait_for_function("document.querySelectorAll('#insM button').length >= 2", timeout=20000)   # slow shared runners
        except Exception: pass
        assert pg.evaluate("!document.getElementById('povRow').hidden") and pg.evaluate("[...document.querySelectorAll('#insM button')].map(b => b.dataset.m)") == ["hyield", "hprice"]
        pg.evaluate("document.querySelector('#povRow button[data-p=com]').click()"); pg.wait_for_timeout(600)
        assert pg.evaluate("[...document.querySelectorAll('#insM button')].map(b => b.dataset.m)") == ["cyield", "cprem", "shopoff", "gap"] and pg.evaluate("document.querySelectorAll('#insList li').length") >= 10
        pg.evaluate("document.querySelector('#subtabs button[data-k=composite]').click()"); pg.wait_for_timeout(500)
        assert pg.evaluate("document.getElementById('insSec').hidden && !document.getElementById('viewSec').hidden === false")
        pg.goto(f"{server}/?city=bengaluru"); pg.wait_for_timeout(2500)
        assert pg.evaluate("document.querySelector('#subtabs button[data-k=insights]').disabled")
        b.close(); assert not errs, errs


def test_app_works_offline_and_updates_itself(tmp_path):
    """Installable app: the stamped site is cached by its service worker, opens with the network off, and a new build id replaces the old cache."""
    import shutil, subprocess, sys
    site = tmp_path / "site"; shutil.copytree(ROOT / "web", site, ignore=shutil.ignore_patterns("news_archive"))
    subprocess.run([sys.executable, str(ROOT / "scripts/build_sw.py"), "--dir", str(site), "--build", "t1"], check=True, capture_output=True)
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(site)); h.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        ctx = b.new_context(); pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{srv.server_address[1]}/?city=pune"); pg.wait_for_function("navigator.serviceWorker.controller", timeout=30000); pg.wait_for_timeout(12000)   # worker takes over, then saves the city
        ctx.set_offline(True); pg.reload(); pg.wait_for_function("typeof S !== 'undefined' && S.vec && S.meta && RT.data", timeout=30000)
        assert pg.title().startswith("CityLens") and errs == []
        ctx.set_offline(False)
        sw = (site / "sw.js").read_text().replace('const BUILD = "t1"', 'const BUILD = "t2"'); (site / "sw.js").write_text(sw)
        pg.evaluate("PWA.reg.update()"); pg.wait_for_function("caches.keys().then(k => k.includes('shell-t2') && !k.includes('shell-t1'))", timeout=30000)
        b.close()
    srv.shutdown()


@pytest.mark.parametrize("city", ["pune", "bengaluru"])
def test_future_tab_opens_shows_disclaimer_and_slider(server, city):
    with pw.sync_playwright() as p:
        try: b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
        except Exception as e: pytest.skip(f"no browser: {e}")
        pg = b.new_page(viewport={"width": 1280, "height": 800}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{server}/?city={city}"); pg.wait_for_timeout(3000); pg.evaluate("document.getElementById('welcome').hidden = true")
        pg.evaluate("selectTab('future')"); pg.wait_for_function("FU.doc && document.getElementById('fuDisc')", timeout=60000)
        assert "Don't read these years as construction dates" in pg.evaluate("document.getElementById('fuDisc').innerText")
        pg.wait_for_function("FU.ready && FU.map.getSource('fu-pts')", timeout=60000)
        n26 = pg.evaluate("FU.map.getSource('fu-pts')._data.features.length"); pg.evaluate("FU.year = 2016; fuDraw(false)"); n16 = pg.evaluate("FU.map.getSource('fu-pts')._data.features.length")
        assert n26 > n16 > 0 and not errs and pg.evaluate("!!FU.map.getLayer('fu-pts')")   # a bad paint expression aborts the draw after the source is added
        pg.evaluate("FU.year = 2026; fuDraw(false); fuRender()")
        if city in ("pune", "bengaluru", "hyderabad"): assert pg.evaluate("document.querySelectorAll('#fuTop li').length === 10 && !!document.getElementById('fuPlay')")   # top-10 growth areas and the play button
        nmaj = pg.evaluate("FU.map.getSource('fu-pts')._data.features.length"); pg.evaluate("FU.major = false; fuDraw(false)"); assert pg.evaluate("FU.map.getSource('fu-pts')._data.features.length") > nmaj   # major-only is the default
        pg.evaluate("FU.major = true; fuDraw(false)")
        if city == "pune":
            pg.evaluate("FU.year = 2027; fuDraw(false)"); assert pg.evaluate("FU.plan && FU.plan.items.length >= 5 && FU.map.getSource('fu-pts')._data.features.some(f => f.properties.plan === 1)")
            assert pg.evaluate("FU.map.getLayer('fu-tp') && FU.map.getSource('fu-tp')._data.features.length >= 20 && FU.map.getSource('fu-tl')._data.features.length >= 5")   # Pune Metro tenders placed by name
            pg.evaluate("FU.year = 2023; fuDraw(false)"); assert pg.evaluate("FU.map.getSource('fu-tp')._data.features.every(f => f.properties.y <= 2023)")
        b.close()
