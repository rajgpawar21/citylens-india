"""Merge spelling variants of the same locality in every city's data files, so one place appears once, under one name, with its full history.
(Hinjawadi / Hinjewadi / Hinjawadi Village, Dilsukh Nagar / Dilsukhnagar, BTM Layout / Btm Layout, Stage I / 1St Stage ...). Rules: traveltime/localities.py.
Preferred spellings: config/locality_aliases.json. Safe to run any number of times; run it after export_rent.py / export_buy.py (rent_refresh.py does).
Files rewritten per city: buy.json, rent.full.json, rent.json, prices.json, rent_listings.json. Report: docs/LOCALITY_MERGES.md.
  python scripts/dedupe_localities.py            merge and write
  python scripts/dedupe_localities.py --check    write nothing; exit 1 if any unmerged variants remain (used by the tests and CI)"""
import json, collections, statistics, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT))
from traveltime.localities import clusters, pick_name
CITIES = ["pune", "bengaluru", "hyderabad", "delhi_ncr", "prayagraj", "jhansi"]
AL = json.load(open(ROOT / "config/locality_aliases.json"))


def load(c, f):
    p = ROOT / f"web/data/{c}/{f}.json"
    return (json.load(open(p)), p) if p.exists() else (None, p)


def score(kind, a):
    if kind == "buy": return sum(1 + (e.get("n") or 0) / 100 for e in a["p"].values())
    if kind == "rent": return sum(1 for e in a["s"].values()) + a.get("pins", 0) / 10
    return 1


def merge_buy(g):
    g = sorted(g, key=lambda a: -score("buy", a)); out = dict(g[0]); out["p"] = {}
    for a in g:
        for y, e in a["p"].items():
            cur = out["p"].get(y)
            if cur is None: out["p"][y] = dict(e)
            else:
                if (e.get("n") or 0) > (cur.get("n") or 0): cur, e = dict(e), cur
                for k, v in e.items(): cur.setdefault(k, v)
                out["p"][y] = cur
    out["p"] = dict(sorted(out["p"].items())); out["srcs"] = sorted({s for a in g for s in a.get("srcs", [])}); return out


def merge_rent(g):
    g = sorted(g, key=lambda a: -score("rent", a)); out = dict(g[0]); out["s"] = {}
    for a in g:
        for y, e in a["s"].items():
            cur = out["s"].get(y)
            if cur is None: out["s"][y] = dict(e)
            else:
                for k, v in e.items(): cur.setdefault(k, v)
    for e in out["s"].values():   # an estimate (d) never sits next to a reported value (r) of the same size
        for b in (1, 2, 3):
            if e.get(f"r{b}"): e.pop(f"d{b}", None)
    out["s"] = dict(sorted(out["s"].items())); out["pins"] = max(a.get("pins", 0) for a in g); return out


def drop_contradictions(d):
    """Same rule as export_buy.py: an average price outside its own listing range is a bad record; drop that area-year. Returns how many were dropped."""
    n = 0
    for a in d["areas"]:
        bad = [y for y, e in a["p"].items() if "lo" in e and "hi" in e and e.get("a") and not (e["lo"] <= e["a"] <= e["hi"])]
        for y in bad: del a["p"][y]; n += 1
    d["areas"] = [a for a in d["areas"] if a["p"]]; return n


def pre_same(c, buy, pb, full, pf, lite, pl, pr, pp, lst, pls, check):
    """Apply the reviewed variant list (config 'same'): rename, then merge areas that now share a name inside one file. In --check mode only count what is left."""
    mp = AL.get("same", {}).get(c, {})
    if not mp: return
    for d, p, mf in ((buy, pb, merge_buy), (full, pf, merge_rent), (lite, pl, merge_rent)):
        if not d or not d.get("areas"): continue
        if not any(a["name"] in mp for a in d["areas"]): continue
        if check: print(f"{c}: reviewed variants still present in {p.name}"); continue
        by = {}
        for a in d["areas"]:
            n = mp.get(a["name"], a["name"]); by.setdefault(n, []).append(a)
        out = []
        for n, g in by.items():
            m = g[0] if len(g) == 1 else mf(g)
            m = dict(m); m["name"] = n; out.append(m)
        d["areas"] = out; p.write_text(json.dumps(d, separators=(",", ":")))
    if check: return
    if pr:
        seen, pts = set(), []
        for a in pr["points"]:
            n = mp.get(a["name"], a["name"])
            if n in seen: continue
            seen.add(n); a = dict(a); a["name"] = n; pts.append(a)
        pr["points"] = pts; pp.write_text(json.dumps(pr, separators=(",", ":")))
    if lst:
        ix = lst["fields"].index("name")
        for r in lst["rows"]:
            if r[ix] in mp: r[ix] = mp[r[ix]]
        pls.write_text(json.dumps(lst, separators=(",", ":")))


APART = []
VILLAGE = re.compile(r"\b(gaon|gaothan|gaonthan|gavthan|village)\b", re.I)
def is_village(name): return bool(VILLAGE.search(name.split(",")[0]))   # 'Aundh Gaon, Aundh' is the village core of Aundh; 'Thergaon, Pimpri Chinchwad' only names its region
def val(kind, a):
    """(latest price per sq ft or 2 BHK rent, listings behind it or None)."""
    if kind == "buy":
        ys = sorted(y for y, e in a.get("p", {}).items() if e.get("a") or e.get("2"))
        e = a["p"][ys[-1]] if ys else None
        return ((e.get("a") or e.get("2")), e.get("n") or 0) if e else None
    ys = sorted(y for y, e in a.get("s", {}).items() if e.get("r2"))
    return (a["s"][ys[-1]]["r2"], None) if ys else None

def split_unlike(cl, ent, vals, c, notes, same_ok):
    """Decide which names inside a spelling cluster really are one place.
    1. A village-core name (Aundh Gaon, Baner Gaon, Kharadi Gaon ...) is its own place, separate from the urban locality, unless config/locality_aliases.json 'same' says it is the same (Hinjawadi Village).
    2. Any two names whose prices differ by more than 1.5x (both with >= 10 listings) are different places."""
    out = []
    for g in cl:
        names = sorted({ent[i][2] for i in g})
        if len(names) < 2: out.append(g); continue
        apart = {n for n in names if is_village(n) and n not in same_ok and any(not is_village(m) for m in names)}
        for n in apart: notes.append((c, n, "village core kept apart from " + ", ".join(m for m in names if not is_village(m)), "name rule (Gaon / Village)"))
        st = collections.defaultdict(list)
        for i in g:
            if vals[i] and vals[i][1] is not None and vals[i][1] >= 10 and ent[i][0] == "buy" and ent[i][2] not in apart: st[ent[i][2]].append(vals[i][0])
        med = {n: statistics.median(v) for n, v in st.items()}
        for x in sorted(med):
            for y in sorted(med):
                if x < y and x not in apart and y not in apart and max(med[x], med[y]) / min(med[x], med[y]) > 1.5:
                    apart.add(y); notes.append((c, y, "kept apart from " + x, f"price x{max(med[x], med[y]) / min(med[x], med[y]):.2f}"))
        keepg = [i for i in g if ent[i][2] not in apart]
        if keepg: out.append(keepg)
        for n in sorted(apart): out.append([i for i in g if ent[i][2] == n])
    return out

def merge_exact_names(c):
    """Two entries with exactly the same name in one file (usually one mis-placed by the geocoder far from the other) are one place: merge them whatever the distance."""
    n = 0
    for fn, mf in (("buy", merge_buy), ("rent.full", merge_rent), ("rent", merge_rent)):
        d, p = load(c, fn)
        if not d or not d.get("areas"): continue
        A = d["areas"]; idx = {}
        for i, a in enumerate(A): idx.setdefault(a["name"], []).append(i)
        dup = {k: v for k, v in idx.items() if len(v) > 1}
        if not dup: continue
        drop = set(); new = {}
        for k, v in dup.items():
            m = mf([A[j] for j in v]); m["name"] = k; new[v[0]] = m; drop.update(v)
        d["areas"] = [new.get(j, a) for j, a in enumerate(A) if j not in drop or j in new]; p.write_text(json.dumps(d, separators=(",", ":"))); n += len(drop) - len(new)
    if n: print(f"{c}: merged {n} same-name entries placed apart")

def fix_yields(c):
    """After merging, a price and the rent next to it may come from different records: recompute the yield from the final pair (or drop it when not credible)."""
    d, p = load(c, "buy")
    if not d: return
    for a in d["areas"]:
        for e in a["p"].values():
            ps = e.get("2") or e.get("a")
            if "yl" in e and e.get("r2") and ps:
                y = 12 * e["r2"] / (ps * d["sqft2"]) * 100
                if 0.3 <= y <= 15: e["yl"] = round(y, 2)
                else:
                    for k in ("yl", "r2", "rs"): e.pop(k, None)
    p.write_text(json.dumps(d, separators=(",", ":")))

def run(check=False, write=True):
    report, remaining = [], 0; APART.clear()
    for c in CITIES:
        buy, pb = load(c, "buy"); full, pf = load(c, "rent.full"); lite, pl = load(c, "rent"); pr, pp = load(c, "prices"); lst, pls = load(c, "rent_listings")
        if buy and not check:
            k = drop_contradictions(buy)
            if k: pb.write_text(json.dumps(buy, separators=(",", ":"))); print(f"{c}: dropped {k} self-contradicting price records")
        pre_same(c, buy, pb, full, pf, lite, pl, pr, pp, lst, pls, check)
        buy, pb = load(c, "buy"); full, pf = load(c, "rent.full"); lite, pl = load(c, "rent"); pr, pp = load(c, "prices"); lst, pls = load(c, "rent_listings")
        ent = []; vals = []   # ent: (file, index, name, x, y, weight)
        for fn, d, key, kind in (("buy", buy, "areas", "buy"), ("rent.full", full, "areas", "rent"), ("rent", lite, "areas", "rent")):
            for i, a in enumerate((d or {}).get(key, [])): ent.append((fn, i, a["name"], a["x"], a["y"], score(kind, a))); vals.append(val("buy" if fn == "buy" else "rent", a))
        for i, a in enumerate((pr or {}).get("points", [])): ent.append(("prices", i, a["name"], a["x"], a["y"], 1)); vals.append(None)
        if not ent: continue
        cl = clusters([(e[2], e[3], e[4]) for e in ent]); canon = {}; cl = split_unlike(cl, ent, vals, c, APART, set(AL.get('same', {}).get(c, {})) | set(AL.get('same', {}).get(c, {}).values()))
        for g in cl:
            names = sorted({ent[i][2] for i in g}); w = {}
            for i in g: w[ent[i][2]] = w.get(ent[i][2], 0) + ent[i][5]
            if len(names) < 2: continue
            keep = pick_name(names, w, AL["preferred"])
            for i in g: canon[(ent[i][0], ent[i][1])] = keep
            report.append((c, keep, [n for n in names if n != keep])); remaining += 1
        if check or not canon: continue
        name_map = {}
        for (f, i), keep in canon.items(): name_map[next(e[2] for e in ent if e[0] == f and e[1] == i)] = keep
        groups = {}
        for g in cl:
            if len({ent[i][2] for i in g}) > 1: groups[tuple(sorted(g))] = g
        for fn, d, p, kind, mf in (("buy", buy, pb, "buy", merge_buy), ("rent.full", full, pf, "rent", merge_rent), ("rent", lite, pl, "rent", merge_rent)):
            if not d or not d.get("areas"): continue
            A = d["areas"]; by = {}
            for g in groups.values():
                mem = [i for i in g if ent[i][0] == fn]
                if len(mem) >= 1: by[tuple(ent[i][1] for i in mem)] = canon[(fn, ent[mem[0]][1])]
            drop = set(); new = {}
            for idxs, keep in by.items():
                m = mf([A[j] for j in idxs]); m["name"] = keep; new[min(idxs)] = m; drop.update(idxs)
            d["areas"] = [new.get(j, a) for j, a in enumerate(A) if j not in drop or j in new]
            p.write_text(json.dumps(d, separators=(",", ":")))
        if pr:
            seen, pts = set(), []
            for i, a in enumerate(pr["points"]):
                keep = canon.get(("prices", i))
                if keep:
                    a = dict(a); a["name"] = keep
                    if keep in seen: continue
                    seen.add(keep)
                pts.append(a)
            pr["points"] = pts; pp.write_text(json.dumps(pr, separators=(",", ":")))
        if lst:
            ix = lst["fields"].index("name")
            for r in lst["rows"]:
                if r[ix] in name_map: r[ix] = name_map[r[ix]]
            pls.write_text(json.dumps(lst, separators=(",", ":")))
    if not check:
        for c in CITIES: merge_exact_names(c); fix_yields(c)
    if not check and write:
        L = ["# Locality name merges", "", "One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in `traveltime/localities.py`, preferred spellings in `config/locality_aliases.json`). Merged places keep every year of history from all spellings.", "",
             "A merge needs: within 1.5 km, the same name by sound (vowels, h, y, doubled letters, case and spacing ignored; Stage II = 2nd Stage; Village / Secunderabad / city suffixes and text after a comma dropped), and the same numbers and block letters. Sector 12 is never merged with Sector 13.", "", "| City | Kept as | Merged spellings |", "|---|---|---|"]
        L += [f"| {c} | {k} | {', '.join(v)} |" for c, k, v in sorted(report)]
        L += (["", "## Kept apart (village cores and price-contradicting names)", "", "| city | name | kept apart from | evidence |", "|---|---|---|---|"] + [f"| {a} | {b} | {d} | {e} |" for a, b, d, e in sorted(set(APART))])
        (ROOT / "docs/LOCALITY_MERGES.md").write_text("\n".join(L) + "\n")
    return report


def write_doc(report, apart):
    L = ["# Locality name merges", "", "One place, one name. Listing sites spell the same neighbourhood several ways; `scripts/dedupe_localities.py` merges variants that are the same place (rules in traveltime/localities.py; config/locality_aliases.json for forced merges).",
         "A village core (Aundh Gaon, Baner Gaon ...) is never merged into the urban locality, and names whose prices differ by more than 1.5x (each with 10+ listings) are kept apart.", "", "| city | kept name | merged names |", "|---|---|---|"]
    L += [f"| {c} | {k} | {', '.join(v)} |" for c, k, v in sorted(report)]
    L += ["", "## Kept apart (village cores and price-contradicting names)", "", "| city | name | kept apart from | evidence |", "|---|---|---|---|"] + [f"| {a} | {b} | {d} | {e} |" for a, b, d, e in sorted(set(apart))]
    (ROOT / "docs/LOCALITY_MERGES.md").write_text("\n".join(L) + "\n")

if __name__ == "__main__":
    chk = "--check" in sys.argv
    if chk: r = run(True)
    else:   # repeat until nothing more merges (one merge can expose another), then write the report once
        r, ap = [], []
        for _ in range(4):
            x = run(False, write=False); r += x; ap += APART
            if not x: break
        write_doc(r, ap)
    print(f"{len(r)} groups of spelling variants {'still unmerged' if chk else 'merged'}")
    if chk and r:
        for c, k, v in r[:20]: print(" ", c, k, v)
        sys.exit(1)
