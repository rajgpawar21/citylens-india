"""Commercial (office space and shop) rent and sale listings from NoBroker locality pages, per city. Polite: robots.txt checked, >=delay seconds between requests, no login,
403/429/block page stops the host (no bypass). Each locality page carries its listings (25 per page) in an embedded JSON state (`listPageProperties`), so one request gives 25 records
with price/rent, area, floor, furnishing, coordinates and listing dates. Two modes:
  live     current listings: for every locality, commercial-properties-for-rent-in-<loc>_<city> and ...for-sale-in..., plus shops-for-sale; follows rel=next pages; localities seen in results are queued too.
  wayback  archived copies of the same pages (web.archive.org id_ snapshots), giving the listings that were live at the capture date: the historical series.
Output: data/raw/scraped/nbcomm_<mode>.jsonl, one listing observation per line. Resumable (skips URL+capture already stored)."""
import argparse, json, re, sys, time, urllib.parse, collections, random
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_rent as sr
ROOT = sr.ROOT; HOST = "https://www.nobroker.in/"
TYPES = {"office space": "office", "shop": "shop", "retail": "shop", "showroom": "shop", "co-working": "coworking", "coworking": "coworking", "warehouse": "warehouse", "godown": "warehouse", "industrial": "warehouse", "land": "land"}

def list_page_properties(h):
    """The embedded `listPageProperties` JSON array of a NoBroker listing page (bracket-matched), or None."""
    i = h.find('"listPageProperties":[')
    if i < 0: return None
    i = h.index("[", i); depth = 0; ins = esc = False
    for k in range(i, len(h)):
        c = h[k]
        if ins:
            if esc: esc = False
            elif c == "\\": esc = True
            elif c == '"': ins = False
        elif c == '"': ins = True
        elif c == "[": depth += 1
        elif c == "]":
            depth -= 1
            if depth == 0:
                try: return json.loads(h[i:k + 1])
                except ValueError: return None
    return None

def ms(v):
    from datetime import datetime, timezone
    try: return datetime.fromtimestamp(v / 1000, timezone.utc).strftime("%Y-%m-%d") if v else None
    except (OverflowError, OSError, ValueError, TypeError): return None

def records(h, url, city, capture):
    """One dict per listing on the page. kind from the listing itself (buyerProperty), type from typeDesc."""
    out = []
    for p in list_page_properties(h) or []:
        sale = bool(p.get("buyerProperty")); amt = p.get("price") if sale else p.get("rent")
        t = (p.get("typeDesc") or p.get("commercialPropertyTypeDesc") or "").strip().lower(); typ = next((v for k, v in TYPES.items() if k in t), "other")
        area = p.get("propertySize") or p.get("carpetArea") or None
        if not amt or (p.get("city") or "").lower() not in sr.CITY_SLUG.get(city, (city,)) + (city,) and city != "delhi_ncr": continue
        out.append({"src": "nobroker_commercial", "city": city, "kind": "sale" if sale else "rent", "type": typ, "type_raw": p.get("typeDesc"), "amount": int(amt), "area_sqft": int(area) if area else None,
                    "psf": round(amt / area, 1) if area and area > 20 else None, "locality": p.get("localityTruncated") or p.get("locality"), "lat": p.get("latitude"), "lng": p.get("longitude"),
                    "id": p.get("propertyCode") or p.get("id"), "listed": ms(p.get("creationDate") or p.get("activationDate")), "updated": ms(p.get("lastUpdateDate")), "floor": p.get("floor"),
                    "furnishing": p.get("furnishing"), "deposit": p.get("deposit"), "maintenance": p.get("maintenanceCost") or None, "active": p.get("active"), "page": url, "capture": capture})
    return out

def slug(name): return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", name.lower())).strip("_")

def localities(city):
    names = set()
    try: names |= {a["name"] for a in json.load(open(ROOT / f"web/data/{city}/rent.full.json"))["areas"]}
    except Exception: pass
    return sorted(names)

def run_live(a, f, seen):
    # NoBroker URL slugs: Bengaluru is "bangalore"; Delhi NCR localities may sit under any of several city slugs (first with results wins)
    cslugs = {"bengaluru": ["bangalore"], "delhi_ncr": ["delhi", "gurgaon", "noida", "ghaziabad", "faridabad"]}.get(a.city, [sr.CITY_SLUG[a.city][0]])
    queue = collections.deque(localities(a.city)); done = set(); n = 0; t0 = time.time(); total = 0
    kinds = [("properties-for-rent-in", "rent"), ("properties-for-sale-in", "sale"), ("shops-for-sale-in", "sale")]
    while queue and n < a.limit and time.time() - t0 < a.max_minutes * 60:
        loc = queue.popleft(); sl = slug(loc)
        if sl in done: continue
        done.add(sl)
        hit = None
        for pat, _ in kinds:
          for cslug in ([hit] if hit else cslugs):
            base = f"{HOST}commercial-{pat}-{sl}_{cslug}"; page = 0; url = base
            while url and page < a.pages:
                if url in seen: break
                h = sr.get(url, a.delay, retries=1)
                if "web.archive.org" not in url and url.split("/")[2] in sr._blocked: print("host blocked: stopping"); return n
                n += 1
                if not h:
                    if n <= 40 or n % 100 == 0: print("no page (404, refused by robots.txt or network):", url, flush=True)
                    break
                rs = records(h, url, a.city, "live"); seen.add(url); total += len(rs)
                if rs and not hit: hit = cslug
                for r in rs: f.write(json.dumps(r) + "\n")
                f.flush()
                for r in rs:   # snowball: localities seen in results
                    if r["locality"] and slug(r["locality"]) not in done and r["locality"] not in queue: queue.append(r["locality"])
                print(url, len(rs), "total", total, "queue", len(queue), flush=True)
                nxt = re.search(r'rel="next" href="([^"]+)"', h); url = nxt.group(1) if nxt and len(rs) >= 20 else None; page += 1
            if hit: break
    return n

def run_wayback(a, f, seen):
    cslug = sr.CITY_SLUG[a.city][0]
    rows = []
    for y in range(a.y0, a.y1 + 1):   # one CDX query per year, one capture per page (the first of that year)
        q = (f"https://web.archive.org/cdx/search/cdx?url=nobroker.in/commercial-&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&filter=original:.*{cslug}.*"
             f"&collapse=urlkey&from={y}&to={y}&limit=5000")
        t = sr.get(q, 3.0, retries=1, timeout=170)
        try: rows += json.loads(t)[1:] if t else []
        except ValueError: pass
    rows = [(ts, u) for ts, u in rows if re.search(r"commercial-[a-z-]+-for-(rent|sale)-(in|near)-", u)]
    by = collections.defaultdict(list)
    for ts, u in rows: by[ts[:4]].append((ts, u))
    random.Random(1).shuffle(rows); todo = []
    for y, v in sorted(by.items()): random.Random(int(y)).shuffle(v); todo += v[: a.per_year]
    print(len(rows), "archived pages;", len(todo), "to fetch:", {y: min(len(v), a.per_year) for y, v in sorted(by.items())}, flush=True); n = 0
    for ts, u in todo:
        key = f"{ts}|{u}"
        if key in seen: continue
        h = sr.get(f"https://web.archive.org/web/{ts}id_/{u}", a.delay, retries=1, timeout=60); n += 1
        if h is None and "web.archive.org" in sr._blocked: print("archive blocked: stopping"); break
        if not h: continue
        rs = records(h, u, a.city, ts[:8])
        for r in rs: f.write(json.dumps(r) + "\n")
        f.flush(); seen.add(key); print(ts, u.split("/")[-1], len(rs), flush=True)
        if n >= a.limit: break
    return n

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("mode", choices=["live", "wayback"]); ap.add_argument("--city", default="pune"); ap.add_argument("--delay", type=float, default=4.0)
    ap.add_argument("--limit", type=int, default=100000); ap.add_argument("--pages", type=int, default=6); ap.add_argument("--max-minutes", type=float, default=300)
    ap.add_argument("--from", dest="y0", type=int, default=2019); ap.add_argument("--to", dest="y1", type=int, default=2026); ap.add_argument("--per-year", type=int, default=400)
    a = ap.parse_args(); sr.OUT.mkdir(parents=True, exist_ok=True); path = sr.OUT / f"nbcomm_{a.mode}.jsonl"; seen = set()
    if path.exists():
        for l in open(path):
            try: r = json.loads(l); seen.add(r["page"] if a.mode == "live" else f"{r['capture']}|{r['page']}")
            except Exception: pass
    with open(path, "a") as f: n = (run_live if a.mode == "live" else run_wayback)(a, f, seen)
    print("requests", n)
