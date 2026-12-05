/* Additive CityLens neighbourhood comparison workspace. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt = v => Number.isFinite(v) ? Math.round(v).toLocaleString("en-IN") : "Not available";
  const pct = v => Number.isFinite(v) ? Math.round(v*100)+" / 100" : "Not available";
  const KEY = "citylens-urban-intelligence-shortlist-v1";
  let activeView = "compare";
  let equityMetric = "overall";\n  let returnFocus = null;
  function year(){return Math.max(0,Math.min((P.data?.years?.length||1)-1,Math.round(P.yf||0)));}
  function areas(){
    if(!P.data||!S.cells||!P.comp)return [];
    const y=year(),n=S.cells.x.length;
    return Array.from({length:n},(_,i)=>({i,score:P.comp[y]?.[i],name:nearName(S.cells.x[i],S.cells.y[i])}))
      .filter(x=>Number.isFinite(x.score)&&x.score>=0&&(!S.cells.valid||S.cells.valid[x.i])).sort((a,b)=>b.score-a.score);
  }
  function ordinal(n){const v=n%100;return n+(v>=11&&v<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th'));}
  function cityPercentile(i){const y=year(),score=P.comp?.[y]?.[i];if(!Number.isFinite(score))return 'Not available';let n=0,le=0;for(let j=0;j<S.cells.x.length;j++){if(S.cells.valid&&!S.cells.valid[j])continue;const v=P.comp[y]?.[j];if(Number.isFinite(v)){n++;if(v<=score)le++;}}return n?ordinal(Math.max(1,Math.floor(100*le/n)))+' percentile in city':'Not available';}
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
    return all.map(x=>'<option value="'+x.i+'" '+(x.i===selected?'selected':'')+'>'+esc(x.name)+' · Cell #'+x.i+' · '+Math.round(x.score*100)+'/100</option>').join("");
  }
  function readSaved(){try{return JSON.parse(localStorage.getItem(KEY)||"[]");}catch(e){return [];}}
  function comparisonChart(ra,rb){
    const items=ra.slice(0,4).map((r,i)=>({label:r[0].replace(" access score",""),a:parseFloat(String(r[1]).split(" ")[0]),b:parseFloat(String(rb[i][1]).split(" ")[0])}));
    return '<section class="ins-viz" role="img" aria-label="Horizontal bar comparison of overall, jobs, daily-life and metro scores for Place A and Place B"><div class="ins-viz-head"><div><span class="ins-kicker">AT A GLANCE</span><h3>Access profile</h3></div><span class="ins-viz-unit">Score / 100</span></div>'+
      items.map(x=>'<div class="ins-bar-row"><span>'+esc(x.label)+'</span><div class="ins-bars">'+
        '<div class="ins-bar-track"><i class="ins-bar-a" style="width:'+ (Number.isFinite(x.a)?Math.max(0,Math.min(100,x.a)):0)+'%"></i></div>'+
        '<div class="ins-bar-track"><i class="ins-bar-b" style="width:'+(Number.isFinite(x.b)?Math.max(0,Math.min(100,x.b)):0)+'%"></i></div></div>'+
        '<b>'+(Number.isFinite(x.a)?Math.round(x.a):'—')+' / '+(Number.isFinite(x.b)?Math.round(x.b):'—')+'</b></div>').join('')+
      '<div class="ins-chart-key"><span><i class="key-a"></i>Place A</span><span><i class="key-b"></i>Place B</span></div></section>';
  }
  function deltaDistribution(scored){
    if(!scored.length)return '';
    const vals=scored.map(x=>x.delta*100),min=Math.min(...vals),max=Math.max(...vals),bins=9,span=max-min||1,counts=Array(bins).fill(0);
    vals.forEach(v=>counts[Math.min(bins-1,Math.floor((v-min)/span*bins))]++);
    const peak=Math.max(1,...counts);
    return '<section class="ins-viz ins-distribution" role="img" aria-label="Histogram showing the distribution of accessibility score changes across evaluated cells"><div class="ins-viz-head"><div><span class="ins-kicker">DISTRIBUTION</span><h3>How widespread is the change?</h3></div><span class="ins-viz-unit">'+scored.length.toLocaleString('en-IN')+' cells</span></div>'+
      '<div class="ins-hist">'+counts.map((n,i)=>'<div class="ins-hist-col"><i style="height:'+Math.max(3,n/peak*100)+'%"></i><small>'+(min+(i+.5)*span/bins).toFixed(0)+'</small></div>').join('')+'</div>'+
      '<div class="ins-axis"><span>'+min.toFixed(1)+' pts</span><span>Score change</span><span>'+(max>=0?'+':'')+max.toFixed(1)+' pts</span></div></section>';
  }
  function render(){ if(activeView==="scenario") return renderScenario(); if(activeView==="equity") return renderEquity(); return renderCompare(); }
  function renderCompare(){
    const host=$("insightCompare");if(!host)return;
    const all=areas();
    if(!all.length){host.innerHTML='<p class="ins-empty">This city has no proximity scores available for comparison.</p>';return;}
    const q=new URLSearchParams(location.search),rawPair=q.get("cmp"),pair=rawPair?rawPair.split(",").map(v=>v.trim()===""?NaN:Number(v)):[];
    const valid=i=>all.some(x=>x.i===i),a=valid(pair[0])?pair[0]:all[0].i,b=valid(pair[1])?pair[1]:(all.find(x=>x.i!==a)?.i??a);
    const A=all.find(x=>x.i===a),B=all.find(x=>x.i===b),ra=rows(a),rb=rows(b),cityKey=S.city||$("city")?.value||"",saved=readSaved().filter(x=>x.city===cityKey);
    host.innerHTML='<div class="ins-toolbar"><div><span class="ins-eyebrow">NEIGHBOURHOOD INTELLIGENCE</span><h2>Compare places</h2><p>Compare accessibility, metro advantage and built form using the same city model.</p></div><button type="button" class="ins-close" id="insClose" aria-label="Close">×</button></div>'+
      '<div class="ins-nav"><button id="insCompareTab" class="on">Compare places</button><button id="insScenarioTab">Time scenarios</button><button id="insEquityTab">Equity gaps</button></div><div class="ins-selects"><label>Place A<select id="insA">'+options(a)+'</select></label><label>Place B<select id="insB">'+options(b)+'</select></label></div>'+
      '<div class="ins-scoregrid"><article><span>'+esc(A.name)+' · Cell #'+a+'</span><strong>'+Math.round(A.score*100)+'</strong><small>Overall score / 100 · '+cityPercentile(a)+'</small><div class="ins-track"><i style="width:'+A.score*100+'%"></i></div></article><article><span>'+esc(B.name)+' · Cell #'+b+'</span><strong>'+Math.round(B.score*100)+'</strong><small>Overall score / 100 · '+cityPercentile(b)+'</small><div class="ins-track"><i style="width:'+B.score*100+'%"></i></div></article></div>'+comparisonChart(ra,rb)+
      '<div class="ins-meta"><span>'+esc(P.data.years[year()]?.label||"Selected year")+'</span><span>1 km² analysis cells</span><span>Modelled indicators, not property valuations</span></div>'+
      '<details class="ins-coverage"><summary>City data coverage</summary><p>Share of valid grid cells with numeric source values for the selected snapshot. Coverage varies by city and indicator.</p><ul>'+coverage("Jobs access",P.data.work?.[year()])+coverage("Metro access",P.data.metro?.[year()])+coverage("Nearest station time",P.data.t_station?.[year()])+coverage("Population density",P.dens?.pop_km2)+coverage("Building height",P.dens?.height_m)+coverage("Residential space per person",P.dens?.space_pp)+'</ul></details>'+
      '<div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>Indicator</th><th>'+esc(A.name)+' · Cell #'+a+'</th><th>'+esc(B.name)+' · Cell #'+b+'</th></tr></thead><tbody>'+
      ra.map((r,i)=>'<tr><th><span>'+esc(r[0])+'</span><small>'+esc(r[2])+'</small></th><td>'+esc(r[1])+'</td><td>'+esc(rb[i][1])+'</td></tr>').join("")+
      '</tbody></table></div><div class="ins-actions"><button id="insSave">＋ Save shortlist</button><button id="insExport">↓ Export CSV</button><button id="insShare">↗ Copy comparison link</button></div>'+
      '<details class="ins-shortlist"><summary>Saved comparisons ('+saved.length+')</summary><div id="insSaved">'+saved.map((x,j)=>'<div class="ins-saved"><span>'+esc(x.city)+' · '+esc(x.nameA)+' (#'+x.a+') / '+esc(x.nameB)+' (#'+x.b+')</span><button data-open="'+j+'">Open</button><button data-remove="'+j+'">×</button></div>').join("")+'</div></details>'+
      '<p class="ins-foot">Jobs reachable is a modelled opportunity-mass measure, not a verified employment count. Missing source coverage is shown as unavailable. Metro uplift is the difference between multimodal and road-only model outputs.</p>';
    $("insClose").onclick=close;
    $("insCompareTab").onclick=()=>{activeView="compare";render();};
    $("insScenarioTab").onclick=()=>{activeView="scenario";render();};
    $("insEquityTab").onclick=()=>{activeView="equity";render();};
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
      '<div class="ins-nav"><button id="insCompareTab">Compare places</button><button id="insScenarioTab" class="on">Time scenarios</button><button id="insEquityTab">Equity gaps</button></div>'+
      '<div class="ins-selects"><label>Baseline snapshot'+select("insFrom",base)+'</label><label>Comparison snapshot'+select("insTo",future)+'</label></div>'+
      '<div class="ins-scoregrid"><article><span>Average score movement</span><strong class="'+(average>=0?'ins-positive':'ins-negative')+'">'+(average>=0?'+':'')+(average*100).toFixed(1)+'</strong><small>Points per cell · current persona and weights</small></article><article><span>Cells evaluated</span><strong>'+scored.length.toLocaleString("en-IN")+'</strong><small>Cells with scores in both snapshots</small></article></div>'+
      '<div class="ins-meta"><span>Scenario flag: '+(years[future]?.scenario?'planned / scenario snapshot':'published model snapshot')+'</span><span>Ranking uses current CityLens persona and pillar weights</span></div>'+deltaDistribution(scored)+
      '<h3 class="ins-subhead">Largest accessibility gains</h3><div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>#</th><th>Neighbourhood cell</th><th>Baseline</th><th>Comparison</th><th>Score Δ</th><th>Jobs Δ*</th></tr></thead><tbody>'+rowsHtml(winners)+'</tbody></table></div>'+
      '<h3 class="ins-subhead">Largest accessibility declines</h3><div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>#</th><th>Neighbourhood cell</th><th>Baseline</th><th>Comparison</th><th>Score Δ</th><th>Jobs Δ*</th></tr></thead><tbody>'+rowsHtml(losers)+'</tbody></table></div>'+
      '<div class="ins-actions"><button id="insScenarioExport">↓ Export all cells to CSV</button><button id="insScenarioShare">↗ Copy scenario link</button></div>'+
      '<p class="ins-foot">* Jobs Δ is the change in the existing modelled road-plus-metro opportunity mass within 30 minutes, not a count of new jobs. Score differences compare CityLens outputs under the same currently selected persona and weights; they are not causal estimates. Planned snapshots are model scenarios, not guaranteed delivery outcomes.</p>';
    $("insClose").onclick=close;
    $("insCompareTab").onclick=()=>{activeView="compare";render();};
    $("insScenarioTab").onclick=()=>{activeView="scenario";render();};
    $("insEquityTab").onclick=()=>{activeView="equity";render();};
    $("insFrom").onchange=()=>setScenario(+$("insFrom").value,+$("insTo").value);
    $("insTo").onchange=()=>setScenario(+$("insFrom").value,+$("insTo").value);
    $("insScenarioExport").onclick=()=>{
      const data=[["cell_index","neighbourhood","baseline","comparison","score_delta","jobs30_delta"],...scored.map(x=>[x.i,x.name,x.from,x.to,x.delta,x.jobsDelta??""])];
      const csv=data.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="citylens-"+(S.city||"city")+"-scenario-analysis.csv";a.click();URL.revokeObjectURL(url);
    };
    $("insScenarioShare").onclick=async()=>{const u=new URL(location.href);u.searchParams.set("from",base);u.searchParams.set("to",future);u.searchParams.delete("cmp");try{await navigator.clipboard.writeText(u.href);notify("Scenario link copied");}catch(e){notify("Copy the address bar to share this scenario");}};
  }
  function renderEquity(){
    const host=$("insightCompare");if(!host)return;
    const y=year(),dens=P.dens?.pop_km2,observed=[];
    const metricLabel=equityMetric==="overall"?"Overall accessibility":equityMetric.charAt(0).toUpperCase()+equityMetric.slice(1);
    const metricSeries=equityMetric==="overall"?P.comp?.[y]:P.data.life?.[equityMetric]?.[y];
    const clearOverlay=()=>{const hadOverlay=Array.isArray(window.CITYLENS_EQUITY_CELLS)&&window.CITYLENS_EQUITY_CELLS.length>0;window.CITYLENS_EQUITY_CELLS=[];if(hadOverlay&&typeof requestDraw==="function")requestDraw();};
    if(!dens||!S.cells||!metricSeries){clearOverlay();host.innerHTML='<p class="ins-empty">Population exposure data or the selected access indicator is not available for this city. Equity-gap analysis is not shown rather than substituting another measure.</p>';return;}
    for(let i=0;i<S.cells.x.length;i++){
      const score=metricSeries?.[i],pop=dens[i];
      if((S.cells.valid&&!S.cells.valid[i])||!Number.isFinite(score)||!Number.isFinite(pop)||pop<=0)continue;
      const label=nearName(S.cells.x[i],S.cells.y[i]);
      observed.push({i,name:!label||/^(?:unnamed area|unknown area)$/i.test(String(label).trim())?"No nearby named place":label,score,pop});
    }
    if(observed.length<8){clearOverlay();host.innerHTML='<p class="ins-empty">Too few cells have both a valid access score and positive population-density observations for a meaningful equity-gap screen.</p>';return;}
    const quantile=(a,p)=>{const x=[...a].sort((u,v)=>u-v);return x[Math.max(0,Math.min(x.length-1,Math.ceil(p*x.length)-1))];};
    const pop75=quantile(observed.map(x=>x.pop),.75),access25=quantile(observed.map(x=>x.score),.25);
    const ranked=[...observed].sort((a,b)=>b.pop-a.pop);
    ranked.forEach((x,k)=>{x.popRank=(ranked.length-k)/ranked.length;x.priority=x.popRank*(1-x.score);x.highPop=x.pop>=pop75;x.lowAccess=x.score<=access25;});
    const candidates=ranked.filter(x=>x.highPop&&x.lowAccess).sort((a,b)=>b.priority-a.priority);
    const top=candidates.slice(0,15);
    const [lon0,lat0]=S.meta.lonlat0;
    const cellCoord=x=>({lat:lat0+S.cells.y[x.i]/110.574,lon:lon0+S.cells.x[x.i]/(111.320*Math.cos(lat0*Math.PI/180))});
    const coordText=x=>{const c=cellCoord(x);return c.lat.toFixed(3)+", "+c.lon.toFixed(3);};
    const overlayActive=Array.isArray(window.CITYLENS_EQUITY_CELLS)&&window.CITYLENS_EQUITY_CELLS.length>0;
    const metricOptions=['overall',...(P.data.categories||[])].map(k=>'<option value="'+esc(k)+'" '+(k===equityMetric?'selected':'')+'>'+(k==='overall'?'Overall accessibility':esc(k.charAt(0).toUpperCase()+k.slice(1)))+'</option>').join('');
    const rowsHtml=top.length?top.map((x,k)=>{const c=cellCoord(x),coords=c.lat.toFixed(3)+", "+c.lon.toFixed(3);return '<tr><td>'+(k+1)+'</td><th>'+esc(x.name)+' <small>Cell #'+x.i+' · '+coordText(x)+' <button type="button" class="ins-copy-coords" data-copy-coords="'+c.lat.toFixed(6)+', '+c.lon.toFixed(6)+'" aria-label="Copy coordinates for cell '+x.i+'">Copy</button></small></th><td>'+fmt(x.pop)+'</td><td>'+Math.round(x.score*100)+'</td><td>'+Math.round(x.priority*100)+'/100</td><td><button type="button" class="ins-locate" data-equity-locate="'+x.i+'" aria-label="Locate cell '+x.i+' on map">Locate</button></td></tr>';}).join(""):'<tr><td colspan="6">No cells meet both thresholds for this snapshot.</td></tr>';
    host.innerHTML='<div class="ins-toolbar"><div><span class="ins-eyebrow">NEIGHBOURHOOD INTELLIGENCE</span><h2>Urban equity & access gaps</h2><p>Screen for populated cells with relatively weak '+(equityMetric==="overall"?"overall access to jobs, daily-life destinations and metro":"access to "+metricLabel.toLowerCase())+'.</p></div><button type="button" class="ins-close" id="insClose" aria-label="Close">×</button></div>'+
      '<div class="ins-nav"><button id="insCompareTab">Compare places</button><button id="insScenarioTab">Time scenarios</button><button id="insEquityTab" class="on">Equity gaps</button></div>'+
      '<div class="ins-selects"><label>Access indicator<select id="insEquityMetric">'+metricOptions+'</select></label></div>'+
      '<div class="ins-scoregrid"><article><span>High-exposure / low-access cells</span><strong>'+candidates.length.toLocaleString("en-IN")+'</strong><small>Top population-density quartile and bottom access-score quartile</small></article><article><span>Cells evaluated</span><strong>'+observed.length.toLocaleString("en-IN")+'</strong><small>Positive population-density values with valid access scores</small></article></div>'+
      '<div class="ins-meta"><span>Access snapshot: '+esc(P.data.years[y]?.label||"Selected year")+'</span><span>Population input: static density raster</span><span>Population threshold: '+fmt(pop75)+' people/km²</span><span>Access threshold: '+Math.round(access25*100)+'/100</span></div>'+
      '<section class="ins-viz ins-equity-viz"><div class="ins-viz-head"><div><span class="ins-kicker">SCREENING THRESHOLDS</span><h3>Where candidates sit in the city distribution</h3></div><span class="ins-viz-unit">Quartile method</span></div><div class="ins-thresholds"><div><span>Population density</span><strong>Top 25%</strong><i><b style="width:75%"></b></i><small>At or above '+fmt(pop75)+' people/km²</small></div><div><span>Access score</span><strong>Bottom 25%</strong><i><b style="width:25%"></b></i><small>At or below '+Math.round(access25*100)+'/100</small></div></div></section>'+
      '<h3 class="ins-subhead">Priority screening candidates · '+esc(metricLabel)+'</h3><div class="ins-tablewrap"><table class="ins-table"><thead><tr><th>#</th><th>Neighbourhood cell (approx. lat, lon)</th><th>Population / km²</th><th>Access score</th><th>Screening index</th><th>Map</th></tr></thead><tbody>'+rowsHtml+'</tbody></table></div>'+
      '<div class="ins-actions"><button id="insEquityMapToggle">'+(overlayActive?'Hide map markers':'Show top 15 on map')+'</button><button id="insEquityExport">↓ Export evaluated cells to CSV</button></div>'+
      '<p class="ins-foot">This is a relative screening tool, not a measure of poverty, deprivation, service quality or individual vulnerability. It uses the static population-density raster and the selected CityLens access indicator; population density is not re-estimated for each year. The screening index is population-density rank × (1 − normalised access score); it is not a forecast of beneficiaries. Zero or missing population-density cells are excluded, so source coverage may omit sparsely mapped places.</p>';
    $("insClose").onclick=close;
    $("insCompareTab").onclick=()=>{activeView="compare";render();};
    $("insScenarioTab").onclick=()=>{activeView="scenario";render();};
    $("insEquityTab").onclick=()=>{activeView="equity";render();};
    $("insEquityMetric").onchange=e=>{equityMetric=e.target.value;window.CITYLENS_EQUITY_CELLS=[];if(typeof requestDraw==="function")requestDraw();renderEquity();};
    $("insEquityMapToggle").onclick=()=>{
      const active=Array.isArray(window.CITYLENS_EQUITY_CELLS)&&window.CITYLENS_EQUITY_CELLS.length>0;
      window.CITYLENS_EQUITY_CELLS=active?[]:top.map(x=>x.i);
      $("insEquityMapToggle").textContent=window.CITYLENS_EQUITY_CELLS.length?"Hide map markers":"Show top 15 on map";
      if(typeof requestDraw==="function")requestDraw();
    };
    $("insEquityExport").onclick=()=>{
      const data=[["cell_index","neighbourhood","cell_centre_latitude","cell_centre_longitude","population_density_per_km2",metricLabel+"_access_score","population_density_rank","screening_index","high_population_quartile","low_access_quartile"],...ranked.map(x=>{const c=cellCoord(x);return [x.i,x.name,c.lat,c.lon,x.pop,x.score,x.popRank,x.priority,x.highPop,x.lowAccess];})];
      const csv=data.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="citylens-"+(S.city||"city")+"-equity-screen.csv";a.click();URL.revokeObjectURL(url);
    };
    host.querySelectorAll("[data-copy-coords]").forEach(btn=>btn.onclick=async()=>{const value=btn.dataset.copyCoords;try{await navigator.clipboard.writeText(value);notify("Approximate cell-centre coordinates copied");}catch(e){notify("Clipboard unavailable; coordinates: "+value);}});
    host.querySelectorAll("[data-equity-locate]").forEach(btn=>btn.onclick=()=>{
      const i=Number(btn.dataset.equityLocate);
      if(!Number.isInteger(i)||!S.cells||i<0||i>=S.cells.x.length)return;
      window.CITYLENS_EQUITY_CELLS=top.map(x=>x.i);
      const k=S.view.k=Math.max(S.view.k,55),phone=S.W<720,padL=phone?0:368,topPad=phone?104:64,bottom=phone?0:84;
      const collapsed=$("panel").classList.contains("collapsed");
      const availH=phone?(collapsed?S.H-topPad-150:S.H*.5-topPad):S.H-topPad-bottom;
      S.view.cx=S.cells.x[i]-padL/2/k;
      S.view.cy=S.cells.y[i]+(topPad+availH/2-S.H/2)/k;
      close();
      if(typeof requestDraw==="function")requestDraw();
    });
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
    document.addEventListener("keydown",e=>{
      const modal=$("insightModal");if(!modal||modal.hidden)return;
      if(e.key==="Escape"){close();return;}
      if(e.key==="Tab"){
        const focusable=[...modal.querySelectorAll('button:not([disabled]),select:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);
        if(!focusable.length)return;
        const first=focusable[0],last=focusable[focusable.length-1];
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    });
    const params=new URLSearchParams(location.search);if(params.has("from")||params.has("to"))activeView="scenario";if(["cmp","from","to"].some(k=>params.has(k)))open();
  }
  if(typeof uiSync==="function"){const originalUiSync=uiSync;uiSync=function(){originalUiSync();render();};}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install);else install();
  window.CityLensInsights={open,close,refresh:render};
})();