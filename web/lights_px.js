"use strict";
/* Lights tab, pixel view: VIIRS night lights at ~500 m, drawn the way the Earth Engine night-lights composite looks (rajgpawar21/night-time-lights),
 * on a dimmed base map. Three colourings: Brightness (latest period), Composite (red = oldest, green = middle, blue = newest, white = steady),
 * Growth (hue = change, brightness = how bright it is). Data: data/<city>/lights_px.json from scripts/build_lights_pixels.py. */
LT.view = LT.view || "px"; LT.pm = LT.pm || "int";
const lpOrigLoad = loadCity;
loadCity = async function (key) { LT.px = null; try { LT.px = await getJSON("data/" + key + "/lights_px.json"); } catch (e) { LT.px = null; } await lpOrigLoad(key); if (LT.px) lpScale(); if (typeof uiSync === "function") uiSync(); };
const lpOrigSelect = selectTab;
selectTab = function (k) { lpOrigSelect(k); if (k === "lights" && LT.px && !LT.shaped) { LT.shaped = true; S.t = 0; $("stretch").value = 0; rebuildField(); updateUI(); requestDraw(); } };   // pixels are drawn on the true geography: the time-warp would stretch them into stripes
const lpOn = () => LT.on && LT.px && LT.view !== "seats";
const lpC = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const lpStops = [[0, [12, 18, 48]], [0.25, [40, 60, 160]], [0.5, [30, 190, 220]], [0.75, [250, 214, 80]], [1, [255, 255, 255]]];
function lpRamp(t) { t = lpC(t, 0, 1); for (let i = 1; i < lpStops.length; i++) if (t <= lpStops[i][0]) { const a = lpStops[i - 1], b = lpStops[i], f = (t - a[0]) / (b[0] - a[0]); return mix(a[1], b[1], f); } return lpStops[4][1]; }
let lpLo = 1, lpHi = 60;   // radiance at the 3rd and 99.5th percentile of the latest period, set per city in lpScale()
const lpLog = (r) => lpC(Math.log(Math.max(r, 0.05) / lpLo) / Math.log(lpHi / lpLo), 0, 1);   // log so dim suburbs and bright cores both show, spread over the whole ramp
function lpScale() { const v = LT.px.v[LT.px.v.length - 1].map((x) => x / 10).sort((a, b) => a - b); lpLo = Math.max(0.3, v[Math.floor(v.length * 0.03)]); lpHi = Math.max(lpLo * 3, v[Math.floor(v.length * 0.995)]); }
const lpEp = () => { const n = LT.px.epochs.length; return { a: 0, m: Math.min(2, n - 1), z: n - 1 }; };
function lpColour(i) {
  const v = LT.px.v, e = lpEp(), r0 = v[e.a][i] / 10, r1 = v[e.m][i] / 10, r2 = v[e.z][i] / 10;
  if (LT.pm === "int") { const t = lpLog(r2); if (t < 0.02) return null; const c = lpRamp(t); return [c[0], c[1], c[2], lpC(0.45 + t * 0.8, 0, 1)]; }
  if (LT.pm === "rgb") { const f = (r) => Math.pow(lpC(r / 4, 0, 1), 0.6) * 255, R = f(r0), G = f(r1), B = f(r2); if (R + G + B < 18) return null; return [R, G, B, 0.95]; }
  const t = lpLog(Math.max(r0, r2)); if (t < 0.03) return null;
  const g = lpC(Math.log2((r2 + 0.4) / (r0 + 0.4)) / 3, -1, 1), s = Math.abs(g), steady = [225, 228, 236], up = [0, 214, 255], nw = [60, 120, 255], dn = [255, 118, 64];
  let c = g >= 0 ? mix(steady, g > 0.6 ? mix(up, nw, (g - 0.6) / 0.4) : up, Math.min(1, s / 0.6)) : mix(steady, dn, Math.min(1, s / 0.6));
  const b = 0.28 + 0.72 * t; return [c[0] * b, c[1] * b, c[2] * b, lpC(0.3 + t * 1.0, 0, 1)];
}
const lpOrigCells = drawCellsLayer;
drawCellsLayer = function () {
  if (!lpOn()) return lpOrigCells();
  const P = LT.px, k = S.view.k, sz = Math.max(1.5, P.px_km * k * 1.12 + 1), h = sz / 2;
  ctx.globalAlpha = 1; ctx.fillStyle = "rgba(6,9,20,0.86)"; ctx.fillRect(0, 0, S.W, S.H);
  for (let i = 0; i < P.n; i++) {
    warp(P.x[i], P.y[i]); const sx = toSX(WX), sy = toSY(WY); if (sx < -sz || sx > S.W + sz || sy < -sz || sy > S.H + sz) continue;
    const c = lpColour(i); if (!c) continue; ctx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${c[3].toFixed(2)})`; ctx.fillRect(sx - h, sy - h, sz, sz);
  }
};
const lpOrigDraw = lgDraw; lgDraw = function () { if (lpOn()) return; lpOrigDraw(); };
function lpKey() {
  const sw = (c, t) => `<span class="lgk"><i style="background:${c};border-radius:2px"></i>${t}</span>`, m = LT.pm, e = LT.px.epochs;
  if (m === "int") return `<div class="lgbar" style="height:10px;border-radius:5px;background:linear-gradient(90deg,rgb(12,18,48),rgb(40,60,160),rgb(30,190,220),rgb(250,214,80),#fff);margin:6px 0 2px"></div><div class="lgkey" style="justify-content:space-between"><span>dark</span><span>village, edge</span><span>suburb</span><span>core, industry</span></div><p class="note">Brightness in ${e[e.length - 1]}, on a log scale so dim and bright places both show.</p>`;
  if (m === "rgb") return `<div class="lgkey">${sw("#f2f2f2", "white: lit in all periods, steady")}${sw("#3d5bff", "blue: new in " + e[Math.min(2, e.length - 1)])}${sw("#e5484d", "red: lit in " + e[0] + ", faded")}${sw("#2ec4d6", "cyan: lit since " + e[1])}${sw("#f0d23c", "yellow: lit until " + e[1])}</div><p class="note">Red = ${e[0]}, green = ${e[Math.min(1, e.length - 1)]}, blue = ${e[Math.min(2, e.length - 1)]}, as in the night-time-lights composite.</p>`;
  return `<div class="lgkey">${sw("#00d6ff", "cyan: brighter now")}${sw("#3c78ff", "blue: new, was dark")}${sw("#e1e4ec", "grey: steady")}${sw("#ff7640", "orange: dimmer now")}</div><p class="note">Colour = change from ${e[0]} to ${e[e.length - 1]}; brightness = how lit the pixel is, so a bright cyan core and a faint cyan village look different.</p>`;
}
const lpOrigRender = lgRender;
lgRender = function () {
  lpOrigRender(); const p = $("lightSec"); if (!p || p.hidden) return;
  if (!LT.px) { p.insertAdjacentHTML("afterbegin", `<p class="note">The pixel-level night-lights map for this city is not built yet (it needs a VIIRS export; see docs/LIGHTS.md).</p>`); return; }
  const b = (id, k, v, t, tip) => `<button data-${id}="${v}" class="${k === v ? "on" : ""}" title="${tip}">${t}</button>`;
  p.insertAdjacentHTML("afterbegin", `<h3>View</h3><div id="lpView" class="seg3" style="grid-template-columns:1fr 1fr">${b("v", LT.view, "px", "Pixels", "Satellite pixels, about 500 m")}${b("v", LT.view, "seats", "Seats", "Assembly and parliamentary constituencies, with rents")}</div>`
    + (LT.view !== "seats" ? `<h3>Colour</h3><div id="lpMode" class="seg3">${b("m", LT.pm, "int", "Brightness", "How lit each pixel is in the latest period")}${b("m", LT.pm, "rgb", "Composite", "Red, green, blue = oldest, middle, newest period")}${b("m", LT.pm, "grow", "Growth", "Change colour on a brightness scale")}</div>${lpKey()}<p class="note">${lgEsc(LT.px.notes)}</p>` : ""));
  if (LT.view !== "seats") { const ab = p.querySelector("details.rt-about"), mine = [...p.children].slice(0, 5); p.innerHTML = ""; mine.forEach((n) => p.append(n)); if (ab) p.append(ab); }
  p.querySelectorAll("#lpView button").forEach((x) => x.onclick = () => { LT.view = x.dataset.v; lgRender(); requestDraw(); });
  p.querySelectorAll("#lpMode button").forEach((x) => x.onclick = () => { LT.pm = x.dataset.m; lgRender(); requestDraw(); });
};
