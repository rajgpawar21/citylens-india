/* News and catalysts: current developments per city (SEZ / IT hubs / metro / roads / airport first), placed on map areas.
   Data: data/news.json written daily by scripts/build_news.py. Headlines and links only; the catalyst index (0-100) is a
   transparent attention/pipeline signal and is NOT part of any score. */
const NW = { view: "latest", arch: {}, q: "", data: null, on: false, topic: "all", gaps: {}, loaded: false };
const NW_COL = { sez: "#ff9f43", it_hub: "#5fa0ff", metro: "#b06cff", road: "#e0a030", airport: "#3fc1c9", planning: "#8892a6", housing: "#7bc67b", risk: "#e5484d" };
const nwEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
async function nwLoad() { if (NW.loaded) return; NW.loaded = true; try { NW.data = await getJSON("data/news.json"); } catch (e) { NW.data = null; } }
const nwCity = () => (NW.data && S.meta && NW.data.cities[S.meta.key]) || { items: [], catalyst: [] };
async function nwGaps() {   // rent gap vs model per area (latest year with a model value), to pair catalysts with value
  const k = S.meta.key; if (NW.gaps[k]) return NW.gaps[k]; const g = {};
  try { const r = await getJSON("data/" + k + "/rent.full.json"); for (const a of r.areas || []) { const ys = Object.keys(a.s || {}).sort(); for (let i = ys.length - 1; i >= 0; i--) { const v = a.s[ys[i]]; if (v && (v.r2 || v.d2) && v.ex) { g[a.name] = { gap: (v.r2 || v.d2) / v.ex - 1, rent: v.r2 || v.d2, year: ys[i], est: !v.r2 }; break; } } } } catch (e) { /* no rent data for this city */ }
  return (NW.gaps[k] = g);
}
function nwAge(d) { const n = Math.round((Date.now() - new Date(d + "T00:00:00Z")) / 864e5); return n <= 0 ? "today" : n < 31 ? n + " d ago" : n < 365 ? Math.round(n / 30) + " mo ago" : "1 y+ ago"; }
async function nwArchive() {   // every headline ever collected for this city (append-only, scripts/build_news.py), not only the latest 120
  const k = S.meta.key; if (NW.arch[k] === undefined) { try { NW.arch[k] = await getJSON("data/news_archive/" + k + ".json"); } catch (e) { NW.arch[k] = null; } } return NW.arch[k];
}
async function nwRender() {
  const p = $("newsPanel"); if (!p || p.hidden) return; const c = nwCity(), gaps = await nwGaps(), T = (NW.data && NW.data.topics) || null;
  const topics = ["all", ...Array.from(new Set(c.items.map((i) => i.topic)))], lab = { all: "All", sez: "SEZ", it_hub: "IT hubs", metro: "Metro", road: "Roads", airport: "Airport", planning: "Planning", housing: "Housing", risk: "Risks" };
  const A = NW.view === "archive" ? await nwArchive() : null, q = NW.q.trim().toLowerCase();
  const pool = A ? A.items.map((i) => ({ ...i, places: (i.places || []).map((n) => ({ name: n })) })).filter((i) => !q || (i.title + " " + i.source).toLowerCase().includes(q)) : c.items;
  const items = pool.filter((i) => NW.topic === "all" || i.topic === NW.topic).slice(0, A ? NW.more || 60 : 40), nTopic = pool.filter((i) => NW.topic === "all" || i.topic === NW.topic).length;
  const cat = c.catalyst.filter((a) => a.kind === "area").slice(0, 8);
  const watch = c.catalyst.filter((a) => a.index > 15 && gaps[a.name] && gaps[a.name].gap < 0).sort((a, b) => b.index - a.index).slice(0, 5);
  const upd = NW.data ? `Updated ${nwEsc(NW.data.updated)}` : "";
  p.innerHTML = `<div class="askh"><b>News and catalysts · ${nwEsc($("city").selectedOptions[0] ? $("city").selectedOptions[0].text : S.meta.name)}</b><button id="newsX" class="tbtn round" aria-label="Close">×</button></div>
    <p class="asknote">${upd}. Headlines from public news feeds, sorted by recency; SEZ, IT-hub and transit items count most. The catalyst index shows where recent projects are being reported. It is a signal to investigate, not a price forecast, and it is not included in any score.</p>
    ${!c.items.length ? `<p class="asknote warn">No items yet for this city. The daily update fills this in (it needs the first scheduled run after deploy).</p>` : `
    <div class="askrow"><button class="askchip ${NW.view === "latest" ? "on" : ""}" data-v="latest">Latest</button><button class="askchip ${NW.view === "archive" ? "on" : ""}" data-v="archive">Archive${A ? " (" + A.n + ")" : ""}</button></div>
    ${NW.view === "archive" ? (A ? `<input id="nwQ" class="rt-find" type="search" placeholder="Search the archive" value="${nwEsc(NW.q)}"><p class="asknote">Every headline collected since the archive began (${nwEsc((A.items[A.items.length - 1] || {}).date || "")} to ${nwEsc(A.updated)}). It only grows; the daily job adds new items and never removes old ones.</p>` : `<p class="asknote warn">No archive for this city yet.</p>`) : ""}
    <div class="askrow">${topics.map((t) => `<button class="askchip ${NW.topic === t ? "on" : ""}" data-t="${t}">${lab[t] || t}</button>`).join("")}</div>
    <label class="asksmart"><input type="checkbox" id="nwHalo" ${NW.on ? "checked" : ""}> Show catalyst rings on the map</label>
    ${cat.length ? `<div class="asklab">Most active areas</div><ul class="nwcat">${cat.map((a) => `<li data-fly="${nwEsc(a.name)}"><b>${nwEsc(a.name)}</b><span class="nwbar"><i style="width:${Math.min(100, Math.abs(a.index))}%;background:${a.index < 0 ? "#e5484d" : "#ff9f43"}"></i></span><em>${a.index}</em></li>`).join("")}</ul>` : ""}
    ${watch.length ? `<div class="asklab">Watchlist: catalyst activity and rent below the model's expectation</div><ul class="nwcat">${watch.map((a) => `<li data-fly="${nwEsc(a.name)}"><b>${nwEsc(a.name)}</b><span>${nwEsc(Math.round(gaps[a.name].gap * 100))}% vs model, ${nwEsc(gaps[a.name].year)}</span><em>${a.index}</em></li>`).join("")}</ul>` : ""}
    <div class="asklab">${NW.view === "archive" ? `Archive, newest first (${items.length} of ${nTopic})` : "Latest"}</div><ul class="nwlist">${items.map((i) => `<li><span class="nwdot" style="background:${NW_COL[i.topic] || "#888"}"></span><a href="${nwEsc(i.url)}" target="_blank" rel="noopener noreferrer">${nwEsc(i.title)}</a><small>${nwEsc(i.source)} · ${nwAge(i.date)} · ${nwEsc(lab[i.topic] || i.topic)}${i.places.length ? " · " + i.places.map((x) => `<a href="#" data-fly="${nwEsc(x.name)}">${nwEsc(x.name)}</a>`).join(", ") : ""}</small></li>`).join("")}</ul>`}`;
  p.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { NW.view = b.dataset.v; NW.more = 0; nwRender(); });
  if ($("nwQ")) { $("nwQ").oninput = (e) => { NW.q = e.target.value; NW.more = 0; nwRender().then(() => { const q = $("nwQ"); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }); }; }
  $("newsX").onclick = () => { p.hidden = true; $("newsBtn").classList.remove("on"); };
  p.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => { NW.topic = b.dataset.t; nwRender(); });
  if ($("nwHalo")) $("nwHalo").onchange = (e) => { NW.on = e.target.checked; requestDraw(); };
  p.querySelectorAll("[data-fly]").forEach((el) => el.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const a = c.catalyst.find((z) => z.name === el.dataset.fly); if (a && a.x != null) { NW.sel = a.name; NW.on = true; flyTo(a.x, a.y, 70); requestDraw(); } });
}
function nwDraw() {
  if (!NW.on || !NW.data) return; const c = nwCity();
  for (const a of c.catalyst) {
    if (a.x == null) continue; warp(a.x, a.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -30 || sx > S.W + 30 || sy < -30 || sy > S.H + 30) continue;
    const m = Math.min(100, Math.abs(a.index)), r = 9 + m * 0.16, col = a.index < 0 ? "#e5484d" : "#ff9f43";
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = NW.sel === a.name ? 3.2 : 2; ctx.globalAlpha = 0.9; ctx.setLineDash(a.index < 0 ? [4, 3] : []); ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.stroke(); ctx.restore();
    if (NW.sel === a.name || S.view.k > 60) { ctx.font = "600 11px system-ui,sans-serif"; ctx.textBaseline = "middle"; ctx.lineWidth = 3; ctx.strokeStyle = COL.halo || COL.bg; ctx.strokeText(a.name + " " + a.index, sx + r + 4, sy); ctx.fillStyle = COL.text; ctx.fillText(a.name + " " + a.index, sx + r + 4, sy); }
    DP.hits.push([sx, sy, Math.max(r, 8), "news", 0, a.name, "Catalyst index " + a.index, a]);
  }
}
const nwOrigLabels = drawLabels; drawLabels = function () { nwOrigLabels(); nwDraw(); };
const nwOrigDescribe = typeof dpDescribe === "function" ? dpDescribe : null;
if (nwOrigDescribe) dpDescribe = function (h) {
  if (h && h[3] === "news") { const a = h[7], its = nwCity().items.filter((i) => i.places.some((p) => p.name === a.name)).slice(0, 3); return `<b>${nwEsc(a.name)}</b><br>Catalyst index ${a.index} (${a.n} item${a.n > 1 ? "s" : ""})` + its.map((i) => `<br>• ${nwEsc(i.title)} <small>(${nwEsc(i.source)}, ${nwAge(i.date)})</small>`).join(""); }
  return nwOrigDescribe(h);
};
const nwOrigLoad = loadCity; loadCity = async function (k) { const r = await nwOrigLoad.apply(this, arguments); NW.sel = null; await nwLoad(); nwRender(); return r; };
(function init() {
  const b = document.createElement("button"); b.id = "newsBtn"; b.className = "tbtn"; b.textContent = "News"; b.title = "Current developments (SEZ, IT hubs, metro, roads) and where they are happening"; $("askBtn").before(b);
  const p = document.createElement("div"); p.id = "newsPanel"; p.className = "askp newsp"; p.hidden = true; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "News and catalysts"); document.body.appendChild(p);
  b.onclick = async () => { p.hidden = !p.hidden; b.classList.toggle("on", !p.hidden); if (!p.hidden) { await nwLoad(); nwRender(); } };
})();
