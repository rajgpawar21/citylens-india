"""One place, one name. Listing sites spell the same neighbourhood differently (Hinjawadi / Hinjewadi / Hinjawadi Village, Dilsukh Nagar / Dilsukhnagar,
BTM Layout / Btm Layout, Stage I / 1St Stage). This module decides when two locality names in one city are the same place, and which spelling to keep.

Two names are the same place only if ALL of these hold:
  1. they sit within MAX_KM of each other;
  2. after tidying they are equal "by sound": case, spaces, vowels, h, y and double letters are ignored, roman and ordinal numbers become digits
     (Stage II = 2nd Stage = Stage 2), words that only add a place type or a city (Village, Gaon, Secunderabad, Noida, Delhi ...) and anything after a comma are dropped,
     and word order is ignored;
  3. every number and single letter matches (Sector 12 is never Sector 13, Block A is never Block D, Phase 2 is never Phase 1).
Names that merely START the same (Baner / Baner Road, Kondhwa / Kondhwa Budruk) are NOT merged: those are different places."""
import re, unicodedata
MAX_KM = 1.5
NOISE = {"village", "gaon", "gaonthan", "secunderabad", "delhi", "noida", "gurgaon", "gurugram", "pune", "hyderabad", "bangalore", "bengaluru", "bengalore", "ncr", "new_delhi"}
ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "ix": "9", "x": "10"}
ORD = re.compile(r"^(\d+)(st|nd|rd|th)$")
ALT = {"bk": "budruk", "kh": "khurd"}


def _tokens(name):
    s = unicodedata.normalize("NFKD", str(name)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\(.*?\)", " ", s).split(",")[0]
    out = []
    for t in re.sub(r"[^a-z0-9]+", " ", s).split():
        t = ALT.get(t, ROMAN.get(t, t)); m = ORD.match(t); t = m.group(1) if m else t
        if t in NOISE: continue
        out.append(t)
    return out


def _sound(t):
    if len(t) == 1 or any(ch.isdigit() for ch in t): return t
    t = t.replace("w", "v"); t = re.sub(r"([a-z])\1+", r"\1", re.sub(r"[aeiouyh]", "", t)); return t


def key(name):
    """(joined, sorted) sound keys of a locality name; two names are candidates for the same place when either key is equal."""
    toks = [s for s in (_sound(t) for t in dict.fromkeys(_tokens(name))) if s]   # 'Dighi Gaonthan Dighi' -> one 'dighi'
    return "".join(toks), "|".join(sorted(toks))


def same_name(a, b):
    ka, kb = key(a), key(b)
    return bool(ka[0]) and (ka[0] == kb[0] or ka[1] == kb[1])


def clusters(items, max_km=MAX_KM):
    """items: list of (name, x_km, y_km). Returns a list of index lists (size >= 1) that are the same place."""
    n = len(items); par = list(range(n)); keys = [key(it[0]) for it in items]
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    by = {}
    for i, k in enumerate(keys):
        if not k[0]: continue
        for kk in {("j", k[0]), ("s", k[1])}: by.setdefault(kk, []).append(i)
    for idx in by.values():
        for a in range(len(idx)):
            for b in range(a + 1, len(idx)):
                i, j = idx[a], idx[b]
                if ((items[i][1] - items[j][1]) ** 2 + (items[i][2] - items[j][2]) ** 2) ** 0.5 <= max_km: par[find(i)] = find(j)
    g = {}
    for i in range(n): g.setdefault(find(i), []).append(i)
    return [v for v in g.values()]


def pick_name(names, weight=None, preferred=None):
    """Spelling to keep: the one set in config/locality_aliases.json, else the one with most data, then one that keeps capitals for acronyms (BTM), then the shortest."""
    preferred = preferred or {}
    for nm in names:
        if nm in preferred.values(): return nm
    for nm in names:
        if nm in preferred: return preferred[nm]
    weight = weight or {}
    return sorted(names, key=lambda n: (-weight.get(n, 0), -sum(1 for w in n.split() if w.isupper() and len(w) > 1), len(n), n))[0]
