"use strict";
/* Lights tab: night-time lights by district (open data) and by assembly / parliamentary constituency (non-commercial data, local build only),
 * 1992-2025 (Li et al. DMSP-scale and Chen et al. VIIRS-scale harmonized series) plus Jan-Oct 2026 monthly VIIRS, next to rent per constituency.
 * Data: data/<city>/nightlights.json and data/<city>/restricted/nightlights.json from scripts/build_nightlights.py. Lights are a signal of activity, not a score. */
const lgEsc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lgName = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])\w/g, (m) => m.toUpperCase()) : s);
const lgOrigLoad = loadCity;
loadCity = async function (key) {
  LT.data = null; LT.rest = null; LT.sel = null; LT.tab = false; LT.on = false;
  try { LT.data = await getJSON("data/" + key + "/nightlights.json"); } catch (e) { LT.data = null; }
  try { LT.rest = await getJSON("data/" + key + "/restricted/nightlights.json"); } catch (e) { LT.rest = null; }
  if (!LT.test) { try { LT.test = await getJSON("data/nightlights_model_test.json"); } catch (e) { LT.test = {}; } }
  await lgOrigLoad(key);
  if (!LT.rest && LT.geo !== "district") LT.geo = "district";
  if (typeof uiSync === "function") uiSync();
};
const lgRgb = (u) => (u.rgb ? `rgb(${u.rgb.map((v) => Math.round(v * 255)).join(",")})` : "#8892a6");
const lgScoreCol = (v) => (v == null ? "#8892a6" : v >= 66 ? "#7bc67b" : v >= 40 ? "#d9c75e" : "#e5484d");
const lgUnits = () => (LT.geo === "district" ? (LT.data ? [{ ...LT.data.pooled, name: LT.data.districts.length > 1 ? "All " + LT.data.districts.length + " districts" : LT.data.districts[0].name, kind: "d" }, ...(LT.data.districts.length > 1 ? LT.data.districts.map((d) => ({ ...d, kind: "d" })) : [])] : [])
  : LT.geo === "ac" ? ((LT.rest && LT.rest.acs) || []).map((a) => ({ ...a, kind: "a" })) : ((LT.rest && LT.rest.pcs) || []).map((a) => ({ ...a, kind: "p" })));
const lgVal = (u) => { const a = u[LT.series]; for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return [a[i], u.years[i]]; return [null, null]; };
const lgFmt = (v) => (v == null ? "–" : v >= 100 ? Math.round(v) : v.toFixed(1));
const lgPct = (v) => (v == null ? "–" : (v > 0 ? "+" : "") + v + "%");
function lgKey() {
  const sw = (c, t) => `<span class="lgk"><i style="background:${c}"></i>${t}</span>`;
  return `<div class="lgkey">${sw("#f2f2f2", "lit all three: steady")}${sw("#2f4bff", "new since 2018: blue")}${sw("#e5484d", "lit 2013, faded: red")}${sw("#2ec4d6", "lit 2018 and 2023")}${sw("#f0d23c", "lit 2013 and 2018, dimmer now")}${sw("#d04fd0", "lit 2013 and 2023")}</div><div class="mute">Colour = how the 2013, 2018 and 2023 light compare (change exaggerated 2×); brightness = how bright it is now.</div>`;
}
function lgTest() {
  const t = LT.test && S.meta && LT.test[S.meta.key]; if (!t) return "<p>Lights score: half level, half 5-year change (percentiles among these seats). Not part of any other score.</p>";
  return `<p><b>Does it improve the rent model?</b> We tested adding the seat's light level and its past 5-year change to the rent model (same cross-validation): base R² ${t.cv_r2_base} → ${t.cv_r2_plus_level_change != null ? t.cv_r2_plus_level_change : t["cv_r2_plus_level+change"]} with both; lights alone ${t.cv_r2_nl_only}.${t.growth_test ? ` Change before the first rent year vs later rent growth: rho ${t.growth_test.spearman_nl_change_vs_later_rent_growth} (p ${t.growth_test.p}).` : ""} So the lights score is shown as context and is not added to the rent model or the Overall score.</p>`;
}
function lgChart(us, w, h) {   // one or several lines, 1992-2025, with the 2013 / 2012 satellite change marked
  const all = us.flatMap((u) => u[LT.series].map((v, i) => (v == null ? null : [u.years[i], v])).filter(Boolean)); if (!all.length) return "";
  const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y1 = Math.max(...all.map((p) => p[1])) * 1.08, X = (x) => 28 + (x - x0) / (x1 - x0) * (w - 36), Y = (y) => h - 18 - y / y1 * (h - 28);
  const cols = ["#ffd166", "#5fa0ff", "#e07bd0", "#2ec4b6"], g = [0, 0.5, 1].map((f) => `<line x1="28" x2="${w - 8}" y1="${Y(y1 * f / 1.08)}" y2="${Y(y1 * f / 1.08)}" stroke="currentColor" opacity=".12"/><text x="24" y="${Y(y1 * f / 1.08) + 3}" text-anchor="end" font-size="9" fill="currentColor" opacity=".6">${lgFmt(y1 * f / 1.08)}</text>`).join("");
  const lines = us.map((u, k) => `<polyline fill="none" stroke="${cols[k % 4]}" stroke-width="${k ? 1.6 : 2.2}" points="${u[LT.series].map((v, i) => (v == null ? null : X(u.years[i]).toFixed(1) + "," + Y(v).toFixed(1))).filter(Boolean).join(" ")}"/>`).join("");
  const mk = LT.series === "chen" ? 2013 : 2014, m = x0 < mk && x1 > mk ? `<line x1="${X(mk)}" x2="${X(mk)}" y1="6" y2="${h - 18}" stroke="currentColor" opacity=".25" stroke-dasharray="3 3"/><text x="${X(mk) + 3}" y="14" font-size="8" fill="currentColor" opacity=".55">${LT.series === "chen" ? "VIIRS measured →" : "VIIRS converted →"}</text>` : "";
  const xt = [x0, Math.round((x0 + x1) / 2), x1].map((x) => `<text x="${X(x)}" y="${h - 5}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".6">${x}</text>`).join("");
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Night lights over time">${g}${m}${lines}${xt}</svg>`;
}
function lgMonths(u) {
  const m = u.monthly_2026 || [], v = m.filter((x) => x != null); if (!v.length) return "";
  const mx = Math.max(...v), nm = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `<div class="lgm">${m.map((x, i) => `<span title="${nm[+u.months_2026[i].slice(5) - 1]} 2026: ${lgFmt(x)}"><i style="height:${x == null ? 0 : Math.max(3, x / mx * 34)}px"></i><em>${nm[+u.months_2026[i].slice(5) - 1][0]}</em></span>`).join("")}</div><div class="mute">2026 months (monthly VIIRS radiance, Jan to ${nm[+u.latest_month.slice(5) - 1]}). Compare months with each other, not with the annual series (different product).</div>`;
}
const lgRent = (u) => { const r = u.rent2; if (!r) return null; const ys = Object.keys(r).sort(); return { last: ys[ys.length - 1], v: r[ys[ys.length - 1]], first: ys[0], v0: r[ys[0]], n: u.rent_areas }; };
function lgRender() {
  const p = $("lightSec"); if (!p || p.hidden) return; const us = lgUnits(), sel = us.find((u) => u.name === LT.sel) || us[0], hasR = !!LT.rest, ser = LT.series;
  const sortF = { bright: (u) => lgVal(u)[0] || 0, score: (u) => (u.lights_score == null ? -1 : u.lights_score), change: (u) => (u.nl_change_log == null ? -9 : u.nl_change_log) }[LT.sort || "bright"], ranked = us.slice().sort((a, b) => sortF(b) - sortF(a));
  const list = LT.geo === "district" ? (us.length > 1 ? us.slice(1) : []) : ranked;
  const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const unit = ser === "chen" ? "radiance (nW/cm²/sr)" : "digital number (0–63)", yr = sel ? lgVal(sel)[1] : "";
  p.innerHTML = `<h3>Level</h3><div id="lgGeo" class="seg3"><button data-g="district" class="${LT.geo === "district" ? "on" : ""}" title="Census 2011 district(s) of the city (open data)">District</button><button data-g="ac" class="${LT.geo === "ac" ? "on" : ""}" ${hasR ? "" : "disabled"} title="${hasR ? "Assembly constituencies inside the city" : "Constituency data is non-commercial and only in a local build"}">Assembly (AC)</button><button data-g="pc" class="${LT.geo === "pc" ? "on" : ""}" ${hasR ? "" : "disabled"} title="${hasR ? "Parliamentary constituencies that cover the city" : "Constituency data is non-commercial and only in a local build"}">Parliament (PC)</button></div>
    <h3>Series</h3><div id="lgSer" class="seg3" style="grid-template-columns:1fr 1fr"><button data-s="chen" class="${ser === "chen" ? "on" : ""}" title="VIIRS-scale radiance, 1992-2025. 1992-2012 is a model estimate from DMSP (Chen et al.)">VIIRS-scale · 1992–2025</button><button data-s="li" class="${ser === "li" ? "on" : ""}" title="DMSP-scale digital number, 1992-2024 (Li et al.): real DMSP to 2013, VIIRS converted after">DMSP-scale · 1992–2024</button></div>
    ${LT.geo !== "district" ? `<h3>Map dots</h3><div id="lgCol" class="seg3" style="grid-template-columns:1fr 1fr 1fr"><button data-c="rgb" class="${(LT.col || "rgb") === "rgb" ? "on" : ""}" title="Red = lit in 2013, green = 2018, blue = 2023 (after the colour method in rajgpawar21/night-time-lights)">Change colours</button><button data-c="score" class="${LT.col === "score" ? "on" : ""}">Lights score</button><button data-c="growth" class="${LT.col === "growth" ? "on" : ""}">Growth</button></div>${(LT.col || "rgb") === "rgb" ? lgKey() : ""}` : ""}
    ${sel ? `<div class="rt-sum"><b>${lgEsc(lgName(sel.name))}</b>: ${lgFmt(lgVal(sel)[0])} ${unit} in ${yr}${sel.cagr_2013_2025 != null && ser === "chen" ? `<br>${lgPct(sel.cagr_2013_2025)} a year, 2013–2025` : ""}${sel.area_km2 ? `<br>${Math.round(sel.area_km2).toLocaleString("en-IN")} km²` : ""}${sel.pc ? `<br>Parliament seat: ${lgEsc(lgName(sel.pc))}` : ""}${sel.rgb ? `<br><span class="lgsw" style="background:${lgRgb(sel)}"></span> ${sel.nl_class || ""} (2013 · 2018 · 2023 composite)` : ""}${sel.lights_score != null ? `<br>Lights score <b style="color:${lgScoreCol(sel.lights_score)}">${sel.lights_score}</b>/100: level ${sel.lights_level_pct} · change ${sel.lights_change_pct} (percentiles among these seats; brightening lifts, dimming lowers)` : ""}</div>${lgChart(LT.geo === "district" ? [sel] : [sel, { years: sel.years, [ser]: sel.years.map((y) => med(us.map((u) => { const i = u.years.indexOf(y); return i < 0 ? null : u[ser][i]; }))) }], 300, 130)}<div class="mute">${LT.geo === "district" ? "Mean light per pixel across the whole district." : "Yellow: this seat. Blue: median of all seats shown for this city. On the map, dot size is brightness; colour is growth since 2013 (yellow fast, orange moderate, grey flat, blue falling)."}</div>${lgMonths(sel)}` : `<p class="mute">No nightlight data for this city.</p>`}
    ${list.length ? `<div class="lab"><h3>${LT.geo === "district" ? "Districts" : "Seats"}</h3><select id="lgSort"><option value="bright" ${LT.sort === "bright" || !LT.sort ? "selected" : ""}>Brightest</option><option value="score" ${LT.sort === "score" ? "selected" : ""}>Lights score</option><option value="change" ${LT.sort === "change" ? "selected" : ""}>Biggest change</option></select></div><ol id="lgList" class="lglist">${list.map((u) => { const [v, y] = lgVal(u), rr = lgRent(u), ok = rr && rr.first !== rr.last && u.rent_areas >= 3; return `<li data-n="${lgEsc(u.name)}" class="${u.name === sel.name ? "on" : ""}"><b>${u.rgb ? `<i class="lgsw" style="background:${lgRgb(u)}"></i>` : ""}${lgEsc(lgName(u.name))}</b><span>${u.lights_score != null ? `<b style="color:${lgScoreCol(u.lights_score)}">${u.lights_score}</b> · ` : ""}${lgFmt(v)}${u.cagr_2013_2025 != null && ser === "chen" ? ` · ${lgPct(u.cagr_2013_2025)}/yr` : ""}${rr ? `<br><small>2 BHK rent ${rr.last}: ₹${rr.v.toLocaleString("en-IN")}${ok ? ` (${lgPct(Math.round((rr.v / rr.v0 - 1) * 100))} since ${rr.first}, ${u.rent_areas} areas)` : ` (${u.rent_areas} areas)`}</small>` : ""}</span></li>`; }).join("")}</ol>` : ""}
    <details class="rt-about"><summary>About this data</summary><div><p>${lgEsc((LT.data || {}).notes || "")}</p><p>${lgEsc((LT.data || {}).source || "")}</p>${hasR ? `<p>${lgEsc(LT.rest.source)} ${lgEsc(LT.rest.notes)}</p>` : `<p>Constituency series are not in this build: their licence (CC BY-NC-SA) is non-commercial.</p>`}${lgTest()}<p>Nightlights track activity, electrification and built-up growth. They are a context signal here, not part of any score. Districts are much larger than the city; constituencies are closer but their lines are the 2014 set applied to every year.</p></div></details>`;
  $("lgGeo").querySelectorAll("button:not([disabled])").forEach((b) => b.onclick = () => { LT.geo = b.dataset.g; LT.sel = null; lgRender(); requestDraw(); });
  $("lgSer").querySelectorAll("button").forEach((b) => b.onclick = () => { LT.series = b.dataset.s; lgRender(); requestDraw(); });
  if ($("lgSort")) $("lgSort").onchange = (e) => { LT.sort = e.target.value; lgRender(); };
  if ($("lgCol")) $("lgCol").querySelectorAll("button").forEach((b) => b.onclick = () => { LT.col = b.dataset.c; lgRender(); requestDraw(); });
  p.querySelectorAll("#lgList li").forEach((li) => li.onclick = () => { LT.sel = li.dataset.n; lgRender(); requestDraw(); });
}
const lgOrigLabels = drawLabels;
drawLabels = function () { lgOrigLabels(); if (LT.on && LT.geo !== "district") lgDraw(); };
function lgDraw() {
  const us = lgUnits().filter((u) => u.x != null); if (!us.length) return; const vals = us.map((u) => lgVal(u)[0]).filter((v) => v != null), mx = Math.max(...vals), zoom = Math.min(1.6, Math.max(0.7, S.view.k / 40));
  ctx.font = `600 ${Math.round(10 * zoom)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const u of us) {
    const v = lgVal(u)[0]; if (v == null) continue; warp(u.x, u.y); const sx = toSX(WX), sy = toSY(WY); if (sx < -30 || sx > S.W + 30 || sy < -30 || sy > S.H + 30) continue;
    const r = (5 + 13 * Math.sqrt(v / mx)) * zoom * (u.name === LT.sel ? 1.2 : 1), g = u.cagr_2013_2025, gc = g == null ? "#8892a6" : g > 4 ? "#ffd166" : g > 1.5 ? "#f0a35e" : g > 0 ? "#b0b8c8" : "#5fa0ff", c = (LT.col || "rgb") === "rgb" && u.rgb ? lgRgb(u) : LT.col === "score" ? lgScoreCol(u.lights_score) : gc;
    ctx.globalAlpha = 0.72; ctx.fillStyle = c; ctx.strokeStyle = u.name === LT.sel ? COL.text : "rgba(20,24,34,.8)"; ctx.lineWidth = u.name === LT.sel ? 2.4 : 1; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    if (S.view.k > 60 || u.name === LT.sel) { ctx.fillStyle = COL.text; ctx.fillText(lgName(u.name).slice(0, 16), sx, sy + r + 8 * zoom); }
    DP.hits.push([sx, sy, Math.max(r, 8), "lights", 0, u.name, "Night lights", u]);
  }
}
const lgOrigDescribe = dpDescribe;
dpDescribe = function (h) { if (h[3] !== "lights") return lgOrigDescribe(h); const u = h[7], [v, y] = lgVal(u); return `<b>${lgEsc(lgName(u.name))}</b><br><small>${lgFmt(v)} (${y})${u.cagr_2013_2025 != null ? ` · ${lgPct(u.cagr_2013_2025)}/yr since 2013` : ""}<br>Click for the trend</small>`; };
cv.addEventListener("click", (e) => { if (!LT.on) return; const r = cv.getBoundingClientRect(), h = DP.hitAt && DP.hitAt(e.clientX - r.left, e.clientY - r.top); if (h && h[3] === "lights") { LT.sel = h[7].name; lgRender(); requestDraw(); } });
