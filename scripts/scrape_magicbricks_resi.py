"""Residential RENT and SALE listings from MagicBricks result pages (30 per page, paged with /page-N). Same rules as scrape_magicbricks.py: robots.txt via scrape_rent.get, delay,
no login, 403/429/block stops the host. Pages embed `window.SERVER_PRELOADED_STATE_`.searchResult. URL shapes are tried in order per kind until one returns listings; the first
records' field names are printed so a changed layout is visible in the log.
Output (data/raw/scraped/mbresi_live.jsonl): kind rent -> rows like scrape_nb_resi (url,bhk,sqft,locality,city,rent,furnishing,site,seen,mode) plus kind/psf; kind sale -> price, sqft, psf.
  python scripts/scrape_magicbricks_resi.py --city pune --max-minutes 200 [--kinds rent,sale]"""
import argparse, json, re, sys, time, datetime, collections
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_rent as sr, scrape_commercial as sc
from scrape_magicbricks import state, slug, HOST, CITIES
PATS = {"rent": ["flats-for-rent-in-{p}-pppfr", "residential-apartment-for-rent-in-{p}-pppfr", "property-for-rent-in-{p}-pppfr"],
        "sale": ["flats-in-{p}-for-sale-pppfs", "flats-for-sale-in-{p}-pppfs", "residential-apartment-for-sale-in-{p}-pppfs", "property-for-sale-in-{p}-pppfs"]}

def bhk_of(p):
    for k in ("bedroom", "bedroomD", "bedrooms"):
        v = p.get(k)
        if v and str(v).strip().isdigit(): return int(str(v).strip())
    m = re.search(r"(\d+)\s*BHK", " ".join(str(p.get(k) or "") for k in ("propertyTitle", "seoDesc", "title", "name", "bhkD", "bedroomD")), re.I)
    return int(m.group(1)) if m else None

def recs(h, url, city, kind, today):
    d = state(h) or {}; res = d.get("searchResult") or []; out = []
    for p in res:
        t = (p.get("transType") or "").lower()
        if (kind == "sale") != (t == "sale"): continue
        pt = (p.get("propTypeD") or "").lower()
        if any(w in pt for w in ("office", "shop", "showroom", "ware", "godown", "industr", "cowork", "plot", "land", "farm")): continue
        amt = p.get("price"); area = p.get("caSqFt") or (int(p["ca"]) if str(p.get("ca") or "").isdigit() else None); loc = (p.get("lmtDName") or p.get("locSeoName") or "").strip()
        if not amt or not loc: continue
        b = bhk_of(p); psf = p.get("sqFtPrice") or (round(amt / area, 1) if area else None)
        base = {"url": f"{HOST}propertyDetails/{p.get('id')}", "bhk": b, "sqft": int(area) if area else None, "locality": loc.title(), "city": city, "furnishing": (p.get("furnishedD") or "").lower().replace(" ", "-") or None,
                "site": "magicbricks", "seen": today, "mode": "live", "kind": kind, "psf": float(psf) if psf else None, "id": "MB-" + str(p.get("id")), "type_raw": p.get("propTypeD"), "lat": p.get("pmtLat") or None, "lng": p.get("pmtLong") or None}
        if kind == "rent":
            if b not in (1, 2, 3) or not 2000 <= amt <= 500000: continue
            base["rent"] = int(amt)
        else:
            if not area or not psf or not 1500 <= psf <= 80000: continue
            base["price"] = int(amt)
        out.append(base)
    return out, len(res), res[:1]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--delay", type=float, default=5.0); ap.add_argument("--max-minutes", type=float, default=200)
    ap.add_argument("--city-pages", type=int, default=80); ap.add_argument("--loc-pages", type=int, default=6); ap.add_argument("--kinds", default="rent,sale"); ap.add_argument("--only", default="", help="comma list of locality names (targeted run)"); a = ap.parse_args()
    sr.OUT.mkdir(parents=True, exist_ok=True); path = sr.OUT / "mbresi_live.jsonl"; today = datetime.date.today().isoformat(); ids = set(); t0 = time.time(); n = 0; shown = 0
    cities = CITIES[a.city]; city = cities[0]; f = open(path, "a"); locs = collections.Counter(); loc_city = {}; pat = {}; refused = collections.Counter()
    def over(): return time.time() - t0 > a.max_minutes * 60
    def crawl(kind, place, pages):
        nonlocal n, shown
        cand = [pat[kind]] if kind in pat else PATS[kind]; got = 0; raw = 0
        for tpl in cand:
            base = HOST + tpl.format(p=place); raw = 0
            for pg in range(1, pages + 1):
                if over(): return got
                url = base if pg == 1 else f"{base}/page-{pg}"
                if not sr.allowed(url):
                    refused[tpl] += 1
                    if refused[tpl] <= 2: print("robots.txt disallows", url, flush=True)
                    break
                h = sr.get(url, a.delay, retries=1); n += 1
                if "www.magicbricks.com" in sr._blocked: print("host blocked: stopping"); sys.exit(0)
                if not h: break
                rs, raw, first = recs(h, url, a.city, kind, today)
                if raw and shown < 3:
                    shown += 1; print("fields:", sorted(first[0])[:80], flush=True); (sr.OUT / "samples").mkdir(exist_ok=True); (sr.OUT / "samples" / f"mbresi_{kind}_{shown}.json").write_text(json.dumps(first[0])[:20000])
                new = [r for r in rs if r["id"] not in ids]
                for r in new: ids.add(r["id"]); f.write(json.dumps(r) + "\n"); locs[r["locality"]] += 1; loc_city.setdefault(slug(r["locality"]), place if place in cities else city)
                f.flush(); got += len(new); print(url, "raw", raw, "kept", len(rs), "new", len(new), "total", len(ids), flush=True)
                if raw < 25: break
            if got or raw:
                pat[kind] = tpl; break
        return got
    kinds = [k for k in a.kinds.split(",") if k in PATS]
    only = [x.strip() for x in a.only.split(",") if x.strip()]
    if not only:
        for c in cities:
            for k in kinds: crawl(k, c, a.city_pages)
    names = only or sorted(set(sc.localities(a.city)) | set(locs)); done = set()
    while not over():
        todo = [x for x in names if slug(x) not in done] or [x for x in sorted(locs) if slug(x) not in done]
        if not todo: break
        nm = todo[0]; done.add(slug(nm))
        for k in kinds:
            for cc in ([loc_city[slug(nm)]] if slug(nm) in loc_city else cities):   # several sub-cities (Delhi NCR): try each until the locality exists
                if crawl(k, f"{slug(nm)}-{cc}", a.loc_pages): break
        if not only: names = sorted(set(names) | set(locs))
    print("robots refusals", dict(refused)); print("requests", n, "listings", len(ids), "localities", len(locs))
main()
