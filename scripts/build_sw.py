"""Stamp the service worker for publishing (run on a copy of web/ or in CI; the stamped files are never committed).
  python scripts/build_sw.py [--dir web] [--build <sha>]
Writes into <dir>: sw.js (BUILD + SHELL list), offline.json (per-city data file list for "Save for offline"), and the build id into index.html's data-build."""
import argparse, json, re, subprocess, datetime
from pathlib import Path
ap = argparse.ArgumentParser(); ap.add_argument("--dir", default="web"); ap.add_argument("--build"); a = ap.parse_args()
W = Path(a.dir)
build = a.build or subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip() or "dev"
stamp = f"{build} {datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d %H:%M} UTC"
shell = ["./", "index.html", "manifest.webmanifest"]
for p in sorted(W.rglob("*")):
    r = p.relative_to(W).as_posix()
    if p.is_dir() or r.startswith("data/") or r in ("sw.js", "offline.json") or r.endswith((".md", ".map")): continue
    shell.append(r)
# the pieces every city needs on first open are part of the shell cache only for the shared files; city data is cached as it is used or saved on request
shared = [f"data/{p.name}" for p in sorted((W / "data").glob("*.json"))]
off = {}
for d in sorted((W / "data").iterdir()) if (W / "data").exists() else []:
    if d.is_dir() and (d / "meta.json").exists(): off[d.name] = shared + [f"data/{d.name}/{p.relative_to(d).as_posix()}" for p in sorted(d.rglob("*.json"))]
off = {k: [u for u in v if not u.startswith("data/news_archive")] for k, v in off.items()}
(W / "offline.json").write_text(json.dumps(off, separators=(",", ":")))
sw = (W / "sw.js").read_text()
sw = re.sub(r'const BUILD = "[^"]*";', f'const BUILD = "{build}";', sw); sw = re.sub(r"const SHELL = \[[^\]]*\];", "const SHELL = " + json.dumps(shell) + ";", sw)
(W / "sw.js").write_text(sw)
ix = (W / "index.html").read_text(); ix = re.sub(r'data-build="[^"]*"', f'data-build="{stamp}"', ix, count=1); (W / "index.html").write_text(ix)
print(f"stamped {build}: {len(shell)} shell files, offline lists for {', '.join(off)}")
