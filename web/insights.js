/* Additive CityLens neighbourhood comparison workspace. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt = v => Number.isFinite(v) ? Math.round(v).toLocaleString("en-IN") : "Not available";
  const pct = v => Number.isFinite(v) ? Math.round(v*100)+" / 100" : "Not available";
  const KEY = "citylens-urban-intelligence-shortlist-v1";
  let activeView = "compare";
  function year(){return Math.max(0,Math.min((P.data?.years?.length||1)-1,Math.round(P.yf||0)));}
  function areas(){
    if(!P.data||!S.cells||!P.comp)return [];
    const y=year(),n=S.cells.x.length;
    return Array.from({length:n},(_,i)=>({i,score:P.comp[y]?.[i],name:nearName(S.cells.x[i],S.cells.y[i])}))
      .filter(x=>Number.isFinite(x.score)&&x.score>=0&&(!S.cells.valid||S.cells.valid[x.i])).sort((a,b)=>b.score-a.score);
  }
  function cityPercentile(i){const y=year(),score=P.comp?.[y]?.[i];if(!Number.isFinite(score))return 'Not available';let n=0,le=0;for(let j=0;j<S.cells.x.length;j++){if(S.cells.valid&&!S.cells.valid[j])continue;const v=P.comp[y]?.[j];if(Number.isFinite(v)){n++;if(v<=score)le++;}}return n?Math.max(1,Math.round(100*le/n))+'th percentile in city':'Not available';}
  function coverage(label,values){if(!values||typeof values.length!=="number")return "<li>"+esc(label)+": unavailable</li>";let total=0,found=0;for(let i=0;i<S.cells.x.length;i++){if(S.cells.valid&&!S.cells.valid[i])continue;total++;if(Number.isFinite(values[i]))found++;}return "<li>"+esc(label)+": "+(total?Math.round(found/total*100):0)+"% ("+found.toLocaleString("en-IN")+"/"+total.toLocaleString("en-IN")+" cells)</li>";}
  function rows(i){
    const D=P.data,y=year(),d=P.dens,v=a=>Array.isArray(a?.[y])?a[y][i]:null;
    const safe=x=>Number.isFinite(x)?x:null, jobs=safe(v(D.jobs30)),drive=safe(v(D.jobs30_drive)),station=safe(v(D.t_station));
    return [
      ["Overall access score",pct(safe(P.comp[y]?.[i])),"Weighted jobs, lifestyle and metro access"],
      ["Jobs access",pct(safe(v(D.work))),"Gravity-weighted access"],
      ["Daily-life access",pct(safe(lifestyleAt(y,i))),"Weighted access to selected lifestyle categories"],
      ["Metro access",pct(safe(v(D.metro))),"Operating metro network in selected year"],
      ["Jobs reachable · road",fmt(drive),"Modelled opportunity mass within 30 min"],
      ["Jobs reachable · road + metro",fmt(jobs),"Modelled opportunity mass within 30 min"],
      ["Metro uplift",jobs!==null&&drive!==null?(jobs-drive>=0?"+":"")+fmt(jobs-drive):"Not available","Difference between multimodal and road-only model outputs"],
      ["Nearest operating metro",station===null?"Not available":station<900?Math.round(station)+" min":"No station","Door-to-door access time"],
      ["Stations within 15 min",fmt(safe(v(D.stn15))),"Operating stations only"],
      ["Population density",d&&safe(d.pop_km2?.[i])!==null?fmt(d.pop_km2[i])+" people/km²":"Not available","Modelled / harmonised estimate"],
      ["Average building height",d&&safe(d.height_m?.[i])!==null?d.height_m[i].toFixed(1)+" m":"Not available","Built-form proxy"],
      ["Residential space per person",d&&safe(d.space_pp?.[i])!==null?d.space_pp[i].toFixed(1)+" m²/person":"Not available","Where source coverage exists"]
    ];
  }
  function options(selected){
    // Keep every valid scored cell selectable; do not silently restrict comparison
    // to the top 100 neighbourhoods.
    const all=areas();
    return all.map(x=>'<option value="'+x.i+'" '+(x.i===selected?'selected':'')+'>''+esc(x.name)+' · Cell #'+x.i+' · '+Math.round(x.score*100)+'/100</option>').join("");
  }
  function readSaved(){try{return JSON.parse(localStorage.getItem(KEY)||"[]");}catch(e){return [];}}
  function render(){ if(activeView==="scenario") return renderScenario(); return renderCompare(); }
  function renderCompare(){
    const host=$("insightCompare");if(!host)return;
    const all=areas();
    if(!all.length){host.innerHTML='<p class="ins-empty">This city has no proximity scores available for comparison.</p>';return;}
    const q=new URLSearchParams(location.search),rawPair=q.get("cmp"),pair=rawPair?rawPair.split(",").map(v=>v.trim()===""?NaN:Number(v)):[];
    const valid=i=>all.some(x=>x.i===i),a=valid(pair[0])?pair[0]:all[0].i,b=valid(pair[1])?pair[1]:(all.find(x=>x.i!==a)?.i??a);
    const A=all.find(x=>x.i===a),B=all.find(x=>x.i===b),ra=rows(a),rb=rows(b),cityKey=S.city||$("city")?.value||"",saved=readSaved().filter(x=>x.city===cityKey);
    host.innerHTML='<div class="ins-toolbar"><div><span class="ins-eyebrow">NEIGHBOURHOOD INTELLIGENCE</span><h2>Compare places</h2><p>Compare accessibility, metro advantage and built form using the same city model.</p></div><button type="button" class="ins-close" id="insClose" aria-label="Close">×</button></div>'+
      '<div class="ins-nav"><button id="insCompareTab" class="on">Compare places</button><button id="insScenarioTab">Time scenarios</button></div><div class="ins-selects"><label>Place A<select id="insA">'+options(a)+'</select></label><label>Place B<select id="insB">'+options(b)+'</select></label></div>'+
      '<div class="ins-scoregrid"><article><span>'+esc(A.name)+' · Cell #'+a+'</span><strong>'+Math.round(A.score*100)+'</strong><small>Overall score / 100 · '+cityPercentile(a)+'</small><div class="ins-track"><i style="width:'+A.score*100+'%"></i></div></article><article><span>'+esc(B.name)+' · Cell #'+b+'</span><strong>'+Math.round(B.score*100)+'</strong><small>Overall score / 100 · '+cityPercentile(b)+'</small><div class="ins-track"><i style="width:'+B.score*100+'%"></i></div></article></div>'+
      '<div class="ins-meta"><span>'+esc(P.data.years[year()]?.label||"Selected year")+'</span><span>1 km² analysis cells</span><span>Modelled indicators, not property valuations</span></div>'+
      '<details class="ins-coverage"><summary>City data coverage</summary><p>Share of valid grid cells with numeric source values for the selected snapshot. Coverage varies by city and indicator.</p><ul>'+coverage("Jobs access",P.data.work?.[year()])+coverage("Metro access",P.data.metro?.[year()])+coverage("Nearest station time",P.data.t_station?.[year()])+coverage("Population density",P.dens?.pop_km2)+coverage("Building height",P.dens?.height_m)+coverage("Residential space per person",P.dens?.space_pp)+'</ul></details>'+
      '<div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>Indicator</th><th>'+esc(A.name)+' · Cell #'+a+'</th><th>'+esc(B.name)+' · Cell #'+b+'</th></tr></thead><tbody>'+
      ra.map((r,i)=>'<tr><th><span>'+esc(r[0])+'</span><small>'+esc(r[2])+'</small></th><td>'+esc(r[1])+'</td><td>'+esc(rb[i][1])+'</td></tr>').join("")+
      '</tbody></table></div><div class="ins-actions"><button id="insSave">＋ Save shortlist</button><button id="insExport">↓ Export CSV</button><button id="insShare">↗ Copy comparison link</button></div>'+
      '<details class="ins-shortlist"><summary>Saved comparisons ('+saved.length+')</summary><div id="insSaved">'+saved.map((x,j)=>'<div class="ins-saved"><span>'+esc(x.city)+' · '+esc(x.nameA)+' (#'+x.a+') / '+esc(x.nameB)+' (#'+x.b+')+'</span><button data-open="'+j+'">Open</button><button data-remove="'+j+'">×</button></div>').join("")+'</div></details>'+
      '<p class="ins-foot">Jobs reachable is a modelled opportunity-mass measure, not a verified employment count. Missing source coverage is shown as unavailable. Metro uplift is the difference between multimodal and road-only model outputs.</p>';
    $("insClose").onclick=close;
    $("insCompareTab").onclick=()=>{activeView="compare";render();};
    $("insScenarioTab").onclick=()=>{activeView="scenario";render();};
    $("insA").onchange=()=>setPair(+$("insA").value,+$("insB").value);
    $("insB").onchange=()=>setPair(+$("insA").value,+$("insB").value);
    $("insSave").onclick=()=>{const arr=readSaved(),item={city:S.city||$("city")?.value||"",a:A.i,b:B.i,nameA:A.name,nameB:B.name};if(!arr.some(x=>x.city===item.city&&x.a===item.a&&x.b===item.b))arr.unshift(item);localStorage.setItem(KEY,JSON.stringify(arr.slice(0,30)));notify("Comparison saved to this browser");render();};
    $("insExport").onclick=()=>{const data=[["Indicator",A.name+" (cell #"+a+")",B.name+" (cell #"+b+")"],...ra.map((r,i)=>[r[0],r[1],rb[i][1]])];const csv=data.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="citylens-"+(S.city||"city")+"-comparison.csv";link.click();URL.revokeObjectURL(url);};
    $("insShare").onclick=async()=>{const u=new URL(location.href);u.searchParams.set("cmp",a+","+b);try{await navigator.clipboard.writeText(u.href);notify("Comparison link copied");}catch(e){notify("Copy the address bar to share this comparison");}};
    host.querySelectorAll("[data-open]").forEach(btn=>btn.onclick=()=>setPair(saved[+btn.dataset.open].a,saved[+btn.dataset.open].b));
    host.querySelectorAll("[data-remove]").forEach(btn=>btn.onclick=()=>{const arr=readSaved(),idx=arr.findIndex((x,k)=>x.city===cityKey&&saved.indexOf(x)===+btn.dataset.remove);if(idx>=0)arr.splice(idx,1);localStorage.setItem(KEY,JSON.stringify(arr));render();});
  }
  function renderScenario(){
    const host=$("insightCompare");if(!host)return;
    const D=P.data,years=D?.years||[],all=S.cells?Array.from({length:S.cells.x.length},(_,i)=>({i,name:nearName(S.cells.x[i],S.cells.y[i])})).filter(x=>!S.cells.valid||S.cells.valid[x.i]):[];
    if(!all.length||years.length<2){host.innerHTML='<p class="ins-empty">Time-scenario analysis needs at least two proximity snapshots for this city.</p>';return;}
    const q=new URLSearchParams(location.search);
    const baseDefault=Math.max(0,years.findIndex(y=>!y.scenario));
    const futureDefault=Math.max(0,years.length-1);
    const rawBase=Number(q.get("from")??baseDefault),base=Number.isFinite(rawBase)?Math.max(0,Math.min(years.length-1,Math.trunc(rawBase))):baseDefault;
    const rawFuture=Number(q.get("to")??futureDefault),future=Number.isFinite(rawFuture)?Math.max(0,Math.min(years.length-1,Math.trunc(rawFuture))):futureDefault;
    const scored=all.map(x=>({ ...x,from:P.comp[base]?.[x.i],to:P.comp[future]?.[x.i],jobsFrom:D.jobs30?.[base]?.[x.i],jobsTo:D.jobs30?.[future]?.[x.i] }))
      .filter(x=>Number.isFinite(x.from)&&Number.isFinite(x.to)&&x.from>=0&&x.to>=0)
      .map(x=>({...x,delta:x.to-x.from,jobsDelta:Number.isFinite(x.jobsFrom)&&Number.isFinite(x.jobsTo)?x.jobsTo-x.jobsFrom:null}));
    const winners=[...scored].sort((a,b)=>b.delta-a.delta).slice(0,10);
    const losers=[...scored].sort((a,b)=>a.delta-b.delta).slice(0,10);
    const select=(id,idx)=>'<select id="'+id+'">'+years.map((y,i)=>'<option value="'+i+'" '+(i===idx?'selected':'')+'>'+esc(y.label)+'</option>').join("")+'</select>';
    const rowsHtml=arr=>arr.map((x,i)=>'<tr><td>'+(i+1)+'</td><th>'+esc(x.name)+' <small>Cell #'+x.i+'</small></th><td>'+Math.round(x.from*100)+'</td><td>'+Math.round(x.to*100)+'</td><td class="'+(x.delta>=0?'ins-positive':'ins-negative')+'">'+(x.delta>=0?'+':'')+(x.delta*100).toFixed(1)+'</td><td>'+(x.jobsDelta===null?'—':(x.jobsDelta>=0?'+':'')+fmt(x.jobsDelta))+'</td></tr>').join("");
    const average=scored.reduce((n,x)=>n+x.delta,0)/Math.max(1,scored.length);
    host.innerHTML='<div class="ins-toolbar"><div><span class="ins-eyebrow">NEIGHBOURHOOD INTELLIGENCE</span><h2>Time-scenario analysis</h2><p>See which neighbourhood cells gain or lose accessibility between two modelled snapshots.</p></div><button type="button" class="ins-close" id="insClose" aria-label="Close">×</button></div>'+
      '<div class="ins-nav"><button id="insCompareTab">Compare places</button><button id="insScenarioTab" class="on">Time scenarios</button></div>'+
      '<div class="ins-selects"><label>Baseline snapshot'+select("insFrom",base)+'</label><label>Comparison snapshot'+select("insTo",future)+'</label></div>'+
      '<div class="ins-scoregrid"><article><span>Average score movement</span><strong class="'+(average>=0?'ins-positive':'ins-negative')+'">'+(average>=0?'+':'')+(average*100).toFixed(1)+'</strong><small>Points per cell · current persona and weights</small></article><article><span>Cells evaluated</span><strong>'+scored.length.toLocaleString("en-IN")+'</strong><small>Cells with scores in both snapshots</small></article></div>'+
      '<div class="ins-meta"><span>Scenario flag: '+(years[future]?.scenario?'planned / scenario snapshot':'published model snapshot')+'</span><span>Ranking uses current CityLens persona and pillar weights</span></div>'+
      '<h3 class="ins-subhead">Largest accessibility gains</h3><div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>#</th><th>Neighbourhood cell</th><th>Baseline</th><th>Comparison</th><th>Score Δ</th><th>Jobs Δ*</th></tr></thead><tbody>'+rowsHtml(winners)+'</tbody></table></div>'+
      '<h3 class="ins-subhead">Largest accessibility declines</h3><div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>#</th><th>Neighbourhood cell</th><th>Baseline</th><th>Comparison</th><th>Score Δ</th><th>Jobs Δ*</th></tr></thead><tbody>'+rowsHtml(losers)+'</tbody></table></div>'+
      '<div class="ins-actions"><button id="insScenarioExport">↓ Export all cells to CSV</button><button id="insScenarioShare">↗ Copy scenario link</button></div>'+
      '<p class="ins-foot">* Jobs Δ is the change in the existing modelled road-plus-metro opportunity mass within 30 minutes, not a count of new jobs. Score differences compare CityLens outputs under the same currently selected persona and weights; they are not causal estimates. Planned snapshots are model scenarios, not guaranteed delivery outcomes.</p>';
    $("insClose").onclick=close;
    $("insCompareTab").onclick=()=>{activeView="compare";render();};
    $("insScenarioTab").onclick=()=>{activeView="scenario";render();};
    $("insFrom").onchange=()=>setScenario(+$("insFrom").value,+$("insTo").value);
    $("insTo").onchange=()=>setScenario(+$("insFrom").value,+$("insTo").value);
    $("insScenarioExport").onclick=()=>{
      const data=[["cell_index","neighbourhood","baseline","comparison","score_delta","jobs30_delta"],...scored.map(x=>[x.i,x.name,x.from,x.to,x.delta,x.jobsDelta??""])];
      const csv=data.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="citylens-"+(S.city||"city")+"-scenario-analysis.csv";a.click();URL.revokeObjectURL(url);
    };
    $("insScenarioShare").onclick=async()=>{const u=new URL(location.href);u.searchParams.set("from",base);u.searchParams.set("to",future);u.searchParams.delete("cmp");try{await navigator.clipboard.writeText(u.href);notify("Scenario link copied");}catch(e){notify("Copy the address bar to share this scenario");}};
  }
  function setScenario(from,to){const u=new URL(location.href);u.searchParams.set("from",from);u.searchParams.set("to",to);history.replaceState(null,"",u);render();}
  function setPair(a,b){const u=new URL(location.href);u.searchParams.set("cmp",a+","+b);history.replaceState(null,"",u);render();}
  function open(){const m=$("insightModal");if(!m)return;m.hidden=false;render();}
  function close(){const m=$("insightModal");if(m)m.hidden=true;}
  function notify(msg){const t=$("toast");if(t){t.textContent=msg;t.hidden=false;}}
  function install(){
    if(!$("insightsBtn"))return;
    $("insightsBtn").onclick=open;
    $("insightModal").addEventListener("click",e=>{if(e.target===$("insightModal"))close();});
    document.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
    const params=new URLSearchParams(location.search);if(params.has("from")||params.has("to"))activeView="scenario";if(["cmp","from","to"].some(k=>params.has(k)))open();
  }
  if(typeof uiSync==="function"){const originalUiSync=uiSync;uiSync=function(){originalUiSync();render();};}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install);else install();
  window.CityLensInsights={open,close,refresh:render};
})();