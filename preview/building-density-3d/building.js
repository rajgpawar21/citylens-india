"use strict";
const BuildingView=(()=>{
 const $=id=>document.getElementById(id);
 const names={pune:"Pune",delhi_ncr:"Delhi NCR",hyderabad:"Hyderabad",bengaluru:"Bengaluru"};
 const METRICS={coverage:{key:"cover",label:"Footprint coverage",unit:"%",factor:100},height:{key:"height_m",label:"Mean building height",unit:" m",factor:1},volume:{key:"volume_m3",label:"Built volume proxy",unit:" m³",factor:1},fsi:{key:"fsi",label:"Estimated FSI",unit:"",factor:1},floors:{key:"floors",label:"Estimated floors",unit:"",factor:1}};
 let active=false,city="pune",D=null,C=null,PTS=null,V=null,META=null,map=null,epoch=2020,metric="coverage",mode="2d",geojson=null,popup=null,loadedCity=null;
 const finite=v=>v!==null&&v!==undefined&&Number.isFinite(+v);
 const fmt=(v,s="")=>finite(v)?(+v).toLocaleString("en-IN",{maximumFractionDigits:2})+s:"—";
 const avg=a=>{const v=(a||[]).filter(finite);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null;};
 function setActive(v){active=v;document.body.classList.toggle("building-mode",v);$("buildingView").hidden=!v;if(v){city=names[$("city").value]?$("city").value:($("biCity").value||"pune");$("biCity").value=city;const u=new URL(location.href);u.searchParams.set("city",city);u.searchParams.set("tab","buildings");history.replaceState(null,"",u);load();}else{const u=new URL(location.href);u.searchParams.delete("tab");history.replaceState(null,"",u);}}
 function localToLngLat(x,y){const [lon0,lat0]=META.lonlat0;return[lon0+(x/(111.32*Math.cos(lat0*Math.PI/180))),lat0+y/110.574];}
 function cellStep(a){const u=[...new Set(a)].sort((x,y)=>x-y);const ds=u.slice(1).map((v,i)=>v-u[i]).filter(v=>v>0.00001).sort((x,y)=>x-y);return ds.length?ds[Math.floor(ds.length/2)]:1;}
 function matrixValues(key){const raw=D[key]||[];if(key==="cover"&&D.built_series){const i=(D.built_series.years||[]).indexOf(+epoch);if(i>=0)return D.built_series.cover[i]||raw;}return raw;}
 function buildFeatures(){
  const dx=cellStep(C.x),dy=cellStep(C.y),halfX=dx/2,halfY=dy/2;
  const cover=matrixValues("cover"),height=D.height_m||[],floors=D.floors||[],fsi=D.fsi||[];
  const volume=cover.map((v,i)=>finite(v)&&finite(height[i])?v*height[i]*dx*dy*1e6:null);
  return {type:"FeatureCollection",features:C.x.map((x,i)=>{
   const y=C.y[i],ll=localToLngLat(x,y),sw=localToLngLat(x-halfX,y-halfY),ne=localToLngLat(x+halfX,y+halfY);
   return {type:"Feature",id:i,properties:{cell:i+1,x,y,coverage:finite(cover[i])?cover[i]:null,height_m:finite(height[i])?height[i]:null,floors:finite(floors[i])?floors[i]:null,fsi:finite(fsi[i])?fsi[i]:null,volume_m3:finite(volume[i])?volume[i]:null},geometry:{type:"Polygon",coordinates:[[[sw[0],sw[1]],[ne[0],sw[1]],[ne[0],ne[1]],[sw[0],ne[1]],[sw[0],sw[1]]]]}};
  }).filter(f=>f.geometry.coordinates[0][0].every(finite))};
 }
 function colorExpr(){const k=METRICS[metric].key;return["interpolate",["linear"],["coalesce",["get",k],0],0,"#edf2f4",0.2,"#c7e4df",0.4,"#83c7b5",0.65,"#389b89",1,"#f0b65c"];}
 function addMapLayers(){
  if(!map.getSource("building-cells"))map.addSource("building-cells",{type:"geojson",data:geojson});
  const color=colorExpr();
  if(!map.getLayer("building-fill"))map.addLayer({id:"building-fill",type:"fill",source:"building-cells",paint:{"fill-color":color,"fill-opacity":0.82,"fill-outline-color":"rgba(70,85,95,.32)"}});
  else map.setPaintProperty("building-fill","fill-color",color);
  if(!map.getLayer("building-outline"))map.addLayer({id:"building-outline",type:"line",source:"building-cells",paint:{"line-color":"rgba(72,91,99,.38)","line-width":0.45}});
  if(!map.getLayer("building-extrusion"))map.addLayer({id:"building-extrusion",type:"fill-extrusion",source:"building-cells",layout:{"visibility":mode==="3d"?"visible":"none"},paint:{"fill-extrusion-color":color,"fill-extrusion-height":["coalesce",["get","height_m"],0],"fill-extrusion-base":0,"fill-extrusion-opacity":0.88,"fill-extrusion-vertical-gradient":true}});
  map.setLayoutProperty("building-fill","visibility",mode==="3d"?"none":"visible");
  map.setLayoutProperty("building-outline","visibility",mode==="3d"?"none":"visible");
  map.setLayoutProperty("building-extrusion","visibility",mode==="3d"?"visible":"none");
  addContextLayers();
 }
 function addContextLayers(){
  const overlays=[...document.querySelectorAll("[data-bi-overlay]")],on=k=>overlays.find(x=>x.dataset.biOverlay===k)?.checked!==false;
  const pts=[];for(const layer of PTS.layers||[]){const group=layer.id==="sez"?"sez":(["workland","industrial","offices","hubs"].includes(layer.id)?"work":(["dining","nightlife","malls","cinemas","parks"].includes(layer.id)?"amenities":null));if(!group||!on(group))continue;for(const p of layer.items||[]){const ll=localToLngLat(+p[0],+p[1]);pts.push({type:"Feature",properties:{name:p[2]||layer.label,kind:group},geometry:{type:"Point",coordinates:ll}});}}
  if(map.getSource("context-points"))map.getSource("context-points").setData({type:"FeatureCollection",features:pts});
  else{map.addSource("context-points",{type:"geojson",data:{type:"FeatureCollection",features:pts}});map.addLayer({id:"context-points",type:"circle",source:"context-points",paint:{"circle-radius":["match",["get","kind"],"sez",6,"work",4,3],"circle-color":["match",["get","kind"],"sez","#e58b36","work","#4388c7","#b36caf"],"circle-stroke-color":"#fff","circle-stroke-width":1}});}
  const stations=(V.stations||[]).filter(p=>on("metro")).map(p=>({type:"Feature",properties:{name:p.n||"Metro station"},geometry:{type:"Point",coordinates:localToLngLat(+p.x,+p.y)}}));
  if(map.getSource("metro-stations"))map.getSource("metro-stations").setData({type:"FeatureCollection",features:stations});
  else{map.addSource("metro-stations",{type:"geojson",data:{type:"FeatureCollection",features:stations}});map.addLayer({id:"metro-stations",type:"circle",source:"metro-stations",paint:{"circle-radius":4,"circle-color":"#078d83","circle-stroke-color":"#fff","circle-stroke-width":1.2}});}
  const lines=[];for(const line of V.rail?.metro||[]){const coords=[];for(let i=0;i<line.length;i+=2)coords.push(localToLngLat(+line[i],+line[i+1]));if(coords.length>1)lines.push({type:"Feature",properties:{name:"Metro line"},geometry:{type:"LineString",coordinates:coords}});}
  const fc={type:"FeatureCollection",features:lines};if(map.getSource("metro-lines"))map.getSource("metro-lines").setData(fc);else{map.addSource("metro-lines",{type:"geojson",data:fc});map.addLayer({id:"metro-lines",type:"line",source:"metro-lines",paint:{"line-color":"#078d83","line-width":2.4,"line-opacity":0.8}});}
  ["context-points","metro-stations","metro-lines"].forEach(id=>{if(map.getLayer(id))map.setLayoutProperty(id,"visibility",((id==="metro-stations"||id==="metro-lines")?on("metro"):true)?"visible":"none");});
 }
 function ensureMap(){
  if(map)return;
  if(!window.maplibregl){$("biMapCanvas").innerHTML="<p class='bi-error'>The interactive map library could not be loaded. Check your connection and refresh.</p>";return;}
  map=new maplibregl.Map({container:"biMapCanvas",style:{version:8,sources:{"osm-raster":{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],tileSize:256,attribution:"© OpenStreetMap contributors"}},layers:[{id:"osm-base",type:"raster",source:"osm-raster",paint:{"raster-saturation":-0.12,"raster-contrast":0.05}}]},center:[73.86,18.53],zoom:10,pitch:0,bearing:0,antialias:true,attributionControl:true});
  map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-right");
  map.addControl(new maplibregl.ScaleControl({maxWidth:120,unit:"metric"}),"bottom-left");
  map.on("load",()=>{if(geojson){addMapLayers();fitCity();}});
  map.on("click","building-fill",showCell);map.on("click","building-extrusion",showCell);
  map.on("mouseenter","building-fill",()=>map.getCanvas().style.cursor="pointer");map.on("mouseleave","building-fill",()=>map.getCanvas().style.cursor="");
  map.on("mouseenter","building-extrusion",()=>map.getCanvas().style.cursor="pointer");map.on("mouseleave","building-extrusion",()=>map.getCanvas().style.cursor="");
  map.on("click","context-points",e=>{const f=e.features?.[0];if(f)new maplibregl.Popup().setLngLat(e.lngLat).setHTML("<b>"+escapeHtml(f.properties.name)+"</b><br><small>CityLens context point</small>").addTo(map);});
  map.on("click","metro-stations",e=>{const f=e.features?.[0];if(f)new maplibregl.Popup().setLngLat(e.lngLat).setHTML("<b>"+escapeHtml(f.properties.name)+"</b>").addTo(map);});
 }
 function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
 function showCell(e){const f=e.features?.[0];if(!f)return;const p=f.properties,m=METRICS[metric];const html="<div class='bi-popup'><b>Analysis cell "+p.cell+"</b><div>"+m.label+": <strong>"+fmt(p[m.key],m.unit)+"</strong></div><div>Mean height: "+fmt(p.height_m," m")+"</div><div>Estimated floors: "+fmt(p.floors)+"</div><div>Estimated FSI: "+fmt(p.fsi)+"</div><small>Grid-level estimate · not an individual building</small></div>";new maplibregl.Popup({maxWidth:"260px"}).setLngLat(e.lngLat).setHTML(html).addTo(map);}
 function fitCity(){if(!map||!C?.x?.length)return;const xs=C.x,ys=C.y,dx=cellStep(xs)/2,dy=cellStep(ys)/2;const a=localToLngLat(Math.min(...xs)-dx,Math.min(...ys)-dy),b=localToLngLat(Math.max(...xs)+dx,Math.max(...ys)+dy);map.fitBounds([[a[0],a[1]],[b[0],b[1]]],{padding:{top:50,bottom:50,left:50,right:50},duration:500});}
 function renderStats(){const cover=D.cover||[],height=D.height_m||[],vol=cover.map((v,i)=>finite(v)&&finite(height[i])?v*height[i]*cellStep(C.x)*cellStep(C.y)*1e6:null);$("biKpis").innerHTML=[["Mean footprint coverage",fmt(avg(cover)*100,"%")],["Mean height",fmt(avg(height)," m")],["Volume proxy / cell",fmt(avg(vol)," m³")],["Mean estimated FSI",fmt(avg(D.fsi||[]))]].map(([l,v])=>"<div><b>"+v+"</b><small>"+l+"</small></div>").join("");const bins=[["0–3 m",0],["3–6 m",0],["6–12 m",0],["12–24 m",0],["24+ m",0]];height.filter(finite).forEach(v=>bins[v<3?0:v<6?1:v<12?2:v<24?3:4][1]++);const max=Math.max(1,...bins.map(x=>x[1]));$("biDistribution").innerHTML=bins.map(([l,v])=>"<div class='bar'><i style='height:"+Math.max(2,66*v/max)+"px'></i><span>"+l+"<small>"+v.toLocaleString("en-IN")+"</small></span></div>").join("");}
 function updateMetric(){if(!map||!map.isStyleLoaded()||!geojson)return;geojson=buildFeatures();if(map.getSource("building-cells"))map.getSource("building-cells").setData(geojson);if(map.getLayer("building-fill"))map.setPaintProperty("building-fill","fill-color",colorExpr());if(map.getLayer("building-extrusion")){map.setPaintProperty("building-extrusion","fill-extrusion-color",colorExpr());map.setLayoutProperty("building-extrusion","visibility",mode==="3d"?"visible":"none");map.setPaintProperty("building-extrusion","fill-extrusion-height",["coalesce",["get","height_m"],0]);}if(map.getLayer("building-fill"))map.setLayoutProperty("building-fill","visibility",mode==="3d"?"none":"visible");if(map.getLayer("building-outline"))map.setLayoutProperty("building-outline","visibility",mode==="3d"?"none":"visible");map.easeTo({pitch:mode==="3d"?58:0,bearing:mode==="3d"?-18:0,duration:650});renderStats();$("biMapTitle").textContent=names[city]+" · "+METRICS[metric].label.toLowerCase();}
 async function load(){city=$("biCity").value;$("city").value=city;metric=$("biMetric").value;mode=$("biMode").value;$("biMapTitle").textContent=names[city]+" · building form";$("biResolution").textContent="Loading geospatial data…";$("biMapCanvas").classList.add("loading");try{const base="data/"+city+"/";[D,C,PTS,V,META]=await Promise.all(["density.json","cells.json","points.json","vector.json","meta.json"].map(f=>fetch(base+f).then(r=>{if(!r.ok)throw Error(f+" "+r.status);return r.json();})));geojson=buildFeatures();$("biResolution").textContent="~"+Math.round(cellStep(C.x)*1000)+" m analysis cells · OSM basemap";$("biQuality").textContent="Source: "+Object.entries(D.provenance||{}).map(([k,v])=>k+": "+v).join(" · ")+". Cell geometry is generated from the published projected grid and city origin.";renderStats();ensureMap();if(map&&map.isStyleLoaded()){if(map.getSource("building-cells"))map.getSource("building-cells").setData(geojson);addMapLayers();fitCity();}else if(map)map.once("load",()=>{addMapLayers();fitCity();});}catch(e){$("biResolution").textContent="Data unavailable";$("biMapCanvas").innerHTML="<div class='bi-empty'><b>Building data unavailable</b><p>"+escapeHtml(e.message)+"</p></div>";$("biQuality").textContent="No missing values are imputed.";}finally{$("biMapCanvas").classList.remove("loading");}}
 function init(){$("biCity").addEventListener("change",load);$("biMetric").addEventListener("change",()=>{metric=$("biMetric").value;updateMetric();});$("biMode").addEventListener("change",()=>{mode=$("biMode").value;updateMetric();});document.querySelectorAll("[data-bi-overlay]").forEach(e=>e.addEventListener("change",()=>{if(map&&map.isStyleLoaded())addContextLayers();}));$("city").addEventListener("change",()=>{if(active){if(names[$("city").value]){$("biCity").value=$("city").value;load();}else $("city").value=city;}});if(new URLSearchParams(location.search).get("tab")==="buildings")setTimeout(()=>setActive(true),0);}
 document.addEventListener("DOMContentLoaded",init);return{setActive};
})();