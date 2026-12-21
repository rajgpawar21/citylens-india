#!/usr/bin/env bash
# Save this job's scraped listings to the `scraped-data` branch so nobody has to download artifacts.
# usage: ci_push_scraped.sh <site> <city> <mode>   (run from the repo root, after scrape_rent.py)
set -u
site=$1; city=$2; mode=$3; ts=$(date -u +%Y%m%dT%H%M)
f=data/raw/scraped/${site}_${mode}.jsonl; [ -s "$f" ] || { echo "no listings to save"; exit 0; }
mkdir -p /tmp/sd; cp "$f" "/tmp/sd/${site}_${city}_${mode}_${ts}_${GITHUB_RUN_ID:-local}.jsonl"
git config user.name "rent-scraper"; git config user.email "rent-scraper@users.noreply.github.com"
for i in 1 2 3 4 5 6; do
  if git fetch -q origin scraped-data 2>/dev/null; then git checkout -q -f -B scraped-data origin/scraped-data
  else git checkout -q --orphan scraped-data; git rm -rf -q . 2>/dev/null || true; fi
  mkdir -p listings; cp /tmp/sd/*.jsonl listings/
  git add listings; git commit -q -m "scraped $site $city $mode ($ts)" || true
  git push -q origin scraped-data && { echo "saved to branch scraped-data"; exit 0; }
  sleep $((RANDOM % 25 + 5))
done
echo "could not push to scraped-data (artifact upload still has the files)"; exit 0
