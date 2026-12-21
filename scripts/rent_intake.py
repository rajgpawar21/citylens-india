"""Bring new scraped listings into data/raw/scraped/ (the input of scripts/master_add_scraped.py).
  python scripts/rent_intake.py --branch          # from the `scraped-data` branch that the scrape workflows push to (no downloads needed)
  python scripts/rent_intake.py --zips <dir>      # from downloaded artifact zips
Files get unique names; duplicate listings (same URL) are removed later by master_add_scraped.py."""
import argparse, subprocess, sys, zipfile, shutil, re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / "data/raw/scraped"; OUT.mkdir(parents=True, exist_ok=True)
ap = argparse.ArgumentParser(); ap.add_argument("--branch", action="store_true"); ap.add_argument("--zips")
a = ap.parse_args(); n = 0
if a.branch:
    r = subprocess.run(["git", "fetch", "-q", "origin", "scraped-data"], cwd=ROOT, capture_output=True, text=True)
    if r.returncode: sys.exit("no scraped-data branch yet (it appears after the first workflow run with the new version): " + r.stderr.strip()[:200])
    for f in subprocess.run(["git", "ls-tree", "-r", "--name-only", "origin/scraped-data", "listings"], cwd=ROOT, capture_output=True, text=True).stdout.split():
        dst = OUT / Path(f).name
        if not dst.exists(): dst.write_bytes(subprocess.run(["git", "show", f"origin/scraped-data:{f}"], cwd=ROOT, capture_output=True).stdout); n += 1
if a.zips:
    for z in sorted(Path(a.zips).glob("*scraped-*.zip")):
        name = re.sub(r"^[0-9a-f]{8}-", "", z.stem).replace("scraped-", "").replace("-", "_")
        with zipfile.ZipFile(z) as zf:
            for m in zf.namelist():
                if m.endswith(".jsonl"):
                    dst = OUT / f"{name}.jsonl"
                    if not dst.exists(): dst.write_bytes(zf.read(m)); n += 1
print(f"new listing files: {n}; total in {OUT.relative_to(ROOT)}: {len(list(OUT.glob('*.jsonl')))}")
