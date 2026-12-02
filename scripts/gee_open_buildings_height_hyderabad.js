// Google Earth Engine Code Editor script (https://code.earthengine.google.com): mean building height 2023 at 100 m for Hyderabad.
// Source: Google Open Buildings 2.5D Temporal (CC BY 4.0 or ODbL), modelled from Sentinel-2, so heights are estimates.
// City: edit the rectangle below (west, south, east, north = scan_margin in config/cities.yaml). Same code as Pune and Bengaluru, Hyderabad window.
var region = ee.Geometry.Rectangle([78.18, 17.18, 78.72, 17.66]);
var col = ee.ImageCollection('GOOGLE/Research/open-buildings-temporal/v1')
    .filterDate('2023-01-01', '2024-01-01').filterBounds(region);
var proj = col.first().select('building_height').projection();
// The layer is stored on a ~0.5 m grid, but the information in it is ~4 m. Working at 0.5 m over a 59 x 54 km window
// needs ~8 billion pixels (limit 2^31), so sample it at 4 m first (1/64 of the pixels), then average to 100 m.
var h4 = col.select('building_height').mosaic().setDefaultProjection(proj).reproject(proj.atScale(4));
h4 = h4.updateMask(h4.gt(0));
var h100 = h4
    .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 1024})
    .reproject({crs: 'EPSG:4326', scale: 100})
    .rename('height_m');
Map.centerObject(region, 10);
Map.addLayer(h100, {min: 0, max: 20, palette: ['#222', '#fa0', '#fff']}, 'height 100 m');
Export.image.toDrive({image: h100, description: 'hyderabad_height_ob2023', region: region,
    scale: 100, crs: 'EPSG:4326', fileFormat: 'GeoTIFF', maxPixels: 1e9});
