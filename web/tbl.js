/* Generic sortable data-table modal with filter and CSV download. Used by Ask; showTable({title, subtitle, cols, rows, note, filename}). */
const TBL = { rows: [], cols: [], sort: null, dir: -1, q: "" };
const tblFmt = (c, v) => {
  if (v === null || v === undefined || v === "") return "–";
  if (c.type === "money") return "₹" + Math.round(v).toLocaleString("en-IN");
  if (c.type === "pct") return (v >= 0 ? "+" : "") + (v * 100).toFixed(c.dp ?? 0) + "%";
  if (c.type === "num") return Number(v).toLocaleString("en-IN", { maximumFractionDigits: c.dp ?? 2 });
  return String(v);
};
function tblBody() {
  const q = TBL.q.trim().toLowerCase(); let rows = TBL.rows.filter((r) => !q || TBL.cols.some((c) => String(r[c.key] ?? "").toLowerCase().includes(q)));
  if (TBL.sort) { const k = TBL.sort; rows = rows.slice().sort((a, b) => { const x = a[k], y = b[k]; if (x == null) return 1; if (y == null) return -1; return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * TBL.dir; }); }
  $("tblBody").innerHTML = rows.slice(0, 600).map((r) => `<tr>${TBL.cols.map((c) => `<td class="${c.type && c.type !== "text" ? "n" : ""}">${tblFmt(c, r[c.key]).replace(/</g, "&lt;")}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${TBL.cols.length}">Nothing matches.</td></tr>`;
  $("tblCount").textContent = rows.length + " row" + (rows.length === 1 ? "" : "s") + (rows.length > 600 ? " (first 600 shown; the CSV has all)" : "");
}
function tblHead() {
  $("tblHead").innerHTML = `<tr>${TBL.cols.map((c) => `<th data-k="${c.key}" class="${c.type && c.type !== "text" ? "n" : ""}" tabindex="0" aria-sort="${TBL.sort === c.key ? (TBL.dir > 0 ? "ascending" : "descending") : "none"}">${c.label}${TBL.sort === c.key ? (TBL.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr>`;
  $("tblHead").querySelectorAll("th").forEach((th) => { const go = () => { if (TBL.sort === th.dataset.k) TBL.dir = -TBL.dir; else { TBL.sort = th.dataset.k; TBL.dir = -1; } tblHead(); tblBody(); }; th.onclick = go; th.onkeydown = (e) => { if (e.key === "Enter") go(); }; });
}
function tblCSV() {
  const esc = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [TBL.cols.map((c) => esc(c.label)).join(","), ...TBL.rows.map((r) => TBL.cols.map((c) => esc(r[c.key])).join(","))].join("\n") + (TBL.note ? "\n\n" + esc("Note: " + TBL.note) : "");
}
function showTable(t) {
  Object.assign(TBL, { rows: t.rows, cols: t.cols, sort: t.sort || null, dir: t.dir || -1, q: "", note: t.note || "", filename: t.filename || "citylens-table" });
  let m = $("tblModal");
  if (!m) {
    m = document.createElement("div"); m.id = "tblModal"; m.className = "tblm"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-labelledby", "tblTitle");
    m.innerHTML = `<div class="tblbox"><div class="tblh"><div><h3 id="tblTitle"></h3><p id="tblSub"></p></div><button id="tblX" class="tbtn round" aria-label="Close table">×</button></div>
      <div class="tblbar"><input id="tblQ" type="search" placeholder="Filter rows…" aria-label="Filter rows"><span id="tblCount"></span><button id="tblCsv" class="tbtn txt">Download CSV</button></div>
      <div class="tblscroll"><table><thead id="tblHead"></thead><tbody id="tblBody"></tbody></table></div><p id="tblNote" class="tblnote"></p></div>`;
    document.body.appendChild(m);
    $("tblX").onclick = () => { m.hidden = true; }; m.onclick = (e) => { if (e.target === m) m.hidden = true; };
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !m.hidden) m.hidden = true; });
    $("tblQ").oninput = (e) => { TBL.q = e.target.value; tblBody(); };
    $("tblCsv").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([tblCSV()], { type: "text/csv" })); a.download = TBL.filename + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  }
  $("tblTitle").textContent = t.title; $("tblSub").textContent = t.subtitle || ""; $("tblNote").textContent = t.note || ""; $("tblQ").value = ""; m.hidden = false; tblHead(); tblBody(); $("tblQ").focus();
}
