"""NoBroker commercial pages: (1) list the URL patterns the Wayback index holds under nobroker.in/commercial-* for a city (index only), counted per pattern and year;
(2) fetch ONE live page per pattern (robots-checked, polite) and save the HTML so the parser can be written against real pages. No bypass: 403/429/block page stops the host."""
import json, re, sys, collections
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import scrape_rent as sr, urllib.parse
city = sys.argv[1] if len(sys.argv) > 1 else "pune"; slug = sr.CITY_SLUG[city][0]
q = f"https://web.archive.org/cdx/search/cdx?url=nobroker.in/commercial-&matchType=prefix&output=json&fl=timestamp,original&filter=statuscode:200&filter=original:.*{slug}.*&collapse=urlkey&from=2016&to=2026&limit=3000"
t = sr.get(q, 3.0, retries=1, timeout=170); rows = json.loads(t)[1:] if t else []
pat = collections.defaultdict(list)
for ts, u in rows:
    m = re.match(r"https?://(?:www\.)?nobroker\.in/(commercial-[a-z-]+?-(?:in|near))-(.+)$", u)
    if m: pat[m.group(1)].append((ts, u, m.group(2)))
rep = {p: {"n": len(v), "years": dict(sorted(collections.Counter(ts[:4] for ts, _, _ in v).items())), "example": v[-1][1]} for p, v in pat.items()}
print(json.dumps(rep, indent=1)); sr.OUT.mkdir(parents=True, exist_ok=True); (sr.OUT / "samples").mkdir(exist_ok=True)
# live: one page per pattern, plus the same locality across the 4 main shapes (rent/sale x shops/office) so they can be compared
loc = sys.argv[2] if len(sys.argv) > 2 else "kothrud_pune"
cands = [v[-1][1] for v in pat.values()] + [f"https://www.nobroker.in/commercial-{k}-in-{loc}" for k in ("shops-for-rent", "shops-for-sale", "office-space-for-rent", "office-space-for-sale", "properties-for-rent", "properties-for-sale")]
seen = set()
for u in cands:
    if u in seen: continue
    seen.add(u); h = sr.get(u, 6.0, retries=0, timeout=40)
    print("LIVE", u, "->", None if h is None else len(h), flush=True)
    if h: (sr.OUT / "samples" / ("nb_" + re.sub(r"[^a-z0-9]+", "_", urllib.parse.urlparse(u).path.lower())[:90] + ".html")).write_text(h)
json.dump(rep, open(sr.OUT / "nb_commercial_patterns.json", "w"), indent=1)
