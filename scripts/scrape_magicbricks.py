"""Commercial (office / shop) rent and sale listings from MagicBricks result pages. Polite: robots.txt checked in scrape_rent.get, delay between requests, no login,
403/429/block page stops the host (no bypass). Each result page embeds `window.SERVER_PRELOADED_STATE_` JSON with 30 listings (price, area, price per sq ft, posted date, coordinates).
Crawl order: city-wide lists for the four shapes (shops/office x rent/sale), page by page, then every residential locality's list, then localities seen in results.
Output: data/raw/scraped/mbcomm_live.jsonl, same record schema as scrape_commercial.py (src = magicbricks_commercial). Resumable."""
import argparse, json, re, sys, time, collections
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_rent as sr
import scrape_commercial as sc
ROOT = sr.ROOT; HOST = "https://www.magicbricks.com/"
CITIES = {"pune": ["pune"], "bengaluru": ["bangalore"], "hyderabad": ["hyderabad"], "delhi_ncr": ["new-delhi", "gurgaon", "noida", "ghaziabad", "faridabad", "greater-noida"]}
SHAPES = [("shops-for-rent-in", "pppfr", "rent"), ("office-space-for-rent-in", "pppfr", "rent"), ("shops-for-sale-in", "pppfs", "sale"), ("office-space-for-sale-in", "pppfs", "sale")]

def state(h):
    i = h.find("SERVER_PRELOADED_STATE_ = ")
    if i < 0: return None
    try: return json.JSONDecoder().raw_decode(h[i + len("SERVER_PRELOADED_STATE_ = "):])[0]
    except ValueError: return None

def recs(h, url, city):
    d = state(h) or {}; out = []
    for p in d.get("searchResult") or []:
        sale = (p.get("transType") or "").lower() == "sale"; t = (p.get("propTypeD") or "").lower()
        typ = "office" if "office" in t else "shop" if ("shop" in t or "showroom" in t) else "warehouse" if ("ware" in t or "godown" in t or "industr" in t) else "coworking" if "cowork" in t or "co-work" in t else "other"
        amt = p.get("price"); area = p.get("caSqFt") or (int(p["ca"]) if str(p.get("ca") or "").isdigit() else None); psf = p.get("sqFtPrice") or (round(amt / area, 1) if amt and area else None)
        if not amt or not area or not psf: continue
        lat, lng = p.get("pmtLat") or 0, p.get("pmtLong") or 0
        if not lat and p.get("ltcoordGeo"):
            try: lat, lng = [float(x) for x in p["ltcoordGeo"].split(",")]
            except ValueError: lat = lng = None
        ppd = str(p.get("ppd") or ""); listed = f"{ppd[:4]}-{ppd[4:6]}-{ppd[6:8]}" if len(ppd) == 8 else None
        out.append({"src": "magicbricks_commercial", "city": city, "kind": "sale" if sale else "rent", "type": typ, "type_raw": p.get("propTypeD"), "amount": int(amt), "area_sqft": int(area), "psf": float(psf),
                    "locality": p.get("lmtDName") or p.get("locSeoName"), "lat": lat or None, "lng": lng or None, "id": "MB-" + str(p.get("id")), "listed": listed, "updated": None, "floor": p.get("floorD"),
                    "furnishing": p.get("furnishedD"), "deposit": p.get("bookingAmtExact"), "maintenance": p.get("maintenanceCharges") or None, "active": True, "page": url, "capture": "live", "mb_city": p.get("ctName")})
    return out, len(d.get("searchResult") or [])

def slug(s): return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", s.lower())).strip("-")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--delay", type=float, default=5.0); ap.add_argument("--max-minutes", type=float, default=300)
    ap.add_argument("--city-pages", type=int, default=60); ap.add_argument("--loc-pages", type=int, default=4); a = ap.parse_args()
    sr.OUT.mkdir(parents=True, exist_ok=True); path = sr.OUT / "mbcomm_live.jsonl"; seen = set()
    if path.exists():
        for l in open(path):
            try: seen.add(json.loads(l)["page"])
            except Exception: pass
    t0 = time.time(); f = open(path, "a"); ids = set(); n = 0
    def crawl(base, pages):
        global n
        for pg in range(1, pages + 1):
            url = base if pg == 1 else f"{base}/page-{pg}"
            if url in seen or time.time() - t0 > a.max_minutes * 60: return
            h = sr.get(url, a.delay, retries=1); n += 1
            if not h: return
            rs, raw = recs(h, url, a.city); seen.add(url); new = [r for r in rs if r["id"] not in ids]
            for r in new: ids.add(r["id"]); f.write(json.dumps(r) + "\n"); locs.add(r["locality"]) if r["locality"] else None
            f.flush(); print(url, len(rs), "new", len(new), flush=True)
            if raw < 25: return
    locs = set(); cities = CITIES[a.city]
    for c in cities:
        for pat, suf, _ in SHAPES: crawl(f"{HOST}{pat}-{c}-{suf}", a.city_pages)
    names = set(sc.localities(a.city)); done = set()
    main = cities[0] if len(cities) == 1 else None
    while main and (names | locs) - done and time.time() - t0 < a.max_minutes * 60:
        nm = sorted((names | locs) - done)[0]; done.add(nm)
        for pat, suf, _ in SHAPES: crawl(f"{HOST}{pat}-{slug(nm)}-{main}-{suf}", a.loc_pages)
    print("requests", n, "listings", len(ids))
