#!/usr/bin/env bash
# Save this job's scraped listings to the `scraped-data` branch so nobody has to download artifacts.
# usage: ci_push_scraped.sh <site> <city> <mode>   (run from the repo root, after scrape_rent.py)
set -u
site=$1; city=$2; mode=$3; ts=$(date -u +%Y%m%dT%H%M)
f=data/raw/scraped/${site}_${mode}.jsonl; mkdir -p /tmp/sd /tmp/smp; ls data/raw/scraped/samples/* >/dev/null 2>&1 && cp data/raw/scraped/samples/* /tmp/smp/
[ -s "$f" ] && cp "$f" "/tmp/sd/${site}_${city}_${mode}_${ts}_${GITHUB_RUN_ID:-local}.jsonl"
[ -s "$f" ] || ls /tmp/smp/*.html >/dev/null 2>&1 || { echo "nothing to save"; exit 0; }
git config user.name "rent-scraper"; git config user.email "rent-scraper@users.noreply.github.com"
for i in 1 2 3 4 5 6; do
  if git fetch -q origin scraped-data 2>/dev/null; then git checkout -q -f -B scraped-data origin/scraped-data
  else git checkout -q --orphan scraped-data; git rm -rf -q . 2>/dev/null || true; fi
  mkdir -p listings samples; cp /tmp/sd/*.jsonl listings/ 2>/dev/null; cp /tmp/smp/*.html /tmp/smp/*.txt samples/ 2>/dev/null
  git add listings samples; git commit -q -m "scraped $site $city $mode ($ts)" || true
  git push -q origin scraped-data && { echo "saved to branch scraped-data"; exit 0; }
  sleep $((RANDOM % 25 + 5))
done
echo "could not push to scraped-data (artifact upload still has the files)"; exit 0
