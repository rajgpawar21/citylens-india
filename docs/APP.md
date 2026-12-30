# CityLens as an app (installable, offline, self-updating)

CityLens is a Progressive Web App: the same page that runs in a browser can be put on a phone's home screen and then opens full-screen like any other app, with no App Store. It is built from three small pieces.

| Piece | File | What it does |
|---|---|---|
| Manifest | `web/manifest.webmanifest`, `web/icon-*.png` | name, icon, full-screen display, so "Add to Home Screen" / "Install app" works |
| Service worker | `web/sw.js` | keeps a copy of the app files (works offline); asks the server "has this data changed?" before using a saved copy |
| App glue | `web/pwa.js` | registers the worker, shows "Updated to the newest version", adds **Install as an app** and **Save this city for offline use** to the ⋯ menu, one-time iPhone hint |

## Sharing it with peers
Send them `https://rajgpawar21.github.io/citylens-india/explorer/install.html`: a big-text page with the three steps for iPhone and Android (the public repo is needed for the link to work; if the repo is made private later, GitHub Pages needs a paid plan, or the site can be moved to another static host with the same files).

## How updates reach everyone, automatically
1. You push to `main` (changes under `web/**`).
2. "Publish interactive explorer" runs its gate, then `python scripts/build_sw.py --dir web --build <commit>` which stamps `sw.js` with the commit id, lists the app files to keep, writes `offline.json` (the data files of each city) and writes the commit id and time into the version line in the ⋯ menu. Only the published copy is stamped; the repo files stay as they are.
3. Every installed app checks for a new `sw.js` when it is opened, when it comes back to the foreground and every 30 minutes. A new commit id means a new worker: it downloads the new files, deletes the old copy, and the page shows "Updated to the newest version, refreshing" and reloads once.
4. Data files are checked on every open with a cheap conditional request (a few hundred bytes when nothing changed), so daily data pushes also arrive. Offline, the saved copy is used.
Timing: GitHub Pages takes a few minutes to publish, so an update is on phones within about 10 minutes of the push if they are opened online. Phones that are not opened simply update the next time they are.

## Offline
The app files are saved automatically. A city's data is saved as it is used, or all at once with ⋯ > **Save this city for offline use** (10 to 35 MB per city, about 88 MB for all six places). Offline you get everything that is computed from the saved data (all maps, tabs, scores, lists). Not available offline: news refresh and anything that needs the internet to be fetched live. Tested by `test_app_works_offline_and_updates_itself` (browser offline, then a new build id replaces the old cache).

## Notes and limits
- iPhone Safari has no install prompt: use Share > Add to Home Screen (the app shows a one-time hint, and `install.html` explains it). iOS may clear saved data for apps unused for weeks; use Save for offline again if so.
- A store app (Google Play, App Store) would wrap the same site with Capacitor; not done, see MASTER_TODO.
- Adding a city: nothing to do. `build_sw.py` finds every `web/data/<city>/meta.json` and includes it.
- If something looks stuck on an old version: close and reopen the app once with internet; as a last resort remove it from the home screen and add it again.
