"use strict";
/* Compare tab: two localities, possibly in different cities, on one absolute 0-100 ruler per measure.
 * Data: data/compare.json from scripts/build_compare.py (position between the 5th and 95th percentile of every locality in every city). */
const CP = { tab: false, data: null, a: null, b: null, loading: false };
/* Headline "flat-buyer score": a weighted mean of the 0-100 positions, editable. A weight of 0 leaves a measure out. Price counts as affordability (cheaper scores higher),
 * everything else as more-is-better. Density, height, FSI and built-up share default to 0: whether more of them is good depends on the buyer, so they only show in the breakdown. */
const CP_W = { jobs30: 20, metro: 15, sol: 20, price: 25, yield: 10, lights: 10, pop: 0, cover: 0, height: 0, fsi: 0, rent: 0 };
const CP_INV = { price: "Affordability (cheaper is higher)", rent: "Affordability (cheaper is higher)" };
const cpScore = (loc) => { let w = 0, t = 0; for (const m of CP.data.measures) { const wt = +CP_W[m.key] || 0; if (!wt) continue; let p = cpPos(m, loc && loc.m[m.key]); if (p == null) continue; if (CP_INV[m.key]) p = 100 - p; w += wt; t += wt * p; } return w ? { score: t / w, cover: w } : null; };
const cpEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cpPos = (ms, v) => (v == null || ms.lo == null ? null : Math.max(0, Math.min(100, 100 * ((ms.key === "metro" ? -v : v) - ms.lo) / (ms.hi - ms.lo || 1))));
const cpFmt = (ms, v) => (v == null ? "no data" : ms.key === "metro" ? Math.round(v) + " min" : ms.key === "jobs30" ? Math.round(v).toLocaleString("en-IN") : ms.key === "price" || ms.key === "rent" ? "₹" + Math.round(v).toLocaleString("en-IN") : ms.key === "pop" ? Math.round(v).toLocaleString("en-IN") : ms.key === "yield" ? v.toFixed(1) + "%" : ms.key === "cover" ? Math.round(v) + "%" : ms.key === "sol" || ms.key === "fsi" ? v.toFixed(2) : v.toFixed(1));
async function cpLoad() { if (CP.data || CP.loading) return; CP.loading = true; try { CP.data = await getJSON("data/compare.json"); } catch (e) { CP.data = null; } CP.loading = false; }
function cpLoc(sel) { const c = CP.data && CP.data.cities[sel.city]; return c ? c.localities.find((l) => l.name === sel.name) : null; }
function cpDefaults() {
  const cities = Object.keys(CP.data.cities), cur = S.meta && CP.data.cities[S.meta.key] ? S.meta.key : cities[0], other = cities.find((c) => c !== cur) || cur;
  const PREF = ["Wakad", "Whitefield", "Gachibowli", "Dwarka"], best = (c) => { const pf = CP.data.cities[c].localities.find((l) => PREF.includes(l.name) && Object.keys(l.m).length >= 9); if (pf) return pf.name; const L = CP.data.cities[c].localities.slice().sort((p, q) => Object.keys(q.m).length - Object.keys(p.m).length || p.name.localeCompare(q.name)); return L[0] ? L[0].name : ""; };
  CP.a = { city: cur, name: best(cur) }; CP.b = { city: other, name: best(other) };
  const h = /cmp=([^&]+)/.exec(location.hash || ""); if (h) { try { const [ac, an, bc, bn] = decodeURIComponent(h[1]).split("|"); if (CP.data.cities[ac] && CP.data.cities[bc]) { CP.a = { city: ac, name: an }; CP.b = { city: bc, name: bn }; } } catch (e) {} }
}
function cpSide(id, sel) {
  const cities = Object.entries(CP.data.cities), L = CP.data.cities[sel.city].localities;
  return `<div class="cp-pick"><select id="${id}C" aria-label="City">${cities.map(([k, c]) => `<option value="${k}" ${k === sel.city ? "selected" : ""}>${cpEsc(c.name)}</option>`).join("")}</select>
    <input id="${id}N" list="${id}L" value="${cpEsc(sel.name)}" placeholder="Type a locality" aria-label="Locality" autocomplete="off"><datalist id="${id}L">${L.map((l) => `<option value="${cpEsc(l.name)}">`).join("")}</datalist></div>`;
}
function cpRender() {
  const v = $("cmpView"); if (!v) return; if (!CP.data) { v.innerHTML = `<p class="note" style="padding:20px">${CP.loading ? "Loading…" : "Comparison data is not available."}</p>`; return; }
  const A = cpLoc(CP.a), B = cpLoc(CP.b), ms = CP.data.measures, groups = [...new Set(ms.map((m) => m.group))];
  const nameA = cpEsc(CP.a.name) + ", " + cpEsc(CP.data.cities[CP.a.city].name), nameB = cpEsc(CP.b.name) + ", " + cpEsc(CP.data.cities[CP.b.city].name);
  const rows = (g) => ms.filter((m) => m.group === g).map((m) => {
    const va = A && A.m[m.key], vb = B && B.m[m.key], pa = cpPos(m, va), pb = cpPos(m, vb), d = pa != null && pb != null ? pa - pb : null;
    const bar = (p, c, al) => `<div class="cp-bar ${al}"><i style="width:${p == null ? 0 : p}%;background:${c}"></i></div>`;
    return `<div class="cp-row" title="${cpEsc(m.note)}"><div class="cp-l">${cpEsc(m.label)}<small>${cpEsc(m.unit)}</small></div>
      <div class="cp-c">${bar(pa, "#5fa0ff", "l")}<span>${cpFmt(m, va)}${pa != null ? ` <em>${Math.round(pa)}</em>` : ""}</span></div>
      <div class="cp-d ${d == null ? "" : d > 8 ? "a" : d < -8 ? "b" : "e"}">${d == null ? "·" : Math.abs(d) <= 8 ? "≈" : d > 0 ? "◀" : "▶"}</div>
      <div class="cp-c r">${bar(pb, "#f0a35e", "r")}<span>${cpFmt(m, vb)}${pb != null ? ` <em>${Math.round(pb)}</em>` : ""}</span></div></div>`; }).join("");
  const sum = (() => { if (!A || !B) return "Pick a locality on each side."; let a = 0, b = 0, n = 0; const hi = []; ms.forEach((m) => { const pa = cpPos(m, A.m[m.key]), pb = cpPos(m, B.m[m.key]); if (pa == null || pb == null) return; n++; if (pa - pb > 8) { a++; hi.push([pa - pb, m.label, 1]); } else if (pb - pa > 8) { b++; hi.push([pa - pb, m.label, 0]); } }); hi.sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]));
    return `On ${n} shared measures, <b style="color:#5fa0ff">${nameA}</b> is clearly higher on ${a}, <b style="color:#f0a35e">${nameB}</b> on ${b}, the rest are within 8 points. Biggest gaps: ${hi.slice(0, 3).map((h) => `${cpEsc(h[1].toLowerCase())} (${h[2] ? "left" : "right"})`).join(", ") || "none"}.`; })();
  const wts = `<details class="cp-w"><summary>Headline score and its weights</summary><p class="note">The headline is a weighted mean of the bars below. Price and rent count as affordability (cheaper scores higher). Set a weight to 0 to leave a measure out; the weights are yours to change and the bars never change.</p><div class="cp-wg">${ms.map((m) => `<label>${cpEsc(m.label)}${CP_INV[m.key] ? " (affordability)" : ""}<input type="number" min="0" max="100" step="5" value="${CP_W[m.key] || 0}" data-w="${m.key}"></label>`).join("")}</div></details>`;
  const sa = cpScore(A), sb = cpScore(B), hl = (x, c) => `<div class="cp-hl" style="color:${c}">${x ? Math.round(x.score) : "n/a"}<small>${x ? "of 100, from " + Math.round(x.cover) + "% of the weight" : ""}</small></div>`;
  v.innerHTML = `<div class="cp-wrap"><h2>Compare two localities</h2><p class="note">One ruler for every city: each bar is where the value sits between the 5th and 95th percentile of all ${CP.data.measures[0].n ? "" : ""}localities in all four cities (0 = low end, 100 = high end). Higher is more of the thing, not necessarily better; for metro, closer scores higher.</p>
    <div class="cp-head"><div>${cpSide("cpA", CP.a)}</div><div></div><div>${cpSide("cpB", CP.b)}</div></div><div class="cp-head"><div>${hl(sa, "#5fa0ff")}</div><div></div><div>${hl(sb, "#f0a35e")}</div></div><p class="cp-sum">${sum}</p>${wts}
    ${groups.map((g) => `<h3>${cpEsc(g)}</h3>${rows(g)}`).join("")}
    <p class="note">Asking prices and rents are listings; building and night-light figures are within 1.5 km; access and density come from the nearest 1 km cell. "no data" means the source has nothing there, not zero. Left: ${nameA}. Right: ${nameB}.</p></div>`;
  const bind = (id, sel) => { const c = $(id + "C"), n = $(id + "N"); c.onchange = () => { sel.city = c.value; const L = CP.data.cities[sel.city].localities; sel.name = (L.find((l) => l.name === sel.name) || L[0] || {}).name || ""; cpRender(); }; n.onchange = () => { const L = CP.data.cities[sel.city].localities.find((l) => l.name.toLowerCase() === n.value.trim().toLowerCase()); if (L) { sel.name = L.name; try { history.replaceState(null, "", "#cmp=" + encodeURIComponent([CP.a.city, CP.a.name, CP.b.city, CP.b.name].join("|"))); } catch (e) {} } cpRender(); }; };
  bind("cpA", CP.a); bind("cpB", CP.b);
  v.querySelectorAll("[data-w]").forEach((i) => i.onchange = () => { CP_W[i.dataset.w] = Math.max(0, Math.min(100, +i.value || 0)); cpRender(); });
}
function cpShow(on) { document.body.classList.toggle("cp-on", on); }
async function cpOpen() { cpShow(true); await cpLoad(); if (CP.data && (!CP.a || !cpLoc(CP.a))) cpDefaults(); cpRender(); if (typeof uiSync === "function") uiSync(); }
