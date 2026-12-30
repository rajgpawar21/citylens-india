"use strict";
/* Buy tab: flat asking prices per sq ft by locality, buy:rent (gross yield), growth, and four valuation views
 *  - Rent view: is the price low or high for the rent it can earn (yield against the city)?
 *  - Growth view: has the price grown faster than peers, and is it cheap for its location (price against a fit on access scores)?
 *  - Both views averaged, and an indicative allocation that mixes today's value with future prospects (growth, access scores, news catalysts).
 * Data: data/<city>/buy.json from scripts/export_buy.py. Asking prices, not registered sales. Not advice. */
Object.assign(BY, { mode: "both", year: null, bhk: "a", sel: null, wf: 0.5, cache: {} });
const byEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const byOrigLoad = loadCity;
loadCity = async function (key) { BY.data = null; BY.sel = null; BY.cache = {}; try { BY.data = await getJSON("data/" + key + "/buy.json"); BY.year = null; } catch (e) { BY.data = null; } await byOrigLoad(key); if (typeof uiSync === "function") uiSync(); };
const BY_MODES = [["price", "Price", "Asking price per sq ft"], ["yield", "Buy:rent", "Gross rental yield: 12 x rent / price"], ["growth", "Growth", "Price growth per year"],
  ["rentv", "Value: rent", "Under/over-valued from the rent it earns (yield against the city)"], ["growv", "Value: growth", "Under/over-valued from price growth and price against location"], ["both", "Value: both", "Both views averaged"], ["alloc", "Allocation", "Indicative mix of today's value and future prospects"]];
const byYears = () => (BY.data ? BY.data.years : []);
const byN = (y) => (BY.data ? BY.data.areas.filter((a) => a.p[y]).length : 0);
const byYear = () => { if (BY.year && byYears().includes(BY.year)) return BY.year; const ys = byYears(), mx = Math.max(...ys.map(byN)); return [...ys].reverse().find((y) => byN(y) >= 0.4 * mx) || ys[ys.length - 1]; };   // default: the latest year with a reasonably full set of areas
const byPrice = (a, y, bh) => { const e = a.p[y]; if (!e) return null; return bh === "a" ? (e["2"] || e.a || null) : (e[bh] || null); };
const byPriceAll = (a, y) => { const e = a.p[y]; return e ? (e["2"] || e.a || null) : null; };
const byMean = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);
function byZ(vals) { const v = vals.filter((x) => x != null && isFinite(x)), m = byMean(v), sd = v.length > 2 ? Math.sqrt(byMean(v.map((x) => (x - m) ** 2))) : 0; return (x) => (x == null || !sd ? null : Math.max(-2.5, Math.min(2.5, (x - m) / sd))); }
function byAccess() {   // percentile of overall, jobs and metro score at each area, latest observed year; plus nearest news catalyst
  const key = S.meta.key; if (BY.cache.acc && BY.cache.acc.key === key) return BY.cache.acc.v;
  const y = rtYear(), D = P.data, pc = (arr) => { const v = []; for (let k = 0; k < arr.length; k++) if (S.cells.valid[k]) v.push(arr[k]); v.sort((a, b) => a - b); return (i) => { const x = arr[i]; let lo = 0, hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] < x) lo = m + 1; else hi = m; } return Math.round(100 * lo / v.length); }; };
  const fo = pc(P.comp[y]), fj = pc(D.work[y]), fm = D.metro ? pc(D.metro[y]) : null, cat = (typeof nwCity === "function" ? nwCity().catalyst : []).filter((c) => c.kind === "area"), out = {};
  for (const a of BY.data.areas) { const i = rtNearest(a.x, a.y); let ci = 0, bd = 9; for (const c of cat) { const d = Math.hypot(c.x - a.x, c.y - a.y); if (d < 3 && d < bd) { bd = d; ci = c.index; } } out[a.name] = { o: fo(i), j: fj(i), m: fm ? fm(i) : null, c: ci }; }
  BY.cache.acc = { key, v: out }; return out;
}
function byOls(rows) {   // log price ~ 1 + overall + jobs (+ metro): small normal-equation solve
  const k = rows[0].f.length + 1, A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
  for (const r of rows) { const x = [1, ...r.f]; for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; A[i][k] += x[i] * r.y; } }
  for (let i = 0; i < k; i++) A[i][i] += 1e-3 * (i ? 1 : 0) + 1e-9;
  for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i]; if (Math.abs(d) < 1e-12) return null; for (let j = i; j <= k; j++) A[i][j] /= d; for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i]; for (let j = i; j <= k; j++) A[r][j] -= f * A[i][j]; } }
  return A.map((r) => r[k]);
}
function byCompute() {
  const y = byYear(), key = S.meta.key + "|" + y + "|" + BY.bhk + "|" + BY.wf; if (BY.cache.k === key) return BY.cache.v;
  const acc = byAccess(), first = (a) => { const ys = Object.keys(a.p).map(Number).filter((q) => q < y && byPriceAll(a, q)).sort(); return ys.length ? ys[0] : null; };
  const R = BY.data.areas.map((a) => {
    const price = byPrice(a, y, BY.bhk), pa = byPriceAll(a, y), e = a.p[y] || {}, y0 = first(a), p0 = y0 ? byPriceAll(a, y0) : null, ac = acc[a.name];
    const cagr = pa && p0 && y - y0 >= 1 ? Math.pow(pa / p0, 1 / (y - y0)) - 1 : null, yl = e.yl != null ? e.yl : null, e0 = y0 ? a.p[y0] : null;
    const disp = e.lo && e.hi && e.a ? (e.hi - e.lo) / e.a : null;
    return { a, price, pa, cagr, y0, yl, yl0: e0 && e0.yl != null ? e0.yl : null, ac, disp, n: e.n || null, rs: e.rs, r2: e.r2 };
  }).filter((r) => r.price != null || r.pa != null);
  const fit = R.filter((r) => r.pa && r.ac); let beta = null; if (fit.length >= 12) beta = byOls(fit.map((r) => ({ f: [r.ac.o / 100, r.ac.j / 100, ...(r.ac.m != null ? [r.ac.m / 100] : [])], y: Math.log(r.pa) })));
  for (const r of R) r.gap = beta && r.pa && r.ac ? Math.log(r.pa) - (beta[0] + beta.slice(1).reduce((s, b, i) => s + b * [r.ac.o / 100, r.ac.j / 100, r.ac.m != null ? r.ac.m / 100 : 0][i], 0)) : null;
  const zy = byZ(R.map((r) => r.yl)), zc = byZ(R.map((r) => r.cagr)), zg = byZ(R.map((r) => r.gap)), zo = byZ(R.map((r) => r.ac && r.ac.o)), zj = byZ(R.map((r) => r.ac && r.ac.j)), zd = byZ(R.map((r) => r.disp)), zk = byZ(R.map((r) => r.ac && r.ac.c));
  for (const r of R) {
    r.rv = zy(r.yl); const gv = zg(r.gap) == null ? null : -zg(r.gap), cv = zc(r.cagr), pp = [gv, cv].filter((x) => x != null); r.gv = pp.length ? byMean(pp) : null;
    const bp = [r.rv, r.gv].filter((x) => x != null); r.both = bp.length ? byMean(bp) : null;
    const cur = [r.rv == null ? null : 0.6 * r.rv, gv == null ? null : 0.4 * gv].filter((x) => x != null), curW = (r.rv == null ? 0 : 0.6) + (gv == null ? 0 : 0.4);
    const fut = [[cv, 0.4], [zo(r.ac && r.ac.o), 0.25], [zj(r.ac && r.ac.j), 0.2], [zk(r.ac && r.ac.c), 0.15]].filter((q) => q[0] != null), futW = fut.reduce((s, q) => s + q[1], 0);
    r.cur = curW ? cur.reduce((s, x) => s + x, 0) / curW : null; r.fut = futW ? fut.reduce((s, q) => s + q[0] * q[1], 0) / futW : null;
    const parts = [[r.cur, 1 - BY.wf], [r.fut, BY.wf]].filter((q) => q[0] != null), pw = parts.reduce((s, q) => s + q[1], 0);
    r.alloc = pw ? parts.reduce((s, q) => s + q[0] * q[1], 0) / pw - 0.25 * Math.max(0, zd(r.disp) || 0) - (r.n && r.n < 5 ? 0.2 : 0) : null;
  }
  const top = R.filter((r) => r.alloc != null && r.alloc > 0 && r.pa).sort((a, b) => b.alloc - a.alloc).slice(0, 12); let w = top.map((r) => r.alloc), cap = 0.2;
  for (let it = 0; it < 6 && w.length; it++) { const s = w.reduce((a, b) => a + b, 0); w = w.map((x) => x / s); if (Math.max(...w) <= cap + 1e-9 || w.length * cap < 1) break; w = w.map((x) => Math.min(x, cap)); }
  const s = w.reduce((a, b) => a + b, 0); top.forEach((r, i) => { r.w = s ? w[i] / s : 0; });
  BY.cache.k = key; BY.cache.v = { R, beta, y }; return BY.cache.v;
}
const byVal = (r) => ({ price: r.price, yield: r.yl, growth: r.cagr, rentv: r.rv, growv: r.gv, both: r.both, alloc: r.alloc }[BY.mode]);
const BY_NEUT = [200, 205, 216];
const byDiv = (z) => { const t = Math.max(-1, Math.min(1, z / 2)); return t >= 0 ? mix(BY_NEUT, [38, 170, 105], t) : mix(BY_NEUT, [225, 70, 80], -t); };
function byColour(r, rng) {
  const v = byVal(r); if (v == null) return [136, 146, 166];
  if (["rentv", "growv", "both", "alloc"].includes(BY.mode)) return byDiv(BY.mode === "alloc" ? v * 1.6 : v);
  if (BY.mode === "growth") return growRGB(v, 0.12);
  return seqColour((v - rng[0]) / (rng[1] - rng[0] || 1));
}
function byRange() { const { R } = byCompute(), v = R.map(byVal).filter((x) => x != null).sort((a, b) => a - b); return v.length ? [v[Math.floor(v.length * 0.05)], v[Math.floor(v.length * 0.95)]] : [0, 1]; }
const byFmt = (r) => { const v = byVal(r); if (v == null) return "–"; return BY.mode === "price" ? "₹" + Math.round(v).toLocaleString("en-IN") + "/sq ft" : BY.mode === "yield" ? v.toFixed(1) + "%" : BY.mode === "growth" ? (v * 100).toFixed(1) + "% a year" : BY.mode === "alloc" ? (r.w ? Math.round(r.w * 100) + "% of the mix" : "not selected") : (v > 0.5 ? "Undervalued" : v < -0.5 ? "Overvalued" : "Fairly priced"); };
function byTag(v) { return v == null ? "" : v > 0.5 ? "under" : v < -0.5 ? "over" : "fair"; }
function byLegend() {
  const m = BY.mode;
  if (["rentv", "growv", "both", "alloc"].includes(m)) return `<div class="lgbar" style="height:10px;border-radius:5px;background:linear-gradient(90deg,rgb(225,70,80),rgb(200,205,216),rgb(38,170,105));margin:6px 0 2px"></div><div class="lgkey" style="justify-content:space-between"><span>overvalued</span><span>fair</span><span>undervalued</span></div>`;
  if (m === "growth") return `<div class="lgbar" style="height:10px;border-radius:5px;background:${GROW_CSS};margin:6px 0 2px"></div><div class="lgkey" style="justify-content:space-between"><span>−12%/yr or less</span><span>flat</span><span>+12%/yr or more</span></div>`;
  const [a, b] = byRange(), f = (x) => (m === "price" ? "₹" + Math.round(x).toLocaleString("en-IN") : m === "yield" ? x.toFixed(1) + "%" : (x * 100).toFixed(1) + "%");
  return `<div class="lgbar" style="height:10px;border-radius:5px;background:linear-gradient(90deg,rgb(18,24,46),rgb(74,54,124),rgb(200,70,120),rgb(255,209,102));margin:6px 0 2px"></div><div class="lgkey" style="justify-content:space-between"><span>${f(a)}</span><span>${f(b)}</span></div>`;
}
const BY_HELP = { price: "Asking price per sq ft for the chosen size.", yield: "Gross yield = 12 x nearby 2 BHK rent / (price x 1,000 sq ft). Higher means more rent for the money.", growth: "Price growth per year from the area's first priced year to the selected year.",
  rentv: "Green: the yield is high against the city, so the price is low for the rent. Red: low yield, so the price is high for the rent.", growv: "Green: price grew faster than peers and/or is low for the area's access scores. Red: slow growth and/or high for its access.",
  both: "Average of the rent view and the growth view; the dots are green only if the story holds from both sides.", alloc: "Indicative mix of up to 12 areas, capped at 20% each: today's value (yield, price against location) against future prospects (growth, overall and jobs scores, news catalysts). Slide to weigh the future." };
function byRender() {
  const p = $("buySec"); if (!p || p.hidden || !BY.data) return; try { document.querySelector(".tab.on")?.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {} const { R, beta, y } = byCompute(), ys = byYears(), sel = R.find((r) => r.a.name === BY.sel);
  const n2 = R.filter((r) => r.yl != null).length, sizeOk = ["price"].includes(BY.mode);
  const warns = []; if (R.length < 12) warns.push(`Only ${R.length} areas have a price in ${y}; colours compare within this small set.`); if (BY.mode !== "price" && BY.mode !== "yield" && !beta) warns.push("Too few areas to fit price against location, so the growth view uses price growth only.");
  if (BY.mode !== "price" && n2 < 8) warns.push(`Only ${n2} areas have both a price and a nearby rent in ${y}.`); if (ys.length < 2) warns.push("Only one priced year so far: no growth figures yet."); warns.push("Asking prices from listings, not registered sale prices.");
  const rows = R.filter((r) => byVal(r) != null).sort((a, b) => (BY.mode === "alloc" ? (b.w || 0) - (a.w || 0) || b.alloc - a.alloc : byVal(b) - byVal(a))).slice(0, 40);
  p.innerHTML = `<h3>View</h3><div id="byMode" class="seg3" style="grid-template-columns:1fr 1fr">${BY_MODES.map((m) => `<button data-m="${m[0]}" class="${BY.mode === m[0] ? "on" : ""}" title="${byEsc(m[2])}">${m[1]}</button>`).join("")}</div>
    <p class="note">${BY_HELP[BY.mode]}</p>${arToggleHtml()}<div class="lab"><h3>Year</h3><select id="byYear">${ys.map((q) => `<option value="${q}" ${q === y ? "selected" : ""}>${q} · ${BY.data.areas.filter((a) => a.p[q]).length} areas</option>`).join("")}</select></div>
    ${sizeOk ? `<h3>Size</h3><div id="bySize" class="seg3" style="grid-template-columns:repeat(4,1fr)">${[["a", "Typical"], ["1", "1 BHK"], ["2", "2 BHK"], ["3", "3 BHK"]].map((q) => `<button data-b="${q[0]}" class="${BY.bhk === q[0] ? "on" : ""}">${q[1]}</button>`).join("")}</div>` : ""}
    ${BY.mode === "alloc" ? `<div class="lab"><h3>Weight on the future</h3><output id="byWo">${Math.round(BY.wf * 100)}%</output></div><input id="byW" type="range" min="0" max="100" value="${Math.round(BY.wf * 100)}"><div class="lgkey" style="justify-content:space-between"><span>today's value</span><span>future prospects</span></div>` : ""}
    ${byLegend()}${warns.length ? `<div class="rt-warn">${warns.map((w) => `<div>${byEsc(w)}</div>`).join("")}</div>` : ""}
    ${sel ? byDetail(sel) : ""}
    <div class="lab"><h3>${BY.mode === "alloc" ? "Indicative mix" : "Areas"}</h3></div><ol id="byList" class="byl">${rows.map((r, i) => `<li data-n="${byEsc(r.a.name)}" class="${BY.sel === r.a.name ? "sel" : ""}"><b><em>${i + 1}</em> ${byEsc(r.a.name)}</b><span>${byEsc(byFmt(r))}</span><small>${r.pa ? "₹" + r.pa.toLocaleString("en-IN") + "/sq ft" : ""}${r.yl != null ? " · " + r.yl.toFixed(1) + "% yield" : ""}${r.cagr != null ? " · " + Math.round(r.cagr * 100) + "%/yr" : ""}</small></li>`).join("")}</ol>
    <details class="rt-about"><summary>About this data</summary><div><p>${byEsc(BY.data.notes)}</p><p>Sources: ${BY.data.sources.join(", ")}. Valuation views are statistical comparisons inside this city, not a prediction or advice. Allocation weights are illustrative.</p></div></details>`;
  arToggleBind(p);
  p.querySelectorAll("#byMode button").forEach((b) => b.onclick = () => { BY.mode = b.dataset.m; byRender(); requestDraw(); });
  p.querySelectorAll("#bySize button").forEach((b) => b.onclick = () => { BY.bhk = b.dataset.b; byRender(); requestDraw(); });
  if ($("byYear")) $("byYear").onchange = (e) => { BY.year = +e.target.value; byRender(); requestDraw(); };
  if ($("byW")) $("byW").oninput = (e) => { BY.wf = e.target.value / 100; $("byWo").textContent = e.target.value + "%"; BY.cache.k = null; requestDraw(); clearTimeout(BY.t); BY.t = setTimeout(byRender, 250); };
  p.querySelectorAll("#byList li").forEach((li) => li.onclick = () => { BY.sel = li.dataset.n; const r = R.find((q) => q.a.name === BY.sel); if (r && typeof flyTo === "function") flyTo(r.a.x, r.a.y, Math.max(S.view.k, 60)); byRender(); requestDraw(); });
}
function byDetail(r) {
  const a = r.a, ys = Object.keys(a.p).sort(), sp = (f) => { const v = ys.map((q) => f(a.p[q])).filter((x) => x != null); return v.length < 2 ? "" : v.map((x) => x.toLocaleString("en-IN")).join(" → "); };
  const t = (z, l) => (z == null ? "" : `<span class="bytag ${byTag(z)}">${l}: ${z > 0.5 ? "under" : z < -0.5 ? "over" : "fair"}</span>`);
  return `<div class="rt-sum"><b>${byEsc(a.name)}</b> ${r.pa ? "₹" + r.pa.toLocaleString("en-IN") + "/sq ft" : ""}${r.yl != null ? `<br>Yield ${r.yl.toFixed(1)}% (2 BHK rent ₹${(r.r2 || 0).toLocaleString("en-IN")}, ${r.rs === "model" ? "from the rent model" : "from nearby listings"})` : ""}${r.cagr != null ? `<br>Price ${(r.cagr * 100).toFixed(1)}% a year since ${r.y0}` : ""}
    ${r.yl != null && r.yl0 != null ? `<br>Yield change since ${r.y0}: ${(r.yl - r.yl0 > 0 ? "+" : "") + (r.yl - r.yl0).toFixed(1)} pts` : ""}<br>${t(r.rv, "rent")} ${t(r.gv, "growth")} ${t(r.both, "both")}
    ${r.ac ? `<br><small>Scores (percentile): overall ${r.ac.o}, jobs ${r.ac.j}${r.ac.m != null ? ", metro " + r.ac.m : ""}${r.ac.c ? ", news catalyst " + Math.round(r.ac.c) : ""}</small>` : ""}
    ${sp((e) => e.a || e["2"]) ? `<br><small>Price by year: ${sp((e) => e["2"] || e.a)}</small>` : ""}${r.n ? `<br><small>${r.n} listings behind the price${r.n < 5 ? " (thin)" : ""}</small>` : ""}</div>`;
}
const byOrigLabels = drawLabels;
drawLabels = function () { byOrigLabels(); if (BY.on && BY.data) byDraw(); };
function byPaint() {   // coloured ground, one colour per locality (areas.js); no bubbles
  if (!BY.on || !BY.data || !S.cells) return; const { R } = byCompute(), rng = byRange(), pts = R.map((r) => ({ x: r.a.x, y: r.a.y, name: r.a.name }));
  arPaint(pts, (j) => { const r = R[j]; if (byVal(r) == null) return null; const c = byColour(r, rng); return [c[0], c[1], c[2], BY.mode === "alloc" ? (r.w ? 0.88 : 0.22) : (r.n && r.n < 5 ? 0.55 : 0.82)]; }, "buy|" + [BY.mode, BY.year, BY.bhk, BY.wf, R.length].join("|"), BY.sel);
}
AR.painters.push(byPaint);
function byDraw() {   // hit targets, the selection ring and a few labels only
  const { R } = byCompute(), zoom = Math.min(1.6, Math.max(0.7, S.view.k / 40)); ctx.font = `600 ${Math.round(10 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const r of R) {
    warp(r.a.x, r.a.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -30 || sx > S.W + 30 || sy < -30 || sy > S.H + 30) continue;
    const isSel = r.a.name === BY.sel; if (isSel) { ctx.strokeStyle = COL.text; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(sx, sy, 9 * zoom, 0, 6.283); ctx.stroke(); }
    if (AR.mode !== "cut" && (isSel || (BY.mode === "alloc" && r.w) || S.view.k > 70)) { ctx.lineWidth = 3; ctx.strokeStyle = COL.halo; ctx.fillStyle = COL.text; ctx.strokeText(r.a.name.slice(0, 18), sx, sy); ctx.fillText(r.a.name.slice(0, 18), sx, sy); }
    DP.hits.push([sx, sy, 12, "buy", 0, r.a.name, "Buy", r]);
  }
}
const byOrigDescribe = dpDescribe;
dpDescribe = function (h) { if (h[3] !== "buy") return byOrigDescribe(h); const r = h[7]; return `<b>${byEsc(r.a.name)}</b><br><small>${byEsc(byFmt(r))}${r.pa ? " · ₹" + r.pa.toLocaleString("en-IN") + "/sq ft" : ""}${r.yl != null ? " · " + r.yl.toFixed(1) + "% yield" : ""}</small>`; };
cv.addEventListener("click", (e) => { if (!BY.on) return; const q = cv.getBoundingClientRect(), h = DP.hitAt && DP.hitAt(e.clientX - q.left, e.clientY - q.top); if (h && h[3] === "buy") { BY.sel = h[7].a.name; byRender(); requestDraw(); } });
