"use strict";
/* ============ GitHub sync: scenarios, world map and library live in a (private) GitHub repo ============
   Uses the same repo + token as the Character Builder ("gitsync" in localStorage; both apps share one website, so a
   browser that is connected there is connected here too). Everything of the DM Tool is in the repo's dm/ folder:
     dm/index.json            what is there and how new it is
     dm/scenarios/<id>.json   one file per scenario, pictures replaced by "@img:<hash>"
     dm/img/<hash>.txt        the pictures, each uploaded only once
     dm/world.json, monsters.json, items.json, spells.json, montext.json, myitems.json
   Newest change wins. If a scenario was changed on two devices in between, the older version is kept as a copy.
   The token is stored only on this device, never in the app's code. */
const GitSync = {
  status: "off", msg: "", busy: false, again: false, timer: null, last: 0, F: "dm", hashes: new Map(),
  cfg() { try { return JSON.parse(localStorage.getItem("gitsync") || "null") || {}; } catch (e) { return {}; } },
  saveCfg(c) { try { localStorage.setItem("gitsync", JSON.stringify(c)); } catch (e) { } },
  offHere(v) { try { if (v === undefined) return localStorage.getItem("dmGitOff") === "1"; v ? localStorage.setItem("dmGitOff", "1") : localStorage.removeItem("dmGitOff"); } catch (e) { } return false; },
  linked() { const c = this.cfg(); return !!(c.on && c.repo && c.token); },
  enabled() { return this.linked() && !this.offHere(); },
  setStatus(st, msg) { this.status = st; this.msg = msg || ""; renderSyncChip(); const el = document.getElementById("gitstatus"); if (el) el.textContent = this.msg || st; },
  // wait for a pause in editing, and don't save to GitHub more than about every 15 seconds
  soon(ms = 2500) { if (!this.enabled()) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), Math.max(ms, this.last + 15000 - Date.now())); },
  repo() { return (this.cfg().repo || "").trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, ""); },
  branch() { return this.cfg().branch || "main"; },
  async api(method, path, body, accept = "application/vnd.github+json") {
    const url = `https://api.github.com/repos/${this.repo()}/contents/` + path.split("/").map(encodeURIComponent).join("/") + (method === "GET" ? `?ref=${encodeURIComponent(this.branch())}&t=${Date.now()}` : "");
    const r = await fetch(url, { method, cache: "no-store", headers: { Authorization: "Bearer " + this.cfg().token.trim(), Accept: accept, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404 && method !== "PUT") return null;
    if (r.status === 401) throw new Error("GitHub refused the token. It may have expired.");
    if (r.status === 403 || r.status === 429) throw new Error((await r.text()).includes("rate limit") ? "GitHub asks for a short break. Will try again." : "No permission: the token needs Contents: Read and write for this repo.");
    if (r.status === 404) throw new Error("Repository not found, or the token can't write to it.");
    if (r.status === 409 || r.status === 422) { const e = new Error("conflict"); e.conflict = true; throw e; }
    if (!r.ok) throw new Error(method + " " + r.status + ": " + (await r.text()).slice(0, 160));
    return r;
  },
  b64(str) { const b = new TextEncoder().encode(str); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); },
  async text(path) { const r = await this.api("GET", path, null, "application/vnd.github.raw+json"); return r ? r.text() : null; },
  async json(path) { const t = await this.text(path); return t === null ? null : JSON.parse(t); },
  async sha(path) { const r = await this.api("GET", path, null, "application/vnd.github.object+json"); return r ? (await r.json()).sha : undefined; },
  async put(path, text, sha, message) { return (await (await this.api("PUT", path, { message, content: this.b64(text), branch: this.branch(), ...(sha ? { sha } : {}) })).json()).content.sha; },
  async del(path, message) { const sha = await this.sha(path); if (sha) await this.api("DELETE", path, { message, sha, branch: this.branch() }); },
  // the file is not the one the index knows (a sync stopped halfway, or another device just wrote it): overwrite only something older
  async putFile(path, obj, u, sha, msg) {
    const text = JSON.stringify({ ...obj, _u: u });
    try { return { sha: await this.put(path, text, sha, msg) }; }
    catch (e) {
      if (!e.conflict) throw e;
      const cur = await this.sha(path), there = cur ? await this.json(path) : null;
      if (there && (there._u || 0) > u) return { sha: cur, u: there._u };
      return { sha: await this.put(path, text, cur, msg) };
    }
  },

  // ---------- pictures ----------
  async hash(s) {
    let h = this.hashes.get(s); if (h) return h;
    h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].slice(0, 16).map(x => x.toString(16).padStart(2, "0")).join("");
    this.hashes.set(s, h); return h;
  },
  async walk(o, fn) {
    if (!o || typeof o !== "object") return o;
    for (const k of Object.keys(o)) { if (typeof o[k] === "string") { const v = await fn(o[k]); if (v !== undefined) o[k] = v; } else await this.walk(o[k], fn); }
    return o;
  },
  async pack(obj, idx) {   // pictures out -> own files
    const o = clone(obj); ["_driveId", "_syncedAt", "byKey", "_u"].forEach(k => delete o[k]);
    return this.walk(o, async s => {
      if (s.length < 4000 || !s.startsWith("data:")) return;
      const h = await this.hash(s);
      if (!idx.img[h]) {
        this.setStatus("syncing", "Uploading pictures…");
        const p = `${this.F}/img/${h}.txt`;
        try { await this.put(p, s, undefined, "Add picture"); } catch (e) { if (!e.conflict || !(await this.sha(p))) throw e; }
        idx.img[h] = 1;
      }
      return "@img:" + h;
    });
  },
  async unpack(obj, local) {   // pictures back in; those this device already has are not downloaded again
    const have = {};
    if (local) await this.walk(clone(local), async s => { if (s.length >= 4000 && s.startsWith("data:")) have[await this.hash(s)] = s; });
    delete obj._u;
    return this.walk(obj, async s => {
      if (!/^@img:[0-9a-f]{32}$/.test(s)) return;
      const h = s.slice(5);
      if (!have[h]) { const t = await this.text(`${this.F}/img/${h}.txt`); if (t === null) throw new Error("A picture is missing in the repo"); have[h] = t; this.hashes.set(t, h); }
      return have[h];
    });
  },

  // ---------- one sync ----------
  async run(retry = 0) {
    if (!this.enabled()) return;
    if (this.busy) { this.again = true; return; }
    if (!navigator.onLine) { this.setStatus("offline", "Offline. Will sync later"); return; }
    this.busy = true; this.again = false; this.setStatus("syncing", "Syncing…");
    let changes = 0, openChanged = false, worldChanged = false, redo = false;
    try {
      await flushSave();
      const F = this.F, ipath = F + "/index.json", isha = await this.sha(ipath);
      const idx = (isha && await this.json(ipath)) || {};
      idx.scen ||= {}; idx.deleted ||= {}; idx.img ||= {}; idx.lib ||= {};
      const before = JSON.stringify(idx);
      const base = (await DDB.get("gitbase")) || {}, tomb = (await DDB.get("gittomb")) || {};
      const seen = async (id, u) => { base[id] = u; await DDB.set("gitbase", base); };
      const newerHere = async (id, u) => { const l = await DDB.getScen(id); return pendingScen?.id === id || (l?.updated || 0) > u; };
      const keepCopy = async sc => {
        const c = clone(sc); delete c._driveId; delete c._syncedAt;
        c.id = "s" + Date.now().toString(36) + uid(); c.name = `${sc.name || "Scenario"} (other version ${new Date(sc.updated || Date.now()).toLocaleString([], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})`;
        await DDB.putScen(c); Folder.push(c); changes++; redo = true;
        toast("Changed on two devices: both versions kept");
      };
      const take = async (id, e, local) => {
        this.setStatus("syncing", "Downloading " + (e.name || "scenario") + "…");
        const raw = await this.json(e.path); if (!raw) return;
        const u = raw._u || e.u, rc = migrateScen(await this.unpack(raw, local));
        if (await newerHere(id, local ? local.updated || 0 : 0)) { redo = true; return; }   // edited here during the download: look again next round
        rc.id = id; rc.updated = u; if (local?._driveId) { rc._driveId = local._driveId; rc._syncedAt = local._syncedAt; }
        await DDB.putScen(rc); Folder.push(rc); await seen(id, u); changes++;
        if (S.scen?.id === id) { S.scen = rc; openChanged = true; }
      };

      // --- scenarios: deletions made here ---
      for (const id in tomb) {
        const e = idx.scen[id];
        if (e && e.u <= tomb[id]) { await this.del(e.path, "Delete " + (e.name || id)); delete idx.scen[id]; idx.deleted[id] = tomb[id]; }
      }
      // --- scenarios on this device ---
      const local = await DDB.all(), have = new Set(local.map(s => s.id));
      for (const sc of local) {
        const id = sc.id, lu = sc.updated || 1; let e = idx.scen[id];
        if (!e && idx.deleted[id]) {
          if (lu <= idx.deleted[id]) {   // deleted on another device
            if (await newerHere(id, lu)) { redo = true; continue; }
            await DDB.delScen(id); await Folder.remove(id); changes++;
            if (S.scen?.id === id) { S.scen = null; S.view = "home"; openChanged = true; }
            continue;
          }
          delete idx.deleted[id];   // edited here after the deletion: keep it
        }
        const bothChanged = e && base[id] && e.u !== lu && e.u > base[id] && lu > base[id];
        if (e && e.u > lu) { if (bothChanged) await keepCopy(sc); await take(id, e, sc); continue; }
        if (e && e.u === lu) { if (base[id] !== lu) await seen(id, lu); continue; }
        if (bothChanged) { const raw = await this.json(e.path); if (raw) { const other = migrateScen(await this.unpack(raw, sc)); other.updated = e.u; await keepCopy(other); } }
        const o = await this.pack(sc, idx), path = `${F}/scenarios/${id}.json`;
        this.setStatus("syncing", "Uploading " + (sc.name || "scenario") + "…");
        const r = await this.putFile(path, o, lu, e?.sha, (e ? "Update " : "Add ") + (sc.name || id));
        idx.scen[id] = { u: r.u || lu, path, name: sc.name || "", sha: r.sha };
        if (r.u) { redo = true; continue; }
        await seen(id, lu);
      }
      // --- scenarios only in the repo ---
      for (const id in idx.scen) if (!have.has(id)) await take(id, idx.scen[id], null);

      // --- world map, monsters, magic items, spells: one file each, newest wins ---
      const lib = async (name, label, get, u, filled, set) => {
        const l = await get(), lu = l && filled(l) ? u(l) || 1 : 0, e = idx.lib[name], path = `${F}/${name}.json`;
        if (e && e.u > lu) {
          this.setStatus("syncing", "Downloading " + label + "…");
          const raw = await this.json(path); if (!raw) return;
          const nu = raw._u || e.u, o = await this.unpack(raw, l), now = await get();
          if (now && filled(now) && (u(now) || 1) > lu) { redo = true; return; }
          await set(o, nu); changes++;
        } else if (lu > (e?.u || 0)) {
          const o = await this.pack(l, idx);
          this.setStatus("syncing", "Uploading " + label + "…");
          const r = await this.putFile(path, o, lu, e?.sha, "Update " + label);
          idx.lib[name] = { u: r.u || lu, sha: r.sha }; if (r.u) redo = true;
        }
      };
      const some = o => (o.list || []).length > 0;
      await lib("world", "world map", () => pendingWorld || DDB.get("world"), w => w.updated, w => w.map || (w.nodes || []).length || w.updated, async (w, u) => { w.updated = u; await DDB.set("world", w); Folder.pushWorld(w); worldChanged = true; });
      await lib("monsters", "monsters", () => DDB.get("monsters"), m => m._updated, some, async (m, u) => { m._updated = u; await Store.setMon(m, true); await loadMonsters(); });
      await lib("items", "magic items", () => DDB.get("items"), m => m._updated, m => some(m) || (m.trinkets || []).length, async (m, u) => { m._updated = u; await Store.setItems(m, true); await loadItems(); mergeMyItems(); });
      await lib("spells", "spells", () => DDB.get("spells"), m => m._updated || Date.parse(m.imported), some, async (m, u) => { m._updated = u; await DDB.set("spells", m); await loadSpells(); });
      await lib("montext", "added monster text", () => DDB.get("montext"), m => m._updated, m => m._updated, async (m, u) => { m._updated = u; await DDB.set("montext", m); await loadMonText(); });
      await this.myItems(idx, async () => { changes++; });

      if (!isha || JSON.stringify(idx) !== before) await this.put(ipath, JSON.stringify(idx, null, 1), isha, "Sync DM Tool (" + (navigator.userAgent.match(/iPad|iPhone|Android|Windows|Mac/)?.[0] || "device") + ")");
      for (const id in tomb) { const t = (await DDB.get("gittomb")) || {}; if (t[id] === tomb[id]) { delete t[id]; await DDB.set("gittomb", t); } }
      this.last = Date.now();
      this.setStatus("ok", "Synced with GitHub " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch (e) {
      if (e.conflict && retry < 4) { this.busy = false; await new Promise(r => setTimeout(r, 700 + Math.random() * 1500)); return this.run(retry + 1); }   // another device (or the Character Builder) wrote at the same moment
      this.last = Date.now();
      this.setStatus("error", e.conflict ? "Another device was syncing. Will try again" : e.message); console.warn(e);
    } finally { this.busy = false; }
    if (changes) await afterRemoteChange(openChanged, worldChanged);
    if (redo || this.again) { this.again = false; this.soon(1000); }
  },
  // your own magic items: merged item by item
  async myItems(idx, changed) {
    const mine = (await DDB.get("myitems")) || [], known = (await DDB.get("gitmy")) || {}, e = idx.lib.myitems, path = this.F + "/myitems.json";
    if (!e && !mine.length) return;
    const raw = e ? await this.unpack(await this.json(path) || {}, { mine }) : {}, theirs = raw.items || [], gone = raw.deleted || {};
    const ids = new Set(mine.map(x => x.id)), out = {};
    for (const id in known) if (!ids.has(id) && theirs.some(x => x.id === id && (x.updated || 0) <= known[id])) gone[id] = Date.now();   // deleted here
    for (const x of [...theirs, ...mine]) if (!(gone[x.id] >= (x.updated || 0)) && (!out[x.id] || (x.updated || 0) > (out[x.id].updated || 0))) out[x.id] = x;
    const list = Object.values(out).sort((a, b) => String(a.id) < String(b.id) ? -1 : 1), key = l => JSON.stringify(l.map(x => [x.id, x.updated || 0]).sort());
    if (key(list) !== key(theirs)) {
      const u = Date.now(), o = await this.pack({ items: list, deleted: gone }, idx), r = await this.putFile(path, o, u, e?.sha, "Update own magic items");
      if (r.u) { const c = new Error("conflict"); c.conflict = true; throw c; }
      idx.lib.myitems = { u, sha: r.sha };
    }
    if (key(list) !== key(mine) && key((await DDB.get("myitems")) || []) === key(mine)) { S.myItems = list; await DDB.set("myitems", list); mergeMyItems(); await changed(); }
    await DDB.set("gitmy", Object.fromEntries(list.map(x => [x.id, x.updated || 0])));
  },

  enc: null,
  async findLock() {   // the locked setup that the Character Builder already uses
    const b = window.BUILDER_URL || "https://k-tut.github.io/Character-Builder/";
    for (const f of ["gitsync.enc", "gitsync.enc.json"]) { try { const r = await fetch(b + f, { cache: "no-store" }); if (r.ok) { const j = await r.json(); if (j.format === "dnd-builder-gitsync-v1") { this.enc = j; if (S.view === "home" && !this.enabled() && !S.modal && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) render(); return; } } } catch (e) { } }
  }
};

// every save and delete already calls Sync.soon / Store.del: hook in there, plus on focus, when online again and every 30 seconds
(function () {
  const soon = Sync.soon.bind(Sync), del = Store.del.bind(Store);
  Sync.soon = ms => { soon(ms); GitSync.soon(ms); };
  Store.del = async id => { const t = (await DDB.get("gittomb")) || {}; t[id] = Date.now(); await DDB.set("gittomb", t); await del(id); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") GitSync.run(); else flushSave().then(() => GitSync.run()); });
  window.addEventListener("storage", e => { if (e.key === "gitsync") GitSync.soon(300); });
  setInterval(() => { if (document.visibilityState === "visible" && Date.now() - GitSync.last > 30000) GitSync.run(); }, 10000);
  window.addEventListener("load", () => { if (!GitSync.linked()) GitSync.findLock(); });
})();

function gitSyncBox() {
  const g = GitSync, c = g.cfg();
  if (g.enabled()) return `<p>⑂ <b>Automatic sync is on</b> <span class="small muted">(private GitHub repo ${esc(g.repo())}, folder dm)</span><br><span class="small" id="gitstatus">${esc(g.msg || g.status)}</span></p>
      <div class="row"><button class="small" data-act="gitNow">Sync now</button><button class="small ghost" data-act="gitOff">Turn off on this device</button></div>
      <p class="small muted">Scenarios, world map, monsters, magic items and spells. Changes are sent a few seconds after you stop editing, and changes from your other devices arrive by themselves.</p>`;
  if (g.linked()) return `<p>GitHub sync is turned off on this device.</p><button data-act="gitOn">Turn on GitHub sync</button>`;
  return `<p class="small">Turn on <b>GitHub sync</b> once on each device; after that your phone and laptop stay the same by themselves. It uses the same private repo as the Character Builder.</p>
      ${g.enc ? `<div class="row"><input id="git_unlock" type="password" placeholder="Sync password (same as in the Character Builder)" autocomplete="current-password" style="flex:1;min-width:220px"><button data-act="gitUnlock">Unlock &amp; sync</button></div>` : ""}
      <details class="small" style="margin-top:8px"><summary>Connect with a GitHub token instead</summary>
        <div class="row" style="margin-top:6px"><input id="git_repo" value="${esc(c.repo || "")}" placeholder="owner/private-repo" style="flex:1;min-width:160px"><input id="git_token" type="password" placeholder="github_pat_…" autocomplete="off" style="flex:1;min-width:160px"><button data-act="gitToken">Connect</button></div>
        <p class="muted">The repo must be <b>private</b>. The token needs Contents: Read and write for that repo only.</p></details>`;
}
Object.assign(ACT, {
  gitNow: async () => { await GitSync.run(); render(); },
  gitOff: () => { GitSync.offHere(true); GitSync.setStatus("off"); render(); },
  gitOn: async () => { GitSync.offHere(false); render(); await GitSync.run(); render(); },
  gitUnlock: async () => {
    const pw = $("#git_unlock")?.value || ""; if (!pw) return;
    let cfg; try { cfg = await SpellLock.decrypt(GitSync.enc, pw); } catch (e) { return toast("Wrong password"); }
    GitSync.offHere(false); GitSync.saveCfg({ ...cfg, on: true }); render(); toast("Connected, syncing…"); await GitSync.run(); render();
  },
  gitToken: async () => {
    const repo = ($("#git_repo")?.value || "").trim(), token = ($("#git_token")?.value || "").trim();
    if (!/^(https?:\/\/github\.com\/)?[\w.-]+\/[\w.-]+\/?$/.test(repo)) return toast("Repository must look like owner/name");
    if (!token) return toast("Paste your access token");
    GitSync.offHere(false); GitSync.saveCfg({ ...GitSync.cfg(), repo, token, branch: GitSync.cfg().branch || "main", on: true }); render(); await GitSync.run(); render();
  }
});
