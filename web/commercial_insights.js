"use strict";
/* Explore > Insights: ratios across the price datasets that no single Prices view shows. No score of its own.
 *   Commercial yield   = rent x 12 / sale price (same area, same type)            office | shop | warehouse
 *   Commercial vs homes = commercial sale price per sq ft / home purchase price per sq ft
 *   Home yield          = annual rent / purchase price of homes (Buy data)
 *   Yield spread        = commercial yield minus home yield (percentage points)
 *   Shop vs office rent = shop rent / office rent
 * Asking prices only (docs/COMMERCIAL.md). Areas with fewer than 10 listings in any input are flagged "thin" (dashed ring) and ranked last. */
const INS = { tab: false, metric: "cyield", type: "office", sel: null, q: "", flip: false };
COPY.insights = ["Insights", "How prices compare across homes, offices, shops and warehouses: yields, premiums and spreads. Asking prices, not deals."];
const INS_M = [["cyield", "Commercial yield", "% a year", "Annual rent as a share of the sale price, for the same kind of space. Higher pays back faster."], ["cprem", "Commercial vs homes", "× home price", "Sale price per sq ft of the chosen commercial type divided by the home price per sq ft nearby."],
  ["hyield", "Home yield", "% a year", "Annual rent as a share of the purchase price of homes (from the Buy data)."], ["spread", "Yield spread", "pp", "Commercial yield minus home yield: how much more (or less) the commercial space pays than a home."], ["shopoff", "Shop vs office rent", "× office rent", "Shop rent divided by office rent. Above 1 leans retail, below 1 leans office."]];
const insTab = () => INS.tab;
function insRows() {
  if (!CM.data || !CM.data.areas) return []; const by = BY.data, yr = by && typeof byYear === "function" ? byYear() : null, ba = by ? by.areas.filter((a) => yr && a.p[yr]) : [], T = INS.type, out = [];
  for (const a of CM.data.areas) {
    const g = (k) => { const e = a.s && a.s[k]; return e && e.now && e.now.n >= 3 ? e.now : null; }, rent = g(T + ":rent"), sale = g(T + ":sale"), o = g("office:rent"), sh = g("shop:rent");
    let hb = null, hy = null, hn = 0, bd = 1.5; for (const b of ba) { const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < bd) { const e = b.p[yr], v = byPriceAll(b, yr); if (v) { bd = d; hb = v; hy = e.yl != null ? e.yl : null; hn = e.n || 0; } } }
    const cy = rent && sale ? (rent.med * 12 / sale.med) * 100 : null, thin = (rent && rent.n < 10) || (sale && sale.n < 10) || (hb && hn < 5);
    const val = { cyield: cy, cprem: sale && hb ? sale.med / hb : null, hyield: hy, spread: cy != null && hy != null ? cy - hy : null, shopoff: sh && o ? sh.med / o.med : null }[INS.metric];
    if (val != null && isFinite(val)) out.push({ a, val, thin: INS.metric === "shopoff" ? (sh.n < 10 || o.n < 10) : thin, parts: { rent, sale, hb, hy, cy } });
  }
  return out;
}
const insFmt = (v) => { const m = INS_M.find((x) => x[0] === INS.metric); return v == null ? "–" : INS.metric === "cprem" || INS.metric === "shopoff" ? v.toFixed(2) + "×" : INS.metric === "spread" ? (v > 0 ? "+" : "") + v.toFixed(1) + " pp" : v.toFixed(1) + "%"; };
function insRange(rows) { const v = rows.map((r) => r.val).sort((a, b) => a - b); return v.length ? [v[Math.floor(v.length * 0.05)], v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]] : [0, 1]; }
function insDraw() {
  const rows = insRows(); if (!rows.length) return; const rg = insRange(rows), zoom = Math.min(1.7, Math.max(0.75, S.view.k / 40)), top = new Set(rows.slice().sort((a, b) => b.val - a.val).slice(0, 5).map((r) => r.a.name));
  for (const r of rows) {
    warp(r.a.x, r.a.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue;
    const sel = INS.sel === r.a.name, rad = 7.5 * zoom * (sel ? 1.35 : 1);
    ctx.globalAlpha = r.thin ? 0.6 : 0.92; ctx.fillStyle = rtRamp(Math.max(0, Math.min(1, (r.val - rg[0]) / ((rg[1] - rg[0]) || 1)))); ctx.strokeStyle = sel ? COL.text : COL.bg; ctx.lineWidth = sel ? 2.4 : 1.6;
    if (r.thin) { ctx.setLineDash([3, 2]); ctx.strokeStyle = sel ? COL.text : COL.mute || COL.text; ctx.lineWidth = sel ? 2.4 : 1.4; }
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (sel || top.has(r.a.name) || S.view.k > 90) { ctx.font = `600 ${Math.round(11 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text; const lab = r.a.name.split(" (")[0] + "  " + insFmt(r.val); ctx.strokeText(lab, sx, sy - rad - 8 * zoom); ctx.fillText(lab, sx, sy - rad - 8 * zoom); }
    DP.hits.push([sx, sy, Math.max(rad, 7), "ins", 0, r.a.name, "Insight", r]);
  }
}
const insOrigLabels = drawLabels; drawLabels = function () { insOrigLabels(); if (insTab()) insDraw(); };
const insOrigCells = drawCells; drawCells = function () { insOrigCells(); if (insTab()) { ctx.save(); ctx.globalAlpha = 0.62; ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, S.W, S.H); ctx.restore(); } };
const insOrigDescribe = dpDescribe;
dpDescribe = function (h) { if (h[3] !== "ins") return insOrigDescribe(h); const r = h[7], m = INS_M.find((x) => x[0] === INS.metric); return `<b>${insEsc(r.a.name)}</b><br><small>${m[1]}: <b>${insFmt(r.val)}</b>${r.thin ? "<br>thin data: indicative only" : ""}<br>Click for details</small>`; };
cv.addEventListener("click", (e) => { if (!insTab()) return; const q = cv.getBoundingClientRect(), h = DP.hitAt && DP.hitAt(e.clientX - q.left, e.clientY - q.top); if (h && h[3] === "ins") { INS.sel = h[5]; insRender(); requestDraw(); } });
const insEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const insMoney = (v, rent) => (v == null ? "–" : "₹" + (v >= 1000 ? Math.round(v).toLocaleString("en-IN") : v.toFixed(1)) + (rent ? "/mo" : ""));
function insDetail(r) {
  const p = r.parts, T = INS.type; return `<div class="rt-sum"><b>${insEsc(r.a.name)}</b> · ${INS_M.find((x) => x[0] === INS.metric)[1]} <b>${insFmt(r.val)}</b><br>${T} rent ${p.rent ? insMoney(p.rent.med, 1) + " /sq ft (" + p.rent.n + " listings)" : "–"} · ${T} sale ${p.sale ? insMoney(p.sale.med) + " /sq ft (" + p.sale.n + ")" : "–"}<br>Homes: ${p.hb ? insMoney(p.hb) + " /sq ft" : "–"}${p.hy != null ? " · yield " + p.hy.toFixed(1) + "%" : ""}${r.thin ? "<br><i>Thin data in at least one input: indicative only.</i>" : ""}</div>`;
}
function insRender() {
  const sec = $("insSec"); if (!sec || !insTab()) return; const m = INS_M.find((x) => x[0] === INS.metric), rows = insRows(), rg = insRange(rows), q = INS.q.toLowerCase();
  const list = rows.filter((r) => !q || r.a.name.toLowerCase().includes(q)).sort((a, b) => ((a.thin) - (b.thin)) || (INS.flip ? a.val - b.val : b.val - a.val)), lim = q ? 9999 : lmLimit("insList", 12), mx = list.length ? Math.max(...list.map((r) => Math.abs(r.val))) || 1 : 1, sel = rows.find((r) => r.a.name === INS.sel);
  const needT = INS.metric !== "hyield" && INS.metric !== "shopoff";
  sec.innerHTML = `<h3>Measure</h3><div id="insM" class="chips-row">${INS_M.map((x) => `<button data-m="${x[0]}" class="${INS.metric === x[0] ? "on" : ""}">${x[1]}</button>`).join("")}</div>
    ${needT ? `<h3>Space type</h3><div id="insT" class="seg3" style="grid-template-columns:repeat(3,1fr)">${["office", "shop", "warehouse"].map((t) => `<button data-t="${t}" class="${INS.type === t ? "on" : ""}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}</div>` : ""}
    <p class="note">${m[3]} Asking prices, not deals; ${rows.length} areas have all the inputs.</p>
    <div class="rtbar" style="background:linear-gradient(90deg,#fee391,#fe9929,#cc4c02,#7f0000);height:8px;border-radius:4px;margin:6px 0 2px"></div><div class="rt-sum" style="display:flex;justify-content:space-between"><small>${insFmt(rg[0])}</small><small>${insFmt(rg[1])} · dashed ring = thin data</small></div>
    ${sel ? insDetail(sel) : ""}<div class="lab"><h3>${INS.flip ? "Lowest" : "Highest"}</h3><button id="insFlip" class="ghost" title="Reverse the ranking">↕</button></div>
    <input id="insFind" type="search" class="rt-find" placeholder="Find an area" value="${insEsc(INS.q)}"><ol id="insList">${list.slice(0, lim).map((r, i) => `<li data-n="${insEsc(r.a.name)}" class="${INS.sel === r.a.name ? "sel" : ""}"><b><em>${i + 1}</em> ${insEsc(r.a.name)}</b><span>${insFmt(r.val)}</span><small>${r.thin ? "thin data" : "&nbsp;"}</small><i style="width:${Math.round((Math.abs(r.val) / mx) * 100)}%"></i></li>`).join("")}</ol>
    <details class="rt-about"><summary>About these measures</summary><div><p>Commercial figures are asking prices from NoBroker and MagicBricks listings (docs/COMMERCIAL.md); home prices come from the Buy data. Home figures are matched to the nearest area within 1.5 km. Yields from asking prices run higher than realised yields.</p></div></details>`;
  sec.querySelectorAll("#insM button").forEach((b) => b.onclick = () => { INS.metric = b.dataset.m; INS.sel = null; insRender(); requestDraw(); });
  sec.querySelectorAll("#insT button").forEach((b) => b.onclick = () => { INS.type = b.dataset.t; insRender(); requestDraw(); });
  $("insFlip").onclick = () => { INS.flip = !INS.flip; insRender(); };
  const f = $("insFind"); f.oninput = () => { INS.q = f.value.trim(); const pos = f.selectionStart; insRender(); const g = $("insFind"); g.focus(); try { g.setSelectionRange(pos, pos); } catch (e) { /* optional */ } };
  sec.querySelectorAll("#insList li").forEach((li) => li.onclick = () => { const r = rows.find((x) => x.a.name === li.dataset.n); INS.sel = INS.sel === li.dataset.n ? null : li.dataset.n; if (INS.sel && r) flyTo(r.a.x, r.a.y, Math.max(S.view.k, 70)); insRender(); requestDraw(); });
  lmBar("insList", q ? 0 : list.length, 12, insRender, "areas");
}
function insSync() {
  const ok = !!(CM.data && BY.data); const btn = $("tabs") && $("tabs").querySelector('.tab.inner[data-k="insights"]'); if (btn) { btn.disabled = !ok; btn.title = ok ? "" : "Needs commercial and purchase prices for this city"; }
  const sb = document.querySelector('#subtabs button[data-k="insights"]'); if (sb) { sb.disabled = !ok; sb.title = ok ? "" : "Needs commercial and purchase prices for this city"; }
  let sec = $("insSec"); if (!sec) { const a = $("rentSec"); if (!a) return; sec = document.createElement("section"); sec.id = "insSec"; sec.hidden = true; a.parentNode.insertBefore(sec, a); }
  sec.hidden = !(insTab() && ok);
  if (insTab() && ok) { for (const id of ["viewSec", "pListSec", "scaleSec", "chgSec", "rentSec", "buySec", "cmSec", "povRow", "comBox"]) if ($(id)) $(id).hidden = true; if ($("pLegend")) $("pLegend").hidden = true; if ($("timeDock")) $("timeDock").hidden = true; insRender(); }
}
const insOrigSync = uiSync; uiSync = function () { insOrigSync.apply(this, arguments); insSync(); };
const insOrigLoad = loadCity; loadCity = async function (key) { INS.tab = false; INS.sel = null; await insOrigLoad(key); if (typeof uiSync === "function") uiSync(); };
