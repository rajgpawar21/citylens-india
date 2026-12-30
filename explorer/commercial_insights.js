"use strict";
/* Explore > Insights: a few ratios across the price datasets that no single Prices view shows. No score of its own. Follows the point of view.
 * Residential POV:  Home yield (annual rent / purchase price, from the Buy data)  ·  Home price (per sq ft)
 * Commercial POV:   Commercial yield (rent x 12 / sale price)  ·  Commercial vs homes (sale price per sq ft / home price per sq ft)  ·  Shop vs office rent
 * Commercial figures use office and shop together ("Both" = average of the two where both exist) or either alone. Warehouse is not shown (owner decision 2026-12-29).
 * Asking prices only (docs/COMMERCIAL.md). The map colours the 1 km cells by the nearest area's value; areas with fewer than 10 listings are flagged and ranked last. */
const INS = { exp: null, tab: false, metric: null, type: "both", sel: null, q: "", flip: false };
COPY.insights = ["Insights", "A few ratios that compare prices across homes, offices and shops. Asking prices, not deals."];
const INS_M = {
  res: [["hyield", "Home yield", "Annual rent as a share of the purchase price of homes (Buy data). Higher pays back faster."], ["hprice", "Home price", "Purchase price of homes per sq ft (Buy data), latest year."]],
  com: [["cyield", "Commercial yield", "Annual rent as a share of the sale price for the same kind of space, in the same area. Higher pays back faster."], ["cprem", "Commercial vs homes", "Commercial sale price per sq ft divided by the home price per sq ft nearby. Above 1 means commercial space costs more than homes."], ["shopoff", "Shop vs office rent", "Shop rent divided by office rent. Above 1 leans retail, below 1 leans office."], ["gap", "Rent vs fundamentals", "Asking rent divided by the rent a model expects from the area's fundamentals (jobs, metro, amenities, buildings, lights and more; each area predicted by a model that never saw it). Above 1 = pricier than its fundamentals imply, below 1 = cheaper."]],
};
const insTab = () => INS.tab;
const insPov = () => (typeof POV !== "undefined" && POV.mode === "com" ? "com" : "res");
const insMs = () => INS_M[insPov()];
const insMeta = () => insMs().find((m) => m[0] === INS.metric) || insMs()[0];
const insEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function insHome(a, ba, yr) { let hb = null, hy = null, hn = 0, bd = 1.5; for (const b of ba) { const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < bd) { const e = b.p[yr], v = byPriceAll(b, yr); if (v) { bd = d; hb = v; hy = e.yl != null ? e.yl : null; hn = e.n || 0; } } } return { hb, hy, hn }; }
function insRows() {
  if (!insMs().some((m) => m[0] === INS.metric)) INS.metric = insMs()[0][0];
  const by = typeof BY !== "undefined" ? BY.data : null, yr = by && typeof byYear === "function" ? byYear() : null, ba = by ? by.areas.filter((a) => yr && a.p[yr]) : [], out = [], M = INS.metric;
  if (insPov() === "res") {
    for (const b of ba) { const e = b.p[yr], v = byPriceAll(b, yr), hy = e.yl != null ? e.yl : null, val = M === "hyield" ? hy : v; if (val != null && isFinite(val)) out.push({ a: b, val, thin: (e.n || 0) < 5, parts: { hb: v, hy, n: e.n || 0 } }); }
    return out;
  }
  if (!CM.data || !CM.data.areas) return [];
  const types = INS.type === "both" ? ["office", "shop"] : [INS.type];
  for (const a of CM.data.areas) {
    const g = (k) => { const e = a.s && a.s[k]; return e && e.now && e.now.n >= 3 ? e.now : null; }, h = insHome(a, ba, yr), per = {};
    for (const t of ["office", "shop"]) { const rent = g(t + ":rent"), sale = g(t + ":sale"); per[t] = { rent, sale, cy: rent && sale ? (rent.med * 12 / sale.med) * 100 : null, pr: sale && h.hb ? sale.med / h.hb : null, thin: (rent && rent.n < 10) || (sale && sale.n < 10) }; }
    let val = null, thin = false;
    if (M === "gap") { const e = INS.exp && INS.exp.areas[a.name]; const f = e ? types.map((t) => e[t]).filter(Boolean) : []; if (f.length) { val = f.reduce((q, x) => q + x.ratio, 0) / f.length; thin = f.some((x) => x.n < 10); per.gapParts = f; } }
    else if (M === "shopoff") { if (per.shop.rent && per.office.rent) { val = per.shop.rent.med / per.office.rent.med; thin = per.shop.rent.n < 10 || per.office.rent.n < 10; } }
    else { const f = types.map((t) => (M === "cyield" ? per[t].cy : per[t].pr)).filter((v) => v != null); if (f.length) { val = f.reduce((s, v) => s + v, 0) / f.length; thin = types.some((t) => per[t].thin) || (M === "cprem" && h.hn < 5); } }
    if (val != null && isFinite(val)) out.push({ a, val, thin, parts: { per, h } });
  }
  return out;
}
const insFmt = (v) => { const m = INS.metric; return v == null ? "–" : m === "hprice" ? "₹" + Math.round(v).toLocaleString("en-IN") : m === "cprem" || m === "shopoff" || m === "gap" ? v.toFixed(2) + "×" : v.toFixed(1) + "%"; };
function insRange(rows) { const v = rows.map((r) => r.val).sort((a, b) => a - b); return v.length ? [v[Math.floor(v.length * 0.05)], v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]] : [0, 1]; }
function insDraw() {   // colour the 1 km cells by the nearest area's value; no dots (hit areas stay for hover and click)
  const rows = insRows(); if (!rows.length) return; const rg = insRange(rows), areas = rows.map((r) => r.a);
  cpPaint(areas, (k) => Math.max(0, Math.min(1, (rows[k].val - rg[0]) / ((rg[1] - rg[0]) || 1))), (v) => rtRamp(v), 0.78);
  const zoom = Math.min(1.7, Math.max(0.75, S.view.k / 40)), sel = rows.find((r) => r.a.name === INS.sel);
  for (const r of rows) { warp(r.a.x, r.a.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -40 || sx > S.W + 40 || sy < -40 || sy > S.H + 40) continue; DP.hits.push([sx, sy, 14, "ins", 0, r.a.name, "Insight", r]); }
  if (sel) { warp(sel.a.x, sel.a.y); const sx = toSX(WX), sy = toSY(WY); ctx.font = `600 ${Math.round(12 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3.5; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text; const lab = sel.a.name.split(" (")[0] + "  " + insFmt(sel.val); ctx.strokeText(lab, sx, sy); ctx.fillText(lab, sx, sy); }
}
const insOrigLabels = drawLabels; drawLabels = function () { insOrigLabels(); if (insTab()) insDraw(); };
const insOrigCells = drawCells; drawCells = function () { insOrigCells(); if (insTab()) { ctx.save(); ctx.globalAlpha = 0.86; ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, S.W, S.H); ctx.restore(); } };
const insOrigDescribe = dpDescribe;
dpDescribe = function (h) { if (h[3] !== "ins") return insOrigDescribe(h); const r = h[7]; return `<b>${insEsc(r.a.name)}</b><br><small>${insMeta()[1]}: <b>${insFmt(r.val)}</b>${r.thin ? "<br>thin data: indicative only" : ""}<br>Click for details</small>`; };
cv.addEventListener("click", (e) => { if (!insTab()) return; const q = cv.getBoundingClientRect(), h = DP.hitAt && DP.hitAt(e.clientX - q.left, e.clientY - q.top); if (h && h[3] === "ins") { INS.sel = h[5]; insRender(); requestDraw(); } });
const insMoney = (v, rent) => (v == null ? "–" : "₹" + (v >= 1000 ? Math.round(v).toLocaleString("en-IN") : v.toFixed(1)) + (rent ? "/mo" : ""));
function insDetail(r) {
  const p = r.parts; if (insPov() === "res") return `<div class="rt-sum"><b>${insEsc(r.a.name)}</b><br>Home price ${insMoney(p.hb)} /sq ft${p.hy != null ? " · yield " + p.hy.toFixed(1) + "%" : ""} · ${p.n} reports${r.thin ? "<br><i>Few reports: indicative only.</i>" : ""}</div>`;
  if (INS.metric === "gap" && p.per.gapParts) return `<div class="rt-sum"><b>${insEsc(r.a.name)}</b> · Rent vs fundamentals <b>${insFmt(r.val)}</b><br>${p.per.gapParts.map((x) => `Asking ${insMoney(x.act, 1)} vs expected ${insMoney(x.exp, 1)} per sq ft (${x.n} listings)`).join("<br>")}${r.thin ? "<br><i>Thin data: indicative only.</i>" : ""}</div>`;
  const line = (t) => { const x = p.per[t]; return `${t[0].toUpperCase() + t.slice(1)}: rent ${x.rent ? insMoney(x.rent.med, 1) + " (" + x.rent.n + ")" : "–"} · sale ${x.sale ? insMoney(x.sale.med) + " (" + x.sale.n + ")" : "–"}${x.cy != null ? " · yield " + x.cy.toFixed(1) + "%" : ""}`; };
  return `<div class="rt-sum"><b>${insEsc(r.a.name)}</b> · ${insMeta()[1]} <b>${insFmt(r.val)}</b><br>${line("office")}<br>${line("shop")}<br>Homes: ${p.h.hb ? insMoney(p.h.hb) + " /sq ft" : "–"}${p.h.hy != null ? " · yield " + p.h.hy.toFixed(1) + "%" : ""}${r.thin ? "<br><i>Thin data in at least one input: indicative only.</i>" : ""}</div>`;
}
function insRender() {
  const sec = $("insSec"); if (!sec || !insTab()) return; const rows = insRows(), m = insMeta(), rg = insRange(rows), q = INS.q.toLowerCase(), com = insPov() === "com";
  const list = rows.filter((r) => !q || r.a.name.toLowerCase().includes(q)).sort((a, b) => ((a.thin) - (b.thin)) || (INS.flip ? a.val - b.val : b.val - a.val)), lim = q ? 9999 : lmLimit("insList", 12), mx = list.length ? Math.max(...list.map((r) => Math.abs(r.val))) || 1 : 1, sel = rows.find((r) => r.a.name === INS.sel);
  const needT = com && INS.metric !== "shopoff";
  sec.innerHTML = `<h3>Measure</h3><div id="insM" class="chips-row">${insMs().map((x) => `<button data-m="${x[0]}" class="${INS.metric === x[0] ? "on" : ""}">${x[1]}</button>`).join("")}</div>
    ${needT ? `<h3>Space</h3><div id="insT" class="seg3" style="grid-template-columns:repeat(3,1fr)">${[["both", "Office + shop"], ["office", "Office"], ["shop", "Shop"]].map(([t, l]) => `<button data-t="${t}" class="${INS.type === t ? "on" : ""}" title="${t === "both" ? "Average of office and shop where both have data" : ""}">${l}</button>`).join("")}</div>` : ""}
    <p class="note">${m[2]} Asking prices, not deals; ${rows.length} areas have the inputs.</p>
    <div class="rtbar" style="background:linear-gradient(90deg,#fee391,#fe9929,#cc4c02,#7f0000);height:8px;border-radius:4px;margin:6px 0 2px"></div><div class="rt-sum"><small>${insFmt(rg[0])} to ${insFmt(rg[1])}</small></div>
    ${sel ? insDetail(sel) : ""}<div class="lab"><h3>${INS.flip ? "Lowest" : "Highest"}</h3><button id="insFlip" class="ghost" title="Reverse the ranking">↕</button></div>
    <input id="insFind" type="search" class="rt-find" placeholder="Find an area" value="${insEsc(INS.q)}"><ol id="insList">${list.slice(0, lim).map((r, i) => `<li data-n="${insEsc(r.a.name)}" class="${INS.sel === r.a.name ? "sel" : ""}"><b><em>${i + 1}</em> ${insEsc(r.a.name)}</b><span>${insFmt(r.val)}</span><small>${r.thin ? "thin data" : "&nbsp;"}</small><i style="width:${Math.round((Math.abs(r.val) / mx) * 100)}%"></i></li>`).join("")}</ol>
    <details class="rt-about"><summary>About these measures</summary><div><p>Commercial figures are asking prices from NoBroker and MagicBricks listings (docs/COMMERCIAL.md); home prices come from the Buy data and are matched to the nearest area within 1.5 km. Yields from asking prices run higher than realised yields. "Rent vs fundamentals" uses a model chosen on the same data it is scored on, so its fit is a little flattering; it is a place to look, not a verdict.</p></div></details>`;
  sec.querySelectorAll("#insM button").forEach((b) => b.onclick = () => { INS.metric = b.dataset.m; INS.sel = null; insRender(); insNote(); requestDraw(); });
  sec.querySelectorAll("#insT button").forEach((b) => b.onclick = () => { INS.type = b.dataset.t; insRender(); requestDraw(); });
  $("insFlip").onclick = () => { INS.flip = !INS.flip; insRender(); };
  const f = $("insFind"); f.oninput = () => { INS.q = f.value.trim(); const pos = f.selectionStart; insRender(); const g = $("insFind"); g.focus(); try { g.setSelectionRange(pos, pos); } catch (e) { /* optional */ } };
  sec.querySelectorAll("#insList li").forEach((li) => li.onclick = () => { const r = rows.find((x) => x.a.name === li.dataset.n); INS.sel = INS.sel === li.dataset.n ? null : li.dataset.n; if (INS.sel && r) flyTo(r.a.x, r.a.y, Math.max(S.view.k, 70)); insRender(); requestDraw(); });
  lmBar("insList", q ? 0 : list.length, 12, insRender, "areas");
}
const insNote = () => { if (typeof cpNote === "function" && insTab()) cpNote(insMeta()[1] + ": " + insMeta()[2].split(". ")[0] + "."); };
function insSync() {
  const hasBuy = !!(typeof BY !== "undefined" && BY.data), ok = hasBuy || !!CM.data, btn = $("tabs") && $("tabs").querySelector('.tab.inner[data-k="insights"]');
  if (btn) { btn.disabled = !ok; btn.title = ok ? "" : "Needs purchase or commercial prices for this city"; }
  const sb = document.querySelector('#subtabs button[data-k="insights"]'); if (sb) { sb.disabled = !ok; sb.title = ok ? "" : "Needs purchase or commercial prices for this city"; }
  let sec = $("insSec"); if (!sec) { const a = $("rentSec"); if (!a) return; sec = document.createElement("section"); sec.id = "insSec"; sec.hidden = true; a.parentNode.insertBefore(sec, a); }
  sec.hidden = !(insTab() && ok);
  if (insTab() && ok) { for (const id of ["viewSec", "pListSec", "scaleSec", "chgSec", "rentSec", "buySec", "cmSec", "corrSec", "mtSec", "comBox"]) if ($(id)) $(id).hidden = true; if ($("pLegend")) $("pLegend").hidden = true; if ($("timeDock")) $("timeDock").hidden = true; insRender(); insNote(); }
}
const insOrigSync = uiSync; uiSync = function () { insOrigSync.apply(this, arguments); insSync(); };
const insOrigLoad = loadCity; loadCity = async function (key) { INS.exp = null; try { INS.exp = await getJSON("data/" + key + "/commercial_expected.json"); } catch (e) { INS.exp = null; } INS.tab = false; INS.sel = null; INS.metric = null; await insOrigLoad(key); if (typeof uiSync === "function") uiSync(); };
