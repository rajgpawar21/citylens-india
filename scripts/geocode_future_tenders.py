"""Put Pune Metro tenders on the map: find place names in each tender's text and look them up in a small gazetteer.
Gazetteer = metro stations and places already in web/data/pune/vector.json (OSM) + a hand list of new-corridor places (approximate, place level).
A tender gets `places` (matched names with lon/lat) and, when 2+ places are found on a corridor work, a straight `line` between them in text order.
Output: web/data/pune/future_tenders_geo.json. Honest limits: straight lines are not alignments; matching is by name in the tender text.
Usage: python3 scripts/geocode_future_tenders.py"""
import json, math, re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; D = ROOT / "web/data/pune"
HAND = {  # approximate, place level (lat, lon); new Phase-2 corridor places not in OSM station list yet
 "khadakwasla": (18.4433, 73.7691), "rajaram pul": (18.4965, 73.8269), "manik baug": (18.4650, 73.8270), "manikbaug": (18.4650, 73.8270),
 "sndt college": (18.5075, 73.8286), "nal stop": (18.5012, 73.8307), "warje": (18.4833, 73.8010), "chandni chowk": (18.5086, 73.7877),
  "wagholi": (18.5800, 73.9800), "vitthalwadi": (18.5745, 73.9850), "ramwadi": (18.5530, 73.9080),
 "kharadi chowk": (18.5520, 73.9400), "kharadi bypass": (18.5500, 73.9390), "viman nagar": (18.5679, 73.9143), "somnath nagar": (18.5690, 73.9290),
 "tuljabhawani": (18.5550, 73.9480), "tuljabhavani": (18.5550, 73.9480), "hadapsar": (18.5089, 73.9260), "loni kalbhor": (18.4850, 74.0200),
 "saswad": (18.3480, 74.0330), "katraj": (18.4514, 73.8586), "market yard": (18.4900, 73.8640), "padmavati": (18.4760, 73.8580),
 "bibwewadi": (18.4670, 73.8600), "balaji nagar": (18.4580, 73.8590), "dandekar pul": (18.5010, 73.8430), "kothrud bus depot": (18.5040, 73.8070),
 "vanaz": (18.5076, 73.8050), "lohgoan": (18.5820, 73.9197), "lohegaon": (18.5820, 73.9197), "swargate": (18.5018, 73.8636), "pcmc": (18.6279, 73.8009),
 "nigdi": (18.6490, 73.7700), "bhakti shakti": (18.6505, 73.7706), "akurdi": (18.6480, 73.7700), "chinchwad": (18.6430, 73.7940), "range hill": (18.5426, 73.8310),
 "kharadi": (18.5515, 73.9400), "hinjewadi": (18.5908, 73.7380), "shivajinagar": (18.5314, 73.8446),
}
lon0, lat0 = json.load(open(D / "meta.json"))["lonlat0"]; kx = 111.32 * math.cos(math.radians(lat0)); ky = 110.574
def ll(x, y): return (lat0 + y / ky, lon0 + x / kx)
G = {}
for s in json.load(open(D / "vector.json"))["stations"]:
    if s.get("m"): G.setdefault(s["n"].lower(), ll(s["x"], s["y"]))
G.update(HAND)   # hand list wins: stations from OSM are only those already built
G["chandani chowk"] = G["chandni chowk"]
names = sorted(G, key=len, reverse=True)
def find(text):
    t = " " + re.sub(r"[^a-z0-9 ]", " ", text.lower()) + " "; found = []
    for n in names:
        m = re.search(r"\b" + re.escape(re.sub(r"[^a-z0-9 ]", " ", n)) + r"\b", t)
        if m and not any(m.start() >= a and m.start() < b for _, a, b in found): found.append((n, m.start(), m.end()))
    return sorted(found, key=lambda f: f[1])
doc = json.load(open(D / "future_projects.json")); out = []
for t in doc["tenders"]:
    if t["class"] not in ("construction", "systems", "consultancy") or not t.get("growth_relevant"): continue
    f = find(t["work"]); seen = []; pl = []
    for n, a, b in f:
        if n in seen: continue
        seen.append(n); la, lo = G[n]; pl.append({"n": n.title(), "la": round(la, 5), "ln": round(lo, 5)})
    if not pl: continue
    e = {"no": t["no"].split(" ")[0], "year": int(t["year"] or 0), "class": t["class"], "stage": t["stage"], "work": t["work"][:220], "places": pl[:8]}
    if t.get("opening"): e["opening"] = t["opening"]
    km = lambda a, b: math.hypot((a["ln"] - b["ln"]) * kx, (a["la"] - b["la"]) * ky)
    if t["class"] == "construction" and 2 <= len(pl) <= 6 and all(km(pl[i], pl[i + 1]) <= 6 for i in range(len(pl) - 1)): e["line"] = [[p["ln"], p["la"]] for p in pl]   # only when the named places are neighbours (<= 6 km apart)
    out.append(e)
json.dump({"city": "pune", "n": len(out), "note": "Places are found by name in the tender text and placed at place level; lines join the named places in text order and are not alignments.", "tenders": out}, open(D / "future_tenders_geo.json", "w"), indent=0)
print(len(out), "tenders placed of", sum(1 for t in doc["tenders"] if t["class"] in ("construction", "systems", "consultancy") and t.get("growth_relevant")))
