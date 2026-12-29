# D&D DM Tool

A separate app for preparing and running adventures: scenarios, a dungeon map with numbered nodes, battlemaps with a grid and tokens, a monster compendium, and secrets & clues.
Battlemaps can be **shared live with your players' phones over Wi-Fi, without internet**.

## Setup (one time)

You need Python plus the two packages you already installed for the character builder:

```
pip install requests beautifulsoup4
```

## Start

- **Windows:** double-click `start-dm.bat`. **PyCharm:** right-click `dm.py` → Run.
- The DM screen opens at **http://localhost:8766**. Keep the program running while you play.
- The first time you start it, Windows asks whether Python may use the network. Allow **Private networks** so players can connect.

## Monster compendium

On the start page, click **Import monsters from aidedd.org** (needs internet once, takes a few minutes; tick "also 2014 monsters" for the older ones too).
Pages are cached in `data/mcache`, so later updates are quick. Everything stays on your PC.
You can always add **custom monsters** by hand, or paste their stat block.

Stat blocks are shown the way aidedd.org shows them, with the creature picture. Pictures are downloaded the first time you open a monster and then stored in `data/mimg`. To get all of them at once for offline play, tick **download all images now** before you click Update. If an older import shows messy stat blocks, just click **Update monsters** again: the cached pages are re-read in a few seconds.

If stat blocks look wrong after the import, run `python monster_importer.py --test https://www.aidedd.org/monster/goblin-warrior` and send the output to Claude.

**Missing text:** for some monsters (e.g. the Beholder) aidedd.org only lists the names of the abilities. Open the stat block and click **✎ Add missing text**: paste the whole stat block at once (the app sorts it), type the text from your book, or copy it from another monster with the same ability and adjust the numbers. It is kept for that monster in all scenarios, also after a new import.

**Editing a monster:** **✎ Edit as copy** opens fields for name, AC, HP, ability scores and so on, plus the text, with a live preview of the finished stat block next to it (on the phone: **👁 Preview**). Copies look like the imported monsters.

**Adjust to another CR:** open a monster and choose **⚖ Adjust to CR…**. The app makes a stronger or weaker copy and shows what changed before you save. Everything is scaled relative to the monster itself (new = old × curve at the new CR ÷ curve at the old CR):

| Value | Rule |
|---|---|
| Hit points | curve 14 + 16.5 × CR (+35 per CR above 20), new hit dice from size and Constitution |
| Damage per attack | curve 2 + 6.65 × CR^0.56, new dice |
| Number of attacks | people (Humanoids): one more from CR 2, another from CR 6; all others stay the same |
| Damage with a saving throw | curve 6 + 1.65 × CR |
| AC | + 1 per 3 CR (at most 25) |
| Proficiency bonus | 2 + (CR − 1) / 4, rounded down |
| Main abilities and Constitution | modifier + 0.27 per CR (score at most 30) |
| Attack bonus, save DC, saves, skills, initiative | follow from the two rows above |

The curves come from the 286 SRD 5.2 monsters that are not dragons, and were checked against the dragons at their different ages and against 23 low-CR families (bandit and bandit captain, bears, wolves …). **Limit:** at most 7 CR up or down (about one dragon age step), and at most about 5 times or a fifth of the typical hit points. A saved copy keeps the limits of its original.

Conditions, resistances, ranges and spell lists stay the same.

## On your phone (prepare on the go)

The DM Tool also runs as an app on your phone, from its GitHub Pages site: `https://YOUR-USERNAME.github.io/DM-Tool/` (see *GitHub repo* below).
- **Install it:** open that address in Chrome on the phone, then use ⋮ → **Add to Home screen** / **Install app**.
- **Storage:** everything is saved on the phone, so it works without internet.
- **GitHub sync (automatic, recommended):** start page → *Devices & sync*. It uses the same private repo as the Character Builder, in its own `dm` folder. A browser where the Character Builder is already connected is connected here too; on other devices type the sync password once. After that scenarios, world map, monsters, magic items and spells stay the same everywhere. The newest version wins; if a scenario was changed on two devices in between, the older version is kept as a copy. Anyone with access to that repo or the sync password can read your DM notes.
- **Google Drive sync (alternative):** tap **☁ Connect Google Drive** (start page → *Devices & sync*) on the phone **and** on the laptop. Scenarios, the world map and the monster compendium then sync both ways; the newest version wins, and deleting a scenario deletes it everywhere. Drive sync can use the same Google Client ID as the Character Builder: put it into `docs/config.js` on GitHub.
- **Laptop setup, once:** for the laptop app, add `http://localhost:8766` to **Authorized JavaScript origins** in Google Cloud → Credentials → your OAuth client. Then paste the Client ID into the box on the laptop's start page.
- **Monsters:** the import from aidedd.org only runs on the laptop; Drive sync brings the monsters to the phone. Monster pictures load from aidedd.org when the phone is online, and are kept for offline use after that.
- **Laptop only:** sharing a battlemap with players (📡) needs the laptop.
- **Without Drive:** **⤓ Backup everything** saves one file with your scenarios, the world map and the monsters. Open it with **⤒ Import** on the other device. Only newer versions replace what's already there, so importing an old backup can't undo newer work. Deleting a scenario does *not* carry over this way; delete it on both devices.

## Magic items, trinkets and loot

**Library:** on the start page, click **Import magic items from aidedd.org** (laptop, needs internet once; tick "also older 2014 items" if you want them). It also reads the official trinket table from the 2024 rules wiki; if that isn't found, the app uses its own list of 100 trinkets. Your backup file or Drive sync takes the library to the phone. If items look wrong after the import, run `python item_importer.py --test https://www.aidedd.org/magic-item/` and send the output to Claude.

**💰 Loot tab** (in a scenario):
- **+ New loot list** for each treasure (a chest, a hoard, what the boss carries…). Link it to a node with **at #n**; the node and its popup then show the loot.
- **Library** on the right: search, filter by rarity and type, hide attunement items, open an item to read it, and **+ Add** puts it into the highlighted loot list. The trinkets tab has **🎲 Random trinket**.
- **🎲 Generate…**: *Treasure hoard* or *Individual treasure* (per creature) for CR 0–4, 5–10, 11–16 or 17+, with or without magic items, gems & art and trinkets. **Generate** replaces the list; **+ Add to list** adds to it.
- **Edit freely afterwards:** change coin amounts and quantities, ✕ remove items, 🎲 swap one item for another of the same kind, or type your own item.
- Tap an item's name to read its description.

## World map

The start page has a **🌍 World map** under your scenarios.
- Add a map of your world, click **➕ Place nodes**, and click on the map to add cities, dungeons, regions, quest hooks and so on.
- In the node list, link a node to a scenario under **Scenario here**. Clicking that node on the map then shows the scenario with an **Open scenario →** button.
- The world is saved in `scenarios/_world.json`.

## Reading nodes on the map

Click a node on any map (world or scenario) and its description opens right there, next to the node, including the encounter, its difficulty and the NPCs. **✎ Edit in list** jumps to that node in the list below the map. Click the **Nodes** heading to fold the list away.

## Preparing a scenario

1. **Start page:** type a name (e.g. *Dwarven Forge*), then click **+ New scenario**. Under the title, add a **subtitle** (one or two sentences, shown on the start page) and, if you like, a fold-out **📖 Synopsis**. At the top of the scenario, set **Party: players and level**. The difficulty uses the DMG XP thresholds and group multipliers, like donjon's Encounter Size Calculator (fewer than 3 players count one step harder, 6 or more one step easier).
2. **Overview & nodes:** build the overview from **maps / images** and **text blocks**, in any order. Examples: dungeon level 1, a text about the tunnel, level 2, the town map, a handout picture.
   - Use **＋ Text block** / **＋ Map / image** between the blocks to insert one there. Move blocks with ↑ ↓ and delete them with 🗑 (deleting a map also deletes its nodes).
   - Each map has its own **➕ Place nodes** and node list. Click on the map: each click adds a numbered node. The numbers run on across all maps of the scenario.
   - Tap a node to read it in a popup right on the map. Use **✎ Edit** there to change its name, type and text, or to delete it; the encounter and battlemap are set in the node list.
   - Nodes only move while **✥ Move nodes** is switched on, so scrolling the map never moves one by accident.
   - Open a node in the list below the map to fill it in:
     - a title (e.g. *Throne room*)
     - a type (room, encounter, trap, secret, clue, treasure, NPC)
     - your description
     - the **encounter**: pick monsters from the scenario's list and set how many with − / +. A badge shows the difficulty (Trivial, Easy, Medium, Hard, Deadly) for your party.
     - a linked battlemap
   - Drag nodes to move them.
3. **Battlemaps:** add a map image for each room or encounter.
   - Type how many **cells across** and **down** the map has. **square cells** works out the second number for you.
   - Nudge the grid with **Shift x / y** if it doesn't line up with the drawn grid.
   - Add player tokens and monster tokens. Monster tokens get their HP and size from the stat block, and start **hidden 🙈** from players.
   - If a node uses this battlemap, **+ Add encounter of #n** puts all of that encounter's monsters on the map in one go.
4. **Monsters:**
   - Search the compendium and click **+ Add**. Filter by **type** (tap several: Fiend, Fey, Monstrosity…) and **sort** by CR. Add each kind of monster **once**; how many show up where is set per node.
   - Put monsters into **groups** (e.g. *Forge guards*), add them to nodes, and add your notes. The list shows where each monster is used (#3 ×4).
   - Roll straight from the stat block:
     - **⚔ attack names** (e.g. *⚔ Scimitar.*) and the attack bonus after *Attack Roll:* (🎲+5) roll a d20 + bonus to hit, then offer **🎲 Roll damage** (on a natural 20: **Critical damage!**, with doubled dice).
     - Underlined numbers roll a d20: ability **checks** and **saves** (the MOD and SAVE boxes), **Saving Throws**, **Skills** and **Initiative**.
     - Any dice (🎲2d6 + 3) roll that damage.
5. **Monster links:** the names of the scenario's monsters (also plurals like *bullywugs*) become red links in node texts, text blocks, the synopsis and notes. Tap one to see the stat block.
6. **NPCs:** **🎲 Random names** suggests six names. Pick any mix of tags (Medieval, German, Scandinavian, Elvish, Dwarvish… plus Male/Female, surname, epithet), then click a name to add that NPC.
    add an NPC with a name, picture, role, where to find them, and notes. Anywhere you write their name (or an alias such as *the forge master*) in a node description or the notes, it becomes a link. Tap it to see their card.
7. **Secrets & notes:** keep a checklist of secrets and clues (tick them off when discovered), plus free notes.

Scenarios are saved automatically on the device and, on the laptop, in `scenarios/` (the previous version goes to `scenarios/backup`). **⤓ Export** saves the whole scenario, images included, as one file you can back up or give to another DM (**⤒ Import** on the start page).

## Playing: share a battlemap with the players

1. Put everyone on the **same network**. No internet is needed:
   - the laptop and phones on the same Wi-Fi, **or**
   - turn on a **phone's hotspot** (works without mobile data) and connect the laptop and all phones to it, **or**
   - the laptop's own **mobile hotspot** (Windows: Settings → Network & internet → Mobile hotspot).
2. Open the battlemap and press **📡 Share with players**. A QR code appears.
3. Players scan it with their phone camera. The map opens in their browser.
4. Everyone can **drag tokens**. Moves show up on all screens within about a second.
5. Reveal monsters with **👁** when the players see them. Track monster HP with − / +.
6. Switch to another battlemap and press Share again; the players' screens follow. **■ Stop sharing** ends it.

If you have several networks, the QR window lets you pick the right address. The laptop hotspot is usually `192.168.137.1`.

Why the shared map opens in the browser instead of the character builder app: the builder is a secure (https) website, and browsers don't let those talk to a laptop on the local network. The table page is served directly by your laptop instead, which is also what makes it work offline. It runs in any phone browser, with nothing to install.

## GitHub repo (phone app + updates)

This whole folder is its own GitHub repository, e.g. `DM-Tool`. Your `scenarios` and `data` folders are never uploaded (see `.gitignore`): they hold your own adventures and the aidedd texts.
- **First time:** create a new repository `DM-Tool` (public, so Pages works on a free account). Use **Add file → Upload files** to upload everything in this folder *except* `scenarios` and `data`. Then go to **Settings → Pages → Build and deployment**: Source *Deploy from a branch*, branch `main`, folder **`/docs`** → Save. After a minute the app is at `https://YOUR-USERNAME.github.io/DM-Tool/`.
- **Updates:** upload the changed files the same way (same names replace the old ones). To update the laptop, use **Code → Download ZIP** on the repo page and copy the files over your DM Tool folder; `scenarios` and `data` stay untouched.

## Files

| File | Contents |
|---|---|
| `dm.py` | local server (DM screen, player table, live sync) |
| `monster_importer.py` | aidedd.org monster downloader |
| `item_importer.py` | aidedd.org magic item + trinket downloader |
| `data/items.json` | imported magic item library |
| `docs/` | the app (DM screen `index.html`, player page `table.html`), also published by GitHub Pages |
| `docs/gitsync.js` | automatic sync through a private GitHub repo |
| `scenarios/` | your scenarios |
| `data/monsters.json` | imported monster compendium |
