"""Audit: find locality names that look like the same place but are still separate, across rent, buy, commercial and price points of each city.
Usage: python3 scripts/audit_locality_names.py [--city pune] [--km 2.0] [--min 0.82]. Prints candidate pairs (not merged automatically)."""
import json, sys, argparse, difflib, re
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from traveltime.localities import key, _tokens
W = Path(__file__).resolve().parents[1] / "web" / "data"
def load(city):
    out = {}
    def add(n, x, y, src, w=1):
        if n is None or x is None: return
        e = out.setdefault(n, {"x": x, "y": y, "src": set(), "w": 0}); e["src"].add(src); e["w"] += w
    for f, k in (("rent.full", "areas"), ("buy", "areas"), ("commercial", "areas")):
        p = W / city / f"{f}.json"
        if not p.exists(): continue
        d = json.load(open(p))
        for a in d.get(k, []): add(a["name"], a.get("x"), a.get("y"), f.split(".")[0], a.get("n") or a.get("pins") or 1)
    p = W / city / "prices.json"
    if p.exists():
        for a in json.load(open(p)).get("points", []): add(a["name"], a.get("x"), a.get("y"), "prices")
    return out
def plain(n): return " ".join(_tokens(n))
def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--city"); ap.add_argument("--km", type=float, default=2.0); ap.add_argument("--min", type=float, default=0.82); a = ap.parse_args()
    cities = [a.city] if a.city else sorted(p.name for p in W.iterdir() if (p / "meta.json").exists())
    total = 0
    for c in cities:
        d = load(c); names = list(d); rows = []
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                A, B = names[i], names[j]; da, db = d[A], d[B]
                dist = ((da["x"] - db["x"]) ** 2 + (da["y"] - db["y"]) ** 2) ** .5
                if dist > a.km: continue
                pa, pb = plain(A), plain(B)
                if not pa or not pb: continue
                nums_a, nums_b = re.findall(r"\d+|\b[a-z]\b", pa), re.findall(r"\d+|\b[a-z]\b", pb)
                if sorted(nums_a) != sorted(nums_b): continue
                ka, kb = key(A)[0], key(B)[0]
                r = max(difflib.SequenceMatcher(None, pa, pb).ratio(), difflib.SequenceMatcher(None, ka, kb).ratio())
                pre = (pa.startswith(pb) or pb.startswith(pa)) and min(len(pa), len(pb)) >= 5
                if r >= a.min or pre: rows.append((round(r, 2), round(dist, 2), A, B, sorted(da["src"]), sorted(db["src"])))
        rows.sort(reverse=True); total += len(rows)
        print(f"== {c}: {len(names)} names, {len(rows)} candidate pairs")
        for r in rows: print("  ", r)
    print("total", total)
main()
