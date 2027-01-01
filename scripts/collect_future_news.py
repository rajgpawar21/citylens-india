#!/usr/bin/env python3
"""Future-tab collector, open sources only: RSS feeds (PMRDA, MSRDC, MIDC, TV9 Marathi Pune) and the Pune Metro tenders page.
Keeps items that match development keywords (tender, flyover, metro, ring road, IT park, bridge, crore, Marathi equivalents).
robots.txt respected through scrape_rent.allowed, polite delay, no login, stops on a refusal. Output data/raw/scraped/future_live.jsonl:
{source,title,link,published,summary,matched}. Classification into projects happens afterwards, in-session (no model on Actions).
usage: collect_future_news.py [--trial]"""
import json, re, sys, time, argparse, urllib.request, html
import xml.etree.ElementTree as ET
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); import scrape_rent as sr
ap = argparse.ArgumentParser(); ap.add_argument("--trial", action="store_true"); ap.add_argument("--delay", type=float, default=5); a = ap.parse_args()
FEEDS = {"pmrda": "https://www.pmrda.gov.in/feed/", "msrdc": "https://msrdc.org/feed/", "midc": "https://midc.maharashtra.gov.in/feed/", "tv9_marathi_pune": "https://www.tv9marathi.com/maharashtra/pune/feed"}
KW = re.compile(r"tender|निविदा|flyover|उड्डाणपूल|उड्डाण पूल|metro|मेट्रो|grade separator|ring road|रिंग रोड|IT park|आयटी पार्क|bridge|पूल|crore|कोटी|SEZ|industrial|औद्योगिक|airport|विमानतळ|expressway|project|प्रकल्प", re.I)
def get(u):
    if not sr.allowed(u): print("robots refuses", u); return None
    time.sleep(a.delay)
    try: return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": sr.UA, "Accept": "application/rss+xml,text/html,*/*"}), timeout=60).read().decode("utf-8", "ignore")
    except Exception as e: print("error", u, str(e)[:80]); return None
out = sr.OUT; out.mkdir(parents=True, exist_ok=True); f = open(out / "future_live.jsonl", "w"); n = 0; tot = 0
for sid, u in FEEDS.items():
    t = get(u)
    if not t: continue
    try: root = ET.fromstring(t)
    except Exception as e: print(sid, "not xml", e); continue
    items = root.findall(".//item"); k = 0
    for it in items:
        g = lambda x: (it.findtext(x) or "").strip(); title = html.unescape(g("title")); summ = re.sub(r"<[^>]+>", " ", html.unescape(g("description")))[:600]
        m = sorted(set(x.lower() for x in KW.findall(title + " " + summ)))
        tot += 1
        if m: f.write(json.dumps({"source": sid, "title": title, "link": g("link"), "published": g("pubDate"), "summary": summ, "matched": m}, ensure_ascii=False) + "\n"); k += 1; n += 1
    print(sid, "items", len(items), "matched", k, flush=True)
t = get("https://punemetrorail.org/tenders")
if t:
    rows = re.findall(r'<a[^>]+href="([^"]+)"[^>]*>([^<]{12,300})</a>', t); k = 0
    for h, txt in rows:
        txt = html.unescape(txt).strip()
        if re.search(r"tender|निविदा|RFP|RFQ|bid|EOI|corrigendum", txt, re.I):
            f.write(json.dumps({"source": "punemetro_tenders", "title": txt, "link": h, "published": "", "summary": "", "matched": ["tender"]}, ensure_ascii=False) + "\n"); k += 1; n += 1
    print("punemetro_tenders links", len(rows), "tender-like", k)
print("rows", n, "of", tot, "feed items")
