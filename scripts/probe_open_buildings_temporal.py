"""List the public Open Buildings 2.5D Temporal bucket (anonymous GCS XML API) so we can see file naming and sizes. Runs on GitHub Actions."""
import re, sys, urllib.request, urllib.parse
B = "https://storage.googleapis.com/open-buildings-temporal-data"
def ls(prefix, delim="/", maxk=1000):
    u = f"{B}?prefix={urllib.parse.quote(prefix)}&delimiter={urllib.parse.quote(delim)}&max-keys={maxk}"
    x = urllib.request.urlopen(u, timeout=60).read().decode()
    return re.findall(r"<Prefix>([^<]+)</Prefix>", x), re.findall(r"<Key>([^<]+)</Key><[^>]*>[^<]*</[^>]*><[^>]*>[^<]*</[^>]*><[^>]*>[^<]*</[^>]*><[^>]*>[^<]*</[^>]*><Size>(\d+)</Size>", x), x
pre, keys, raw = ls("v1/")
print("prefixes:", pre[:40]); print("keys:", keys[:40]); print("raw head:", raw[:1500])
for p in pre[:3]:
    pp, kk, rr = ls(p); print(p, "->", pp[:10], kk[:15], rr[:600])
