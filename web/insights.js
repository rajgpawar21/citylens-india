/* Additive CityLens neighbourhood comparison workspace. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt = v => Number.isFinite(v) ? Math.round(v).toLocaleString("en-IN") : "Not available";
  const pct = v => Number.isFinite(v) ? Math.round(v*100)+" / 100" : "Not available";
  const KEY = "citylens-urban-intelligence-shortlist-v1";
  function year(){return Math.max(0,Math.min((P.data?.years?.length||1)-1,Math.round(P.yf||0)));}
  function areas(){
    if(!P.data||!S.cells||!P.comp)return [];
    const y=year(),n=S.cells.x.length;
    return Array.from({length:n},(_,i)=>({i,score:P.comp[y]?.[i],name:nearName(S.cells.x[i],S.cells.y[i])}))
      .filter(x=>Number.isFinite(x.score)&&x.score>0).sort((a,b)=>b.score-a.score);
  }
  function rows(i){
    const D=P.data,y=year(),d=P.dens,v=a=>Array.isArray(a?.[y])?a[y][i]:null;
    const safe=x=>Number.isFinite(x)?x:null, jobs=safe(v(D.jobs30)),drive=safe(v(D.jobs30_drive));
    return [
      ["Overall access score",pct(safe(P.comp[y]?.[i])),"Weighted jobs, lifestyle and metro access"],
      ["Jobs access",pct(safe(v(D.work))),"Gravity-weighted access"],
      ["Daily-life access",pct(safe(v(D.life))),"Dining, nightlife, malls, cinemas and parks"],
      ["Metro access",pct(safe(v(D.metro))),"Operating metro network in selected year"],
      ["Jobs reachable · road",fmt(drive),"Modelled opportunity mass within 30 min"],
      ["Jobs reachable · road + metro",fmt(jobs),"Modelled opportunity mass within 30 min"],
      ["Metro uplift",jobs!==null&&drive!==null?fmt(Math.max(0,jobs-drive)):"Not available","Additional modelled opportunity mass"],
      ["Nearest operating metro",safe(v(D.t_station))!==null&&v(D.t_station)<900?Math.round(v(D.t_station))+" min":"No station","Door-to-door access time"],
      ["Stations within 15 min",fmt(safe(v(D.stn15))),"Operating stations only"],
      ["Population density",d&&safe(d.pop_km2?.[i])!==null?fmt(d.pop_km2[i])+" people/km²":"Not available","Modelled / harmonised estimate"],
      ["Average building height",d&&safe(d.height_m?.[i])!==null?d.height_m[i].toFixed(1)+" m":"Not available","Built-form proxy"],
      ["Residential space per person",d&&safe(d.space_pp?.[i])!==null?d.space_pp[i].toFixed(1)+" m²/person":"Not available","Where source coverage exists"]
    ];
  }
  function options(selected){
    const all=areas(),top=all.slice(0,100);
    if(!top.some(x=>x.i===selected)){const found=all.find(x=>x.i===selected);if(found)top.push(found);}
    return top.map(x=>'<option value="'+x.i+'" '+(x.i===selected?'selected':'')+'>'+esc(x.name)+' · '+Math.round(x.score*100)+'/100</option>').join("");
  }
  function readSaved(){try{return JSON.parse(localStorage.getItem(KEY)||"[]");}catch(e){return [];}}
  function render(){
    const host=$("insightCompare");if(!host)return;
    const all=areas();
    if(!all.length){host.innerHTML='<p class="ins-empty">This city has no proximity scores available for comparison.</p>';return;}
    const q=new URLSearchParams(location.search),pair=(q.get("cmp")||"").split(",").map(Number);
    const valid=i=>all.some(x=>x.i===i),a=valid(pair[0])?pair[0]:all[0].i,b=valid(pair[1])?pair[1]:(all.find(x=>x.i!==a)?.i??a);
    const A=all.find(x=>x.i===a),B=all.find(x=>x.i===b),ra=rows(a),rb=rows(b),saved=readSaved();
    host.innerHTML='<div class="ins-toolbar"><div><span class="ins-eyebrow">NEIGHBOURHOOD INTELLIGENCE</span><h2>Compare places</h2><p>Compare accessibility, metro advantage and built form using the same city model.</p></div><button type="button" class="ins-close" id="insClose" aria-label="Close">×</button></div>'+
      '<div class="ins-selects"><label>Place A<select id="insA">'+options(a)+'</select></label><label>Place B<select id="insB">'+options(b)+'</select></label></div>'+
      '<div class="ins-scoregrid"><article><span>'+esc(A.name)+'</span><strong>'+Math.round(A.score*100)+'</strong><small>Overall score / 100</small><div class="ins-track"><i style="width:'+A.score*100+'%"></i></div></article><article><span>'+esc(B.name)+'</span><strong>'+Math.round(B.score*100)+'</strong><small>Overall score / 100</small><div class="ins-track"><i style="width:'+B.score*100+'%"></i></div></article></div>'+
      '<div class="ins-meta"><span>'+esc(P.data.years[year()]?.label||"Selected year")+'</span><span>1 km² analysis cells</span><span>Modelled indicators, not property valuations</span></div>'+
      '<div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>Indicator</th><th>'+esc(A.name)+'</th><th>'+esc(B.name)+'</th></tr></thead><tbody>'+
      ra.map((r,i)=>'<tr><th><span>'+esc(r[0])+'</span><small>'+esc(r[2])+'</small></th><td>'+esc(r[1])+'</td><td>'+esc(rb[i][1])+'</td></tr>').join("")+
      '</tbody></table></div><div class="ins-actions"><button id="insSave">＋ Save shortlist</button><button id="insExport">↓ Export CSV</button><button id="insShare">↗ Copy comparison link</button></div>'+
      '<details class="ins-shortlist"><summary>Saved comparisons ('+saved.length+')</summary><div id="insSaved">'+saved.map((x,j)=>'<div class="ins-saved"><span>'+esc(x.city)+' · '+esc(x.nameA)+' / '+esc(x.nameB)+'</span><button data-open="'+j+'">Open</button><button data-remove="'+j+'">×</button></div>').join("")+'</div></details>'+
      '<p class="ins-foot">Jobs reachable is a modelled opportunity-mass measure, not a verified employment count. Missing source coverage is shown as unavailable. Metro uplift is the difference between multimodal and road-only model outputs.</p>';
    $("insClose").onclick=close;
    $("insA").onchange=()=>setPair(+$("insA").value,+$("insB").value);
    $("insB").onchange=()=>setPair(+$("insA").value,+$("insB").value);
    $("insSave").onclick=()=>{const arr=readSaved(),item={city:S.city||$("city")?.value||"",a:A.i,b:B.i,nameA:A.name,nameB:B.name};if(!arr.some(x=>x.city===item.city&&x.a===item.a&&x.b===item.b))arr.unshift(item);localStorage.setItem(KEY,JSON.stringify(arr.slice(0,30)));notify("Comparison saved to this browser");render();};
    $("insExport").onclick=()=>{const data=[["Indicator",A.name,B.name],...ra.map((r,i)=>[r[0],r[1],rb[i][1]])];const csv=data.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="citylens-"+(S.city||"city")+"-comparison.csv";link.click();URL.revokeObjectURL(url);};
    $("insShare").onclick=async()=>{const u=new URL(location.href);u.searchParams.set("cmp",a+","+b);try{await navigator.clipboard.writeText(u.href);notify("Comparison link copied");}catch(e){notify("Copy the address bar to share this comparison");}};
    host.querySelectorAll("[data-open]").forEach(btn=>btn.onclick=()=>setPair(saved[+btn.dataset.open].a,saved[+btn.dataset.open].b));
    host.querySelectorAll("[data-remove]").forEach(btn=>btn.onclick=()=>{const arr=readSaved();arr.splice(+btn.dataset.remove,1);localStorage.setItem(KEY,JSON.stringify(arr));render();});
  }
  function setPair(a,b){const u=new URL(location.href);u.searchParams.set("cmp",a+","+b);history.replaceState(null,"",u);render();}
  function open(){const m=$("insightModal");if(!m)return;m.hidden=false;render();}
  function close(){const m=$("insightModal");if(m)m.hidden=true;}
  function notify(msg){const t=$("toast");if(t){t.textContent=msg;t.hidden=false;}}
  function install(){
    if(!$("insightsBtn"))return;
    $("insightsBtn").onclick=open;
    $("insightModal").addEventListener("click",e=>{if(e.target===$("insightModal"))close();});
    document.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
    if(new URLSearchParams(location.search).has("cmp"))open();
  }
  if(typeof uiSync==="function"){const originalUiSync=uiSync;uiSync=function(){originalUiSync();render();};}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install);else install();
  window.CityLensInsights={open,close,refresh:render};
})();