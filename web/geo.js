/* City geography layers: ward boundaries (optionally shaded by rent) and slum areas.
   Data: web/data/<city>/wards.json and slums.json, built by scripts/build_geodata.py from india-geodata releases.
   Licences are shown in the Data menu next to each layer; ward rent stats come from rent.json "ward_stats". */
const GE = { wards: null, slums: null, wOn: false, sOn: false, shade: true, range: {} };
function geoPrep(list) {
  const [lon0, lat0] = S.meta.lonlat0, kx = 111.32 * Math.cos(lat0 * Math.PI / 180);
  for (const it of list) {
    it.k = it.r.map((ring) => ring.map(([a, b]) => [(a - lon0) * kx, (b - lat0) * 110.574]));
    const all = it.k[0]; let sx = 0, sy = 0; for (const p of all) { sx += p[0]; sy += p[1]; } it.cx = sx / all.length; it.cy = sy / all.length;
  }
}
function geoPath(it) {   // screen path of one feature; returns false if fully off screen
  let any = false; ctx.beginPath();
  for (const ring of it.k) {
    let first = true;
    for (const p of ring) { warp(p[0], p[1]); const x = toSX(WX), y = toSY(WY); if (x > -50 && x < S.W + 50 && y > -50 && y < S.H + 50) any = true; first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
    ctx.closePath();
  }
  return any;
}
function geoWardStat(i) { const w = RT && RT.on && RT.data && RT.data.ward_stats; return w && w[i] ? w[i][String(RT.year)] || null : null; }
function geoRange() {
  const key = RT.year + RT.mode; if (GE.range[key]) return GE.range[key];
  const v = Object.values(RT.data.ward_stats).map((w) => w[String(RT.year)]).filter(Boolean).map((s) => s[1]).sort((a, b) => a - b);
  return (GE.range[key] = v.length ? [v[Math.floor(v.length * 0.05)], v[Math.floor(v.length * 0.95)]] : [0, 1]);
}
function geoWardColour(st) {
  if (RT.mode === "gap") return st[2] == null ? null : rtDiv(st[2], 0.3);
  const [lo, hi] = geoRange(); return rtRamp(hi > lo ? Math.max(0, Math.min(1, (st[1] - lo) / (hi - lo))) : 0.5);
}
function geoDraw() {
  const shade = GE.shade && RT && RT.on && RT.tab && RT.data && RT.data.ward_stats && (RT.view === "wards" || RT.view === "dots");   // with the rent surface on, ward shading would double-paint the map
  if (GE.wards && (GE.wOn || shade)) {
    ctx.save(); ctx.lineJoin = "round";
    GE.wards.forEach((w, i) => {
      if (!geoPath(w)) return; const st = shade ? geoWardStat(String(i)) : null, col = st ? geoWardColour(st) : null;
      if (col) { ctx.globalAlpha = 0.6; ctx.fillStyle = col; ctx.fill(); }
      ctx.globalAlpha = GE.wOn ? 0.5 : 0.25; ctx.strokeStyle = COL.text; ctx.lineWidth = GE.wOn ? 1 : 0.7; ctx.stroke(); ctx.globalAlpha = 1;
      if (GE.wOn || st) { warp(w.cx, w.cy); DP.hits.push([toSX(WX), toSY(WY), 9, "ward", 0, w.n, "Ward", { w, st }]); }
    });
    ctx.restore();
  }
  if (GE.slums && GE.sOn) {
    ctx.save(); ctx.fillStyle = "rgba(224,138,60,.45)"; ctx.strokeStyle = "rgba(224,138,60,.95)"; ctx.lineWidth = 0.8;
    for (const s of GE.slums) if (geoPath(s)) { ctx.fill(); ctx.stroke(); warp(s.cx, s.cy); DP.hits.push([toSX(WX), toSY(WY), 6, "slum", 0, s.n, "Slum area", s]); }
    ctx.restore();
  }
}
const geoOrigLabels = drawLabels;
drawLabels = function () { geoOrigLabels(); geoDraw(); };
const geoOrigDescribe = dpDescribe;
dpDescribe = function (h) {
  if (h[3] === "ward") {
    const { w, st } = h[7], f = (v) => "₹" + Math.round(v).toLocaleString("en-IN");
    return `<b>${w.n}</b><br><small>${w.u ? w.u + " · " : ""}ward ${w.c || ""}${st ? `<br>${RT.year}: median 2 BHK rent (reported or estimated from other sizes) <b>${f(st[1])}</b> across ${st[0]} area${st[0] > 1 ? "s" : ""}${st[2] != null ? `<br>${st[2] >= 0 ? "+" : ""}${Math.round(st[2] * 100)}% vs the fitted model` : ""}` : ""}<br>${GE.wards.source}</small>`;
  }
  if (h[3] === "slum") { const s = h[7]; return `<b>${s.n || "Slum area"}</b><br><small>${s.t ? s.t + "<br>" : ""}${s.a ? "Area: " + Math.round(s.a).toLocaleString("en-IN") + " m²<br>" : ""}${s.hh ? "Households: " + Math.round(s.hh).toLocaleString("en-IN") + "<br>" : ""}${s.pop ? "Population: " + Math.round(s.pop).toLocaleString("en-IN") + "<br>" : ""}${GE.slumSrc}</small>`; }
  return geoOrigDescribe(h);
};
function geoBuild() {
  const box = $("dataList"); if (!box) return; const old = $("geoGroup"); if (old) old.remove(); if (!GE.wards && !GE.slums) return;
  const g = document.createElement("div"); g.id = "geoGroup"; let h = `<div class="dgrp">City geography</div>`;
  if (GE.wards) h += `<label class="dtog"><input type="checkbox" id="geWards" ${GE.wOn ? "checked" : ""}><i style="background:#9fb0d8"></i><span>Ward boundaries <small>(${GE.wards.length}, ${GE.wards.licence})</small></span></label>`;
  if (GE.slums) h += `<label class="dtog"><input type="checkbox" id="geSlums" ${GE.sOn ? "checked" : ""}><i style="background:#e08a3c"></i><span>Slum areas <small>(${GE.slums.length}, ${GE.slumLic})</small></span></label>`;
  if (GE.wards) h += `<label class="dtog"><input type="checkbox" id="geShade" ${GE.shade ? "checked" : ""}><i style="background:#cc4c02"></i><span>Shade wards by rent <small>(Rents tab)</small></span></label>`;
  h += `<div class="rlsub"><small>${GE.wards ? GE.wards.source + ". " : ""}${GE.slums ? GE.slumSrc + ". " : ""}${GE.wards && GE.wards.share_alike ? "Ward layer is share-alike: reuse must keep the same licence." : ""} In the Rents tab wards are shaded by median rent.</small></div>`;
  g.innerHTML = h; box.appendChild(g);
  if ($("geWards")) $("geWards").onchange = (e) => { GE.wOn = e.target.checked; requestDraw(); };
  if ($("geShade")) $("geShade").onchange = (e) => { GE.shade = e.target.checked; requestDraw(); };
  if ($("geSlums")) $("geSlums").onchange = (e) => { GE.sOn = e.target.checked; requestDraw(); };
}
const geoOrigMenu = dpBuildMenu;
dpBuildMenu = function () { geoOrigMenu(); geoBuild(); };
const geoOrigLoad = loadCity;
loadCity = async function (key) {
  GE.wards = GE.slums = null; GE.wOn = GE.sOn = false; GE.range = {};
  const [w, s] = await Promise.all([getJSON("data/" + key + "/wards.json").catch(() => null), getJSON("data/" + key + "/slums.json").catch(() => null)]);
  await geoOrigLoad(key);
  if (w) { GE.wards = w.wards; GE.wards.source = w.source; GE.wards.licence = w.licence; GE.wards.share_alike = w.share_alike; geoPrep(GE.wards); }
  if (s) { GE.slums = s.slums; GE.slumSrc = s.source; GE.slumLic = s.licence; geoPrep(GE.slums); }
  { const g = (new URLSearchParams(location.search).get("geo") || "").split(","); GE.wOn = g.includes("wards") && !!GE.wards; GE.sOn = g.includes("slums") && !!GE.slums; if (g.includes("noshade")) GE.shade = false; }
  geoBuild();
};
