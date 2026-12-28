/* Hide controls: one "Map only" switch for every block, and a hide toggle on each block. */
(() => {
  const KEY = "citylens.hidden.v3";
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {} };
  const NAMES = { legendDock: "Legend", mapCtl: "Map controls", card: "Details", panel: "Panel" };
  const label = (el) => NAMES[el.id] || (el.querySelector("h3,.dock-h span,h2")?.textContent || "").replace(/[–＋]/g, "").trim().slice(0, 22) || "block";
  const summ = () => { const t = document.getElementById("timeDock"), y = (((document.getElementById("pyearOut") || {}).textContent || "").match(/^\d{4}\*?/) || [""])[0], w = (document.getElementById("stretchOut") || {}).textContent; return " · " + [t && !t.hidden && y ? y : "", w ? "shape " + w : ""].filter(Boolean).join(" · "); };
  function wrap(el, id) {
    if (!el || el.querySelector(":scope > .blkx")) return; el.dataset.blk = id; const h3 = null;
    const b = document.createElement("button"); b.type = "button"; b.className = "blkx";
    const paint = () => { const m = el.classList.contains("min"); b.textContent = m ? "＋ " + label(el) + (id === "mapCtl" ? summ() : "") : "–"; b.title = m ? "Show this block" : "Hide this block"; b.setAttribute("aria-expanded", String(!m)); };
    b.onclick = (e) => { e.stopPropagation(); el.classList.toggle("min"); saved[id] = el.classList.contains("min"); save(); paint(); };
    if (saved[id] === undefined && id === "mapCtl") saved[id] = true;   // Map controls (year, view, map shape) start folded; the choice is remembered once made
    if (id === "mapCtl") for (const i of ["stretchOut", "pyearOut"]) { const o = document.getElementById(i); if (o) new MutationObserver(paint).observe(o, { childList: true, characterData: true, subtree: true }); }
    el.classList.toggle("min", !!saved[id]); if (h3) { b.classList.add("inl"); h3.append(b); } else el.prepend(b); paint();
  }
  function group(h3, secId) {   // one heading + the controls under it, up to the next heading
    if (h3.querySelector(".blkx")) return;
    const anchor = h3.parentElement.classList.contains("lab") ? h3.parentElement : h3, name = h3.textContent.trim().slice(0, 40), id = secId + "/" + name;
    const follow = () => { const out = []; for (let n = anchor.nextElementSibling; n && n.tagName !== "H3" && !n.querySelector(":scope > h3") && !n.querySelector(":scope > .blkx"); n = n.nextElementSibling) out.push(n); return out; };
    const b = document.createElement("button"); b.type = "button"; b.className = "blkx inl";
    const paint = () => { const hid = !!saved[id]; follow().forEach((n) => n.classList.toggle("blk-hid", hid)); b.textContent = hid ? "＋" : "–"; b.title = (hid ? "Show " : "Hide ") + name.toLowerCase(); b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", String(!hid)); };
    b.onclick = (e) => { e.stopPropagation(); saved[id] = !saved[id]; save(); paint(); };
    h3.append(b); paint();
  }
  function scan() {
    document.querySelectorAll(".dock").forEach((d) => wrap(d, d.id));
    document.querySelectorAll("#body section[id]").forEach((s) => s.querySelectorAll(":scope > h3, :scope > .lab > h3").forEach((h) => group(h, s.id)));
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
