/* Expandable ranked lists: every list shows its top rows and a "Show all N" toggle that expands to every area. The state is remembered per list while the page is open. */
const LM = { open: {} };
const lmLimit = (id, dflt) => (LM.open[id] ? 1e9 : dflt);
function lmBar(id, total, dflt, rerender, noun) {
  const ol = document.getElementById(id); if (!ol) return; let b = document.getElementById(id + "More");
  if (total <= dflt) { if (b) b.hidden = true; return; }
  if (!b) { b = document.createElement("button"); b.id = id + "More"; b.type = "button"; b.className = "lm-btn"; ol.after(b); }
  b.hidden = false; b.textContent = LM.open[id] ? "Show fewer ▴" : `Show all ${total} ${noun || "areas"} ▾`;
  b.onclick = () => { LM.open[id] = !LM.open[id]; rerender(); };
}
