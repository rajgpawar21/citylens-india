"""Collect current development news per city, classify it by how much it matters for locality value, place it on the map.

Source: Google News RSS search feeds (headline, link, outlet, date only; article text is never stored).
Output: web/data/news.json  (items + a per-area "catalyst index").
Run daily by .github/workflows/news.yml. Offline use: --fixture FILE (RSS xml) for tests.

Catalyst index (per area, 0-100) = 100 * (1 - exp(-sum(topic_weight * recency_decay))) over items placed on that area.
It is a transparent attention/pipeline signal, NOT a validated price predictor, and is not part of the Overall score.
"""
import argparse, datetime as dt, html, json, math, re, sys, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CFG = json.loads((ROOT / "config/news.json").read_text())
OUT = ROOT / "web/data/news.json"
FEED = "https://news.google.com/rss/search?q={q}+when:30d&hl=en-IN&gl=IN&ceid=IN:en"
UA = "citylens-india-news/1.0 (+https://github.com/rajgpawar21/citylens-india)"


def norm(s):
    return re.sub(r"[^a-z0-9 ]+", " ", html.unescape(s or "").lower()).strip()


def parse_rss(xml_text):
    """-> list of dict(title, url, source, date iso). Google titles end with ' - Outlet'."""
    out = []
    root = ET.fromstring(xml_text)
    for it in root.iter("item"):
        title = html.unescape((it.findtext("title") or "").strip()); link = (it.findtext("link") or "").strip()
        src_el = it.find("source"); src = (src_el.text if src_el is not None else "") or ""
        if src and title.endswith(" - " + src): title = title[: -len(src) - 3].strip()
        elif " - " in title and not src: title, src = title.rsplit(" - ", 1)
        try: d = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone(dt.timezone.utc).date().isoformat()
        except Exception: continue
        if title and link: out.append({"title": title, "url": link, "source": src.strip(), "date": d})
    return out


def is_noise(title):
    n = norm(title); return any(k in n for k in CFG.get("noise", []))


def similar(a, b):
    A, B = set(norm(a).split()), set(norm(b).split()); return len(A & B) / max(1, len(A | B)) >= 0.6


AMBIG = {"srinagar", "jaipur", "kanpur", "ahmedabad", "aurangabad"}   # place names that are also famous elsewhere: need the city named too


def classify(title):
    """Best topic by weight among keyword hits; risk topic is reported separately so a positive topic is still found."""
    n = " " + norm(title) + " "; hits = {}
    for k, t in CFG["topics"].items():
        for kw in t["kw"]:
            if re.search(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9]{3})", n): hits[k] = hits.get(k, 0) + 1
    if not hits: return None, 0.0
    risk = "risk" in hits and len(hits) > 0
    pos = {k: v for k, v in hits.items() if k != "risk"}
    topic = max(pos, key=lambda k: (CFG["topics"][k]["weight"], pos[k])) if pos else "risk"
    w = CFG["topics"][topic]["weight"]
    if risk and pos: w = -abs(CFG["topics"]["risk"]["weight"]) if re.search(r"withdraw|scrapp|cancel|ban|stay on", n) else w
    return topic, w


BIG = {"delhi", "mumbai", "kanpur", "gwalior", "lucknow", "varanasi", "agra", "bhopal", "nagpur", "chennai", "kolkata", "jaipur", "patna", "dehradun"}


def city_terms(city):
    return [norm(q) for q in CFG["cities"][city]["q"]]


def mentions_city(title, city):
    n = " " + norm(title) + " "
    return any(" " + t + " " in n for t in city_terms(city))


def gazetteer(city):
    """Names of places on the map: rent areas, corridors, SEZ / park / station points. -> list of (norm name, display, kind, x, y)."""
    d = ROOT / "web/data" / city; g = {}
    def add(name, kind, x=None, y=None, minlen=5):
        k = norm(name)
        if len(k) >= minlen and k not in g and k not in {norm(city), "delhi", "noida", "pune", "hyderabad", "bengaluru", "road", "city"}: g[k] = (name, kind, x, y)
    for f in ("rent.full.json", "rent.json"):
        if (d / f).exists():
            for a in json.loads((d / f).read_text()).get("areas") or []: add(a["name"], "area", a.get("x"), a.get("y"))
            break
    if (d / "corridors.json").exists():
        for c in json.loads((d / "corridors.json").read_text()).get("corridors", []):
            sp = c.get("spine") or []; mid = sp[len(sp) // 2] if sp else (None, None)
            add(c["name"], "corridor", mid[0], mid[1]); [add(p.strip(" ()"), "corridor", mid[0], mid[1], 6) for p in re.split(r"[–/-]", c["name"]) if len(norm(p)) > 5 and norm(p) not in BIG]
    return g


def place(title, gaz):
    n = " " + norm(title) + " "; found = []
    for k in sorted(gaz, key=len, reverse=True):
        if re.search(r"(?<![a-z0-9])" + re.escape(k) + r"(?![a-z0-9])", n) and not any(k in f[0] for f in found): found.append((k, gaz[k]))
    return [{"name": v[0], "kind": v[1], "x": v[2], "y": v[3]} for _, v in found[:4]]


def decay(date, today, half):
    return 0.5 ** (max(0, (today - dt.date.fromisoformat(date)).days) / half)


def build(items_by_city, today, prev=None):
    half, keep = CFG["half_life_days"], CFG["keep_days"]; out = {"updated": today.isoformat(), "method": "docs/NEWS.md", "cities": {}}; arch = {}
    for city in CFG["cities"]:
        gaz = gazetteer(city) if (ROOT / "web/data" / city).exists() else {}
        seen, items = set(), []
        pool = (items_by_city.get(city) or []) + [i for i in ((prev or {}).get("cities", {}).get(city, {}).get("items", []))]
        for it in pool:
            key = norm(it["title"])[:90]
            if key in seen: continue
            seen.add(key)
            if (today - dt.date.fromisoformat(it["date"])).days > keep: continue
            topic, w = classify(it["title"])
            if not topic or is_noise(it["title"]): continue
            if any(similar(it["title"], j["title"]) for j in items): continue   # same story from another outlet
            places = place(it["title"], gaz)
            # same topic, same first place, within 3 days: one story told by several outlets in different words (counted once so the index is not inflated)
            if places and any(j["topic"] == topic and j["places"] and j["places"][0]["name"] == places[0]["name"] and abs((dt.date.fromisoformat(j["date"]) - dt.date.fromisoformat(it["date"])).days) <= 3 for j in items): continue
            # relevance gate: the headline must name the city (or its metro authority) or a place on this city's map;
            # a bare area name that is also a famous other place (e.g. Srinagar) only counts together with the city name
            if not mentions_city(it["title"], city): places = [p for p in places if norm(p["name"]) not in AMBIG]
            if not mentions_city(it["title"], city) and not [p for p in places if p["kind"] == "corridor" or len(norm(p["name"])) >= 8]: continue
            if not mentions_city(it["title"], city): places = [p for p in places if p["kind"] == "corridor" or len(norm(p["name"])) >= 8]
            items.append({"title": it["title"], "url": it["url"], "source": it["source"], "date": it["date"], "topic": topic, "weight": w, "places": places})
        items.sort(key=lambda i: (i["date"], abs(i["weight"])), reverse=True); arch[city] = list(items); items = items[: CFG["max_items_per_city"]]
        acc = {}
        for i in items:
            for p in i["places"]:
                a = acc.setdefault(p["name"], {"name": p["name"], "kind": p["kind"], "x": p["x"], "y": p["y"], "raw": 0.0, "n": 0})
                a["raw"] += i["weight"] * decay(i["date"], today, half); a["n"] += 1
        cat = sorted(({"name": a["name"], "kind": a["kind"], "x": a["x"], "y": a["y"], "n": a["n"], "index": round(math.copysign(100 * (1 - math.exp(-abs(a["raw"]))), a["raw"]), 1)} for a in acc.values()), key=lambda a: -a["index"])
        out["cities"][city] = {"items": items, "catalyst": cat}
    out["_archive"] = arch   # every item that passed the gates, before the per-city cap (written to web/data/news_archive/, removed from news.json)
    return out


ARCH = ROOT / "web/data/news_archive"


def archive_update(arch, today, out_dir=None):
    """Append-only archive: every headline that ever passed the gates is kept, per city (web/data/news_archive/<city>.json). news.json keeps only the latest 120 items for 365 days; this file keeps all of them."""
    d = out_dir or ARCH; d.mkdir(parents=True, exist_ok=True)
    for city, items in arch.items():
        f = d / f"{city}.json"; old = json.loads(f.read_text()) if f.exists() else {"city": city, "items": []}
        seen = {norm(i["title"])[:90] for i in old["items"]} | {i["url"] for i in old["items"]}; new = 0
        for i in items:
            if norm(i["title"])[:90] in seen or i["url"] in seen: continue
            old["items"].append({**i, "places": [p["name"] for p in i["places"]], "first_seen": today.isoformat()}); seen.add(norm(i["title"])[:90]); new += 1
        old["items"].sort(key=lambda i: (i["date"], abs(i["weight"])), reverse=True); old["updated"] = today.isoformat(); old["n"] = len(old["items"])
        f.write_text(json.dumps(old, ensure_ascii=False, separators=(",", ":"))); print("archive", city, "+%d" % new, "total", old["n"])


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA}); return urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--fixture"); ap.add_argument("--city"); ap.add_argument("--today"); ap.add_argument("--out"); ap.add_argument("--empty", action="store_true"); a = ap.parse_args()
    today = dt.date.fromisoformat(a.today) if a.today else dt.date.today(); out = Path(a.out) if a.out else OUT; prev = json.loads(out.read_text()) if out.exists() else None
    got, errs = {}, []
    if a.empty: pass
    elif a.fixture:
        got[a.city or "pune"] = parse_rss(Path(a.fixture).read_text())
    else:
        for city, c in CFG["cities"].items():
            lst = []
            for q in c["q"]:
                for tpl in CFG["queries"]:
                    try: lst += parse_rss(fetch(FEED.format(q=urllib.parse.quote(tpl.format(c=q)))))
                    except Exception as e: errs.append(f"{city}/{tpl}: {e}")
            got[city] = lst
        if len(errs) > 0.6 * len(CFG["cities"]) * len(CFG["queries"]): print("too many fetch failures; keeping the previous file:", errs[:3], file=sys.stderr); sys.exit(1)
    res = build(got, today, prev); res["fetch_errors"] = len(errs); arch = res.pop("_archive")
    if not a.out and not a.fixture and not a.empty: archive_update(arch, today)
    out.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":"))); print({c: len(v["items"]) for c, v in res["cities"].items()}, "errors", len(errs))


if __name__ == "__main__":
    main()
