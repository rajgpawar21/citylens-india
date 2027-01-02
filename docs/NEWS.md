# News and catalysts

The **News** button opens current development headlines for the open city and a per-area **catalyst index**.

**Pipeline** (`scripts/build_news.py`, daily via `.github/workflows/news.yml`, 07:00 IST, or run it manually from the Actions tab):
1. Pull Google News RSS search feeds for each city and topic query (SEZ, IT park, metro, expressway, airport, office leasing, master plan). Only headline, link, outlet and date are kept; article text is never stored.
2. Classify by keyword (`config/news.json`). Topic weights put employment anchors first: SEZ/industrial 1.0, IT hub/office/GCC/data centre 1.0, metro 0.9, expressway/roads 0.8, airport 0.8, master plan 0.6, housing 0.4, risks (flood, ban, withdrawn or scrapped projects) negative. Off-topic headlines are dropped.
3. Place each item on map areas and corridors by matching their names in the headline (areas come from the rent tables, corridors from the corridor files). Items with no matching place stay city-level.
4. Catalyst index per area = 100 x (1 - exp(-sum of weight x recency)), recency halving every 90 days, items kept 365 days. Negative for net-negative news.
5. A **watchlist** lists areas with a positive catalyst index whose latest rent is below the model's expectation.

**What it is not.** The catalyst index is not in the Overall score, the price model or any ranking. Topic weights and the half-life are judgement priors, not fitted values; nothing has been back-tested against later price moves. Place matching is by name, so a headline that names a project but not its locality is not placed. Treat it as a prompt to read the articles.

**Operations.** `web/data/news.json` ships empty until the first run. The workflow commits it to `main` (if branch protection refuses the bot, it still publishes the site) and republishes the explorer. If most feeds fail the previous file is kept. Feed terms are the publishers' and Google's; the repo stores headlines and links only.

**Not tested here.** The sandbox cannot reach news hosts, so the live fetch has not been run. The parser, classifier, placement and index are tested on a fixture (`tests/fixtures/news_pune.xml`, invented headlines used only in tests).

## Archive
`news.json` holds only the latest 120 items per city, none older than 365 days. Every item that passes the gates is also appended to `web/data/news_archive/<city>.json` (title, link, outlet, date, topic, places, first seen) by `scripts/build_news.py`; nothing is ever removed (test `test_archive_is_append_only`). The daily workflow commits it with `news.json`. In the explorer: News, then Archive (search, topic filter). It began on 2026-12-21 with the 344 items then in `news.json`; earlier headlines beyond the 120-item cap were not kept.

## Fortnightly email digest

`.github/workflows/news-digest.yml` fires every Monday 09:00 IST (GitHub often starts it hours late) and proceeds every 14 days counted from 2026-12-21: 2027-01-04, 2027-01-18, and so on (the earlier even-ISO-week rule would have skipped three weeks over the year end); you can also run it by hand and limit it to some cities. It ranks the last 14 days of items by impact (topic weight x recency, a little extra when the item is placed on a known area) and adds the top catalyst areas per city.

- **No setup:** it opens a GitHub issue with the digest. Watch the repo (Watch > Custom > Issues) and GitHub emails you each one.
- **Own inbox, HTML email:** add repo secrets `MAIL_HOST`, `MAIL_PORT` (465 or 587), `MAIL_USER`, `MAIL_PASS` (an app password), `MAIL_TO` (comma-separated), optionally `MAIL_FROM`. The same run then sends it by SMTP.

Not run live from the sandbox; the ranking and rendering are unit-tested. Depends on `news.json` being populated by the daily job.

## Future tab section (added 2 Jan 2027)
The fortnightly digest ends with "Future tab: new announcements, tenders and notices": curated IT parks, SEZs and offices whose `added` date falls in the window (all cities, `web/data/<city>/future_planned.json`) and new Pune Metro/PMRDA/MSRDC notices first seen by the weekly refresh (`web/data/pune/future_feed.json`). Items are unverified public announcements, and tenders are intent, not finished work.
