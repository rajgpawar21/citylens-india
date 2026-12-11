"""Collate every price label we hold into one long table: data/master/master_prices.csv (open tiers, committed)
and data/master/master_prices_full.csv (all tiers, git-ignored: includes copyrighted and unlicensed-listing rows).

One row = one observation. Classes: flat_rent, flat_buy, land_buy, land_lease, comm_lease, comm_buy.
Columns: city, locality, lat, lon, asset_class, metric, unit, value, value_low, value_high, period, year, basis,
         source_id, licence_tier, quality, imputed, impute_method, notes
Gap filling (stage 2) only ever adds rows flagged imputed=1 with the method named; it never overwrites an observation.
Usage: python scripts/build_master.py [--irs ../india-realestate-signals] [--listings DIR_WITH_*_rent.csv]
"""
import argparse, csv, glob, json, re, statistics as st
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
COLS = "city locality lat lon asset_class metric unit value value_low value_high period year basis source_id licence_tier quality imputed impute_method notes".split()
OPEN = {"gov_public", "crowd_unverified", "own", "public_filing"}
rows = []


def add(**k):
    r = {c: "" for c in COLS}; r.update(k); r.setdefault("imputed", 0)
    r["imputed"] = k.get("imputed", 0)
    if not r["year"] and r["period"]: r["year"] = re.search(r"(20\d\d)", str(r["period"])).group(1)
    rows.append(r)


def rd(p):
    return list(csv.DictReader(l for l in open(p, encoding="utf-8", errors="ignore") if not l.startswith("#")))


def qtr(p):  # 'Q2 2025' -> '2025-Q2'
    m = re.match(r"Q(\d) (\d{4})", p); return f"{m.group(2)}-Q{m.group(1)}" if m else p


def coords():
    d = {}
    for city in ("pune", "bengaluru", "hyderabad"):
        f = ROOT / f"config/external/{city}_prices.csv"
        if f.exists():
            for r in rd(f): d[(city, r["name"].lower())] = (r["lat"], r["lon"])
    return d


def load_irs(irs):
    c = coords()
    f = irs / "data/derived/bengaluru/bengaluru_micro_series.csv"
    if f.exists():
        for r in rd(f):
            ll = c.get(("bengaluru", r["micro_market"].lower()), ("", ""))
            kw = dict(city="bengaluru", locality=r["micro_market"], lat=ll[0], lon=ll[1], period=qtr(r["period"]), source_id="R1", licence_tier="copyright_research", quality="B")
            add(**kw, asset_class="flat_rent", metric="quoted_2bhk_rent_mid", unit="INR/month", value=r["rent_mid"], value_low=r["rent_low"], value_high=r["rent_high"], basis="quoted")
            add(**kw, asset_class="flat_buy", metric="quoted_price", unit="INR/sqft", value=r["price_inr_sf"], basis="quoted")
    for city in ("pune", "hyderabad"):
        f = irs / f"data/derived/tier1/{city}_snapshot.csv"
        if not f.exists(): continue
        for r in rd(f):
            ll = c.get((city, r["micro_market"].lower()), ("", ""))
            kw = dict(city=city, locality=r["micro_market"], lat=ll[0], lon=ll[1], period="2026-Q3", source_id="R1", licence_tier="copyright_research", quality="B")
            add(**kw, asset_class="flat_buy", metric="quoted_price", unit="INR/sqft", value=r["quoted_price_sf"], basis="quoted")
            try:  # rent implied by the quoted gross yield on a 1000 sq ft flat
                add(**kw, asset_class="flat_rent", metric="rent_implied_1000sqft", unit="INR/month", value=round(float(r["quoted_price_sf"]) * 1000 * float(r["yield_1000sf_pct"]) / 100 / 12), basis="derived from quoted yield", notes="derived: price x 1000 sqft x yield / 12")
            except ValueError: pass
    f = irs / "data/derived/karnataka_igr/guidance_micro_market_index.csv"
    if f.exists():
        for r in rd(f):
            kw = dict(city="bengaluru", locality=r["micro_market"], period="2023-24", year="2023", source_id="R2", licence_tier="gov_public", quality="B", basis="guidance value")
            if r["site_median_per_sqm"]: add(**kw, asset_class="land_buy", metric="guidance_site_median", unit="INR/sqm", value=r["site_median_per_sqm"], value_low=r["site_min"], value_high=r["site_max"], notes=f"{r['n_site_rows']} guidance rows")
            if r["apt_median_per_sqft"]: add(**kw, asset_class="flat_buy", metric="guidance_apartment_median", unit="INR/sqft", value=r["apt_median_per_sqft"], notes=f"{r['n_apt_rows']} guidance rows")


def load_bengaluru_rent():
    p = ROOT / "data/rent/bengaluru_places.csv"; a = ROOT / "config/external/bengaluru_rent_areas.csv"
    pl = {(r["kind"], r["name"]): r for r in csv.DictReader(open(p))} if p.exists() else {}
    for r in rd(a):
        q = pl.get(("area", r["area"]), {})
        for b in (1, 2, 3):
            add(city="bengaluru", locality=r["area"], lat=q.get("lat", ""), lon=q.get("lon", ""), asset_class="flat_rent", metric=f"median_{b}bhk_rent", unit="INR/month", value=r[f"rent_{b}bhk"], period="2026-09", year="2026", basis="tenant-reported median", source_id="R3", licence_tier="crowd_unverified", quality="C", notes=f"{r['pins']} pins in the area")
    for r in rd(ROOT / "config/external/bengaluru_rent_societies.csv"):
        if r["rent_2bhk"]:
            q = pl.get(("society", r["society"]), {})
            add(city="bengaluru", locality=r["society"], lat=q.get("lat", ""), lon=q.get("lon", ""), asset_class="flat_rent", metric="society_median_2bhk_rent", unit="INR/month", value=r["rent_2bhk"], period="2026-11", year="2026", basis="tenant-reported median", source_id="R3", licence_tier="crowd_unverified", quality="C", notes=f"area {r['area']}; geo match {q.get('match', 'none')}")


NHB_YOY = {  # NHB RESIDEX national press releases, HPI @ assessment price, city y-o-y %, read from the PDFs on 2026-12-10 (source R4).
    # period = calendar quarter ending; base FY2017-18 until Dec 2025, FY2024-25 from Mar 2026 (YoY is unaffected by rebasing).
    "2022-Q1": {"bengaluru": 2.5, "pune": 0.9, "hyderabad": 11.0, "delhi_ncr": 3.2},
    "2022-Q4": {"bengaluru": 8.0, "pune": 7.2, "hyderabad": 10.2, "delhi_ncr": 1.8},
    "2023-Q3": {"bengaluru": 8.2, "pune": 6.1, "hyderabad": 6.8, "delhi_ncr": 1.8},
    "2025-Q1": {"bengaluru": 13.1, "pune": 6.8, "hyderabad": 4.8, "delhi_ncr": 2.9},
    "2025-Q3": {"bengaluru": 11.3, "pune": 4.6, "hyderabad": 2.6},
    "2025-Q4": {"bengaluru": 12.7, "pune": 3.5, "hyderabad": 3.2},
    "2026-Q1": {"bengaluru": 13.1, "pune": 2.9, "hyderabad": 3.3, "delhi_ncr": -4.3},
}


def load_indices():
    for per, d in NHB_YOY.items():
        for c, y in d.items():
            add(city=c, asset_class="flat_buy", metric="city_yoy_change", unit="%", value=y, period=per, basis="assessment price index (NHB RESIDEX)", source_id="R4", licence_tier="gov_public", quality="A" if c != "delhi_ncr" or per != "2026-Q1" else "C", notes="Delhi 2026-Q1 figure read from a Hindi release and unclear; verify" if (c == "delhi_ncr" and per == "2026-Q1") else "")
    for per, v, y in (("2026-Q2", 117.5, 3.6), ("2026-Q3", 120.5, 5.5)):  # RBI all-India HPI, base 2022-23=100; fiscal Q1/Q2 2026-27 (Apr-Jun, Jul-Sep 2026)
        add(city="india", asset_class="flat_buy", metric="hpi_index_base_2022_23", unit="index", value=v, period=per, basis="registered transactions (RBI HPI, all-India)", source_id="R6", licence_tier="gov_public", quality="A", notes=f"y-o-y {y}%; city series only on RBI DBIE")
    # RBI HPI (registered transactions, old base 2010-11=100) press releases of 2024: y-o-y %, index levels are only on DBIE.
    for city, per, y, note in (("india", "2024-Q1", 4.1, "RBI Q4 FY2023-24"), ("india", "2024-Q2", 3.3, "RBI Q1 FY2024-25"), ("india", "2024-Q3", 4.3, "RBI Q2 FY2024-25"),
                               ("delhi_ncr", "2024-Q2", -1.7, "RBI Q1 FY2024-25: lowest city y-o-y"), ("bengaluru", "2024-Q3", 8.8, "RBI Q2 FY2024-25: highest city y-o-y")):
        add(city=city, asset_class="flat_buy", metric="city_yoy_change_rbi", unit="%", value=y, period=per, basis="registered transactions (RBI HPI)", source_id="R6", licence_tier="gov_public", quality="A", notes=note)
    for c, v, y in (("bengaluru", 140.6, 23.7), ("delhi_ncr", 195.3, 44.4)):
        add(city=c, asset_class="flat_buy", metric="hpi_index_base_2008_09", unit="index", value=v, period="2011-Q4", year="2012", basis="registered transactions (RBI HPI)", source_id="R5", licence_tier="gov_public", quality="A", notes=f"y-o-y {y}% ; FY Q4 2011-12")


MINDSPACE = [  # Mindspace REIT Q4 FY26 earnings presentation (NSE filing 29-Apr-2026), valuation date 31-Mar-2026; leasable area mn sqft, valuation INR mn, cap rate %.
    # Valuation includes under-construction/future development for some assets, so value per sqft is a blended indicator, not a completed-asset price.
    ("hyderabad", "Mindspace Madhapur", 13.8, 168019, 7.75, "p7,20-21,25"), ("hyderabad", "Commerzone Raidurg", 1.8, 25853, 7.75, "p20-21,25"),
    ("hyderabad", "The Square 110 Financial District", 0.8, 7077, None, "p20,25"), ("pune", "Gera Commerzone Kharadi", 3.0, 41816, 7.75, "p20-21,25"),
    ("pune", "Commerzone Yerwada", 1.8, 22354, None, "p20,25"), ("pune", "The Square Nagar Road", 0.8, 10551, None, "p20,25"), ("pune", "Pune IT Building Kalyani Nagar", 0.1, 1482, None, "p20,25"),
]


def load_reit():
    for city, loc, area, val, cap, pg in MINDSPACE:
        kw = dict(city=city, locality=loc, period="2026-Q1", year="2026", source_id="R16", licence_tier="public_filing", quality="B", basis="REIT valuation 31-Mar-2026 (valuer's DCF)")
        add(**kw, asset_class="comm_buy", metric="valuation_per_leasable_sqft", unit="INR/sqft", value=round(val * 1e6 / (area * 1e6)), notes=f"{val} INR mn / {area} mn sqft; blended incl. future development; {pg}")
        if cap: add(**kw, asset_class="comm_buy", metric="cap_rate", unit="%", value=cap, notes=pg)
    add(city="bengaluru", locality="Thanisandra (next to Embassy Manyata)", asset_class="land_buy", metric="valuer_market_value_per_acre", unit="INR mn/acre", value=195, value_low=178, value_high=218, period="2026-Q2", year="2026", basis="REIT land valuation 30-Jun-2026 (market approach, ~0.6 acre, INR 117 mn; reviewer range 107-131 mn)", source_id="R17", licence_tier="public_filing", quality="B", notes="single small parcel; p4,31 of valuation report")
    add(city="hyderabad", locality="Mindspace Madhapur Sundew block", asset_class="comm_lease", metric="in_place_rent", unit="INR/sqft/month", value=75.58, period="2025-Q3", year="2025", basis="REIT in-place rent (30-Sep-2025)", source_id="R16", licence_tier="public_filing", quality="A", notes="p28-31")
    add(city="hyderabad", locality="Mindspace Madhapur Sundew block", asset_class="comm_lease", metric="market_rent_warm_shell", unit="INR/sqft/month", value=105, period="2026-Q1", year="2026", basis="REIT market rent (warm shell)", source_id="R16", licence_tier="public_filing", quality="B", notes="p28-31")


EMBASSY = [  # Embassy REIT Q2 FY27 supplementary databook, as of 30-Sep-2026 (p7 portfolio, p19 valuation). city, asset, msf, in-place, market rent INR/sqft/month, GAV INR mn, cap %
    ("bengaluru", "Embassy Manyata", 17.2, 98, 107, 266519, 7.75), ("bengaluru", "Embassy TechVillage", 9.7, 91, 107, 167358, 7.75),
    ("bengaluru", "Embassy GolfLinks", 3.4, 165, 170, 51664, 7.75), ("bengaluru", "Embassy One", 0.3, 151, 151, 5976, 7.75),
    ("bengaluru", "Embassy Business Hub", 1.4, 58, 70, 8335, 8.0),
    ("pune", "Embassy TechZone", 5.5, 54, 50, 25782, 8.25), ("pune", "Embassy Quadron", 1.9, 55, 46, 10492, 8.25), ("pune", "Embassy Qubix", 1.5, 52, 50, 10372, 8.25),
    ("delhi_ncr", "Embassy Oxygen Noida", 3.3, 57, 59, 30452, 8.0), ("delhi_ncr", "Embassy Galaxy Noida", 1.4, 48, 55, 11794, 8.0),
]


def load_embassy():
    for city, loc, area, inp, mkt, gav, cap in EMBASSY:
        kw = dict(city=city, locality=loc, period="2026-Q3", year="2026", source_id="R17", licence_tier="public_filing", quality="A")
        add(**kw, asset_class="comm_lease", metric="in_place_rent", unit="INR/sqft/month", value=inp, basis="REIT in-place rent 30-Sep-2026", notes="databook p7")
        add(**{**kw, "quality": "B"}, asset_class="comm_lease", metric="market_rent", unit="INR/sqft/month", value=mkt, basis="Cushman & Wakefield market rent assessment 30-Sep-2026", notes="databook p7")
        add(**{**kw, "quality": "B"}, asset_class="comm_buy", metric="valuation_per_leasable_sqft", unit="INR/sqft", value=round(gav / area), basis="GAV (incl. under-construction) / leasable area; valuer 30-Sep-2026", notes="databook p19; blended")
        add(**{**kw, "quality": "B"}, asset_class="comm_buy", metric="cap_rate", unit="%", value=cap, notes="databook p19")


KRT = [  # Knowledge Realty Trust half-yearly report 30-Sep-2026 (NSE filing 13-Nov-2026), p8-9 portfolio table. city, asset, msf, in-place, market INR/sqft/month, GAV INR mn
    ("hyderabad", "Sattva Knowledge City", 7.3, 83, 120, 118783), ("hyderabad", "Sattva Knowledge Park", 3.3, 80, 120, 54399), ("hyderabad", "Sattva Knowledge Capital", 2.3, 69, 68, 28198),
    ("bengaluru", "Cessna Business Park", 4.2, 72, 95, 48006), ("bengaluru", "Exora Business Park", 2.2, 92, 100, 35180), ("bengaluru", "Sattva Softzone", 1.0, 102, 107, 16910),
    ("bengaluru", "Sattva Knowledge Court", 0.9, 74, 80, 11484), ("bengaluru", "Sattva Horizon", 0.6, 62, 66, 5916), ("bengaluru", "Sattva Global City", 12.2, 60, 60, 40560),
]
BIRET = [  # Brookfield India REIT annual report FY2026 asset pages: market value INR mn, total leasable area msf (rents and cap rates not shown there)
    ("delhi_ncr", "Candor TechSpace G1 Gurugram", 3.9, 60489), ("delhi_ncr", "Candor TechSpace G2 Gurugram", 4.2, 48112), ("delhi_ncr", "Candor TechSpace N1 Noida", 2.9, 29485),
]


def load_krt_biret():
    for city, loc, area, inp, mkt, gav in KRT:
        kw = dict(city=city, locality=loc, period="2026-Q3", year="2026", source_id="R19", licence_tier="public_filing")
        add(**kw, quality="A", asset_class="comm_lease", metric="in_place_rent", unit="INR/sqft/month", value=inp, basis="REIT in-place rent 30-Sep-2026", notes="half-yearly report p8-9")
        add(**kw, quality="B", asset_class="comm_lease", metric="market_rent", unit="INR/sqft/month", value=mkt, basis="valuer market rent (as reported in portfolio table)", notes="p8-9")
        add(**kw, quality="B", asset_class="comm_buy", metric="valuation_per_leasable_sqft", unit="INR/sqft", value=round(gav / area), basis="GAV (incl. under-construction) / leasable area", notes="p8-9; blended; Sattva Global City mostly under construction/future development so not comparable" if "Global" in loc else "p8-9; blended")
    for city, loc, area, mv in BIRET:
        add(city=city, locality=loc, asset_class="comm_buy", metric="valuation_per_leasable_sqft", unit="INR/sqft", value=round(mv / area), period="2026-Q1", year="2026", basis="REIT market value / total leasable area (FY2026 annual report; valuation date not stated, assumed 31-Mar-2026)", source_id="R20", licence_tier="public_filing", quality="C", notes="may include under-construction area; rent not disclosed on asset page")


KRT_CAP = [  # KRT summary valuation report (half-yearly report p~310, valuation 30-Sep-2026): city, asset, cap %, in-place, market rent (None where already loaded above)
    ("hyderabad", "Sattva Knowledge City", 7.5, None, None), ("hyderabad", "Sattva Knowledge Park", 7.5, None, None), ("hyderabad", "Sattva Knowledge Capital", 7.75, None, None),
    ("bengaluru", "Cessna Business Park", 7.66, None, None), ("bengaluru", "Exora Business Park", 8.0, None, None), ("bengaluru", "Sattva Global City", 8.5, None, None),
    ("bengaluru", "Sattva Softzone", 8.0, None, None), ("bengaluru", "Sattva Knowledge Court", 8.0, None, None), ("bengaluru", "Sattva Horizon", 8.0, None, None),
    ("bengaluru", "Sattva Techpoint", 8.0, 127.9, 135.0), ("bengaluru", "One Trade Tower", 7.75, 201.3, 210.0), ("bengaluru", "Sattva Touchstone", 8.25, 80.3, 78.0),
]
BIRET_Q2FY26 = [  # Brookfield India REIT Q2 FY26 earnings presentation slide 13, 30-Sep-2025: city, asset, in-place rent INR/sqft/month, committed occupancy %
    ("delhi_ncr", "Candor TechSpace G1 Gurugram", 81, 84), ("delhi_ncr", "Candor TechSpace G2 Gurugram", 85, 78), ("delhi_ncr", "Worldmark Gurugram", 91, 94),
    ("delhi_ncr", "Candor TechSpace N2 Noida", 61, 88), ("delhi_ncr", "Candor TechSpace N1 Noida", 62, 98), ("delhi_ncr", "Worldmark Delhi (Aerocity)", 221, 94),
]


def load_krt_cap():
    for city, loc, cap, inp, mkt in KRT_CAP:
        kw = dict(city=city, locality=loc, period="2026-Q3", year="2026", source_id="R19", licence_tier="public_filing", quality="B")
        add(**kw, asset_class="comm_buy", metric="cap_rate", unit="%", value=cap, basis="valuer cap rate 30-Sep-2026", notes="summary valuation report")
        if inp: add(**{**kw, "quality": "A"}, asset_class="comm_lease", metric="in_place_rent", unit="INR/sqft/month", value=inp, basis="REIT in-place rent 30-Sep-2026", notes="summary valuation report")
        if mkt: add(**kw, asset_class="comm_lease", metric="market_rent", unit="INR/sqft/month", value=mkt, basis="valuer market rent 30-Sep-2026", notes="summary valuation report")
    for city, loc, rent, occ in BIRET_Q2FY26:
        add(city=city, locality=loc, asset_class="comm_lease", metric="in_place_rent", unit="INR/sqft/month", value=rent, period="2025-Q3", year="2025", basis=f"REIT in-place rent 30-Sep-2025; committed occupancy {occ}%", source_id="R21", licence_tier="public_filing", quality="A", notes="Q2 FY26 earnings presentation slide 13")


def load_cbre():
    """CBRE India Office Figures Q2 2026, fig 1.11 (p8): quarterly rental movement range by micro-market group. Read by hand from the public PDF;
    the PDF gives % ranges only (INR/sqft values did not extract). Cities: Pune SBD West/East 1-2, Bengaluru CBD/EBD/PBD-W 1-2,
    Hyderabad IT Corridor 1/2/Extended 2-6, Delhi NCR NH-8/Main Noida/Golf Course Road 2-4."""
    for city, loc, lo, hi in (("pune", "SBD West; SBD East", 1, 2), ("bengaluru", "CBD; EBD; PBD-W", 1, 2), ("hyderabad", "IT Corridor 1; IT Corridor 2; Extended IT Corridor", 2, 6), ("delhi_ncr", "NH-8 (before Rajiv Chowk); Main Noida; Golf Course Road", 2, 4)):
        add(city=city, locality=loc, asset_class="comm_lease", metric="office_rent_qoq_range", unit="%", value=(lo + hi) / 2, value_low=lo, value_high=hi, period="2026-Q2", basis="CBRE quarterly rental movement (likely QoQ)", source_id="R10", licence_tier="copyright_research", quality="B", notes="range given for the listed micro-market group; midpoint is not an observation")


def load_listings(d):
    names = {"bengaluru": "Bangalore", "pune": "Pune", "hyderabad": "Hyderabad", "delhi_ncr": "Delhi"}
    for city, fn in names.items():
        f = Path(d) / f"{fn}_rent.csv"
        if not f.exists(): continue
        g = {}
        for r in csv.DictReader(open(f, encoding="utf-8", errors="ignore")):
            try: p = float(r["price"].replace(",", "")); b = int(r["bedroom"])
            except (ValueError, KeyError): continue
            if r.get("layout_type") != "BHK" or not (1 <= b <= 3) or not (1000 <= p <= 1_000_000): continue
            g.setdefault((r["locality"].strip().title(), b), []).append(p)
        for (loc, b), v in g.items():
            if len(v) >= 15:
                add(city=city, locality=loc, asset_class="flat_rent", metric=f"median_{b}bhk_rent", unit="INR/month", value=round(st.median(v)), value_low=round(sorted(v)[len(v) // 10]), value_high=round(sorted(v)[len(v) * 9 // 10]), period="2021", year="2021", basis="listing asking rent (scraped, vintage approximate)", source_id="R8", licence_tier="unlicensed_scraped", quality="D", notes=f"n={len(v)}; year taken from repo date Dec 2021")


def load_open_rent_dumps(kaggle2022, urbannest):
    """Two public GitHub rent-listing dumps with no data licence stated (tier unlicensed_scraped, full file only).
    R22: Kaggle 'House Rent Prediction Dataset' (May 2022; Bangalore, Hyderabad, Delhi) as mirrored on GitHub.
    R23: Abhimanyu-arya/Price-Predictor train.csv (undated, c. 2025-26 by price level; Pune and Delhi; has lat/lon; repo code MIT, data scraped)."""
    import pandas as pd
    if kaggle2022 and Path(kaggle2022).exists():
        k = pd.read_csv(kaggle2022); cm = {"Bangalore": "bengaluru", "Hyderabad": "hyderabad", "Delhi": "delhi_ncr"}
        for (c, loc, b), g in k[k.BHK.between(1, 3) & k.City.isin(cm)].groupby(["City", "Area Locality", "BHK"]):
            if len(g) < 3: continue
            add(city=cm[c], locality=str(loc).strip().title(), asset_class="flat_rent", metric=f"median_{b}bhk_rent", unit="INR/month", value=round(g.Rent.median()), value_low=round(g.Rent.quantile(.1)), value_high=round(g.Rent.quantile(.9)), period="2022-05", year="2022", basis="median of listings (May 2022)", source_id="R22", licence_tier="unlicensed_scraped", quality="D", notes=f"{len(g)} listings")
    if urbannest and Path(urbannest).exists():
        u = pd.read_csv(urbannest); u = u[(u.BHK == 1) & u.rooms_num.between(1, 3) & u.city.isin(["Pune", "Delhi"]) & u.price.between(2000, 500000)]
        for (c, loc, b), g in u.groupby(["city", "location", "rooms_num"]):
            if len(g) < 5: continue
            add(city={"Pune": "pune", "Delhi": "delhi_ncr"}[c], locality=str(loc).strip().title(), lat=round(g.latitude.median(), 5), lon=round(g.longitude.median(), 5), asset_class="flat_rent", metric=f"median_{int(b)}bhk_rent", unit="INR/month", value=round(g.price.median()), value_low=round(g.price.quantile(.1)), value_high=round(g.price.quantile(.9)), period="2025", year="2025", basis="median of listings (undated dump, c. 2025-26)", source_id="R23", licence_tier="unlicensed_scraped", quality="D", notes=f"{len(g)} listings")


PUNE_EDITORIAL = [  # Pune Realty Hub blog 'Pune Rental Market Analysis 2026' (March 2026; no sources cited): area, 2BHK low, high, YoY %
    ("Koregaon Park", 35000, 55000, 12), ("Kalyani Nagar", 28000, 42000, 10), ("Viman Nagar", 22000, 32000, 9), ("Baner", 22000, 32000, 8), ("Aundh", 20000, 28000, 7),
    ("Kharadi", 18000, 26000, 11), ("Wakad", 18000, 26000, 8), ("Hinjewadi", 15000, 24000, 9), ("Ravet", 14000, 19000, 7), ("Punawale", 13500, 18000, 8),
    ("Hadapsar", 14000, 20000, 7), ("Moshi", 10000, 14000, 6), ("Chikhali", 9500, 13000, 5)]


def load_editorial():
    for loc, lo, hi, yoy in PUNE_EDITORIAL:
        mid = (lo + hi) / 2
        kw = dict(city="pune", locality=loc, asset_class="flat_rent", metric="median_2bhk_rent", unit="INR/month", source_id="R24", licence_tier="crowd_unverified", quality="D")
        add(**kw, value=round(mid), value_low=lo, value_high=hi, period="2026-03", year="2026", basis="editorial range midpoint (unsourced blog)", notes=f"range {lo}-{hi}; stated YoY {yoy}%")
        add(**kw, value=round(mid / (1 + yoy / 100)), period="2025-03", year="2025", imputed=1, impute_method="2026 editorial midpoint / (1 + stated YoY)", basis="back-cast from stated YoY", notes="imputed")


def load_scraped_repos(slugs, pune99):
    """Two more public GitHub scrapes (no data licence; tier unlicensed_scraped, full file only).
    R25: sarweshshah/blr-rental-map cache/first_seen.json - NoBroker Bengaluru rent listing URLs (slug carries BHK, locality and rent) first seen Apr and Oct 2026.
    R26: senhorinfinito/rental_price_analysis Data/train.csv - 99acres Pune rent listings scraped Jul 2021 - Jan 2022 (repo history)."""
    import json, pandas as pd
    if slugs and Path(slugs).exists():
        pat = re.compile(r"/property/(\d)-bhk-[a-z-]+-for-rent-in-(.+?)-bangalore-for-rs-(\d+)/")
        rr = []
        for u, dt in json.load(open(slugs)).items():
            m = pat.search(u)
            if m and 2000 <= int(m.group(3)) <= 500000: rr.append((int(m.group(1)), re.sub(r"\s+", " ", m.group(2).replace("-", " ")).strip().title(), int(m.group(3))))
        d = pd.DataFrame(rr, columns=["b", "loc", "rent"])
        for (loc, b), g in d[d.b.between(1, 3)].groupby(["loc", "b"]):
            if len(g) < 3: continue
            add(city="bengaluru", locality=loc, asset_class="flat_rent", metric=f"median_{b}bhk_rent", unit="INR/month", value=round(g.rent.median()), value_low=round(g.rent.quantile(.1)), value_high=round(g.rent.quantile(.9)), period="2026-10", year="2026", basis="median of NoBroker listing URLs first seen Apr and Oct 2026", source_id="R25", licence_tier="unlicensed_scraped", quality="D", notes=f"{len(g)} listings")
    if pune99 and Path(pune99).exists():
        d = pd.read_csv(pune99); d = d[d.bedroom.between(1, 3) & d.rent.between(2000, 500000)].copy()
        d["loc"] = d.address.astype(str).str.split(",").str[1].str.strip().str.title()
        for (loc, b), g in d[d["loc"].str.len() > 2].groupby(["loc", "bedroom"]):
            if len(g) < 3: continue
            add(city="pune", locality=loc, asset_class="flat_rent", metric=f"median_{int(b)}bhk_rent", unit="INR/month", value=round(g.rent.median()), value_low=round(g.rent.quantile(.1)), value_high=round(g.rent.quantile(.9)), period="2021-10", year="2021", basis="median of 99acres listings (Jul 2021 - Jan 2022)", source_id="R26", licence_tier="unlicensed_scraped", quality="D", notes=f"{len(g)} listings")


def load_konu(path):
    """R27: achuthofficial/KONU properties_all_sources.csv - Hyderabad sale listings (NoBroker, MagicBricks, SquareYards...), no data licence.
    'Year' equals the crawl year for 2025-26 (Nov 2025 and Apr-Oct 2026 crawls) but is a possession year for under-construction rows, so only 2025 and 2026
    rows of ready-to-move stock are used. Median asking price per built-up sqft by locality, n >= 8, with the locality's median lat/lon."""
    import pandas as pd
    if not path or not Path(path).exists(): return
    d = pd.read_csv(path, low_memory=False)
    for c in ("BHK", "Area_Sqft", "Price_INR", "Year", "Latitude", "Longitude"): d[c] = pd.to_numeric(d[c], errors="coerce")
    d = d[d.BHK.between(1, 4) & d.Area_Sqft.between(300, 6000) & d.Year.isin([2025, 2026]) & d.Construction_Status.astype(str).str.lower().str.contains("ready") & d.Price_INR.notna()].copy()
    d["pp"] = d.Price_INR / d.Area_Sqft; d = d[d.pp.between(2000, 40000)]
    d["loc"] = d.Locality.astype(str).str.replace(r"\s+Hyderabad$", "", regex=True).str.strip().str.title()
    for (loc, y), g in d[d["loc"].str.len() > 2].groupby(["loc", "Year"]):
        if len(g) < 8: continue
        la, lo = g.Latitude.median(), g.Longitude.median()
        add(city="hyderabad", locality=loc, lat=round(la, 5) if pd.notna(la) else "", lon=round(lo, 5) if pd.notna(lo) else "", asset_class="flat_buy", metric="median_asking_price_per_sqft", unit="INR/sqft", value=round(g.pp.median()), value_low=round(g.pp.quantile(.1)), value_high=round(g.pp.quantile(.9)), period=str(int(y)), year=str(int(y)), basis="median asking price per sqft, ready-to-move listings", source_id="R27", licence_tier="unlicensed_scraped", quality="D", notes=f"{len(g)} listings")


def impute():
    """Stage 2: project an observed anchor to other years with a city index. Needs >=2 index points for the city;
    only NHB YoY (2025) exists today, so one step (2024 from 2025 and vice versa) is possible. Flagged, never overwrites."""
    yoy = {r["city"]: float(r["value"]) for r in rows if r["metric"] == "city_yoy_change" and r["period"] == "2025-Q4"}
    new = []
    for r in rows:
        if r["asset_class"] != "flat_buy" or r["unit"] != "INR/sqft" or r["imputed"] or r["city"] not in yoy: continue
        if r["period"] == "2026-Q3" or str(r["period"]).startswith("2026"):
            k = {c: r[c] for c in COLS}; k.update(period="2025-Q3", year="2025", value=round(float(r["value"]) / (1 + yoy[r["city"]] / 100)), value_low="", value_high="", imputed=1, impute_method="anchor 2026-Q3 deflated by NHB city YoY (Q4 2025)", quality="D", notes="one-year back-cast; city YoY applied to a micro-market"); new.append(k)
    rows.extend(new)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--irs", default=str(ROOT.parent / "india-realestate-signals")); ap.add_argument("--listings", default=""); ap.add_argument("--kaggle2022", default=""); ap.add_argument("--urbannest", default=""); ap.add_argument("--slugs", default=""); ap.add_argument("--pune99", default=""); ap.add_argument("--konu", default="")
    a = ap.parse_args()
    load_irs(Path(a.irs)); load_bengaluru_rent(); load_indices(); load_cbre(); load_reit(); load_embassy(); load_krt_biret(); load_krt_cap(); load_editorial()
    load_open_rent_dumps(a.kaggle2022, a.urbannest); load_scraped_repos(a.slugs, a.pune99); load_konu(a.konu)
    if a.listings: load_listings(a.listings)
    impute()
    out = ROOT / "data/master"; out.mkdir(exist_ok=True)
    for fn, keep in (("master_prices_full.csv", None), ("master_prices.csv", OPEN)):
        sel = [r for r in rows if keep is None or r["licence_tier"] in keep]
        with open(out / fn, "w", newline="") as f:
            w = csv.DictWriter(f, COLS); w.writeheader(); w.writerows(sel)
        print(fn, len(sel), "rows")
    from collections import Counter
    c = Counter((r["asset_class"], r["licence_tier"]) for r in rows); print(json.dumps({f"{k[0]}|{k[1]}": v for k, v in sorted(c.items())}, indent=1))
    print("years:", sorted({r["year"] for r in rows if r["year"]}))


main()
