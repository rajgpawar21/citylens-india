"use strict";
/* Five top-level tabs over the eleven views. The views themselves (TABS in ui.js) are unchanged and still reachable by link (?lens=, #studio=, ...): this file only
 * hides their individual buttons, shows five group buttons, and puts a small switch for the views inside the active group at the top of the side panel.
 * To move a view into another group, edit TOPS below; a view listed in no group is shown as its own top-level tab, so nothing can disappear. */
const TOPS = [
  { id: "explore", label: "Explore", color: "#ffd166", subs: ["composite", "corridors", "insights", "work", "metro", "sol", "catch", "hubs"], tip: "Where is best to live (Residential POV) or to open an office or shop (Commercial POV), plus stand-alone views: jobs, metro, living standard, people nearby, business hubs" },
  { id: "prices", label: "Prices", color: "#e08a3c", subs: ["rents", "buy"], tip: "Rents and purchase prices, by locality and year" },
  { id: "land", label: "Land", color: "#9bd0c8", subs: ["buildings", "lights"], tip: "Buildings, built-up area and night lights" },
  { id: "tools", label: "Tools", color: "#c58af9", subs: ["compare", "studio", "ask"], tip: "Compare two localities, build your own map, or ask in plain words" },
];
const TG = { last: {}, built: false };
const TG_ING = { res: ["work", "metro", "sol"], com: ["hubs", "catch", "metro", "work"] }, TG_ING_ALL = ["work", "metro", "sol", "catch", "hubs"];
const tgIngList = () => TG_ING[typeof POV !== "undefined" && POV.mode === "com" ? "com" : "res"];
const tgSubLabel = (k) => { if (k === "ask") return "\u2726 Ask"; if (k === "ing") return "Ingredients"; const t = TABS.find((x) => x[0] === k); return k === "lights" ? "Night lights" : t ? t[1] : k; };
function tgBuild() {
  if (TG.built || !$("tabs")) return; const placed = new Set(TOPS.flatMap((g) => g.subs)), strip = $("tabs");
  TABS.forEach(([k, l, c]) => { if (!placed.has(k)) TOPS.push({ id: k, label: l, color: c, subs: [k], tip: "" }); });   // an ungrouped view still gets its own tab
  strip.querySelectorAll(".tab").forEach((b) => b.classList.add("inner"));
  TOPS.forEach((g) => { const b = document.createElement("button"); b.className = "tab grp"; b.dataset.g = g.id; b.style.setProperty("--c", g.color); b.setAttribute("role", "tab"); b.title = g.tip; b.innerHTML = `<i></i>${g.label}`; b.onclick = () => tgGo(g); strip.appendChild(b); });
  const sub = document.createElement("div"); sub.id = "subtabs"; const panel = $("panel"); panel.insertBefore(sub, panel.firstChild);
  TG.built = true;
}
const tgInner = (k) => $("tabs").querySelector(`.tab.inner[data-k="${k}"]`);
function tgGo(g) { const want = TG.last[g.id] && !tgInner(TG.last[g.id]).disabled ? TG.last[g.id] : g.subs.find((k) => tgInner(k) && !tgInner(k).disabled) || g.subs[0]; selectTab(want); }
const tgGroupOf = (k) => TOPS.find((g) => g.subs.includes(k));
function tgSync() {
  tgBuild(); const tab = activeTab(), g = tgGroupOf(tab); if (tab && g) TG.last[g.id] = tab;
  $("tabs").querySelectorAll(".tab.grp").forEach((b) => { const gg = TOPS.find((x) => x.id === b.dataset.g), on = !!g && g.id === gg.id, dis = gg.subs.every((k) => !tgInner(k) || tgInner(k).disabled); b.classList.toggle("on", on); b.disabled = dis; b.setAttribute("aria-selected", String(on)); if (dis) b.title = "Nothing here for this city yet"; });
  const sub = $("subtabs"); if (!sub) return; const show = g && g.subs.length > 1;
  const isExp = !!g && g.id === "explore", inIng = isExp && TG_ING_ALL.includes(tab), shownSubs = isExp ? ["composite", "corridors", "insights", "ing"] : g ? g.subs : [];
  if (inIng) TG.lastIng = tab;
  let ir = $("ingRow"); if (!ir) { ir = document.createElement("div"); ir.id = "ingRow"; sub.after(ir); }
  ir.hidden = !inIng; if (inIng) { const L = tgIngList(); if (!L.includes(tab)) L.push(tab); ir.innerHTML = '<span>What goes into the score:</span>' + L.map((k) => `<button data-k="${k}" class="${k === tab ? "on" : ""}" title="${(tgInner(k) && tgInner(k).title || "").replace(/"/g, "&quot;")}">${tgSubLabel(k)}</button>`).join(""); ir.querySelectorAll("button").forEach((b) => b.onclick = () => selectTab(b.dataset.k)); } sub.hidden = !show; document.body.classList.toggle("has-sub", !!show);
  if (show) sub.innerHTML = shownSubs.map((k) => { const ib = k === "ing" ? tgInner(tgIngList()[0]) : tgInner(k); return `<button data-k="${k}" class="${k === tab || (k === "ing" && inIng) || (k === "ask" && typeof ASK !== "undefined" && ASK.open) ? "on" : ""}" ${ib && ib.disabled ? "disabled" : ""} title="${ib ? (ib.title || "").replace(/"/g, "&quot;") : ""}">${tgSubLabel(k)}</button>`; }).join("");
  if (show) sub.querySelectorAll("button").forEach((b) => b.onclick = () => { if (b.dataset.k === "ask") { ASK.open ? closeAsk() : openAsk(); setTimeout(tgSync, 0); } else if (b.dataset.k === "ing") { const L = tgIngList(); selectTab(TG.lastIng && L.includes(TG.lastIng) ? TG.lastIng : L[0]); } else selectTab(b.dataset.k); });
}
const tgOrigSync = uiSync;
uiSync = function () { tgOrigSync(); tgSync(); };
document.addEventListener("DOMContentLoaded", () => { if (P && P.data) uiSync(); });
document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#askX")) setTimeout(tgSync, 0); });
