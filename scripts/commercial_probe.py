"""Probe for the commercial (office space and shop) rent and sale scrapers. Read-only and polite:
 1. robots.txt of each portal (what is allowed for our user agent, per sample path);
 2. Wayback CDX index only (a list of archived URLs; it never opens a portal page) for office/shop/commercial pages of Pune, counted per year and kind (rent/sale);
 3. at most ONE live request per portal to a robots-allowed sample page, to see whether prices are in the HTML (title, JSON-LD, price tokens). A 403/429 or block page stops that host (no bypass).
Output: data/raw/scraped/commercial_probe.json (pushed to branch scraped-data by the workflow)."""
import json, re, sys, urllib.parse, collections
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import scrape_rent as sr
PORTALS = {"99acres": "www.99acres.com", "housing": "housing.com", "magicbricks": "www.magicbricks.com", "commonfloor": "www.commonfloor.com",
           "squareyards": "www.squareyards.com", "makaan": "www.makaan.com", "realestateindia": "www.realestateindia.com", "proptiger": "www.proptiger.com", "anarock": "www.anarock.com"}
KIND = re.compile(r"(office|shop|showroom|commercial|co-?working|warehouse|retail)", re.I)
NARROW = {"99acres": ["99acres.com/commercial-", "99acres.com/office-space", "99acres.com/shop"], "housing": ["housing.com/rent/commercial", "housing.com/in/buy/commercial", "housing.com/commercial"],
          "magicbricks": ["magicbricks.com/office-space", "magicbricks.com/shop", "magicbricks.com/commercial"], "commonfloor": ["commonfloor.com/commercial"], "squareyards": ["squareyards.com/commercial", "squareyards.com/rent/commercial"],
          "makaan": ["makaan.com/pune-residential-property/rent", "makaan.com/pune/commercial"], "realestateindia": ["realestateindia.com/pune-commercial", "realestateindia.com/commercial"]}
def cdx(host, city, n=600, y0=2016, y1=2026, prefix=None):
    h = prefix or host.replace("www.", ""); flt = urllib.parse.quote(f"original:.*(office|shop|showroom|commercial|coworking|co-working|retail).*{city}.*", safe="")
    q = f"https://web.archive.org/cdx/search/cdx?url={h}{'' if prefix else '/'}&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&filter={flt}&collapse=urlkey&from={y0}&to={y1}&limit={n}".replace(f"url={h}/&", f"url={h}&") if prefix else f"https://web.archive.org/cdx/search/cdx?url={h}{'' if prefix else '/'}&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&filter={flt}&collapse=urlkey&from={y0}&to={y1}&limit={n}"
    t = sr.get(q, 3.0, retries=1, timeout=170)
    try: return json.loads(t)[1:] if t else None
    except Exception: return None
def sniff(txt):
    ti = re.search(r"<title[^>]*>(.*?)</title>", txt, re.I | re.S)
    return {"bytes": len(txt), "title": (ti.group(1).strip()[:160] if ti else None), "json_ld": len(re.findall(r"application/ld\+json", txt)), "rupee_tokens": len(re.findall(r"₹|Rs\.?\s?\d|INR\s?\d", txt)), "next_data": "__NEXT_DATA__" in txt, "price_json": len(re.findall(r'"(?:price|rent|rentAmount|monthlyRent)"\s*:', txt))}
if __name__ == "__main__":
    out = {}; city = sys.argv[1] if len(sys.argv) > 1 else "pune"
    for name, host in PORTALS.items():
        r = {"host": host}
        try:
            rp = sr.robots(host); r["robots_read"] = rp is not None
        except Exception as e: r["robots_read"] = False
        rows = cdx(host, city)
        if rows is None:   # broad host-wide query timed out: try the narrower listing prefixes
            rows = []
            for pf in NARROW.get(name, []):
                x = cdx(host, city, n=300, prefix=pf); rows += x or []
        r["cdx_rows"] = None if rows is None else len(rows)
        if rows:
            yrs = collections.Counter(ts[:4] for ts, _ in rows); r["by_year"] = dict(sorted(yrs.items()))
            kinds = collections.Counter(("rent" if re.search(r"rent|lease", u, re.I) else "sale" if re.search(r"sale|buy|resale", u, re.I) else "other") + ":" + (KIND.search(u).group(1).lower() if KIND.search(u) else "?") for _, u in rows); r["kinds"] = dict(kinds.most_common(12))
            r["sample_urls"] = [u for _, u in rows[:: max(1, len(rows) // 8)][:8]]
            live = [u for ts, u in rows[-60:] if sr.allowed(u)][:1]   # newest archived URL pattern that robots allows, requested live once
            r["robots_allowed_samples"] = f"{sum(sr.allowed(u) for _, u in rows[:60])}/{min(60, len(rows))}"
            if live:
                t = sr.get(live[0], 6.0, retries=0, timeout=40); r["live_sample"] = {"url": live[0], **(sniff(t) if t else {"result": "no page (blocked, 404 or error)"})}
        print(name, json.dumps({k: v for k, v in r.items() if k != "sample_urls"}), flush=True); out[name] = r
    sr.OUT.mkdir(parents=True, exist_ok=True); json.dump(out, open(sr.OUT / "commercial_probe.json", "w"), indent=1)
