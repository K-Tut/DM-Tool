"use strict";
/* ============ Adjust a monster to another CR ============
   Everything is scaled relative to the monster itself: new = old × curve(new CR) / curve(old CR), so a tough monster stays
   tough and a fragile one fragile. The curves come from the 286 monsters of the SRD 5.2 that are not dragons; they were
   checked with the dragons, which exist at four ages (CR) each.
     hit points          14 + 16.5·CR, above CR 20 +35 per CR (3 / 9 / 13 / 21 for CR 0 / 1/8 / 1/4 / 1/2)
     damage per attack   2 + 6.65·CR^0.56   (the number of attacks stays the same)
     damage with a save  6 + 1.65·CR        (breath weapons, auras …)
     ability modifier    +0.27 per CR       AC  +1 per 3 CR       proficiency bonus  2 + (CR−1)/4, rounded down
   Attack bonus and save DC follow from proficiency bonus + ability modifier, like in the rules.
   People (Humanoids) get one more attack from CR 2 and another from CR 6, and lose them on the way down (crAttacks). For beasts
   and other monsters that made the results worse, so they keep their number of attacks.
   Limit (crRange): 7 CR up or down, and at most about 5 times / a fifth of the typical hit points. A dragon that grows one age
   step moves 6 to 7 CR; in the low-CR control groups (bandit and captain, bears, wolves …) errors jump beyond 5 times. */
const CR_LIST = ["0", "1/8", "1/4", "1/2", ...Array.from({ length: 30 }, (_, i) => String(i + 1))];
const crVal = c => { const [a, b] = String(c).split("/"); return b ? a / b : +a; };
const crPb = c => 2 + Math.max(0, Math.floor((crVal(c) - 1) / 4));
const CR_CURVE = {   // fitted on the 286 SRD 5.2 monsters that are not dragons, checked against the dragons
  hp: c => ({ "0": 3, "1/8": 9, "1/4": 13, "1/2": 21 })[c] ?? 14 + 16.5 * +c + 18.5 * Math.max(0, +c - 20),
  hit: c => 2 + 6.65 * crVal(c) ** 0.56,     // damage of one attack, with the same number of attacks
  area: c => 6 + 1.65 * crVal(c),            // damage of effects with a saving throw (breath weapons, auras …)
  mod: c => 0.27 * crVal(c), ac: c => crVal(c) / 3
};
const CR_MAXHP = 5.3;
const crRange = from => CR_LIST.filter(c => { const r = CR_CURVE.hp(c) / CR_CURVE.hp(from); return Math.abs(crVal(c) - crVal(from)) <= 7 && r <= CR_MAXHP && r >= 1 / CR_MAXHP; });
const crOrigin = d => d.cr0 && d.crTo === String(d.cr || "").trim() ? d.cr0 : String(d.cr || "").trim();   // an adjusted copy keeps the limits of its original
const CR_HD = { tiny: 4, small: 6, medium: 8, large: 10, huge: 12, gargantuan: 20 };
const crInt = s => parseInt(String(s).replace(/[−–]/g, "-").replace(/\s/g, ""), 10);
const diceAvg = (n, d, z) => Math.max(1, Math.floor(n * (d + 1) / 2) + z);
const crDice = (n, d, z) => `${n}d${d}${z ? ` ${z > 0 ? "+" : "-"} ${Math.abs(z)}` : ""}`;
// dice whose average comes closest to the target; keeps the monster's own die unless that gets silly
function crFit(target, d, z) {
  const f = (die, zz) => { const n = Math.max(1, Math.round((target - zz) / ((die + 1) / 2))); return { n, d: die, z: zz, avg: diceAvg(n, die, zz) }; };
  let r = f(d, z);
  if (r.n === 1 && r.avg > target * 1.25) {   // too weak for this die: smaller die, then smaller bonus
    for (const die of [12, 10, 8, 6, 4].filter(x => x < d)) { const t = f(die, z); if (Math.abs(t.avg - target) < Math.abs(r.avg - target)) r = t; }
    for (let zz = z; r.avg > target * 1.25 && zz > 0;) { zz--; r = f(r.d, zz); }
  } else if (r.n > 12) for (const die of [6, 8, 10, 12].filter(x => x > d)) { r = f(die, z); if (r.n <= 12) break; }
  return r;
}
// fields of the editor (monedit.js) -> { d: scaled copy, log: ["HP 190 → 82", …] }
function scaleToCr(src, to) {
  const from = String(src.cr || "").trim(), d = clone(src), log = [];
  if (!CR_LIST.includes(from) || !CR_LIST.includes(to)) return null;
  if (from === to) return { d, log };
  const rat = k => CR_CURVE[k](to) / CR_CURVE[k](from), pb0 = crPb(from), pb1 = crPb(to), dPb = pb1 - pb0;
  const want = Math.round(CR_CURVE.mod(to) - CR_CURVE.mod(from)), hitR = rat("hit"), areaR = rat("area"), hpR = rat("hp");
  const ab = d.ab || {}, m0 = {}, dm = {}, hasAb = AB_KEYS.every(k => ab[k]?.s);
  AB_KEYS.forEach(k => { m0[k] = hasAb ? crInt(meMod(ab[k].s)) : 0; dm[k] = 0; });
  d.cr0 = crOrigin(src); d.crTo = d.cr = to; log.push(`CR ${from} → ${to}`); if (dPb) log.push(`Proficiency bonus ${sgn(pb0)} → ${sgn(pb1)}`);

  // which abilities carry the attacks and save DCs? those (and Con) go up or down
  const RX_HIT = /((?:Attack Roll|Weapon Attack|Spell Attack)[^:]{0,20}:\s*)([+−–-]\s?\d+)|([+−–-]\s?\d+)(\s*to hit)/gi, RX_DC = /\bDC(\s+)(\d+)(?!\s*(?:plus|or half))/g;
  const atkKeys = b => ["str", "dex", "cha", "int", "wis", "con"].filter(k => m0[k] + pb0 === b), dcKeys = n => ["con", "cha", "int", "wis", "str", "dex"].filter(k => 8 + pb0 + m0[k] === n);
  const used = new Set(["con"]), need = ks => { if (ks.length && !ks.some(k => used.has(k))) used.add(ks[0]); };
  const all = String(d.text || "");
  if (hasAb) {
    for (const m of all.matchAll(RX_HIT)) { const ks = atkKeys(crInt(m[2] || m[3])); if (ks.length && !ks.some(k => k !== "con" && used.has(k))) used.add(ks[0]); }
    for (const m of all.matchAll(RX_DC)) need(dcKeys(+m[2]));
    if (+d.spellDc) need(dcKeys(+d.spellDc));
    if (used.size === 1) used.add(m0.dex > m0.str ? "dex" : "str");
    used.forEach(k => { const s0 = ab[k].s, s1 = Math.max(Math.min(s0, 3), Math.min(Math.max(30, s0), s0 + 2 * want)); ab[k].s = s1; dm[k] = crInt(meMod(s1)) - m0[k]; if (s1 !== s0) log.push(`${ABN[k]} ${s0} → ${s1}`); });
    AB_KEYS.forEach(k => { if (ab[k].save) { const s = crInt(ab[k].save); if (!isNaN(s)) { const p = s - m0[k], n = m0[k] + dm[k] + p + (p > 0 ? dPb * Math.max(1, Math.round(p / pb0)) : 0); ab[k].save = sgn(n) === meMod(ab[k].s) ? "" : sgn(n); } } });
  }
  const shift = ks => { const k = hasAb && ks.find(x => used.has(x)); return dPb + (k ? dm[k] : want); };
  const plus = (v, k) => { const p = v - m0[k], t = p > 0 && pb0 ? Math.round(p / pb0) : 0; return v + dm[k] + t * dPb; };   // bonus with proficiency / expertise
  const newDc = n => Math.max(8, n + shift(dcKeys(n)));

  // armor class, hit points, initiative
  const ac0 = parseInt(d.ac), dAc = Math.round(CR_CURVE.ac(to) - CR_CURVE.ac(from));
  if (ac0) { const n = Math.max(Math.min(ac0, 10), Math.min(Math.max(25, ac0), ac0 + dAc)); d.ac = String(d.ac).replace(/\d+/, n); if (n !== ac0) log.push(`AC ${ac0} → ${n}`); }
  const hp0 = parseInt(d.hp);
  if (hp0) {
    const target = Math.max(1, hp0 * hpR), hd = String(d.hp).match(/(\d+)\s*d\s*(\d+)/);
    if (hd || hasAb) { const die = hd ? +hd[2] : CR_HD[norm(d.size).split(" ")[0]] || 8, con = hasAb ? m0.con + dm.con : 0, n = Math.max(1, Math.round(target / Math.max(1, (die + 1) / 2 + con))); d.hp = `${diceAvg(n, die, n * con)} (${crDice(n, die, n * con)})`; }
    else d.hp = String(Math.round(target));
    log.push(`HP ${hp0} → ${parseInt(d.hp)}`);
  }
  if (d.init) d.init = d.init.replace(/([+−–-]?\s?\d+)(\s*\()?(\d+)?/, (m, a, b, c) => { const n = hasAb ? plus(crInt(a), "dex") : crInt(a); return sgn(n) + (b ? b + (c ? 10 + n : "") : ""); });
  if (+d.spellDc) d.spellDc = String(newDc(+d.spellDc));
  if (+d.spellAtk) d.spellAtk = String(+d.spellAtk + shift(atkKeys(+d.spellAtk)));

  // skills, senses, traits and actions
  const SK = { athletics: "str", acrobatics: "dex", "sleight of hand": "dex", stealth: "dex", arcana: "int", history: "int", investigation: "int", nature: "int", religion: "int", "animal handling": "wis", insight: "wis", medicine: "wis", perception: "wis", survival: "wis", deception: "cha", intimidation: "cha", performance: "cha", persuasion: "cha" };
  let hits = "", dcs = "", dmgs = [];
  d.text = all.split("\n").map(line => {
    if (/^Skills\b(?!\.)/.test(line)) return hasAb ? line.replace(/([A-Z][A-Za-z ]+?)\s+([+−–-]\s?\d+)/g, (m, n, v) => { const k = SK[norm(n.replace(/^Skills\s+/, ""))]; return k ? `${n} ${sgn(plus(crInt(v), k))}` : m; }) : line;
    if (/^Saving Throws\b(?!\.)/.test(line)) return hasAb ? line.replace(/\b(Str|Dex|Con|Int|Wis|Cha)[a-z]*\s+([+−–-]\s?\d+)/g, (m, n, v) => `${n} ${sgn(plus(crInt(v), n.toLowerCase()))}`) : line;
    if (/^Senses\b(?!\.)/.test(line)) return hasAb ? line.replace(/(passive Perception\s+)(\d+)/i, (m, a, v) => a + (10 + plus(+v - 10, "wis"))) : line;
    if (/^Proficiency Bonus\b/.test(line)) return `Proficiency Bonus ${sgn(pb1)}`;
    if (ME_LABEL.test(line) || ME_SECT.test(line)) return line;
    let sh = null, first = true; const dmgR = !/(?:Attack Roll|Weapon Attack|Spell Attack)[^:]{0,20}:|to hit/i.test(line) && /\bDC\s+\d+/.test(line) ? areaR : hitR;   // change of the ability modifier inside this line's damage
    line = line.replace(RX_HIT, (m, a, b, c, e) => { const v = crInt(b || c), ks = atkKeys(v), s = shift(ks), n = v + s; sh ??= s - dPb; if (s) hits ||= `Attack ${sgn(v)} → ${sgn(n)}`; return b ? a + sgn(n) : sgn(n) + e; });
    line = line.replace(RX_DC, (m, sp, v) => { const n = newDc(+v); sh ??= n - +v - dPb; if (n !== +v) dcs ||= `Save DC ${v} → ${n}`; return "DC" + sp + n; });
    line = line.replace(/\b(\d+)(\s*\(\s*)(\d+)d(\d+)(?:\s*([+−–-])\s*(\d+))?(\s*\))(?!\s*(?:feet|foot|ft|rounds?|minutes?|hours?|days?|miles?|creatures?|targets?)\b)/gi, (m, av, o, n, die, sg, z, c, off, str) => {
      const heal = /^\s*(?:Temporary |temporary )?hit points/i.test(str.slice(off + m.length)), z0 = z ? (sg === "+" ? +z : -z) : 0;
      const z1 = z0 > 0 ? Math.max(0, z0 + (sh ?? (hasAb ? 0 : want))) : z0 < 0 ? Math.min(0, z0 + Math.max(0, sh || 0)) : 0;
      const r = crFit(Math.max(1, +av * (heal ? hpR : dmgR)), +die, z1);
      if (first && !heal && dmgs.length < 4) { first = false; const name = (line.match(/^(?:\d+(?:[-–]\d+)?:\s*)?([^.:(]{2,40})/) || [])[1]?.trim() || "Damage"; dmgs.push(`${name} ${av} → ${r.avg} damage`); }
      return `${r.avg}${o}${crDice(r.n, r.d, r.z)}${c}`;
    });
    // damage and healing without dice ("5 Fire damage", "regains 10 Hit Points")
    line = line.replace(/(^|[^\d(+−–-]\s?)\b(\d+)(\s+(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\s+damage)/gi, (m, a, v, t) => a + Math.max(1, Math.round(+v * dmgR)) + t);
    return line.replace(/(\bregains?\s+)(\d+)(\s+Hit Points)/gi, (m, a, v, t) => a + Math.max(1, Math.round(+v * hpR)) + t);
  }).join("\n");
  const at = crAttacks(d.text, d.type, from, to, src.name || "monster"); d.text = at.text; if (at.log) log.push(at.log);
  if (hits) log.push(hits); if (dcs) log.push(dcs); log.push(...dmgs);
  return { d, log };
}

// people: Multiattack grows with the CR. Returns the new text and a log line
function crAttacks(text, type, from, to, name) {
  const lv = c => (crVal(c) >= 2) + (crVal(c) >= 6), diff = lv(to) - lv(from), W = ["zero", "one", "two", "three", "four", "five"];
  if (!diff || !/^humanoid/.test(norm(type)) || !/Attack Roll|Weapon Attack|Spell Attack|to hit/i.test(text)) return { text };
  const lines = text.split("\n"), i = lines.findIndex(l => /^Multiattack\b/i.test(l)), rx = /\bmakes (one|two|three|four|five)\b(?=[^.:]*\battacks?\b)/i;
  if (i >= 0 && (/:|\bform\b|only one of/i.test(lines[i].replace(/^Multiattack[^.]*\./i, "")) || !rx.test(lines[i]))) return { text, log: "Multiattack: please check the number of attacks yourself" };
  const n0 = i < 0 ? 1 : W.indexOf(lines[i].match(rx)[1].toLowerCase()), n1 = Math.max(1, Math.min(4, n0 + diff)); if (n1 === n0) return { text };
  if (i < 0) { const a = lines.findIndex(l => /^actions$/i.test(l.trim())); if (a < 0) return { text }; lines.splice(a + 1, 0, `Multiattack. The ${name.replace(/\s*\([^)]*\)\s*$/, "").toLowerCase()} makes ${W[n1]} attacks in any combination.`); }
  else if (n1 === 1) lines.splice(i, 1);
  else lines[i] = lines[i].replace(new RegExp(`\\b${W[n0]}\\b((?:(?!\\. ).)*?\\battacks?\\b)`, "gi"), `${W[n1]}$1`);
  return { text: lines.join("\n"), log: `Attacks per turn ${n0} → ${n1}` };
}

// ---------- in the app ----------
function crSelect(cur, attrs, label, orig = cur) { const list = crRange(orig); return `<select class="crsel" ${attrs} title="Make a stronger or weaker version"><option value="">⚖ ${esc(label)}</option>${list.map(c => `<option value="${c}">CR ${c}${c === orig ? " (original)" : ""}${c === cur && c !== orig ? " (now)" : ""}</option>`).join("")}</select>`; }
function crButton(sm) { return CR_LIST.includes(monCr(sm)) ? crSelect(monCr(sm), `data-act="crAdj" data-id="${sm.id}"`, "Adjust to CR…", crOrigin({ ...sm.custom, cr: monCr(sm) })) : ""; }
function crBar() {   // inside the editor
  const m = S.modal, d = m.d, cur = String(d.cr || "").trim();
  return `<div class="crbar"><div class="row">${CR_LIST.includes(cur) ? crSelect(cur, `data-act="crEdit"`, "Adjust to CR…", crOrigin(d)) : '<span class="small muted">Enter a CR (0, 1/8, 1/4, 1/2, 1–30) to be able to adjust the monster.</span>'}${m.crLog ? `<button class="small ghost" data-act="crUndo">↶ Undo adjustment</button>` : ""}</div>
    ${m.crLog?.length ? `<div class="crlog">${m.crLog.map(x => `<span class="chip">${esc(x)}</span>`).join("")}</div><p class="small muted" style="margin:4px 0 0">Possible for this monster: CR ${esc(crRange(crOrigin(d))[0])} to ${esc(crRange(crOrigin(d)).at(-1))}. A good starting point, not an exact CR. Special abilities, resistances and the spell list stay as they are, so take a quick look and adjust what you like.</p>` : ""}</div>`;
}
function crApply(to) {   // always starts from the version before the first adjustment, so trying several CRs adds no rounding errors
  const m = S.modal; if (!to) return;
  const same = m.crDone && JSON.stringify(m.d) === m.crDone, base = m.crDone && same ? m.crBase : clone(m.d);
  const r = scaleToCr(base, to); if (!r) return toast("This monster has no valid CR yet");
  m.crBase = base; m.d = r.d; m.crLog = r.log;
  if (m.copy || /\(CR [\d/]+\)\s*$/.test(base.name)) m.d.name = base.name.replace(/\s*\((?:edited|CR [\d/]+)\)\s*$/, "") + ` (CR ${to})`;
  renderModal(); readEditMon(); m.crDone = JSON.stringify(m.d);
}
Object.assign(CHG, {
  crAdj: el => { const sm = S.scen.monsters.find(m => m.id === el.dataset.id), to = el.value; if (!sm || !to) return; S.modal = null; openEditMon(sm); if (!S.modal.copy) S.modal.copy = true; crApply(to); },
  crEdit: el => { const to = el.value; readEditMon(); crApply(to); }
});
ACT.crUndo = () => { const m = S.modal; m.d = m.crBase; m.crLog = m.crDone = m.crBase = null; renderModal(); };
