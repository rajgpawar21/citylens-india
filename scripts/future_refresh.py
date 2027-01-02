#!/usr/bin/env python3
"""Weekly refresh of the Future tab's automatic data (runs on GitHub Actions, see .github/workflows/future-refresh.yml).
1. reads the file collect_future_news.py just wrote (data/raw/scraped/future_live.jsonl),
2. rebuilds web/data/pune/future_projects.json from the Pune Metro tender rows (build_future_projects.py),
3. appends new notices to web/data/pune/future_feed.json (append-only; each item keeps the date it was first seen). Only notices about development count:
   Pune Metro tenders that are growth-relevant (construction, systems, consultancy, commercial) and PMRDA / MSRDC / MIDC / newspaper items whose headline matched the development keywords.
The curated list (future_planned.json: announced IT parks, SEZs, offices) is NOT changed here: it is updated in a session with a person checking sources (docs/FUTURE_TAB_PLAN.md section 17).
usage: future_refresh.py [--live path] [--today YYYY-MM-DD]"""
import argparse, datetime as dt, hashlib, json, re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser(); ap.add_argument("--live", default=str(ROOT / "data/raw/scraped/future_live.jsonl")); ap.add_argument("--today", default=dt.date.today().isoformat()); a = ap.parse_args()
live = Path(a.live)
if not live.exists() or live.stat().st_size == 0: raise SystemExit("no collector output; nothing changed")
rows = [json.loads(l) for l in open(live) if l.strip()]
if not any(r["source"] == "punemetro_tenders" for r in rows) and len(rows) < 5: raise SystemExit("collector returned almost nothing; keeping the old files")
subprocess.run([sys.executable, str(ROOT / "scripts/build_future_projects.py"), str(live)], check=True)
proj = json.load(open(ROOT / "web/data/pune/future_projects.json"))
feedp = ROOT / "web/data/pune/future_feed.json"; feed = json.load(open(feedp)) if feedp.exists() else {"city": "pune", "items": []}
seen = {i["id"] for i in feed["items"]}; new = []
def add(src, title, link, extra):
    k = hashlib.sha1((src + "|" + (link or title)).encode()).hexdigest()[:12]
    if k in seen: return
    seen.add(k); new.append({"id": k, "first_seen": a.today, "source": src, "title": title[:300], "link": link, **extra})
for t in proj["tenders"]:
    if t["growth_relevant"] and t["class"] != "operations" and t["stage"] in ("open", "result"):
        add("punemetro_tenders", f'{t["no"].split(" ")[0]}: {t["work"][:220]}', "https://punemetrorail.org/tenders", {"kind": "tender", "class": t["class"], "stage": t["stage"], "opening": t["opening"]})
for r in rows:
    if r["source"] in ("pmrda", "msrdc", "midc", "tv9_marathi_pune", "lokmat_pune", "abp_majha_pune", "lokmat_sitemap", "abp_majha_sitemap", "maharashtratimes_sitemap") and r["matched"]:
        add(r["source"], r["title"], r["link"], {"kind": "notice" if r["source"] in ("pmrda", "msrdc", "midc") else "news", "published": r.get("published", "")})
# other cities: agency pages read by the collector (public, robots honoured). Only link text that matched the development or tender keywords is kept.
NOISE = re.compile(r"legal|advocate|empanel|audit|insurance|manpower|housekeeping|security service|catering|stationery|recruit", re.I)   # administrative tenders do not show development
OTHER = {"bmrcl_home": "bengaluru", "ncrtc_tenders": "delhi_ncr", "yeida_home": "delhi_ncr"}; oc = {}
for r in rows:
    c = OTHER.get(r["source"])
    if c and r["matched"] and not NOISE.search(r["title"]): oc.setdefault(c, []).append(r)
for c, rs in oc.items():
    fp = ROOT / f"web/data/{c}/future_feed.json"; fd = json.load(open(fp)) if fp.exists() else {"city": c, "items": []}; sn = {i["id"] for i in fd["items"]}; nn = 0
    for r in rs:
        k = hashlib.sha1((r["source"] + "|" + (r["link"] or r["title"])).encode()).hexdigest()[:12]
        if k in sn: continue
        sn.add(k); nn += 1; fd["items"].append({"id": k, "first_seen": a.today, "source": r["source"], "title": r["title"][:300], "link": r["link"], "kind": "notice"})
    fd["items"] = sorted(fd["items"], key=lambda i: i["first_seen"], reverse=True)[:1500]; fd["updated"] = a.today
    json.dump(fd, open(fp, "w"), ensure_ascii=False, separators=(",", ":")); print(c, "new feed items", nn)
feed["items"] = sorted(feed["items"] + new, key=lambda i: i["first_seen"], reverse=True)[:1500]; feed["updated"] = a.today
json.dump(feed, open(feedp, "w"), ensure_ascii=False, separators=(",", ":")); print("tenders", proj["n"], "| new feed items", len(new), "| feed size", len(feed["items"]))
