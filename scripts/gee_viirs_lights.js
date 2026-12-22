// Google Earth Engine Code Editor script (https://code.earthengine.google.com): VIIRS night lights, four epochs, four cities.
// Same idea as rajgpawar21/night-time-lights (median of the monthly composites, one image per period), but every period is
// one band of ONE GeoTIFF per city, so the explorer can colour it three ways (brightness, RGB composite, growth).
// Source: NOAA/VIIRS/DNB/MONTHLY_V1/VCMSLCFG (stray-light corrected, avg_rad in nW/cm2/sr). Free of charge from NOAA EOG (CC BY 4.0).
// HOW TO RUN: paste this in the Code Editor, press Run, open the Tasks tab (right panel), press RUN on each of the 4 tasks
// (nightlights_pune, _bengaluru, _hyderabad, _delhi_ncr). The four .tif files land in your Google Drive. Put them in
// data/raw/lights/ of the repo as <city>_viirs.tif (or attach them to the chat) and run: python scripts/build_lights_pixels.py
var PERIODS = [['2014', '2014-04-01', '2015-04-01'], ['2018', '2018-04-01', '2019-04-01'], ['2022', '2022-04-01', '2023-04-01'], ['2023', '2023-04-01', '2024-04-01']];
var CITIES = {
  pune: [73.695, 18.376, 74.025, 18.684], bengaluru: [77.475, 12.796, 77.805, 13.104],
  hyderabad: [78.275, 17.275, 78.625, 17.565], delhi_ncr: [76.845, 28.295, 77.585, 28.885]};
var col = ee.ImageCollection('NOAA/VIIRS/DNB/MONTHLY_V1/VCMSLCFG');
var bands = PERIODS.map(function (p) { return col.filterDate(p[1], p[2]).select('avg_rad').median().rename('p' + p[0]); });
var stack = ee.Image.cat(bands);
Object.keys(CITIES).forEach(function (c) {
  var b = CITIES[c], region = ee.Geometry.Rectangle(b);
  Map.addLayer(stack.select(['p2014', 'p2018', 'p2022']).clip(region), {min: 0, max: 3}, c + ' RGB composite', false);
  Export.image.toDrive({image: stack.clip(region), description: 'nightlights_' + c, fileNamePrefix: c + '_viirs', region: region,
    scale: 500, crs: 'EPSG:4326', fileFormat: 'GeoTIFF', maxPixels: 1e9});
});
Map.setCenter(77.6, 15, 6);
