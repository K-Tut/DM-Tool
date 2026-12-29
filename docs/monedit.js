"use strict";
/* ============ Custom / edited monsters: same look as the imported stat blocks + editor with live preview ============
   custom = { name, size, type, cr, ac, hp, speed, init, ab: { str: { s: 16, save: "+3" }, … }, text, v: 2 }
   (save empty = same as the modifier). Older copies have no v/ab: what is missing is read from their text or the original monster. */
const ME_SECT = /^(traits|actions|bonus actions|reactions|legendary actions|mythic actions|lair actions|regional effects)$/i;
const ME_LABEL = /^(Skills|Saving Throws|Senses|Languages|CR|Challenge|Immunities|Resistances|Vulnerabilities|Gear|Damage Immunities|Damage Resistances|Damage Vulnerabilities|Condition Immunities|Proficiency Bonus)\b(?!\.)/;
const ME_HEAD = /^(AC|Armor Class|HP|Hit Points|Speed|Initiative)\b(?!\.)/;
const meMod = s => { const n = parseInt(s); return isNaN(n) ? "" : sgn(Math.floor((n - 10) / 2)); };
const meSigned = v => { const t = normMod(v ?? "").trim(); return /^\d+$/.test(t) ? "+" + t : t; };
function meAb(p) { const o = {}; AB_KEYS.forEach(k => { const a = p.ab[k], sv = a.save || ""; o[k] = { s: +a.s, save: sv && sv !== meMod(a.s) ? sv : "" }; }); return o; }
// text -> { init, ab, head: {ac,hp,speed}, meta: lines like "Skills …", body: the rest }
function meParts(text) {
  let lines = String(text || "").split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = { init: "", ab: null, head: {}, meta: [], body: [] };
  let best = null;   // the shortest run of lines with all six ability scores
  if (abParse(lines.join(" "))) for (let i = 0; i < lines.length; i++) { let t = ""; for (let j = i; j < Math.min(lines.length, i + 40); j++) { t += " " + lines[j]; const p = abParse(t); if (p) { if (!best || j - i <= best.j - best.i) best = { i, j, p }; break; } } }
  if (best) { out.ab = meAb(best.p); let i = best.i; while (i > 0 && /^((MOD|SAVE)\s*)+$/i.test(lines[i - 1])) i--; lines.splice(i, best.j - i + 1); }
  const first = lines.findIndex(l => ME_SECT.test(l)), top = first < 0 ? lines.length : first;
  lines.forEach((l, i) => {
    if (i < top && ME_HEAD.test(l)) {
      const parts = l.replace(/([\d).])(?=(Armor Class|Initiative|Hit Points|AC|HP|Speed)\b)/g, "$1 ").split(/\b(Armor Class|Initiative|Hit Points|AC|HP|Speed)\b/);
      for (let k = 1; k < parts.length; k += 2) { const v = parts[k + 1].replace(/^[\s:]+|[\s,;·]+$/g, ""), n = { "Armor Class": "ac", AC: "ac", "Hit Points": "hp", HP: "hp", Speed: "speed" }[parts[k]]; if (n) out.head[n] ||= v; else out.init ||= v; }
    } else if (i < top && ME_LABEL.test(l)) out.meta.push(l);
    else out.body.push(l);
  });
  return out;
}
// everything that can be edited, for an imported monster (its cleaned-up stat block) or an older copy
function meFromHtml(html, name) {
  const w = document.createElement("div"); w.innerHTML = html;
  try { fixStatBlock(w, name); } catch (e) { }
  let ab = null; const t24 = w.querySelector("table.abil24"), a14 = w.querySelector(".abil14");
  if (t24) { const sc = [...t24.querySelectorAll("td.sc")], md = [...t24.querySelectorAll("td.md")]; ab = {}; AB_SHOW.forEach((k, i) => { const s = +sc[i].textContent, sv = md[i + 6].textContent.trim(); ab[k] = { s, save: sv !== meMod(s) ? sv : "" }; }); }
  else if (a14) { const p = abParse(spacedText(a14)); if (p) ab = meAb(p); }
  (t24 || a14)?.replaceWith(document.createElement("hr"));
  w.querySelectorAll("h1,.type,img,script,style").forEach(x => x.remove());
  w.insertAdjacentHTML("afterbegin", "<h2>x</h2>");   // mtLines reads from the first heading on
  const p = meParts(mtLines(w).slice(1).map(l => l.text).join("\n")); p.ab ||= ab; return p;
}
function meFields(sm) {
  const e = monEntry(sm), c = sm.custom || {}, blk = e ? monFill(sm.ref).html : null;
  const p = typeof blk === "string" ? meFromHtml(blk, monName(sm)) : meParts(Array.isArray(blk) ? blk.join("\n") : c.text);
  if (!e && !c.v) meOld(c, p);
  const cr = monCr(sm); if (cr) p.meta = p.meta.filter(l => !/^(CR|Challenge)\b/.test(l));
  return { name: monName(sm), size: c.size || e?.size || "", type: c.type || [e?.type, e?.align].filter(Boolean).join(", "), cr, ac: c.ac || e?.ac || p.head.ac || "", hp: c.hp || e?.hp || p.head.hp || "", speed: c.speed || e?.speed || p.head.speed || "",
    init: c.init || p.init, ab: c.ab || p.ab || {}, text: [...p.meta, ...p.body].join("\n"), v: 2 };
}
// copies made before this version lost the ability scores, skills, senses…: take them from the original
function meOld(c, p) {
  const blk = c.imgRef ? monFill(c.imgRef).html : null; if (typeof blk !== "string") return;
  const o = meFromHtml(blk, ""); p.ab ||= o.ab; if (!p.meta.length) p.meta = o.meta; if (!p.init || !/^[+−–-]?\d+( \(\d+\))?$/.test(p.init)) p.init = o.init;
}
function customBlock(c, name) {   // the stat block's inside, in the same structure as the imported ones
  const p = meParts(c.text); if (!c.v) meOld(c, p);
  const f = { ac: c.ac || p.head.ac, hp: c.hp || p.head.hp, speed: c.speed || p.head.speed, init: c.init || p.init }, ab = c.ab || p.ab;
  const L = (l, v) => `<strong>${l}</strong> ${esc(v)}`, type = [c.size, c.type].filter(Boolean).join(" ");
  const has = ab && AB_KEYS.some(k => ab[k]?.s), full = {};
  if (has) AB_KEYS.forEach(k => { const s = ab[k]?.s || 10, m = meMod(s); full[k] = { s, mod: m, save: meSigned(ab[k]?.save) || m }; });
  const xp = XP_BY_CR[String(c.cr || "").trim()], cr = c.cr ? [`CR ${c.cr}${xp ? ` (XP ${String(xp).replace(/\B(?=(\d{3})+$)/g, " ")}; PB ${sgn(crPb(String(c.cr).trim()))})` : ""}`] : [];
  const meta = [...p.meta.filter(l => !(c.cr && /^(CR|Challenge)\b/.test(l))), ...cr];
  const body = p.body.filter((l, i) => !(i === 0 && norm(l) === norm(name)));
  const row1 = [f.ac && L("AC", f.ac), f.init && (f.ac ? `<span class="sbinit">${L("Initiative", f.init)}</span>` : L("Initiative", f.init))].filter(Boolean).join("");
  const head = [row1, f.hp && L("HP", f.hp), f.speed && L("Speed", f.speed)].filter(Boolean).map(x => `<p>${x}</p>`).join("");
  return `<h1>${esc(name)}</h1>${type ? `<div class="type">${esc(type)}</div>` : ""}<hr>${head ? `<div class="sbhead">${head}</div><hr>` : ""}${has ? abHtml({ ed: "24", ab: full }, name) + "<hr>" : ""}
    ${meta.length ? `<div class="red">${meta.map(l => { const m = l.match(ME_LABEL); return m ? `<strong>${esc(m[0])}</strong>${esc(l.slice(m[0].length))}` : esc(l); }).join("<br>")}</div>` : ""}
    ${body.map(l => ME_SECT.test(l) ? `<div class="rub">${esc(l)}</div>` : `<p>${mtLabel(l).replace(/^(<strong><em>.*?<\/em><\/strong>\.)(.*?)$/, (m, a, b) => a + meItal(b))}</p>`).join("")}`;
}
// "Melee Attack Roll:", "Failure:" … in italics like the original
const meItal = t => t.replace(/\b((?:Melee or Ranged|Melee|Ranged) Attack Roll|(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw|(?:First |Second )?Failure(?: or Success)?|Success|Hit or Miss|Hit|Miss|Trigger|Response)(?=:|—)/g, "<em>$1</em>");

// ---------- editor ----------
MODALS.editmon = () => {
  const d = S.modal.d, sp = S.spells.list || [], q = norm(S.ui.spEdQ || ""), prev = !!S.modal.showPrev;
  const res = q ? sp.filter(s => norm(s.name).includes(q)).slice(0, 40) : [];
  const groups = {}; (d.spells || []).forEach((s, i) => (groups[s.freq] ||= []).push([s, i]));
  const F = (id, l, v, ph = "", a = "") => `<label class="${a}">${l}<br><input id="em_${id}" value="${esc(v || "")}" placeholder="${esc(ph)}"></label>`, L = k => cap(k);
  return `<h2>${S.modal.copy ? "Edit monster (saved as a copy)" : "Edit custom monster"}</h2>
    <div class="emtabs"><button class="small ${prev ? "ghost" : ""}" data-act="emTab">✎ Edit</button><button class="small ${prev ? "" : "ghost"}" data-act="emTab" data-p="1">👁 Preview</button></div>
    <div class="emgrid ${prev ? "showprev" : ""}"><div class="emform">
    ${crBar()}
    <div class="emfields">${F("name", "Name", d.name, "", "w4")}${F("size", "Size", d.size, "", "w2")}${F("type", "Type, alignment", d.type, "", "w3")}${F("cr", "CR", d.cr)}
      ${F("ac", "AC", d.ac, "", "h")}${F("init", "Initiative", d.init, "+2 (12)", "h")}${F("hp", "HP", d.hp, "e.g. 136 (16d10 + 48)", "w2 h")}${F("speed", "Speed", d.speed, "30 ft.", "w2 h")}</div>
    <table class="emab"><tr><th></th>${AB_SHOW.map(k => `<th>${L(k)}</th>`).join("")}</tr>
      <tr><th>Score</th>${AB_SHOW.map(k => `<td><input id="em_s_${k}" type="number" inputmode="numeric" min="1" max="30" value="${esc(d.ab?.[k]?.s ?? "")}" aria-label="${ABN[k]} score"></td>`).join("")}</tr>
      <tr><th>Save</th>${AB_SHOW.map(k => `<td><input id="em_v_${k}" value="${esc(d.ab?.[k]?.save || "")}" placeholder="${esc(meMod(d.ab?.[k]?.s))}" aria-label="${ABN[k]} save"></td>`).join("")}</tr></table>
    <p class="small muted" style="margin:2px 0 8px">The modifier is worked out from the score. Leave a save empty if it is the same as the modifier.</p>
    <label>Skills, senses, traits and actions<br><textarea id="em_text" style="min-height:300px;font-size:13px">${esc(d.text || "")}</textarea></label>
    <p class="small muted" style="margin:2px 0 8px">One line per entry: “Skills Perception +6”, a heading like “Actions” on its own line, then “Name. text”.</p>
    <div class="row" style="margin:8px 0">${d.image || (d.imgRef && S.mon.byKey[d.imgRef]?.img) ? `<img src="${esc(d.image || monImgSrc({ custom: { imgRef: d.imgRef } }))}" referrerpolicy="no-referrer" style="width:72px;height:72px;object-fit:cover;object-position:top;border-radius:10px">` : `<span class="small muted">No picture</span>`}
      <button class="small ghost" data-act="emImg">🖼 Change picture</button>${d.image || d.imgRef ? `<button class="small ghost" data-act="emImgDel">Remove</button>` : ""}<span class="small muted">or copy a picture and press Ctrl+V</span></div>
    <h3 style="margin-top:12px">Spells</h3>
    <div class="row small"><label>Spell save DC <input id="em_dc" type="number" value="${esc(d.spellDc || "")}" style="width:60px"></label><label>Spell attack + <input id="em_atk" type="number" value="${esc(d.spellAtk || "")}" style="width:60px"></label></div>
    ${Object.entries(groups).map(([f, arr]) => `<div class="small" style="margin-top:4px"><b>${esc(f)}:</b> ${arr.map(([s, i]) => `<span class="chip">${esc(s.name)} <a href="#" data-act="emSpDel" data-i="${i}">✕</a></span>`).join("")}</div>`).join("") || '<p class="small muted">No spells yet.</p>'}
    <div class="row small" style="margin-top:6px"><input id="em_spq" placeholder="${sp.length ? `🔍 Search ${sp.length} spells…` : "Spell name (load the spell list on the start page to search)"}" value="${esc(S.ui.spEdQ || "")}" data-act-input="spEdQ" style="flex:1;min-width:160px">
      <select id="em_freq">${["At will", "1/day each", "2/day each", "3/day each", "Cantrips", "1st level", "2nd level", "3rd level", "4th level", "5th level", "6th level", "7th level", "8th level", "9th level"].map(f => `<option ${f === (S.ui.spFreq || "At will") ? "selected" : ""}>${f}</option>`).join("")}</select>
      ${sp.length ? "" : `<button class="small" data-act="emSpAddTyped">Add</button>`}</div>
    <div id="em_spres" class="spres">${spResults(res, d)}</div>
    </div><div class="emprev" id="em_prev">${statBlock({ name: d.name, custom: d })}</div></div>
    <div class="foot"><button class="ghost" data-act="closeModal">Cancel</button>${S.modal.copy ? "" : `<button class="ghost" data-act="emSave" data-copy="1">Save as copy</button>`}<button data-act="emSave">${S.modal.copy ? "Save as new monster" : "Save"}</button></div>`;
};
function readEditMon() {
  const d = S.modal.d, v = id => document.getElementById(id)?.value ?? "", ab = {};
  AB_KEYS.forEach(k => { const s = parseInt(v("em_s_" + k)); if (s) ab[k] = { s, save: v("em_v_" + k).trim() }; });
  Object.assign(d, { name: v("em_name").trim() || "Monster", size: v("em_size"), type: v("em_type"), cr: v("em_cr").trim(), ac: v("em_ac"), init: v("em_init").trim(), hp: v("em_hp"), speed: v("em_speed"), ab, text: v("em_text"), spellDc: v("em_dc"), spellAtk: v("em_atk"), v: 2 });
  S.ui.spFreq = v("em_freq") || S.ui.spFreq;
}
function openEditMon(sm) {
  const copy = !!sm.ref || !sm.custom;
  const d = copy ? { ...meFields(sm), spells: [], imgRef: monImgRef(sm) } : { ...clone(sm.custom), ...meFields(sm) };
  if (copy) d.name = monName(sm) + " (edited)";
  d.spells ||= [];
  S.ui.spEdQ = ""; S.modal = { type: "editmon", d, copy, id: sm.id }; renderModal();
}
ACT.emTab = el => { readEditMon(); S.modal.showPrev = !!el.dataset.p; renderModal(); };
let emT = null;
$("#modal").addEventListener("input", e => {
  if (S.modal?.type !== "editmon" || !/^em_/.test(e.target.id) || /^em_(spq|freq)$/.test(e.target.id)) return;
  if (e.target.id.startsWith("em_s_")) { const sv = document.getElementById("em_v_" + e.target.id.slice(5)); if (sv) sv.placeholder = meMod(e.target.value); }
  clearTimeout(emT); emT = setTimeout(() => { const box = $("#em_prev"); if (S.modal?.type !== "editmon" || !box) return; readEditMon(); if (SB_CACHE.size > 400) SB_CACHE.clear(); box.innerHTML = statBlock({ name: S.modal.d.name, custom: S.modal.d }); }, 200);
});
