"""Save a few live portal pages (robots-checked, polite, no bypass) so a parser can be written against real HTML. Usage: portal_sample.py <tag> <url> [<url> ...]"""
import re, sys, urllib.parse
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import scrape_rent as sr
tag = sys.argv[1]; sr.OUT.mkdir(parents=True, exist_ok=True); (sr.OUT / "samples").mkdir(exist_ok=True)
for u in sys.argv[2:]:
    h = sr.get(u, 6.0, retries=0, timeout=60); print("LIVE", u, "->", None if h is None else len(h), "robots_ok" if sr.allowed(u) else "robots_DISALLOWED", flush=True)
    if h: (sr.OUT / "samples" / f"{tag}_{re.sub(r'[^a-z0-9]+', '_', urllib.parse.urlparse(u).path.lower())[:80]}.html").write_text(h)
