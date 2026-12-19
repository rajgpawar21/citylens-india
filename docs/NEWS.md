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
