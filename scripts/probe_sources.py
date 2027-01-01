#!/usr/bin/env python3
"""Read-only probe of the Future-tab sources. For each source: robots.txt verdict, one page fetch (polite delay), HTTP status, size, captcha / login / bot-wall markers,
RSS or sitemap links, share of Marathi text, a few headline-like lines. Nothing is bypassed: a refusal, a captcha or a login wall is REPORTED as such and that source is marked manual/blocked.
Output: data/raw/scraped/probe_probe.jsonl (one JSON row per source) and a table on stdout.   python scripts/probe_sources.py [--only id,id]"""
import json, re, sys, time, argparse, urllib.request, urllib.error, gzip
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); import scrape_rent as sr
ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ap.add_argument("--delay", type=float, default=4.0); a = ap.parse_args()
src = json.load(open(Path(__file__).resolve().parents[1] / "config/future_sources.json"))["sources"]
if a.only: src = [s for s in src if s["id"] in a.only.split(",")]
out = sr.OUT; out.mkdir(parents=True, exist_ok=True); f = open(out / "probe_probe.jsonl", "w")
CAP = re.compile(r"captcha|recaptcha|hcaptcha|g-recaptcha|cf-challenge|just a moment|are you a robot|verify you are human|access denied", re.I)
LOGIN = re.compile(r"type=[\"']password[\"']|sign in to (continue|read)|subscribe to (read|continue)|login to (continue|view)|paywall", re.I)
import urllib.robotparser, urllib.parse
def robots_info(url):
    """Why robots said no: the robots.txt status and the Disallow rules of the matching group that hit this path."""
    u = urllib.parse.urlparse(url); ru = f"{u.scheme}://{u.netloc}/robots.txt"; info = {"robots_url": ru}
    try:
        req = urllib.request.Request(ru, headers={"User-Agent": sr.UA}); t = urllib.request.urlopen(req, timeout=30).read(300_000).decode("utf-8", "ignore"); info["robots_status"] = 200
        hit = []; grp = []
        for line in t.splitlines():
            line = line.split("#")[0].strip()
            if line.lower().startswith("user-agent"): grp = ([] if hit is None else grp); grp.append(line.split(":", 1)[1].strip().lower())
            elif line.lower().startswith("disallow") and any(g in ("*", "citylensresearchbot") for g in grp):
                d = line.split(":", 1)[1].strip()
                if d and (u.path or "/").startswith(d): hit.append(d)
            elif not line: grp = []
        info["matching_disallow"] = hit[:5]; info["sitemaps"] = re.findall(r"(?im)^sitemap:\s*(\S+)", t)[:3]
    except urllib.error.HTTPError as e: info["robots_status"] = e.code
    except Exception as e: info["robots_status"] = "error: " + str(e)[:80]
    return info
KW = re.compile(r"tender|निविदा|flyover|उड्डाणपूल|उड्डाण पूल|metro|मेट्रो|grade separator|ring road|रिंग रोड|IT park|आयटी पार्क|bridge|पूल|crore|कोटी", re.I)
for s in src:
    r = {"id": s["id"], "kind": s["kind"], "url": s["url"], "robots": None, "status": None, "bytes": 0, "captcha": False, "login_or_paywall": False, "rss": [], "marathi_share": 0.0, "titles": [], "verdict": "", "error": ""}
    try:
        r["robots"] = bool(sr.allowed(s["url"]))
        if not r["robots"]: r["verdict"] = "blocked by robots.txt (not fetched)"; r.update(robots_info(s["url"]))
        else:
            time.sleep(a.delay)
            req = urllib.request.Request(s["url"], headers={"User-Agent": sr.UA, "Accept": "text/html,application/json,application/rss+xml,*/*", "Accept-Language": "mr,en;q=0.8", "Accept-Encoding": "gzip"})
            try:
                with urllib.request.urlopen(req, timeout=40) as resp:
                    raw = resp.read(1_500_000); r["status"] = resp.status
                    if resp.headers.get("Content-Encoding") == "gzip": raw = gzip.decompress(raw)
                    r["content_type"] = resp.headers.get("Content-Type", "")
            except urllib.error.HTTPError as e: r["status"] = e.code; raw = e.read(200_000) if hasattr(e, "read") else b""
            t = raw.decode("utf-8", "ignore"); r["bytes"] = len(raw)
            r["captcha"] = bool(CAP.search(t)); r["login_or_paywall"] = bool(LOGIN.search(t))
            r["rss"] = re.findall(r"<link[^>]+type=[\"']application/(?:rss|atom)\+xml[\"'][^>]*href=[\"']([^\"']+)", t, re.I)[:3]
            txt = re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", t)); letters = [c for c in txt if c.isalpha()]
            r["marathi_share"] = round(sum("\u0900" <= c <= "\u097f" for c in letters) / max(1, len(letters)), 2)
            r["titles"] = [re.sub(r"\s+", " ", x).strip()[:120] for x in re.findall(r"<h[1-3][^>]*>(.*?)</h[1-3]>", re.sub(r"<[^>]+?(?=>)", lambda m: m.group(0), t), re.S)][:6]
            r["titles"] = [re.sub(r"<[^>]+>", "", x).strip() for x in r["titles"] if re.sub(r"<[^>]+>", "", x).strip()][:5]
            lines = [re.sub(r"\s+", " ", x).strip() for x in re.split(r"\n|<br\s*/?>|</(?:li|p|tr|a|h\d)>", txt)]
            r["keyword_lines"] = [x[:160] for x in lines if 15 < len(x) < 400 and KW.search(x)][:6]; r["keyword_hits"] = sum(1 for x in lines if KW.search(x)); r["links"] = len(re.findall(r"<a\s", t, re.I))
            if r["status"] in (403, 429, 401): r["verdict"] = f"refused (HTTP {r['status']})"
            elif r["status"] and r["status"] >= 400: r["verdict"] = f"error HTTP {r['status']}"
            elif r["captcha"]: r["verdict"] = "captcha / bot wall marker on the page"
            elif r["login_or_paywall"]: r["verdict"] = "login or paywall marker"
            else: r["verdict"] = "open (page readable)"
    except Exception as e: r["error"] = str(e)[:160]; r["verdict"] = "unreachable: " + r["error"]
    f.write(json.dumps(r, ensure_ascii=False) + "\n"); f.flush()
    print(f"{s['id']:24} kw={r.get('keyword_hits', 0):>3} {s['kind']:8} robots={r['robots']!s:5} http={r['status']} bytes={r['bytes']:>8} mr={r['marathi_share']:.2f} rss={len(r['rss'])} -> {r['verdict']}", flush=True)
