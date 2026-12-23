"""Polite rent-listing collector for Housing.com and NoBroker, live and from the Internet Archive (for past years).
Runs where the network is open (your laptop or the GitHub Actions workflow .github/workflows/scrape-rent.yml); the Claude sandbox cannot reach these sites.
Rules built in: robots.txt is read first and disallowed paths are skipped; one request every --delay seconds (default 4) with jitter; a clear User-Agent;
no login, no captcha or block bypass (HTTP 403/429/captcha pages stop that host for the run); only public listing pages; resumable (already-seen URLs are skipped).
Output: data/raw/scraped/<site>_<mode>.jsonl, one JSON per listing: site, url, city, locality, bhk, sqft, rent, furnishing, seen (YYYY-MM-DD capture or fetch date), mode.
Modes:
  wayback  list archived listing URLs via the Wayback CDX API (one capture per URL), fetch the archived copy, parse it. Gives dated past data (2016 onward where archived).
  live     read the site's public sitemap(s), keep rent listing URLs of the chosen cities, fetch and parse.
Usage: python scripts/scrape_rent.py wayback --site housing --city bengaluru --from 2016 --to 2025 --limit 3000
       python scripts/scrape_rent.py live --site nobroker --city pune --limit 2000
Ingest afterwards with: python scripts/master_add_scraped.py"""
import argparse, json, random, re, sys, threading, time, concurrent.futures, urllib.parse, urllib.request, urllib.robotparser, gzip
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / "data/raw/scraped"
UA = "CityLensResearchBot/1.0 (+https://github.com/rajgpawar21/citylens-india; non-commercial research; respects robots.txt)"
CITY_SLUG = {"bengaluru": ("bengaluru", "bangalore"), "pune": ("pune",), "hyderabad": ("hyderabad",), "delhi_ncr": ("delhi", "gurgaon", "gurugram", "noida", "greater-noida", "ghaziabad", "faridabad")}
SITES = {"housing": {"host": "housing.com", "prefix": "https://housing.com/rent/", "cdx": "housing.com/rent/", "must": "on-rent-in", "sitemaps": ["https://housing.com/sitemap.xml"]},
         "nobroker": {"host": "www.nobroker.in", "prefix": "https://www.nobroker.in/property/", "cdx": "nobroker.in/property/", "must": "for-rent-in", "sitemaps": ["https://www.nobroker.in/sitemap.xml"]},
         # purchase (sale) pages. nobroker_sale = locality search pages (/property/sale/<city>/<Locality>/), housing_sale = project pages (...-for-resale-in-<locality>-<city>-<id>), 99acres_sale = listing pages
         "nobroker_sale": {"kind": "sale", "host": "www.nobroker.in", "prefix": "https://www.nobroker.in/property/sale/", "cdx": "nobroker.in/property/sale/", "must": "property/sale/", "sitemaps": []},
         "housing_sale": {"kind": "sale", "host": "housing.com", "prefix": "https://housing.com/in/buy/", "cdx": "housing.com/in/buy/", "must": "in/buy", "sitemaps": []},
         "housing_trends": {"kind": "trend", "host": "housing.com", "prefix": "https://housing.com/price-trends/", "cdx": "housing.com/price-trends/", "must": "price-trends", "sitemaps": []},
         "99acres_sale": {"kind": "sale", "host": "www.99acres.com", "prefix": "https://www.99acres.com/", "cdx": "99acres.com/", "must": "for-sale", "sitemaps": []}}
_last = {}; _blocked = set(); _robots = {}; _gate = threading.Lock()

def robots(host):
    if host not in _robots:
        rp = urllib.robotparser.RobotFileParser(); rp.set_url(f"https://{host}/robots.txt")
        try: rp.read()
        except Exception: rp = None
        _robots[host] = rp
    return _robots[host]

def allowed(url):
    rp = robots(urllib.parse.urlparse(url).netloc)
    return True if rp is None else rp.can_fetch(UA, url)

def get(url, delay, retries=2, timeout=40):
    host = urllib.parse.urlparse(url).netloc
    if host in _blocked: return None
    if "web.archive.org" not in host and not allowed(url): return None
    for t in range(retries + 1):
        with _gate:   # start requests to one host at least `delay` seconds apart, even with several workers; the waiting for each answer overlaps
            w = delay + random.uniform(0, delay / 2) - (time.time() - _last.get(host, 0))
            if w > 0: time.sleep(w)
            _last[host] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip", "Accept-Language": "en-IN,en;q=0.8"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                b = r.read(); b = gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b
                txt = b.decode("utf-8", "replace")
                ti = re.search(r"<title[^>]*>(.*?)</title>", txt[:20000], re.I | re.S)   # judge by the page title only: ordinary listing pages embed reCAPTCHA scripts, so scanning the body gave false blocks
                if ti and re.search(r"captcha|are you a robot|access denied|attention required|just a moment", ti.group(1), re.I): _blocked.add(host); print("block page from", host, "- stopping this host"); return None
                return txt
        except urllib.error.HTTPError as e:
            if e.code in (403, 429): _blocked.add(host); print("HTTP", e.code, "from", host, "- stopping this host (no bypass)"); return None
            if e.code == 404: return None
        except Exception: pass
        time.sleep(delay * (t + 1))
    return None

def city_of(text):
    t = text.lower()
    for c, slugs in CITY_SLUG.items():
        if any(re.search(rf"(?<![a-z]){s}(?![a-z])", t) for s in slugs): return c
    return None

_num = lambda s: int(re.sub(r"[^\d]", "", s)) if s and re.sub(r"[^\d]", "", s) else None
def parse_listing(url, html):
    """Parse one listing page. Slug gives BHK, sqft, locality, city; the page text gives rent (JSON-LD price, og:title/description or the first rupee amount)."""
    u = urllib.parse.unquote(url).lower(); d = {"url": url}
    m = re.search(r"(\d+)-?bhk", u) or re.search(r"(\d+)[- ]bhk", html[:6000], re.I); d["bhk"] = int(m.group(1)) if m else None
    m = re.search(r"-(\d{3,5})-sqft", u) or re.search(r"([\d,]{3,6})\s*(?:sq\.?\s?ft|sqft)", html[:20000], re.I); d["sqft"] = _num(m.group(1)) if m else None
    m = re.search(r"on-rent-in-(.+?)(?:-(?:bengaluru|bangalore|pune|hyderabad|delhi|gurgaon|gurugram|noida|greater-noida|ghaziabad|faridabad))?(?:/|$|\?)", u) or re.search(r"for-rent-in-(.+?)(?:_|/|$|\?)", u)
    loc = m.group(1) if m else None
    if loc:
        loc = re.sub(r"-for-rs-\d+$", "", loc)
        loc = re.sub(r"-(bengaluru|bangalore|pune|hyderabad|delhi|gurgaon|gurugram|noida|greater-noida)$", "", loc); d["locality"] = re.sub(r"\s+", " ", loc.replace("-", " ").replace("_", " ")).strip().title()
    else: d["locality"] = None
    d["city"] = city_of(u) or city_of(html[:3000])
    rent = None
    for pat in (r'"price"\s*:\s*"?([\d.]+)"?', r'"rent(?:Amount)?"\s*:\s*"?(\d{4,7})', r"og:title\"[^>]*content=\"[^\"]*?₹\s*([\d,]+)", r"₹\s*([\d,]{4,9})"):
        mm = re.search(pat, html)
        if mm:
            v = _num(mm.group(1).split(".")[0])
            if v and 2000 <= v <= 500000: rent = v; break
    if rent is None:   # pre-2019 NoBroker pages: no rupee sign; the rent is in the URL slug ("...-for-rs-12000") and in the title ("... for Rs 12,000 ...")
        for pat, src in ((r"for-rs-(\d{4,7})(?:/|$|\?)", u), (r"for\s+rs\.?\s*([\d,]{4,9})", html[:6000])):
            mm = re.search(pat, src, re.I)
            if mm:
                v = _num(mm.group(1))
                if v and 2000 <= v <= 500000: rent = v; break
    if rent is None:
        mm = re.search(r"₹\s*([\d.]+)\s*(k|l|lac|lacs|lakh)\b", html[:60000], re.I)
        if mm:
            v = float(mm.group(1)) * (1000 if mm.group(2).lower() == "k" else 100000); rent = int(v) if 2000 <= v <= 500000 else None
    d["rent"] = rent
    m = re.search(r"(fully|semi|un)[- ]?furnished", html[:30000], re.I); d["furnishing"] = m.group(0).lower().replace(" ", "-") if m else None
    return d

def valid(d, city):
    return bool(d.get("rent") and d.get("locality") and d.get("bhk") in (1, 2, 3) and d.get("city") == city)


def _amount(txt):
    """First rupee amount in free text, in rupees: '₹ 1.25 Cr', '85 Lac', 'Rs 85,00,000', '₹ 8500000'."""
    for pat in (r"(?:₹|rs\.?|inr)\s*([\d,.]+)\s*(cr(?:ore)?s?|lacs?|lakhs?|l)\b", r"(?:₹|rs\.?|inr)\s*([\d,]{7,11})\b"):
        m = re.search(pat, txt, re.I)
        if not m: continue
        try: v = float(m.group(1).replace(",", ""))
        except ValueError: continue
        if len(m.groups()) > 1 and m.group(2):
            v *= 1e7 if m.group(2).lower().startswith("c") else 1e5
        if 5e5 <= v <= 5e8: return int(v)
    return None

def parse_sale(url, html):
    """Parse one for-sale listing page: BHK, built-up area, locality and city from the slug (as for rents), asking price from JSON-LD, the title, or the first rupee amount."""
    d = parse_listing(url, html); d.pop("rent", None); d.pop("furnishing", None); u = urllib.parse.unquote(url).lower(); price = None
    for pat in (r'"price"\s*:\s*"?([\d.]+)"?',):
        m = re.search(pat, html)
        if m:
            try: v = float(m.group(1))
            except ValueError: v = 0
            if 5e5 <= v <= 5e8: price = int(v); break
    if price is None:
        m = re.search(r"for-rs-(\d{6,9})(?:/|$|\?)", u); price = int(m.group(1)) if m and 5e5 <= int(m.group(1)) <= 5e8 else None
    if price is None: price = _amount(html[:8000]) or _amount(html[:60000])
    if not d.get("locality"):
        _, loc = slug_info(url); d["locality"] = re.sub(r"\s+", " ", loc.replace("-", " ")).strip().title() if loc else None
    d["price"] = price; d["psf"] = round(price / d["sqft"]) if price and d.get("sqft") else None
    return d

def valid_sale(d, city):
    return bool(d.get("price") and d.get("sqft") and d.get("psf") and 1500 <= d["psf"] <= 90000 and d.get("locality") and d.get("bhk") in (1, 2, 3) and d.get("city") == city)

def parse_trend(url, html):
    """housing.com/price-trends page: average asking price per sq ft of a place on the capture date, its year-on-year change, the price range and the number of listings."""
    t = re.sub(r"<style.*?</style>|<script.*?</script>", "", html, flags=re.S); t = re.sub(r"<[^>]+>", "|", t); t = re.sub(r"(\|\s*)+", "|", t)
    d = {"url": url}; m = re.search(r"Avg\. Price / Sqft\|₹\s*([\d,]+)(?:\|(-?[\d.]+)\|Y-o-Y)?", t)
    if m: d["psf"] = int(m.group(1).replace(",", "")); d["yoy"] = float(m.group(2)) if m.group(2) else None
    m = re.search(r"Price Range / Sqft\|₹\s*([\d,]+)\|\s*-\s*\|₹\s*([\d,]+)", t)
    if m: d["lo"], d["hi"] = int(m.group(1).replace(",", "")), int(m.group(2).replace(",", ""))
    m = re.search(r"See \|(\d+)\|Properties", t); d["nprops"] = int(m.group(1)) if m else None
    m = re.search(r"Price per sq\.ft\.\|Year\|Jan\|Apr\|Jul\|Oct\|((?:20\d\d\|(?:[\d-]+\|){4})+)", t)   # older layout: quarterly history table (Jan/Apr/Jul/Oct), one row per year
    if m:
        ser = []
        for row in re.findall(r"(20\d\d)\|([\d-]+)\|([\d-]+)\|([\d-]+)\|([\d-]+)\|", m.group(1)):
            for mo, v in zip((1, 4, 7, 10), row[1:]):
                if v.isdigit(): ser.append([int(row[0]), mo, int(v)])
        if ser:
            d["series"] = ser
            if not d.get("psf"): d["psf"] = ser[-1][2]
        m2 = re.search(r"Price (Rise|Fall) in last 1 year", t); g = re.search(r"\|(-?[\d.]+)\|Price (?:Rise|Fall) in last 1 year", t)
        if g and d.get("yoy") is None: d["yoy"] = float(g.group(1)) * (-1 if m2 and m2.group(1) == "Fall" else 1)
    _, w = slug_info(url); d["place"] = w.replace("_", " ").title() if w else None
    m = re.search(r"Property Rates in ([^|]+?)(?:, [A-Z][a-z]+)? - (20\d\d)", t); d["title"] = m.group(1) if m else None
    c = urllib.parse.unquote(url).lower(); d["city"] = next((k for k, v in CITY_SLUG.items() if any(f"_{x}-p" in c or f"_{x}/" in c for x in v)), None)
    return d

def valid_trend(d, city):
    return bool(d.get("psf") and 1000 <= d["psf"] <= 150000 and d.get("place") and d.get("city") == city)

def seen_urls(f):
    return {json.loads(l)["url"] for l in open(f)} if f.exists() else set()

def slug_info(url):
    """Locality and BHK from the URL slug alone (no page fetch), so coverage can be balanced before anything is downloaded."""
    u = urllib.parse.unquote(url).lower()
    mt = re.search(r"/price-trends/(?:property-rates-for-buy-in-)?([a-z0-9_]+?)-p[a-z0-9]+/?$", u)   # no ?page=N duplicates
    if mt:   # housing.com/price-trends/<place words>_<city>-P<id>: no BHK in the page, the place is everything before the city
        words = re.sub(r"_(bengaluru|bangalore|pune|hyderabad|delhi|new_delhi|gurgaon|gurugram|noida|greater_noida|ghaziabad|faridabad)$", "", mt.group(1)); return 0, words
    m = re.search(r"(\d+)-?bhk", u); bhk = int(m.group(1)) if m else None
    m = re.search(r"(?:on-rent-in|for-rent-in|for-sale-in|on-sale-in|-in)-(.+?)(?:_|-(?:bengaluru|bangalore|pune|hyderabad|delhi|gurgaon|gurugram|noida|greater-noida|ghaziabad|faridabad))?(?:/|$|\?)", u)
    loc = re.sub(r"-for-rs-\d+$", "", m.group(1).split("_")[0]) if m else None
    return bhk, (re.sub(r"-(bengaluru|bangalore|pune|hyderabad|delhi|gurgaon|gurugram|noida|greater-noida)$", "", loc) if loc else None)

def _cdx(site, city, y0, y1, n, delay):
    s = SITES[site]; slugs = "|".join(re.escape(x) for x in CITY_SLUG[city]); must = re.escape(s["must"])
    flt = urllib.parse.quote(f"original:.*{must}.*({slugs}).*", safe="")
    q = (f"https://web.archive.org/cdx/search/cdx?url={s['cdx']}&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&filter={flt}"
         f"&collapse=urlkey&from={y0}&to={y1}&limit={n}")
    for attempt in range(5):   # the archive index is flaky when several jobs ask at once: back off properly (30, 60, 90, 120 s)
        txt = get(q, delay, retries=0, timeout=150)
        if txt: break
        print(f"CDX {y0}-{y1} attempt {attempt + 1} failed; waiting {30 * (attempt + 1)} s", flush=True); time.sleep(30 * (attempt + 1)); _blocked.discard("web.archive.org")
    if not txt: print(f"CDX {y0}-{y1} returned nothing (blocked, rate-limited or empty)"); return []
    try: return [(ts, orig) for ts, orig in json.loads(txt)[1:]]
    except Exception: print("CDX answer was not JSON:", txt[:200]); return []

def wayback_urls(site, city, y0, y1, limit, delay, per_cap=0):
    """CDX with server-side filters (this portal and city only), earliest capture per distinct listing URL (that capture date is roughly the listing date).
    limit = URLs per year. per_cap > 0: ask the index year by year and keep at most per_cap URLs per (locality, BHK, year), so every locality and every year is covered
    before any single busy locality can use the quota; per_cap = 0 keeps the old random sample over the whole range."""
    if not per_cap:
        out = _cdx(site, city, y0, y1, limit * 3, delay); random.Random(1).shuffle(out); return out[:limit]
    out = []
    for y in range(y0, y1 + 1):
        rows = []   # one index query per quarter: big year-wide queries time out on the archive side
        for a, b in (("01", "03"), ("04", "06"), ("07", "09"), ("10", "12")):
            rows += _cdx(site, city, f"{y}{a}", f"{y}{b}", limit, delay)
        rows = list({u: (ts, u) for ts, u in rows}.values()); random.Random(y).shuffle(rows); cnt = {}; keep = []
        for ts, u in rows:
            bhk, loc = slug_info(u)
            if (bhk not in (1, 2, 3) and not (bhk == 0 and SITES[site].get('kind') == 'trend')) or not loc: continue
            k = (loc, bhk); cnt[k] = cnt.get(k, 0) + 1
            if cnt[k] <= per_cap: keep.append((ts, u))
        if rows and not keep: print("  sample URLs rejected by slug_info:", [u for _, u in rows[:3]], flush=True)
        print(f"{y}: {len(rows)} urls in the index, {len(keep)} kept ({len({k[0] for k in cnt})} localities)", flush=True); out += keep[:limit]
    return out

def live_urls(site, city, limit, delay):
    s = SITES[site]; todo = list(s["sitemaps"]); seen = set(); out = []
    while todo and len(out) < limit * 3:
        sm = todo.pop(0)
        if sm in seen: continue
        seen.add(sm); txt = get(sm, delay)
        if not txt: continue
        for loc in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", txt):
            if loc.endswith((".xml", ".xml.gz")) and ("rent" in loc.lower() or "sitemap" in loc.lower()): todo.append(loc)
            elif loc.startswith(s["prefix"]) or ("/rent/" in loc and s["host"] in loc):
                if any(sl in loc.lower() for sl in CITY_SLUG[city]): out.append(loc)
    random.Random(2).shuffle(out); return out[:limit]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("mode", choices=["wayback", "live"]); ap.add_argument("--site", choices=list(SITES), required=True); ap.add_argument("--city", choices=list(CITY_SLUG), required=True)
    ap.add_argument("--from", dest="y0", type=int, default=2016); ap.add_argument("--to", dest="y1", type=int, default=2025); ap.add_argument("--limit", type=int, default=1000); ap.add_argument("--save-samples", type=int, default=0, help="keep the raw HTML of the first N pages under data/raw/scraped/samples/ (to design a parser)"); ap.add_argument("--per-cap", type=int, default=0, help="wayback: max URLs per locality, BHK and year (0 = plain random sample)"); ap.add_argument("--delay", type=float, default=4.0); ap.add_argument("--max-minutes", type=float, default=290); ap.add_argument("--workers", type=int, default=4); ap.add_argument("--startup-jitter", type=float, default=0)
    a = ap.parse_args(); time.sleep(random.uniform(0, a.startup_jitter)); OUT.mkdir(parents=True, exist_ok=True); f = OUT / f"{a.site}_{a.mode}.jsonl"; done = seen_urls(f); n = ok = 0
    if a.mode == "wayback": todo = [(ts, u) for ts, u in wayback_urls(a.site, a.city, a.y0, a.y1, a.limit, a.delay, a.per_cap)]
    else: todo = [(time.strftime("%Y%m%d"), u) for u in live_urls(a.site, a.city, a.limit, a.delay)]
    print(len(todo), "candidate URLs", flush=True); t0 = time.time(); why = {}; dbg = OUT / "debug"; dbg.mkdir(exist_ok=True); saved = 0
    todo = [(ts, u) for ts, u in todo if u not in done]
    def fetch(item):
        ts, u = item; src = f"https://web.archive.org/web/{ts}id_/{u}" if a.mode == "wayback" else u
        return ts, u, src, get(src, a.delay)
    stop = False
    with open(f, "a") as fh, concurrent.futures.ThreadPoolExecutor(max_workers=a.workers) as ex:
        for i in range(0, len(todo), a.workers * 4):
            if time.time() - t0 > a.max_minutes * 60: print("time budget reached, stopping cleanly", flush=True); break
            for ts, u, src, html in ex.map(fetch, todo[i:i + a.workers * 4]):
                if html is None:
                    why["no page"] = why.get("no page", 0) + 1
                    if urllib.parse.urlparse(src).netloc in _blocked: stop = True
                    continue
                n += 1; sale = SITES[a.site].get("kind") == "sale"; d = parse_sale(u, html) if sale else parse_listing(u, html)
                if n <= a.save_samples: sm = OUT / "samples"; sm.mkdir(exist_ok=True); (sm / f"{a.site}_{a.city}_{ts}_{n}.html").write_text(f"<!-- {u} -->\n" + html[:150000])
                if SITES[a.site].get("kind") == "trend":
                    d = parse_trend(u, html)
                    if valid_trend(d, a.city): d.update(site=a.site, seen=f"{ts[:4]}-{ts[4:6]}-{ts[6:8]}", mode=a.mode); fh.write(json.dumps(d) + "\n"); fh.flush(); ok += 1
                    else: r = "no price" if not d.get("psf") else "psf implausible" if not 1000 <= d["psf"] <= 150000 else "no place" if not d.get("place") else "city mismatch"; why[r] = why.get(r, 0) + 1
                elif sale:
                    if valid_sale(d, a.city): d.update(site=a.site, seen=f"{ts[:4]}-{ts[4:6]}-{ts[6:8]}", mode=a.mode); fh.write(json.dumps(d) + "\n"); fh.flush(); ok += 1
                    else: r = "no price" if not d.get("price") else "no area" if not d.get("sqft") else "psf implausible" if not d.get("psf") or not 1500 <= d["psf"] <= 90000 else "no locality" if not d.get("locality") else "bhk not 1-3" if d.get("bhk") not in (1, 2, 3) else "city mismatch"; why[r] = why.get(r, 0) + 1
                elif valid(d, a.city):
                    d.update(site=a.site, seen=f"{ts[:4]}-{ts[4:6]}-{ts[6:8]}", mode=a.mode); fh.write(json.dumps(d) + "\n"); fh.flush(); ok += 1
                else:
                    r = "no rent" if not d.get("rent") else "no locality" if not d.get("locality") else "bhk not 1-3" if d.get("bhk") not in (1, 2, 3) else "city mismatch"; why[r] = why.get(r, 0) + 1
                    if saved < 6 and r == "no rent": (dbg / f"{a.site}_{a.city}_{ts}_{saved}.html").write_text(html[:40000]); saved += 1
                if n % 50 == 0: print(f"progress: fetched {n}, kept {ok}, rejected {why}, {int((time.time() - t0) / 60)} min", flush=True)
            if stop: break
    print(f"fetched {n}, kept {ok} valid listings -> {f}; rejected: {why}", flush=True)

if __name__ == "__main__": main()
