"""Find out which listing-URL patterns the Wayback Machine index holds for each portal's SALE pages.
Only asks web.archive.org's CDX index (a list of URLs); it never opens a portal page. Output is printed (and written to data/raw/scraped/probe.json)."""
import json, re, sys, urllib.parse, collections
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import scrape_rent as sr
CANDS = [("housing.com/price-trends/", ""), ("99acres.com/property-rates-and-price-trends", ""), ("magicbricks.com/property-rates", ""), ("nobroker.in/property/sale/pune", ""), ("nobroker.in/property/sale/hyderabad", ""), ("nobroker.in/property/sale/delhi", ""), ("nobroker.in/property/sale/bangalore", ""), ("nobroker.in/property-rates", ""), ("squareyards.com/sale-rates", "")]
def probe(prefix, word, city, y0=2018, y1=2026, n=400):
    slugs = "|".join(re.escape(x) for x in sr.CITY_SLUG[city]); flt = urllib.parse.quote(f"original:.*{word}.*({slugs}).*", safe="")
    q = f"https://web.archive.org/cdx/search/cdx?url={prefix}&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&filter={flt}&collapse=urlkey&from={y0}&to={y1}&limit={n}"
    t = sr.get(q, 3.0, retries=1, timeout=150)
    try: return json.loads(t)[1:] if t else None
    except Exception: return None
if __name__ == "__main__":
    import collections
    out = {}
    for prefix, word in CANDS:
        q = f"https://web.archive.org/cdx/search/cdx?url={prefix}&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&collapse=urlkey&from=2016&to=2026&limit=300"
        t = sr.get(q, 3.0, retries=1, timeout=170)
        try: rows = json.loads(t)[1:] if t else None
        except Exception: rows = None
        if rows is None: print(prefix, "-> no answer", flush=True); out[prefix] = None; continue
        yrs = collections.Counter(ts[:4] for ts, _ in rows); out[prefix] = {"rows": len(rows), "years": dict(yrs), "sample": [u for _, u in rows[:8]]}
        print(prefix, "->", len(rows), "urls; years", dict(sorted(yrs.items())), flush=True); [print("    ", u) for _, u in rows[::max(1, len(rows) // 5)][:6]]
    sr.OUT.mkdir(parents=True, exist_ok=True); json.dump(out, open(sr.OUT / "probe.json", "w"), indent=1)
