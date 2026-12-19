/* Coverage block at the top of the Data points menu: what exists for the open city, how good it is, and when it was last changed.
   Data: data/capabilities.json (what exists), data/layer_dates.json (last change, curated vs OSM), data/news.json (items). */
const CV = { cap: null, dates: null };
async function cvLoad() { if (CV.cap) return; try { CV.cap = (await getJSON("data/capabilities.json")).cities; } catch (e) { CV.cap = {}; } try { CV.dates = (await getJSON("data/layer_dates.json")).cities; } catch (e) { CV.dates = {}; } }
async function cvRender() {
  const box = $("dataList"); if (!box || !S.meta) return; await cvLoad(); const k = S.meta.key, c = CV.cap[k], d = CV.dates[k] || {}; if (!c) return;
  const old = $("cvBlock"); if (old) old.remove();
  const nw = typeof NW !== "undefined" && NW.data && NW.data.cities[k] ? NW.data.cities[k].items.length : 0, dt = (v) => (v ? ` <small>· ${v}</small>` : "");
  const rows = [
    ["Rent areas", c.rent ? (c.rent_areas > 40 ? "yes" : "part") : "none", c.rent ? `${c.rent_areas} areas, ${(c.rent_years || []).join(", ")}` : "no rent data", d.rent],
    ["Listings and societies", c.listings ? "yes" : "none", c.listings ? `listings${c.societies ? `, ${c.societies} societies` : ", no societies"}` : "none", d.listings],
    ["Price model", c.model ? (c.model_r2 >= 0.4 ? "yes" : "part") : "none", c.model ? `honest R² ${c.model_r2}, a ranking guide` : "none: no rent data to fit", null],
    ["Corridors", d.corridors_curated ? "yes" : c.corridors ? "part" : "none", c.corridors ? `${d.corridors_curated || 0} curated, ${d.corridors_osm || 0} road bands (OSM)` : "none", d.corridors],
    ["Metro", c.metro ? "yes" : "none", c.metro ? "lines and stations" : "no metro in this city", d.metro],
    ["Wards", c.wards ? "yes" : "none", c.wards ? "boundaries" : "none", d.wards],
    ["Slums", c.slums ? (d.slums_licence === "ODbL-1.0" ? "part" : "yes") : (d.slum_counts ? "part" : "none"), (c.slums ? (d.slums_licence === "ODbL-1.0" ? "few OSM-tagged polygons (lower bound)" : "official polygons") : "no polygons") + (d.slum_counts ? "; official ward counts (tables)" : ""), d.slums || d.slum_counts],
    ["News", nw ? "yes" : "part", nw ? `${nw} items` : "updates daily", NW && NW.data ? NW.data.updated : null]];
  const dot = { yes: "●", part: "◐", none: "○" }, col = { yes: "#3fa66b", part: "#e0a030", none: "#8892a6" };
  const el = document.createElement("div"); el.id = "cvBlock"; el.className = "cvb";
  el.innerHTML = `<div class="pop-h">Coverage · ${S.meta.name}</div>` + rows.map((r) => `<div class="cvr"><i style="color:${col[r[1]]}" title="${r[1]}">${dot[r[1]]}</i><span>${r[0]}</span><em>${r[2]}${dt(r[3])}</em></div>`).join("") + `<small class="cvn">● good · ◐ partial or approximate · ○ none. Dates are the last change to that layer's file.</small>`;
  box.before(el);
}
const cvOrig = loadCity; loadCity = async function () { const r = await cvOrig.apply(this, arguments); setTimeout(cvRender, 800); return r; };
document.addEventListener("click", (e) => { if (e.target && e.target.closest && e.target.closest("#dataBtn")) setTimeout(cvRender, 50); });
