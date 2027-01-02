#!/usr/bin/env python3
"""Pune Metro tender rows (collect_future_news.py) -> web/data/pune/future_projects.json.
One record per tender: number, date, work name, submission/opening dates, stage (open | evaluation | result), class (construction | systems | consultancy | commercial | operations),
corridor hints (Line 2A/2B/3/4/4A, Swargate-Katraj, ...), km and number of stations read from the text, and 'from X to Y' chainage. Growth-relevant = construction, systems, consultancy, commercial.
Classification is rule based on the official wording; nothing is guessed about places not named in the text.
usage: build_future_projects.py <jsonl> [--city pune]"""
import json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; src = sys.argv[1]
rows = [json.loads(l) for l in open(src)]; rows = [r for r in rows if r["source"] == "punemetro_tenders"]
NO = re.compile(r"^(P\d[\w&·.()-]*/\d{4}[^|]*?|P\d[\w&·.()-]*-\d+/\d{4}[^|]*?)\s*(?:\(?[A-Z]CB\)?)?\s*[,]?\s*(?:[Dd]ate[d]?:?\s*|dated\s*)?([\d./·-]+\w*\d{4})?", re.I)
def cls(t):
    t0 = t.lower()
    if re.search(r"advertis|licensing|annual maintenance|amc |insurance|security|housekeeping|inspection|waterproofing|signage|manpower|o&m", t0) and not re.search(r"commercial space|development and operation", t0): return "operations"
    if re.search(r"consultancy|consultant|design verification|project management", t0): return "consultancy"
    if re.search(r"commercial space|development and operation|public-private|transit oriented|tod", t0): return "commercial"
    if re.search(r"viaduct|elevated station|underground|tunnel|civil|depot|construction of", t0): return "construction"
    if re.search(r"catenary|traction|signalling|telecom|e&m|electrical|escalator|rolling stock|power supply|scada|track", t0): return "systems"
    return "other"
def dt(s):
    m = re.findall(r"\d{2}-\d{2}-\d{4}", s); return m
out = []; seen = set()
for r in rows:
    parts = [p.strip() for p in r["title"].split("|") if p.strip()]
    if len(parts) < 2 or not re.match(r"P\d", parts[0]): continue
    head, work = parts[0], parts[1]
    if len(work) < 25 or head in seen: continue
    seen.add(head); rest = " ".join(parts[2:]); low = rest.lower()
    import datetime as _d
    def _p(x):
        try: return _d.datetime.strptime(x, "%d-%m-%Y").date()
        except Exception: return None
    stage = "result" if "evaluation result" in low or "award" in low else "evaluation" if "evaluation" in low else "other"
    d = dt(rest); od = _p(d[1]) if len(d) > 1 else None
    if stage == "other": stage = "open" if od and od >= _d.date(2027, 1, 1) else ("closed" if d else "archive")
    num = re.split(r"\s+(?:Date|date|dated|Dated)", head)[0].strip()
    km = re.search(r"([\d.]+)\s*km", work, re.I); st = re.search(r"(\w+|\d+)\s+(?:No\.?\s*of\s*)?(?:elevated\s+|underground\s+)?stations?", work, re.I)
    ft = re.search(r"from\s+([A-Z][\w .'-]+?)\s+to\s+([A-Z][\w .'-]+?)(?:[,.]| of | b\)| including|$)", work)
    lines = sorted(set(re.findall(r"Line[- ]?(?:2A|2B|4A|4|3|1|2)|Corridor[- ]?[I]+|Swargate\s*-?\s*Katraj|Vanaz\s*-?\s*Chandani? Chowk|Ramwadi\s*-?\s*(?:Wagholi|Vitthalwadi)|Phase[- ]?[12]", work, re.I)))
    out.append({"no": num, "work": work[:420], "class": "operations" if re.search(r"O&M|0&M", head) else cls(work), "year": (re.search(r"/(20\d\d)", head) or re.search(r"(20\d\d)", head) or [None, ""])[1] if re.search(r"20\d\d", head) else "", "stage": stage, "submission": d[0] if d else "", "opening": d[1] if len(d) > 1 else "", "km": km.group(1) if km else "", "stations_text": st.group(0) if st else "", "from_to": [ft.group(1).strip(), ft.group(2).strip()] if ft else [], "lines": lines, "growth_relevant": ("operations" if re.search(r"O&M|0&M", head) else cls(work)) in ("construction", "systems", "consultancy", "commercial")})
import collections
doc = {"city": "pune", "source": "Maha-Metro Pune tenders page (punemetrorail.org/tenders), collected by Actions; official notices", "n": len(out), "by_class": dict(collections.Counter(o["class"] for o in out)), "by_stage": dict(collections.Counter(o["stage"] for o in out)), "tenders": out}
p = ROOT / "web/data/pune/future_projects.json"; json.dump(doc, open(p, "w"), ensure_ascii=False, separators=(",", ":")); print(doc["n"], doc["by_class"], doc["by_stage"])
