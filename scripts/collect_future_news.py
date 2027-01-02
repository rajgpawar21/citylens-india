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
KW = re.compile(r"tender|निविदा|flyover|उड्डाणपूल|उड्डाण पूल|metro|मेट्रो|grade separator|ring road|रिंग रोड|IT park|आयटी पार्क|bridge|पूल|SEZ|औद्योगिक|airport|विमानतळ|expressway|elevated|उन्नत|ring road|टनेल|tunnel|township|टाउनशिप", re.I)
def get(u):
    if not sr.allowed(u): print("robots refuses", u); return None
    time.sleep(a.delay)
    try: return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": sr.UA, "Accept": "application/rss+xml,text/html,*/*"}), timeout=60).read().decode("utf-8", "ignore")
    except Exception as e: print("error", u, str(e)[:80]); return None
out = sr.OUT; out.mkdir(parents=True, exist_ok=True); f = open(out / "future_live.jsonl", "w"); n = 0; tot = 0
for sid, u in FEEDS.items():
    t = get(u)
    if not t: continue
    try: root = ET.fromstring(t); items = root.findall(".//item")
    except Exception as e:
        print(sid, "not valid xml, regex fallback:", e)
        class _I:
            def __init__(s_, b): s_.b = b
            def findtext(s_, tag): m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", s_.b, re.S); return re.sub(r"<!\[CDATA\[|\]\]>", "", m.group(1)) if m else ""
        items = [_I(b) for b in re.findall(r"<item>(.*?)</item>", t, re.S)]
    k = 0
    for it in items:
        g = lambda x: (it.findtext(x) or "").strip(); title = html.unescape(g("title")); summ = re.sub(r"<[^>]+>", " ", html.unescape(g("description")))[:600]
        m = sorted(set(x.lower() for x in KW.findall(title + " " + summ)))
        tot += 1
        if m: f.write(json.dumps({"source": sid, "title": title, "link": g("link"), "published": g("pubDate"), "summary": summ, "matched": m}, ensure_ascii=False) + "\n"); k += 1; n += 1
    print(sid, "items", len(items), "matched", k, flush=True)
t = get("https://punemetrorail.org/tenders")
if t:
    (out / "punemetro_tenders_sample.html").write_text(t[:400000]); k = 0
    trs = re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S | re.I); rows = trs
    for tr in trs:
        txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " | ", tr))).strip(" |"); hs = re.findall(r'href="([^"]+)"', tr)
        if len(txt) > 25: f.write(json.dumps({"source": "punemetro_tenders", "title": txt[:400], "link": hs[0] if hs else "", "published": "", "summary": "", "matched": ["tender"]}, ensure_ascii=False) + "\n"); k += 1; n += 1
    print("punemetro_tenders table rows", len(rows), "kept", k)
PAGES = {"lokmat_pune": "https://www.lokmat.com/pune/", "abp_majha_pune": "https://marathi.abplive.com/news/pune", "midc_home": "https://midc.maharashtra.gov.in/", "bmrcl_home": "https://english.bmrc.co.in/", "ncrtc_tenders": "https://ncrtc.in/tenders/", "yeida_home": "https://yamunaexpresswayauthority.com/"}
import urllib.parse as up
for sid, u in PAGES.items():
    t = get(u)
    if not t: continue
    (out / f"{sid}_sample.html").write_text(t[:300000]); seen = set(); k = 0
    for h, inner in re.findall(r'<a[^>]+href="([^"#][^"]*)"[^>]*>(.*?)</a>', t, re.S | re.I):
        txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", inner))).strip()
        if len(txt) < 20 or txt in seen: continue
        m = sorted(set(x.lower() for x in KW.findall(txt)))
        if sid in ("midc_home", "ncrtc_tenders", "yeida_home", "bmrcl_home") and re.search(r"tender|निविदा|bid|eoi", txt + h, re.I): m = m or ["tender"]
        if not m: continue
        seen.add(txt); k += 1; n += 1
        f.write(json.dumps({"source": sid, "title": txt[:300], "link": up.urljoin(u, html.unescape(h)), "published": "", "summary": "", "matched": m}, ensure_ascii=False) + "\n")
    print(sid, "bytes", len(t), "matched links", k, flush=True)
# news sitemaps (titles and dates of recent articles, published by the papers for search engines); robots.txt lists them
PUNE = re.compile(r"pune|पुणे|पिंपरी|चिंचवड|हिंजवडी|हडपसर|खराडी|बाणेर|वाघोली", re.I)
for sid, host in {"lokmat": "https://www.lokmat.com", "abp_majha": "https://marathi.abplive.com", "loksatta": "https://www.loksatta.com", "sakal": "https://www.esakal.com", "pudhari": "https://www.pudhari.news", "maharashtratimes": "https://maharashtratimes.com"}.items():
    rb = get(host + "/robots.txt")
    if rb is None: print(sid, "robots.txt not readable"); continue
    sm = re.findall(r"(?im)^sitemap:\s*(\S+)", rb); cand = [x for x in sm if re.search("news", x, re.I)] or sm[:2]; print(sid, "sitemaps", len(sm), "using", cand[:2], flush=True)
    k = 0
    for u in cand[:2]:
        x = get(u)
        if not x: continue
        subs = re.findall(r"<sitemap>.*?<loc>(.*?)</loc>", x, re.S)
        if subs and "<url>" not in x: x = get(subs[0]) or ""   # sitemap index: the first (newest) child only
        for blk in re.findall(r"<url>(.*?)</url>", x, re.S)[:400]:
            loc = re.search(r"<loc>(.*?)</loc>", blk, re.S); ti = re.search(r"<news:title>(.*?)</news:title>", blk, re.S); dt_ = re.search(r"<news:publication_date>(.*?)</news:publication_date>", blk, re.S) or re.search(r"<lastmod>(.*?)</lastmod>", blk, re.S)
            title = html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", ti.group(1))).strip() if ti else ""; link = html.unescape(loc.group(1)).strip() if loc else ""
            txt = title or link; m = sorted(set(y.lower() for y in KW.findall(txt)))
            if m and (PUNE.search(txt) or "/pune" in link): f.write(json.dumps({"source": sid + "_sitemap", "title": title or link, "link": link, "published": dt_.group(1) if dt_ else "", "summary": "", "matched": m}, ensure_ascii=False) + "\n"); k += 1; n += 1
    print(sid, "pune development items", k, flush=True)
MT = "https://mahatenders.gov.in/nicgep/app?page=FrontEndLatestActiveTenders&service=page"
import http.cookiejar
CJ = http.cookiejar.CookieJar(); OP = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CJ))
def get_s(u):   # ordinary browser-like session: the portal hands out a session cookie on its home page; no login, no captcha involved
    if not sr.allowed(u): print("robots refuses", u); return None
    time.sleep(a.delay)
    try: return OP.open(urllib.request.Request(u, headers={"User-Agent": sr.UA, "Accept": "text/html,*/*"}), timeout=60).read().decode("utf-8", "ignore")
    except Exception as e: print("error", u, str(e)[:80]); return None
home = get_s("https://mahatenders.gov.in/nicgep/app"); print("mahatenders home bytes", len(home or ""), "cookies", len(CJ))
import urllib.parse as _up
lk = [_up.urljoin("https://mahatenders.gov.in/nicgep/app", html.unescape(h)) for h in re.findall(r'href="([^"]*)"', home or "") if re.search("LatestActiveTenders|TenderByOrganisation|FrontEndTendersByOrganisation", h, re.I)]
print("mahatenders links from home:", [x[:120] for x in lk[:4]])
t = get_s(lk[0]) if lk else get_s(MT)
if t:
    (out / "mahatenders_sample.html").write_text(t[:400000]); k = 0
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S | re.I):
        txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " | ", tr))).strip(" |"); hs = re.findall(r'href="([^"]+)"', tr)
        if len(txt) > 25: f.write(json.dumps({"source": "mahatenders", "title": txt[:500], "link": hs[0] if hs else "", "published": "", "summary": "", "matched": ["tender"]}, ensure_ascii=False) + "\n"); k += 1; n += 1
    print("mahatenders rows kept", k, "page bytes", len(t), "captcha word", bool(re.search("captcha", t, re.I)))
print("rows", n, "of", tot, "feed items")
