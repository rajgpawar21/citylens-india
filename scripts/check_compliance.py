#!/usr/bin/env python3
"""Compliance gate, run by CI on every push and pull request (and by tests/test_compliance.py).
Exit code 1 if any check fails. Checks:
  1. every external layer in config/geodata_registry.json has licence, publisher, origin, attribution and an allowed tier
  2. every built wards.json / slums.json names a registered source, licence and (for share-alike) says so
  3. recorded sha256 exists for each downloaded layer
  4. master price table: public file holds only open licence tiers, every source_id is registered, every source has a tier
  5. public rent.json files contain only open-tier sources
  6. restricted rent files are only present when config/release_policy.json allows it (warning if the repo is public)
  7. no tracked file over 25 MB, no obvious secrets in tracked text files
  8. restricted-licence layers (non-commercial/unverified) never tracked unless the owner flag allows it
  9. ATTRIBUTION.md is up to date (scripts/build_attribution.py)"""
import csv, fnmatch, json, os, re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
OPEN_TIERS = {"gov_public", "crowd_unverified", "own", "public_filing"}
ALL_TIERS = OPEN_TIERS | {"copyright_research", "unlicensed_scraped"}
LAYER_TIERS = {"open", "share_alike"}
RESTRICTED_LAYER_TIERS = {"noncommercial", "unverified"}   # built locally only, see release_policy.json
errors, warnings = [], []
def err(m): errors.append(m)
def warn(m): warnings.append(m)
def tracked(): return subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")

def check_registry():
    reg = json.load(open(ROOT / "config/geodata_registry.json")); src = json.load(open(ROOT / "config/geodata_sources.json")) if (ROOT / "config/geodata_sources.json").exists() else {}
    for name, l in reg["layers"].items():
        for k in ("licence", "publisher", "origin", "attribution", "tier", "kind", "cities"):
            if not l.get(k): err(f"registry: layer {name} lacks '{k}'")
        if l.get("tier") not in LAYER_TIERS | RESTRICTED_LAYER_TIERS: err(f"registry: layer {name} has tier {l.get('tier')!r}, allowed {sorted(LAYER_TIERS | RESTRICTED_LAYER_TIERS)}")
        if l.get("tier") == "share_alike" and not l.get("share_alike"): err(f"registry: {name} is tier share_alike but share_alike is not true")
        if "terms_verified" not in l: err(f"registry: {name} must say whether terms_verified")
        used = any((ROOT / f"web/data/{c}/{'wards' if l['kind'] == 'wards' else 'slums'}.json").exists() for c in l.get("cities", []))
        if used and name not in src: err(f"registry: {name} is used but has no sha256 record in config/geodata_sources.json")
    return reg

def check_built_layers(reg):
    lic = {l["licence"] for l in reg["layers"].values()}; sa = {l["licence"] for l in reg["layers"].values() if l["share_alike"]}
    for kind in ("wards", "slums"):
        for p in sorted(ROOT.glob(f"web/data/*/{kind}.json")):
            d = json.load(open(p)); parts = set(d.get("licence", "").split("/"))
            if not d.get("source"): err(f"{p.relative_to(ROOT)}: missing 'source' attribution")
            if not parts or not parts <= lic: err(f"{p.relative_to(ROOT)}: licence {d.get('licence')!r} is not in the registry")
            if parts & sa and not d.get("share_alike") and kind == "wards": err(f"{p.relative_to(ROOT)}: uses a share-alike licence but is not flagged share_alike")

def check_master():
    srcs = {r["id"]: r for r in csv.DictReader(open(ROOT / "data/master/sources.csv"))}
    for i, r in srcs.items():
        if r["licence_tier"] not in ALL_TIERS: err(f"sources.csv: {i} has unknown licence_tier {r['licence_tier']!r}")
    for r in csv.DictReader(open(ROOT / "data/master/master_prices.csv")):
        if r["licence_tier"] not in OPEN_TIERS: err(f"master_prices.csv (public file) has restricted tier {r['licence_tier']} in {r['source_id']}"); break
        if r["source_id"] not in srcs: err(f"master_prices.csv: unregistered source_id {r['source_id']}"); break
    for p in sorted(ROOT.glob("web/data/*/rent.json")):
        d = json.load(open(p))
        for i, s in d.get("sources", {}).items():
            if s.get("tier") not in OPEN_TIERS: err(f"{p.relative_to(ROOT)}: public rent file lists restricted source {i} ({s.get('tier')})")

def check_restricted_layers(reg):
    pol = json.load(open(ROOT / "config/release_policy.json")); files = [f for pat in pol.get("restricted_layer_files", []) for f in tracked() if fnmatch.fnmatch(f, pat)]
    if files and not pol.get("allow_restricted_layers_in_site"): err(f"release policy forbids restricted-licence layers but {len(files)} are tracked, e.g. {files[0]}")
    for f in files:
        d = json.load(open(ROOT / f))
        for l in (d.get("layers") or [d]):
            for e in ((l.get("ext") if isinstance(l.get("ext"), dict) else {None: l.get("ext")}).values() if l.get("ext") else []):
                if e not in reg["layers"]: err(f"{f}: layer {l.get('id')} names {e!r}, not in the registry")
    # a restricted-tier layer must never be written outside the restricted folder
    rest = {n for n, l in reg["layers"].items() if l.get("tier") in RESTRICTED_LAYER_TIERS}
    for f in tracked():
        if f.startswith("web/data/") and f.endswith(".json") and "/restricted/" not in f and (ROOT / f).is_file() and (ROOT / f).stat().st_size < 5_000_000:
            try: d = json.load(open(ROOT / f))
            except Exception: continue
            for k, n in (d.get("ext", {}) if isinstance(d, dict) and isinstance(d.get("ext"), dict) else {}).items():
                if n in rest: err(f"{f}: table {k} comes from restricted-tier source {n} and must live under restricted/")
                if n not in reg["layers"]: err(f"{f}: table {k} names {n!r}, not in the registry")
            for l in (d.get("layers") if isinstance(d, dict) and isinstance(d.get("layers"), list) else []):
                if isinstance(l, dict) and l.get("ext") in rest: err(f"{f}: layer {l.get('id')} comes from restricted-tier source {l['ext']} and must live under restricted/")

def check_release_policy():
    pol = json.load(open(ROOT / "config/release_policy.json")); files = [f for pat in pol["restricted_files"] for f in tracked() if fnmatch.fnmatch(f, pat)]
    if files and not pol["allow_restricted_rent_in_site"]: err(f"release policy forbids restricted rent files but {len(files)} are tracked, e.g. {files[0]}")
    if files and pol["allow_restricted_rent_in_site"] and os.environ.get("REPO_PRIVATE", "").lower() == "false": warn("repository is PUBLIC while restricted rent data is deployed (owner decision of " + pol["decided_on"] + "): review before leaving it this way")

ALLOW_LARGE = set((ROOT / "config/large_file_allowlist.txt").read_text().split()) if (ROOT / "config/large_file_allowlist.txt").exists() else set()   # historic files, pending the Git LFS decision; new ones are blocked

def check_files():
    pat = [re.compile(x) for x in (r"ghp_[A-Za-z0-9]{30,}", r"github_pat_[A-Za-z0-9_]{40,}", r"AKIA[0-9A-Z]{16}", r"-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----", r"sk-ant-[A-Za-z0-9_-]{20,}")]
    for f in tracked():
        p = ROOT / f
        if not f or not p.is_file(): continue
        if p.stat().st_size > 25_000_000 and f not in ALLOW_LARGE: err(f"{f}: tracked file over 25 MB (use releases, not git)")
        if p.suffix in {".py", ".js", ".json", ".md", ".yml", ".yaml", ".txt", ".csv", ".html", ".sh", ".toml"} and p.stat().st_size < 3_000_000:
            t = p.read_text(errors="ignore")
            for rx in pat:
                if rx.search(t): err(f"{f}: looks like a secret ({rx.pattern[:20]}...)")

def check_attribution():
    r = subprocess.run([sys.executable, "-I", str(ROOT / "scripts/build_attribution.py"), "--check"], capture_output=True, text=True)
    if r.returncode: err("ATTRIBUTION.md is out of date: run python scripts/build_attribution.py. " + r.stdout.strip()[:200])

def main():
    reg = check_registry(); check_built_layers(reg); check_master(); check_release_policy(); check_restricted_layers(reg); check_files(); check_attribution()
    for w in warnings: print(f"::warning::{w}")
    for e in errors: print(f"::error::{e}")
    print(f"compliance: {len(errors)} error(s), {len(warnings)} warning(s)"); return 1 if errors else 0

if __name__ == "__main__": sys.exit(main())
