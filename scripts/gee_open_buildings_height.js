// Google Earth Engine Code Editor script (https://code.earthengine.google.com): mean building height 2023 at 100 m for Pune.
// Source: Google Open Buildings 2.5D Temporal (CC BY 4.0 or ODbL), modelled from Sentinel-2, so heights are estimates.
// NOT yet run by the author of this repo: check the band names in the dataset page if the script errors.
var region = ee.Geometry.Rectangle([73.65, 18.32, 74.07, 18.72]);
var col = ee.ImageCollection('GOOGLE/Research/open-buildings-temporal/v1')
    .filterDate('2023-01-01', '2024-01-01').filterBounds(region);
var proj = col.first().select('building_height').projection();
var h = col.select('building_height').mosaic().setDefaultProjection(proj);
var h100 = h.updateMask(h.gt(0))
    .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 4096})
    .reproject({crs: 'EPSG:4326', scale: 100})
    .rename('height_m');
Map.centerObject(region, 10);
Map.addLayer(h100, {min: 0, max: 20, palette: ['#222', '#fa0', '#fff']}, 'height 100 m');
Export.image.toDrive({image: h100, description: 'pune_height_ob2023', region: region,
    scale: 100, crs: 'EPSG:4326', fileFormat: 'GeoTIFF', maxPixels: 1e9});
