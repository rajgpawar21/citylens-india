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

## Controls and lists (current state, 2026-12-29)
- **Year / Show bar** (`#timeDock`): fixed at the top of the panel on Explore (hidden on Prices, which has its own year row, and at the phone's peek height). Everything beneath it (title, legend, "What matters to you", lists) scrolls together in `#panelScroll`. The bar has its own "–" fold button.
- **Map shape** (Geographic to Travel time slider, Animate, "Travel time is based on...") lives in the map options popup (the cog button; "Map options" in the phone's more menu). Defaults: fully geographic (0%), no faint roads, light theme, place names on, no smooth colours (a theme saved in the browser still wins).
- **Ask** opens with a city-specific FAQ (`askFaq` in `web/ask.js`), limited to what the city has data for; it follows the city selector.
- **Expandable lists** (`web/listmore.js`, state in `LM.open`, one per list id): every ranked list shows its top rows plus "Show all N areas / Show fewer". Explore "Top areas" expands from the 2 to 8 cluster view to every named locality ranked by the value on screen (score, or change when "Change over years" is on); the by score / by rise selector stays and re-ranks all areas. "Find an area" (`#pFind`) searches every locality. Prices rent list, classic micro-market list, density lists and Surface mix localities use the same toggle.
- Folded-block memory key: localStorage `citylens.hidden.v4`. Every script and stylesheet in `index.html` carries `?v=<build>`; bump it with each UI change so phones do not keep old copies. The more menu shows the build.
- Known gap: Explore names cells from about 280 OSM place names, so some localities (e.g. Kothrud) have no row of their own; unifying Explore names with the Prices locality list is planned (see NEXT_SESSION.md, "Option B").
- Prices > Rents/Buy: the Property row (Residential | Office | Shop | Warehouse, `commercial_ui.js`) sits above the panel content and shares its width; same expandable list and Find an area as other lists.
- Explore sub-tabs (all phones too): Overall, Corridors, Insights, Jobs, Metro, Living standard, People nearby, Business hubs; the Residential/Commercial POV row appears only on the first three. The map note (`#mapNote`) is a one-line caption at the bottom of the map (top on phones).

## Responsive audit 2026-12-30
Checked Insights, People nearby and Business hubs at phone (390x844), tablet (820x1180) and desktop (1440x900): no horizontal overflow, no JS errors.
Fixed: (1) tablets 721-1000 px wrapped the top bar to three rows so the panel covered the Explore/Prices/Land/Tools tabs; brand is now hidden and the search narrowed in that range. (2) The Insights, People nearby and Business hubs lists had no row styles (name and value ran together); they now share the rent-list look (`#insList`, `#mtList` in style.css). Cache tag 20261230d.

## Explore tabs (2026-12-30)
Explore shows four sub-tabs: Overall, Corridors, Insights, Ingredients. Ingredients opens a chip row ("What goes into the score") with the views behind the score; residential POV: Jobs, Metro, Living standard; commercial POV: Business hubs, People nearby, Metro, Jobs. The POV row is hidden inside Ingredients, so switch POV on Overall first. Code: `tgSync` in `web/tabgroups.js` (`TG_ING`), styles `#ingRow` in style.css.

## Place names on painted maps (31 Dec 2026)
Prices and Explore → Insights paint colour fills *inside* `drawLabels` (insights, buy, rent, commercial), which used to cover the base place names. `readable_labels.js` now exposes `rlTop()`, called from the outermost `drawLabels` wrapper at the end of `mobile.js`, so the place names (5 px halo) are always the last thing drawn. Cell-cluster tags are dropped in painted views (`areas.js`). Rule for new tabs: paint in `drawCells`/`drawLabels` as you like, never draw text after `rlTop()`.
Painted views (Prices, Insights) now follow the night-light method: base map veil 0.86 (was 0.62) and main roads at 25% opacity, so roads and grey cells recede behind the fills.
