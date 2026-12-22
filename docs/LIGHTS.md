# Night lights (pixel view)

The Lights tab has two views. **Seats** (older): constituency circles with rent beside them. **Pixels**: VIIRS night-light
pixels at about 500 m, drawn on a dimmed map like the Earth Engine composite in rajgpawar21/night-time-lights.

Colourings (buttons in the tab): **Brightness** (latest period, log scale, dark blue to white), **Composite** (red = oldest period,
green = middle, blue = newest; white = lit throughout, blue = new development, red = faded), **Growth** (hue = change, brightness =
how lit the pixel is, so a faint cyan village and a bright cyan core look different).

## Building the data (one input needed)
1. Paste `scripts/gee_viirs_lights.js` in https://code.earthengine.google.com, press Run, press RUN on the 4 tasks (one per city).
2. Put the four GeoTIFFs in `data/raw/lights/<city>_viirs.tif` (or attach them in the chat).
3. `python scripts/build_lights_pixels.py` writes `web/data/<city>/lights_px.json` (only lit pixels; km coordinates like every other layer).
Periods: FY2014-15, FY2018-19, FY2022-23, FY2023-24 (April to April medians of VIIRS monthly composites, stray-light corrected).
Until a city has its file the tab says so and shows the seats view. No pixel is ever filled in without the satellite file.
Radiance is a signal of lit activity, not of income; flares, ports and airports also glow. Credit: the colour idea is Somdeep Kundu's.
