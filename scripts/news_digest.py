"""Fortnightly digest of web/data/news.json, ranked by impact = |topic weight| x recency decay (same as the catalyst index).
Writes digest.md and digest.html (path from --out-dir) and prints the subject line. Sending is done by the workflow."""
import argparse, datetime as dt, html, json
from pathlib import Path
import build_news as bn

ROOT = Path(__file__).resolve().parents[1]


def rank(data, today, days=14, top=15, cities=None):
    half, rows = bn.CFG["half_life_days"], []
    for city, c in data["cities"].items():
        if cities and city not in cities: continue
        for i in c["items"]:
            age = (today - dt.date.fromisoformat(i["date"])).days
            if age > days: continue
            rows.append({**i, "city": city, "impact": round(abs(i["weight"]) * bn.decay(i["date"], today, half) * (1.25 if i["places"] else 1), 3)})
    rows.sort(key=lambda r: -r["impact"]); movers = {}
    for city, c in data["cities"].items():
        if cities and city not in cities: continue
        for a in c["catalyst"][:3]: movers.setdefault(city, []).append(a)
    return rows[:top], movers


def future_items(today, days=14, cities=None):
    """New Future-tab items in the window: notices/tenders first seen by the weekly refresh (future_feed.json) and announced IT parks, SEZs and offices added to future_planned.json."""
    out = []
    for d in sorted((ROOT / "web/data").glob("*/")):
        city = d.name
        if cities and city not in cities: continue
        for fn, kind in (("future_planned.json", "planned"), ("future_feed.json", "feed")):
            f = d / fn
            if not f.exists(): continue
            try: doc = json.loads(f.read_text())
            except Exception: continue
            for i in doc.get("items", []):
                when = i.get("added") or i.get("first_seen")
                try: age = (today - dt.date.fromisoformat(when)).days
                except Exception: continue
                if 0 <= age <= days:
                    if kind == "planned": out.append({"city": city, "title": i["name"], "note": i["stage"] + (f", advertised {i['completion']}" if i.get("completion") else ""), "url": i["sources"][0]["u"] if i.get("sources") else "", "date": when, "kind": "announced"})
                    else: out.append({"city": city, "title": i["title"], "note": f"{i['source']} ({i.get('kind', '')})", "url": i.get("link", ""), "date": when, "kind": i.get("kind", "notice")})
    order = {"announced": 0, "tender": 1, "notice": 2, "news": 3}
    return sorted(out, key=lambda r: (order.get(r["kind"], 9), r["city"], r["title"]))


def render(rows, movers, today, days, future=None):
    lab = {k: v["label"] for k, v in bn.CFG["topics"].items()}; sub = f"CityLens India news digest: top {len(rows)} developments, {today.isoformat()}"
    md = [f"# {sub}", "", f"Last {days} days, ranked by impact (topic weight x recency; SEZ and IT hubs count most). Headlines link to the original publishers. Not investment advice; the catalyst index is an unvalidated signal.", ""]
    hh = [f"<h2>{html.escape(sub)}</h2><p>Last {days} days, ranked by impact (topic weight x recency; SEZ and IT hubs count most). Not investment advice.</p><ol>"]
    for r in rows:
        pl = ", ".join(p["name"] for p in r["places"]); tag = f'{lab.get(r["topic"], r["topic"])} · {r["city"]}' + (f" · {pl}" if pl else "") + f' · {r["source"]} · {r["date"]}'
        md.append(f"{len([x for x in md if x[:1].isdigit()]) + 1}. [{r['title']}]({r['url']})  \n   {tag} (impact {r['impact']})")
        hh.append(f'<li><a href="{html.escape(r["url"])}">{html.escape(r["title"])}</a><br><small>{html.escape(tag)} · impact {r["impact"]}</small></li>')
    if not rows: md.append("No classified developments in this window."); hh.append("<li>No classified developments in this window.</li>")
    hh.append("</ol>")
    if movers:
        md += ["", "## Highest catalyst index by city", ""]; hh.append("<h3>Highest catalyst index by city</h3><ul>")
        for city, a in movers.items():
            s = ", ".join(f"{x['name']} ({x['index']})" for x in a); md.append(f"- **{city}**: {s}"); hh.append(f"<li><b>{html.escape(city)}</b>: {html.escape(s)}</li>")
        hh.append("</ul>")
    if future:
        md += ["", f"## Future tab: new announcements, tenders and notices (last {days} days)", ""]; hh.append(f"<h3>Future tab: new announcements, tenders and notices (last {days} days)</h3><ul>")
        for r in future[:30]:
            md.append(f"- **{r['city']}** · {r['kind']}: [{r['title']}]({r['url']}) ({r['note']}, {r['date']})" if r["url"] else f"- **{r['city']}** · {r['kind']}: {r['title']} ({r['note']}, {r['date']})")
            hh.append(f'<li><b>{html.escape(r["city"])}</b> · {html.escape(r["kind"])}: ' + (f'<a href="{html.escape(r["url"])}">{html.escape(r["title"])}</a>' if r["url"] else html.escape(r["title"])) + f' <small>({html.escape(r["note"])}, {r["date"]})</small></li>')
        hh.append("</ul>"); md.append(""); md.append("Announcements are read from public pages by a person and are not verified on site; tenders are intent, not finished work.")
    return sub, "\n".join(md) + "\n", "".join(hh)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--out-dir", default="."); ap.add_argument("--today"); ap.add_argument("--days", type=int, default=14); ap.add_argument("--cities", default=""); a = ap.parse_args()
    today = dt.date.fromisoformat(a.today) if a.today else dt.date.today(); data = json.loads((ROOT / "web/data/news.json").read_text())
    cl = [c for c in a.cities.split(",") if c]; rows, mv = rank(data, today, a.days, cities=cl); sub, md, hh = render(rows, mv, today, a.days, future_items(today, a.days, cl))
    o = Path(a.out_dir); o.mkdir(parents=True, exist_ok=True); (o / "digest.md").write_text(md); (o / "digest.html").write_text(hh); print(sub)
