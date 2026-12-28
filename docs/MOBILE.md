# Phone layout (2026-12-28)

Applies at widths up to 720 px (`web/mobile.css`, `web/mobile.js`); larger screens are unchanged.

- **Bottom tab bar** with the four top-level tabs (Explore, Prices, Land, Tools), in thumb reach, safe-area aware.
- **Slim header**: city, search, Data points, and a "more" menu (More layers, News, Map options, Copy link, How to read, Data sources and licences, theme).
- **Bottom sheet** instead of the side panel. Four heights: hidden (map only), peek (title and legend), half, full. Drag the grip or the title, flick to snap, or tap the grip to step through. Pulling the content up grows the sheet; pulling down at the top shrinks it. Choosing a view with controls opens it half way; map-only views stay at peek.
- **Data points menu** is a full-height sheet with a filter box, a close button, large rows, a sticky Done bar, and Coverage folded away.
- **Tools** groups Compare, Studio and Ask (the Ask panel opens from its chip; the header Ask button is gone on every screen size).
- **Map controls** (zoom, reset, options) ride on top of the sheet, on the right.
- Add to Home Screen gives a full-screen app (manifest and icons), no browser bars.
- Tests: `test_phone_layout` at 390x844, 360x780 and 320x568.

## 2026-12-28 follow-up
- Map shape (Explore and Prices) is now a folded, dashed "tool" block by default; the fold button shows the current %. Choice is remembered (localStorage `citylens.hidden.v1`, key `warpDock`).
- Ask opens with a city-specific FAQ (`askFaq` in `web/ask.js`), limited to what the city has data for; it follows the city selector.
- Map controls (2026-12-28 evening): year, Level/Change and Map shape are ONE dashed block (`#mapCtl`, key `mapCtl` in localStorage `citylens.hidden.v3`), folded by default, with a live summary ("2026 · shape 100%"). On a phone it is a one-line pill under the list; opened, it floats over the sheet so it never squeezes "What matters to you". At half height the legend collapses to one line.
- 2026-12-28 night: the Year / Show bar (`#timeDock`) is fixed at the top of the panel (hidden at peek height on phones); title, legend, options and lists scroll together in `#panelScroll`. Map shape (slider, Animate, "travel time is based on") lives in the ⚙ map options. Defaults: fully geographic (0%), no faint roads, light theme, place names on, no smooth colours (a saved theme choice still wins). Hidden-block memory key is now `citylens.hidden.v4`.
- Expandable lists (2026-12-29): every ranked list keeps a short default view with a "Show all N areas ▾ / Show fewer ▴" toggle (`web/listmore.js`; state in `LM.open`, per list id). Explore "Top areas" expands from the 2-8 cluster view to every named locality ranked by the value on screen (score, or change when "Change over years" is on); Living standard / population / built-up / height lists expand the same way; Prices rent list, classic micro-market list and Surface mix localities use the same toggle.
