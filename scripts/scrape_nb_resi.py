"""Current (live) residential RENT listings from NoBroker locality pages, one request per 25 listings, per city. Same method and rules as scrape_commercial.py:
robots.txt checked, >= --delay seconds between requests, no login, 403/429/block page stops the host. Page: https://www.nobroker.in/flats-for-rent-in-<locality>_<city>
with the listings in the embedded `listPageProperties` JSON. Output rows match scrape_rent.py (url, bhk, sqft, locality, city, rent, furnishing, site, seen, mode) so
scripts/rent_intake.py + master_add_scraped.py take them unchanged. The first pages are saved as samples/ and the field names are printed, because the page layout can change.
  python scripts/scrape_nb_resi.py --city pune --max-minutes 120"""
import argparse, json, re, sys, time, collections, datetime
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_rent as sr
from scrape_commercial import list_page_properties, localities, slug, HOST

_dbg = 0; _dbg2 = 0
def lp_of(h):
    """Listings of a residential page. The state is a JSON string inside a script (quotes escaped), so unescape once, find the first listing (it carries "propertyCode"),
    walk back to the object that holds it, take the array that object sits in and parse it with the bracket matcher."""
    r = list_page_properties(h)
    if r: return r
    i = h.find("listPageProperties")
    if i < 0: return []
    m = re.search(r'(?<!\\)"', h[i:])   # end of the JS string literal that holds the state
    chunk = h[i:i + m.start()] if m else h[i:]
    try: seg = json.loads('"' + chunk + '"')
    except ValueError: seg = chunk.replace("\\\\", "\\").replace('\\"', '"')
    k = seg.find('"propertyCode"')
    if k < 0: return []
    depth = 0; st = None
    for q in range(k, -1, -1):
        c = seg[q]
        if c == "}": depth += 1
        elif c == "{":
            if depth == 0: st = q; break
            depth -= 1
    if st is None: return []
    j = st
    while j > 0 and seg[j - 1] in " \n": j -= 1
    if j == 0 or seg[j - 1] != "[":
        global _dbg
        if _dbg < 3: _dbg += 1; print("LPDBG before-first-listing:", repr(seg[max(0, st - 300):st + 60]), flush=True)
        return []   # first listing must open its array
    out = list_page_properties('"listPageProperties":' + seg[j - 1:])
    if not out:
        global _dbg2
        if _dbg2 < 2:
            _dbg2 += 1; print("LPDBG2 parse failed; seg len", len(seg), "first chars", repr(seg[j - 1:j + 80]), flush=True)
            try: sr.OUT.joinpath("samples", f"nbresi_seg_{_dbg2}.txt").write_text(seg[max(0, j - 200):j + 200000])
            except Exception as e: print("LPDBG2 save failed", e)
    return out or []

def bhk_of(p):
    for k in ("bhk", "type", "typeDesc", "propertyTitle", "title"):
        v = p.get(k)
        if v is None: continue
        m = re.search(r"(\d+)\s*-?\s*bhk", str(v), re.I) or re.search(r"bhk\s*(\d+)", str(v), re.I)
        if m: return int(m.group(1))
        if k == "bhk" and str(v).isdigit(): return int(v)
    return None

def records(h, url, city, today):
    out = []
    for p in lp_of(h):
        if p.get("buyerProperty"): continue
        rent = p.get("rent") or p.get("price"); b = bhk_of(p)
        loc = p.get("localityTruncated") or p.get("locality")
        if not rent or b not in (1, 2, 3) or not loc or not 2000 <= int(rent) <= 500000: continue
        fu = (p.get("furnishingDesc") or p.get("furnishing") or "")
        out.append({"url": f"{HOST}property/{p.get('propertyCode') or p.get('id')}", "bhk": b, "sqft": int(p["propertySize"]) if p.get("propertySize") else None, "locality": str(loc).strip().title(),
                    "city": city, "rent": int(rent), "furnishing": str(fu).lower().replace(" ", "-") or None, "site": "nobroker", "seen": today, "mode": "live"})
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--city", default="pune"); ap.add_argument("--delay", type=float, default=4.0); ap.add_argument("--pages", type=int, default=6)
    ap.add_argument("--max-minutes", type=float, default=240); ap.add_argument("--limit", type=int, default=100000); a = ap.parse_args()
    cslugs = {"bengaluru": ["bangalore"], "delhi_ncr": ["delhi", "gurgaon", "noida", "ghaziabad", "faridabad"]}.get(a.city, [sr.CITY_SLUG[a.city][0]])
    sr.OUT.mkdir(parents=True, exist_ok=True); path = sr.OUT / "nobroker_live.jsonl"; today = datetime.date.today().isoformat()
    PATS = ["flats-for-rent-in", "apartments-for-rent-in", "houses-for-rent-in", "properties-for-rent-in"]; pi = 0; shown_empty = 0; found_any = False
    queue = collections.deque(localities(a.city)); done = set(); n = ok = 0; t0 = time.time(); shown = 0; seen_ids = set()
    with open(path, "a") as f:
        while queue and n < a.limit and time.time() - t0 < a.max_minutes * 60:
            loc = queue.popleft(); sl = slug(loc)
            if sl in done: continue
            done.add(sl); hit = None
            for cs in ([hit] if hit else cslugs):
                if shown_empty < 4 and not found_any: pass
                url = f"{HOST}{PATS[pi]}-{sl}_{cs}"; page = 0
                while url and page < a.pages:
                    h = sr.get(url, a.delay, retries=1)
                    if "www.nobroker.in" in sr._blocked: print("host blocked: stopping"); return
                    n += 1
                    if not h: break
                    lp = lp_of(h)
                    if not lp and shown_empty < 4:   # diagnose: keep the page and say what it contains
                        shown_empty += 1; (sr.OUT / "samples").mkdir(exist_ok=True); (sr.OUT / "samples" / f"nbresi_empty_{a.city}_{shown_empty}.html").write_text(h[:150000])
                        kk = h.find("propertyCode"); ii = h.find("listPageProperties"); (sr.OUT / "samples" / f"nbresi_ctx_{a.city}_{shown_empty}.txt").write_text(f"i={ii} k={kk} len={len(h)}\n" + h[max(0, ii - 300):ii + 1500] + "\n=====\n" + h[max(0, kk - 1500):kk + 5000]); (sr.OUT / "samples" / f"nbresi_ctx_{a.city}_{shown_empty}.txt")
                        for mk in ("listPageProperties", "propertyCode"):
                            for mm in list(re.finditer(mk, h))[:2]: print("CTX", mk, repr(h[max(0, mm.start() - 120):mm.start() + 260]), flush=True)
                        t = re.search(r"<title>([^<]*)", h); print("EMPTY", url, len(h), (t.group(1) if t else "")[:90], "| markers:", [m for m in ("listPageProperties", "__NEXT_DATA__", "propertyCode", "captcha", "Access Denied") if m in h], flush=True)
                        if shown_empty == 2 and not found_any and pi + 1 < len(PATS): pi += 1; print("switching URL pattern to", PATS[pi], flush=True)
                    if lp and shown < 2: shown += 1; print("fields:", sorted(lp[0])[:60], flush=True); (sr.OUT / "samples").mkdir(exist_ok=True); (sr.OUT / "samples" / f"nbresi_{a.city}_{shown}.html").write_text(h[:150000])
                    rs = [r for r in records(h, url, a.city, today) if r["url"] not in seen_ids]
                    for r in rs: seen_ids.add(r["url"]); f.write(json.dumps(r) + "\n")
                    f.flush(); ok += len(rs)
                    if lp: found_any = True
                    if lp and not hit: hit = cs
                    for p in lp:   # snowball: localities seen in the results
                        l = p.get("localityTruncated") or p.get("locality")
                        if l and slug(l) not in done and l not in queue: queue.append(l)
                    print(url, "page", len(lp), "kept", len(rs), "total", ok, "queue", len(queue), flush=True)
                    nxt = re.search(r'rel="next" href="([^"]+)"', h); url = nxt.group(1) if nxt and len(lp) >= 20 else None; page += 1
                if hit: break
    print(f"requests {n}, kept {ok} listings -> {path}")
main()
