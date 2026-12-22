/* Hide controls: one "Map only" switch for every block, and a hide toggle on each block. */
(() => {
  const KEY = "citylens.hidden.v1";
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {} };
  const NAMES = { legendDock: "Legend", warpDock: "Map shape", timeDock: "Year", card: "Details", panel: "Panel" };
  const label = (el) => NAMES[el.id] || (el.querySelector("h3,.dock-h span,h2")?.textContent || "").trim().slice(0, 22) || "block";
  function wrap(el, id) {
    if (!el || el.dataset.blk) return; el.dataset.blk = id;
    const b = document.createElement("button"); b.type = "button"; b.className = "blkx";
    const paint = () => { const m = el.classList.contains("min"); b.textContent = m ? "＋ " + label(el) : "–"; b.title = m ? "Show this block" : "Hide this block"; b.setAttribute("aria-expanded", String(!m)); };
    b.onclick = (e) => { e.stopPropagation(); el.classList.toggle("min"); saved[id] = el.classList.contains("min"); save(); paint(); };
    el.classList.toggle("min", !!saved[id]); el.prepend(b); paint();
  }
  function scan() {
    document.querySelectorAll(".dock").forEach((d) => wrap(d, d.id));
    document.querySelectorAll("#body section[id]").forEach((s) => wrap(s, s.id));
  }
  const btn = document.createElement("button"); btn.id = "mapOnly"; btn.className = "tbtn txt"; btn.type = "button";
  btn.title = "Hide every block and show only the map (press H)";
  const fab = document.createElement("button"); fab.id = "mapOnlyFab"; fab.type = "button"; fab.textContent = "Show panels"; fab.hidden = true;
  const set = (on) => { document.body.classList.toggle("maponly", on); btn.textContent = on ? "Show panels" : "Map only"; fab.hidden = !on; fab.textContent = on ? "Show panels" : "Map only"; btn.setAttribute("aria-pressed", String(on)); saved._map = on; save(); if (window.requestDraw) requestDraw(); };
  btn.onclick = fab.onclick = () => set(!document.body.classList.contains("maponly"));
  document.addEventListener("keydown", (e) => { if ((e.key === "h" || e.key === "H") && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey) set(!document.body.classList.contains("maponly")); });
  const share = document.getElementById("shareBtn"); share ? share.before(btn) : document.querySelector("#top")?.append(btn);
  document.body.append(fab); set(!!saved._map);
  scan(); new MutationObserver(scan).observe(document.getElementById("body") || document.body, { childList: true, subtree: true });
})();
