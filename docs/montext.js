"use strict";
/* ============ Missing monster text ============
   For some monsters aidedd.org only lists the names of the abilities ("Eye Rays.") without their text.
   Here you add that text yourself, or copy it from another monster in your compendium with the same ability.
   Stored per monster on this device (and synced), so it shows everywhere and survives a new import.
   S.monText = { _updated, mons: { "beholder|2024": { "Eye Rays": "text…" } } } */
async function loadMonText() { S.monText = (await DDB.get("montext")) || { mons: {} }; S.monText.mons ||= {}; }
async function saveMonText() { S.monText._updated = Date.now(); await DDB.set("montext", S.monText); GitSync.soon(); }

const MT_BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|TABLE|TBODY|TR|TD|TH|HR|SECTION|BLOCKQUOTE)$/;
const mtTpl = html => { const d = document.createElement("template"); d.innerHTML = html; const w = document.createElement("div"); w.appendChild(d.content); return w; };
// the lines a reader sees below the first section heading: { text, nodes }
function mtLines(root) {
  const out = []; let cur = null, started = false;
  const end = () => { if (cur) { cur.text = cur.nodes.map(n => n.nodeValue).join("").replace(/\s+/g, " ").replace(/\s+([.,;:])/g, "$1").trim(); if (cur.text) out.push(cur); } cur = null; };
  (function walk(el) {
    el.childNodes.forEach(n => {
      if (n.nodeType === 3) { if (started) (cur ||= { nodes: [] }).nodes.push(n); return; }
      if (n.nodeType !== 1) return;
      if (n.nodeName === "BR") return end();
      if (n.matches("h2,h3,h4,.rub")) { end(); started = true; out.push({ text: n.textContent.trim(), nodes: [], head: true }); return; }
      const b = MT_BLOCK.test(n.nodeName); if (b) end(); walk(n); if (b) end();
    });
  })(root);
  end(); return out;
}
// a line that is only an ability name, e.g. "Legendary Resistance (3/Day, or 4/Day in Lair)."
function mtBare(l) {
  if (l.head || l.text.length > 90 || !/\.$/.test(l.text)) return "";
  const name = l.text.slice(0, -1), core = name.replace(/\([^)]*\)/g, "").trim();
  if (!core || /[.:;!?]/.test(core) || core.split(/\s+/).length > 7 || !/^[A-Z]/.test(core)) return "";
  return core.split(/\s+/).every(w => w.length < 4 || !/^[a-z]/.test(w)) ? name : "";
}
const mtBase = name => name.replace(/\([^)]*\)/g, "").trim();
const mtLabel = l => { const m = l.match(/^((?:\d+(?:[-–]\d+)?:\s*)?[A-Z][^.:]{1,60})\.(\s|$)/); return m ? `<strong><em>${esc(m[1])}</em></strong>.${esc(l.slice(m[1].length + 1))}` : esc(l); };
function mtInsert(line, name, text) {
  const rows = text.split("\n").map(x => x.trim()).filter(Boolean);
  const html = [`<strong><em>${esc(name)}</em></strong>. ${esc(rows[0] || "")}`, ...rows.slice(1).map(mtLabel)];
  const solid = line.nodes.filter(n => n.nodeValue.trim());
  const tops = [...new Set(solid.map(n => { let t = n; while (t.parentElement?.parentElement && !MT_BLOCK.test(t.parentElement.nodeName) && !t.parentElement.querySelector("br,p,div")) t = t.parentElement; return t; }))];
  const par = tops[0].parentElement, whole = par.closest("p");
  if (whole && mtLines(mtTpl("<h2>x</h2>" + whole.outerHTML)).length > 2 || (whole && whole !== par)) {   // several lines in one paragraph: stay inline
    const s = document.createElement("span"); s.innerHTML = html.join("<br>"); tops[0].replaceWith(s); tops.slice(1).forEach(t => t.remove()); return;
  }
  const f = mtTpl(html.map(h => `<p>${h}</p>`).join(""));
  if (whole) return whole.replaceWith(...f.childNodes);
  const br = tops[tops.length - 1].nextSibling;
  tops[0].replaceWith(...f.childNodes); tops.slice(1).forEach(t => t.remove());
  if (br && br.nodeName === "BR") br.remove();
}
const MT_CACHE = new Map();
// the stat block of an imported monster with your text filled in: { html, names (without text on aidedd), left (still empty) }
function monFill(ref) {
  const blk = S.mon.blocks?.[ref]; if (typeof blk !== "string") return { html: blk, names: [], left: 0 };
  const mine = S.monText?.mons[ref] || {}, key = ref + "\u0000" + JSON.stringify(mine) + "\u0000" + blk.length;
  if (MT_CACHE.has(key)) return MT_CACHE.get(key);
  let r = { html: blk, names: [], left: 0 };
  try {
    const root = mtTpl(blk), bare = mtLines(root).map(l => [l, mtBare(l)]).filter(x => x[1]);
    r.names = bare.map(x => x[1]); r.left = bare.filter(x => !mine[x[1]]).length;
    if (r.left < bare.length) { bare.forEach(([l, n]) => { if (mine[n]) mtInsert(l, n, mine[n]); }); r.html = root.innerHTML; }
  } catch (e) { console.warn("missing text", e); }
  if (MT_CACHE.size > 300) MT_CACHE.clear();
  MT_CACHE.set(key, r); return r;
}
function monTextLink(ref) {
  const f = monFill(ref); if (!f.names.length) return "";
  return `<div class="mtbar"><button class="small ${f.left ? "" : "ghost"}" data-act="monText" data-k="${esc(ref)}">✎ ${f.left ? `Add missing text (${f.left})` : "Edit added text"}</button>${f.left ? ` <span class="small">aidedd.org only lists the names of these abilities.</span>` : ""}</div>`;
}
// other monsters that have this ability with its text; the closest kind of creature first
function mtSources(ref, name) {
  const me = S.mon.byKey[ref] || {}, base = mtBase(name), kin = m => (norm(m.type).includes(norm(me.name)) || norm(m.name).includes(norm(me.name)) ? 4 : 0) + (norm(m.type).split(" ")[0] === norm(me.type).split(" ")[0] ? 1 : 0) + (m.ed === me.ed ? 2 : 0);
  const cr = m => { const [a, b] = String(m.cr || 0).split("/"); return b ? a / b : +a || 0; };
  return (S.mon.list || []).filter(m => monKey(m) !== ref && String(S.mon.blocks[monKey(m)] || "").includes(base))
    .sort((a, b) => kin(b) - kin(a) || Math.abs(cr(a) - cr(me)) - Math.abs(cr(b) - cr(me)))
    .slice(0, 40).filter(m => mtTake(monKey(m), name)).slice(0, 12);
}
function mtTake(ref, name) {
  const html = monFill(ref).html; if (typeof html !== "string") return "";
  const ls = mtLines(mtTpl(html)), base = mtBase(name) + ".", i = ls.findIndex(l => !l.head && l.text.replace(/\s*\([^)]*\)/, "").startsWith(base) && !mtBare(l));
  if (i < 0) return "";
  const out = [ls[i].text.replace(/^[^.(]*(\([^)]*\))?\.\s*/, "")];
  for (let j = i + 1; j < ls.length && !ls[j].head && /^\d+([-–]\d+)?:\s/.test(ls[j].text); j++) out.push(ls[j].text);
  return out.join("\n");
}
// one pasted stat block -> the text of each ability in `names`
function mtSplit(text, names) {
  const HEAD = /^(traits|actions|bonus actions|reactions|legendary actions|lair actions|lair effects|regional effects|habitat|treasure|source)\b\s*:?\s*[^.]{0,40}$|^(legendary action uses|legendary resistances?:|habitat:|treasure:|source:)/i;
  const START = /^(?:\d+(?:[-–]\d+)?\s*[:.)]?\s+)?[A-Z][A-Za-z'’ -]{1,50}(?:\s*\([^)]*\))?\.(?:\s|$)/;
  const key = s => norm(mtBase(s)), want = new Map(names.map(n => [key(n), n])), out = {}; let cur = null;
  for (let l of text.replace(/\u00a0/g, " ").split("\n")) {
    l = l.replace(/^[\s•*\-–]+(?=[A-Z\d])/, "").replace(/\s+/g, " ").trim(); if (!l) continue;
    if (HEAD.test(l)) { cur = null; continue; }
    const m = l.match(/^([A-Z][^.:]{0,60}?(?:\s*\([^)]*\))?)\s*\.(?:\s+|$)(.*)$/), n = m && want.get(key(m[1]));
    if (n && !out[n]) { cur = n; out[n] = m[2] ? [m[2]] : []; continue; }
    if (!cur) continue;
    l = l.replace(/^(\d+(?:[-–]\d+)?)\s*[.)]?\s+(?=[A-Z][A-Za-z'’ -]{1,40}\.)/, "$1: ");
    if (START.test(l) || /^\d+(?:[-–]\d+)?:\s/.test(l) || !out[cur].length) out[cur].push(l); else out[cur][out[cur].length - 1] += " " + l;   // a wrapped line belongs to the one before
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v.length).map(([k, v]) => [k, v.join("\n")]));
}
function mtRead() { const d = S.modal.d; document.querySelectorAll("[data-mt]").forEach(t => d[S.modal.names[+t.dataset.mt]] = t.value); }
MODALS.montext = () => {
  const { ref, names, d, src } = S.modal, me = S.mon.byKey[ref] || {};
  return `<h2>${esc(me.name || "Monster")}: missing text</h2>
    <p class="small">Type or paste the text from your own book, or copy it from another monster with the same ability and adjust the numbers. It is saved for this monster in all scenarios.</p>
    <details class="small" ${Object.keys(d).length ? "" : "open"}><summary><b>Paste everything at once</b></summary><textarea id="mt_all" style="width:100%;min-height:90px;margin-top:6px;font-size:13px" placeholder="Paste the whole stat block here. The app sorts it into the abilities below."></textarea><button class="small" data-act="mtSort">Sort into the boxes</button></details>
    ${names.map((n, i) => `<div style="margin-top:12px"><div class="row"><b>${esc(n)}</b>${src[i].length ? `<select class="right" id="mt_src${i}">${src[i].map(m => `<option value="${esc(monKey(m))}">${esc(m.name)}${m.cr ? " (CR " + esc(m.cr) + ")" : ""}${m.ed !== me.ed ? " · " + esc(m.ed) : ""}</option>`).join("")}</select><button class="small ghost" data-act="mtCopy" data-i="${i}">Copy text</button>` : ""}</div>
      <textarea data-mt="${i}" style="width:100%;min-height:${/\n/.test(d[n] || "") ? 220 : 62}px;margin-top:4px;font-size:13px" placeholder="One line per paragraph. Numbered entries like “1: Name. text” get a bold name.">${esc(d[n] || "")}</textarea></div>`).join("")}
    <div class="foot"><button class="ghost" data-act="closeModal">Cancel</button><button data-act="mtSave">Save</button></div>`;
};
Object.assign(ACT, {
  monText: (el, e) => { e?.stopPropagation?.(); const ref = el.dataset.k, names = [...new Set(monFill(ref).names)]; S.modal = { type: "montext", ref, names, d: { ...(S.monText.mons[ref] || {}) }, src: names.map(n => mtSources(ref, n)) }; renderModal(); },
  mtCopy: el => {
    mtRead(); const i = +el.dataset.i, n = S.modal.names[i], from = $("#mt_src" + i).value, a = S.mon.byKey[from]?.name || "", b = S.mon.byKey[S.modal.ref]?.name || "";
    if ((S.modal.d[n] || "").trim() && !confirm("Replace the text that is already there?")) return;
    S.modal.d[n] = mtTake(from, n).replace(new RegExp("\\b" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi"), b.toLowerCase());
    renderModal(); toast("Copied from " + a + ". Check the numbers.");
  },
  mtSort: () => {
    mtRead(); const got = mtSplit($("#mt_all").value, S.modal.names), n = Object.keys(got).length;
    if (!n) return toast("None of these abilities found in the text");
    if (Object.keys(got).some(k => (S.modal.d[k] || "").trim()) && !confirm("Replace the text that is already there?")) return;
    Object.assign(S.modal.d, got); renderModal(); toast(`${n} of ${S.modal.names.length} abilities filled in. Check them, then Save.`);
  },
  mtSave: async () => {
    mtRead(); const o = {}; for (const [k, v] of Object.entries(S.modal.d)) if (v.trim()) o[k] = v.trim();
    if (Object.keys(o).length) S.monText.mons[S.modal.ref] = o; else delete S.monText.mons[S.modal.ref];
    await saveMonText(); S.modal = null; renderModal(); render(); toast("Saved");
  }
});
