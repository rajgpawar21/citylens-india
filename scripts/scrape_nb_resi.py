"""Current (live) residential RENT listings from NoBroker locality pages, one request per 25 listings, per city. Same method and rules as scrape_commercial.py:
robots.txt checked, >= --delay seconds between requests, no login, 403/429/block page stops the host. Page: https://www.nobroker.in/flats-for-rent-in-<locality>_<city>
with the listings in the embedded `listPageProperties` JSON. Output rows match scrape_rent.py (url, bhk, sqft, locality, city, rent, furnishing, site, seen, mode) so
scripts/rent_intake.py + master_add_scraped.py take them unchanged. The first pages are saved as samples/ and the field names are printed, because the page layout can change.
  python scripts/scrape_nb_resi.py --city pune --max-minutes 120"""
import argparse, json, re, sys, time, collections, datetime
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_rent as sr
from scrape_commercial import localities, slug, HOST

def _grab(w, key, num=False):
    m = re.search(r'\\"' + key + r'\\":' + (r'(-?[\d.]+)' if num else r'\\"((?:[^\\"]|\\(?!"))*)\\"'), w)
    return m.group(1) if m else None

def listings(h):
    """One dict per listing. The page state is an escaped JSON string whose listing objects carry \\"propertyCode\\"; the fields of a listing are read from that point to the next listing
    (id, typeDesc = "2 BHK", locality, formattedPrice, buyerProperty, city, latitude, ...). Regex on the raw text, so no JSON nesting or escaping can break it."""
    pos = [m.start() for m in re.finditer(r'\\"propertyCode\\":', h)]; out = {}
    for n, st in enumerate(pos):
        w = h[st:(pos[n + 1] if n + 1 < len(pos) else st + 12000)][:12000]; pid = _grab(w, "id")
        if not pid or pid in out: continue
        out[pid] = {"id": pid, "type": _grab(w, "typeDesc") or _grab(w, "propertyTitle"), "locality": _grab(w, "locality"), "price": _grab(w, "formattedPrice"), "buyer": _grab(w, "buyerProperty") == "true" if False else bool(re.search(r'\\"buyerProperty\\":true', w)),
                    "city": _grab(w, "city"), "size": _grab(w, "propertySize", True), "furn": _grab(w, "furnishingDesc") or _grab(w, "furnishing"), "lat": _grab(w, "latitude", True), "url": _grab(w, "detailUrl")}
    return list(out.values())

def records(h, url, city, today):
    out = []
    for p in listings(h):
        if p["buyer"]: continue
        m = re.search(r"(\d+)\s*BHK", p["type"] or "", re.I); b = int(m.group(1)) if m else None
        try: rent = int(re.sub(r"[^\d]", "", p["price"] or ""))
        except ValueError: rent = None
        mu = re.search(r"for-rs-(\d+)", p["url"] or "")
        if not rent and mu: rent = int(mu.group(1))
        loc = (p["locality"] or "").strip()
        if not rent or b not in (1, 2, 3) or not loc or not 2000 <= rent <= 500000 or (p["city"] or "").lower() not in sr.CITY_SLUG.get(city, (city,)) + (city,) and city != "delhi_ncr": continue
        out.append({"url": f"{HOST}property/{p['id']}", "bhk": b, "sqft": int(float(p["size"])) if p["size"] else None, "locality": loc.title(), "city": city, "rent": rent,
                    "furnishing": (p["furn"] or "").lower().replace(" ", "-") or None, "site": "nobroker", "seen": today, "mode": "live"})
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
                    lp = listings(h)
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
                        l = p.get("locality")
                        if l and slug(l) not in done and l not in queue: queue.append(l)
                    print(url, "page", len(lp), "kept", len(rs), "total", ok, "queue", len(queue), flush=True)
                    nxt = re.search(r'rel="next" href="([^"]+)"', h); url = nxt.group(1) if nxt and len(lp) >= 20 else None; page += 1
                if hit: break
    print(f"requests {n}, kept {ok} listings -> {path}")
main()
