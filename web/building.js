"use strict";
const BuildingView=(()=>{
 const $=id=>document.getElementById(id), names={pune:"Pune",delhi_ncr:"Delhi NCR",hyderabad:"Hyderabad",bengaluru:"Bengaluru"};
 let active=false,city="pune",D=null,C=null,PTS=null,V=null,epoch=2020,metric="coverage",mode="2d",payload=null;
 const finite=v=>v!==null&&v!==undefined&&Number.isFinite(+v),fmt=(v,s="")=>finite(v)?(+v).toLocaleString("en-IN",{maximumFractionDigits:2})+s:"—";
 function setActive(v){active=v;document.body.classList.toggle("building-mode",v);$("buildingView").hidden=!v;if(v){city=$("biCity").value||$("city").value;$("biCity").value=city;load();}}
 async function load(){city=$("biCity").value;metric=$("biMetric").value;mode=$("biMode").value;$("biMapTitle").textContent=names[city]+" · building form";$("biMapCanvas").innerHTML='<div class="bi-empty"><b>Loading building intelligence…</b></div>';
  try{const base="data/"+city+"/";[D,C,PTS,V]=await Promise.all(["density.json","cells.json","points.json","vector.json"].map(f=>fetch(base+f).then(r=>{if(!r.ok)throw Error(f+" "+r.status);return r.json();})));
   const nx=[...new Set(C.x)].length,ny=[...new Set(C.y)].length,xs=[...new Set(C.x)].sort((a,b)=>a-b),ys=[...new Set(C.y)].sort((a,b)=>a-b),xm=new Map(xs.map((v,i)=>[v,i])),ym=new Map(ys.map((v,i)=>[v,i]));
   const shape=a=>{const o=Array.from({length:ny},()=>Array(nx).fill(null));(a||[]).forEach((v,i)=>{const x=xm.get(C.x[i]),y=ym.get(C.y[i]);if(x!==undefined&&y!==undefined)o[y][x]=finite(v)?v:null;});return o;};
   const cover=shape(D.cover),height=shape(D.height_m),floors=shape(D.floors),fsi=shape(D.fsi),volume=shape((D.cover||[]).map((v,i)=>finite(v)&&finite(D.height_m?.[i])?v*D.height_m[i]*(C.w||1)*(C.h||C.w||1)*1e6:null));
   const stats=a=>{const v=a.flat().filter(finite).sort((x,y)=>x-y);return{valid_cells:v.length,min:v[0]??null,median:v[Math.floor(v.length/2)]??null,p90:v[Math.floor(v.length*.9)]??null,max:v[v.length-1]??null};};
   const hs=height.flat().filter(finite),dist={"0-3":0,"3-6":0,"6-12":0,"12-24":0,"24+":0};hs.forEach(h=>dist[h<3?"0-3":h<6?"3-6":h<12?"6-12":h<24?"12-24":"24+"]++);
   const yrs=D.built_series?.years||[],last=yrs.length?yrs[yrs.length-1]:2020;epoch=last;
   $("biYears").innerHTML=yrs.length?'<label>Footprint epoch <select id="biEpoch">'+yrs.map(y=>'<option value="'+y+'">'+y+'</option>').join("")+'</select></label><small>Historical coverage only. Height and FSI are not back-cast.</small>':'<small>No historical footprint series loaded.</small>';
   if($("biEpoch")){$("biEpoch").value=epoch;$("biEpoch").onchange=e=>{epoch=+e.target.value;if(metric==="coverage")render();};}
   payload={grid:{nx,ny,coverage:cover,height_m:height,floors_est:floors,fsi_est:fsi,volume_m3:volume},metrics:{coverage:stats(cover),height_m:stats(height),volume_m3:stats(volume),fsi_est:stats(fsi)},height_distribution_m:dist,provenance:D.provenance,resolution_m:Math.round((C.w||1)*1000),valid_cell_share:hs.length/(nx*ny),legacy:true,cell_meta:{x:xs,y:ys}};
   $("biResolution").textContent="Analysis grid "+payload.resolution_m+" m · source rasters generally 100 m";
   $("biQuality").textContent=Object.entries(D.provenance||{}).map(([k,v])=>k+": "+v).join(" · ")+" · Raster inputs aggregated to CityLens grid.";
   render();
  }catch(e){payload=null;$("biResolution").textContent="No data";$("biMapCanvas").innerHTML='<div class="bi-empty"><b>Building data unavailable</b><p>'+e.message+'</p></div>';$("biQuality").textContent="Missing sources are not imputed from incomplete OSM tags.";}
 }
 function render(){if(!payload)return;metric=$("biMetric").value;mode=$("biMode").value;const key={coverage:"coverage",height:"height_m",volume:"volume_m3",fsi:"fsi_est",floors:"floors_est"}[metric]||metric;let a=payload.grid[key];if(metric==="coverage"&&D.built_series){const i=D.built_series.years.indexOf(+epoch);if(i>=0){const nx=payload.grid.nx,ny=payload.grid.ny,xs=payload.cell_meta.x,ys=payload.cell_meta.y,xm=new Map(xs.map((v,j)=>[v,j])),ym=new Map(ys.map((v,j)=>[v,j])),out=Array.from({length:ny},()=>Array(nx).fill(null));D.built_series.cover[i].forEach((v,j)=>{const x=xm.get(C.x[j]),y=ym.get(C.y[j]);if(x!==undefined&&y!==undefined)out[y][x]=v;});a=out;}}
  if(!a){$("biMapCanvas").textContent="Metric unavailable";return;}const vals=a.flat().filter(finite),lo=Math.min(...vals),hi=Math.max(...vals),nx=payload.grid.nx,ny=payload.grid.ny;
  const med=k=>payload.metrics[k]?.median; $("biKpis").innerHTML=[["Footprint coverage",fmt(med("coverage")*100,"%")],["Mean height",fmt(med("height_m")," m")],["Built volume",fmt(med("volume_m3")," m³ / cell")],["Estimated FSI",fmt(med("fsi_est"))]].map(([l,v])=>'<div><b>'+v+'</b><small>'+l+'</small></div>').join("");
  const dist=payload.height_distribution_m,entries=Object.entries(dist),mx=Math.max(1,...entries.map(x=>x[1]));$("biDistribution").innerHTML=entries.map(([k,v])=>'<div class="bar"><i style="height:'+Math.max(2,70*v/mx)+'px"></i>'+k+' m<br>'+fmt(v)+'</div>').join("");
  const grid=document.createElement("div");grid.className="bi-grid "+(mode==="3d"?"is-3d":"")+(mode==="grid"?" show-grid":"");grid.style.setProperty("--cols",nx);
  a.flat().forEach((v,i)=>{const el=document.createElement("i");if(!finite(v))el.className="nodata";else{el.style.setProperty("--v",hi===lo?0.5:(v-lo)/(hi-lo));el.title=key+": "+fmt(v);}el.dataset.cell=i;el.onclick=()=>{$("biQuality").textContent="Cell "+(i%nx+1)+", "+(Math.floor(i/nx)+1)+" · "+key+": "+fmt(v);};grid.appendChild(el);});
  overlays(grid,nx,ny);$("biMapCanvas").replaceChildren(grid);
 }
 function overlays(grid,nx,ny){const toggles=[...document.querySelectorAll("[data-bi-overlay]")],on=k=>toggles.find(x=>x.dataset.biOverlay===k)?.checked!==false,xs=payload.cell_meta.x,ys=payload.cell_meta.y,xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  const dot=(x,y,n,kind)=>{if(!finite(x)||!finite(y))return;const e=document.createElement("span");e.className="bi-point "+kind;e.title=n||kind;e.style.left=((x-xmin)/(xmax-xmin||1)*100)+"%";e.style.top=((ymax-y)/(ymax-ymin||1)*100)+"%";grid.appendChild(e);};
  for(const L of PTS.layers||[]){if(L.id==="sez"&&on("sez"))for(const p of L.items||[])dot(p[0],p[1],p[2],"sez");if(["offices","workland","hubs","industrial"].includes(L.id)&&on("it_parks"))for(const p of L.items||[])dot(p[0],p[1],p[2],"work");if(["dining","nightlife","malls","cinemas","parks"].includes(L.id)&&on("amenities"))for(const p of L.items||[])dot(p[0],p[1],p[2],"amenity");}
  if(on("metro"))for(const p of V.stations||[])dot(p.x,p.y,p.n,"metro");
 }
 function init(){["biCity","biMetric","biMode"].forEach(id=>$(id).addEventListener("change",()=>{metric=$("biMetric").value;mode=$("biMode").value;load();}));$("city").addEventListener("change",()=>{if(active){$("biCity").value=$("city").value;load();}});document.querySelectorAll("[data-bi-overlay]").forEach(e=>e.addEventListener("change",render));if(new URLSearchParams(location.search).get("tab")==="buildings")setTimeout(()=>setActive(true),0);}
 document.addEventListener("DOMContentLoaded",init);return{setActive};
})();