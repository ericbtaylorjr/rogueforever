#!/usr/bin/env node
/**
 * Which gear needs a profession: writes <out>/professions.json ({itemId: "Leatherworking", ...}) for jobs.py.
 *
 *   node crafts.mjs <out-dir>
 *
 * The database flags almost no profession requirement (Bind on Pickup crafts have no "Requires" line: only the crafter
 * can have one). So an item needs a profession when either:
 *  - its Wowhead tooltip says "Requires <Profession>", or the database's requiredProfession says so; or
 *  - it is crafted and binds when picked up (the database's bindType: 1 pickup, 2 equip, 3 none; it matched Wowhead on
 *    all 321 crafts checked Dec 21 2026; the tooltip's bind text is the fallback when bindType is missing).
 * Bind on Equip crafts can be bought, so they need nothing. A crafted item Wowhead doesn't list yet is counted as Bind on
 * Pickup (the cautious choice) and listed.
 *
 * Reads db.json from the WoWSims working tree (run sync.sh first). Tooltips come from the Wowhead Forever tooltip API,
 * 6 at a time like scripts/gear-research/lookups.mjs, cached for good in ~/wowsims-bis/cache/tooltips.json (outside both
 * repos; BIS_CACHE overrides). Only crafted items a Rogue could wear at 45+ are looked up; the rest can't win.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const out = process.argv[2];
if (!out) {
  console.error('Usage: crafts.mjs <out-dir>');
  process.exit(1);
}
const REPO = process.env.FOREVER_REPO || process.env.WOWSIMS_REPO || join(homedir(), 'dev/forever');
const CACHE = process.env.BIS_CACHE || join(homedir(), 'wowsims-bis/cache/tooltips.json');
const UA = { 'User-Agent': 'Mozilla/5.0 (rogue-handbook gear research)' };
// common.proto Profession; the database's crafted.profession uses the same numbers.
const PROF = { 1: 'Alchemy', 2: 'Blacksmithing', 3: 'Enchanting', 4: 'Engineering', 5: 'Herbalism', 8: 'Leatherworking', 9: 'Mining', 10: 'Skinning', 11: 'Tailoring' };
const NAMES = Object.values(PROF);

const db = JSON.parse(readFileSync(join(REPO, 'assets/database/db.json'), 'utf8'));
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const crafted = (it) => (it.sources ?? []).find((s) => s.crafted)?.crafted;
// Mail and plate (armorType 3, 4) a Rogue can't wear; everything else is left to the harness's own slot rules.
const wanted = db.items.filter((it) => crafted(it) && (it.phase ?? 1) <= 1 && (it.quality ?? 0) >= 2 && (it.reqLvl ?? 0) >= 45 && ![3, 4].includes(it.armorType));

const todo = wanted.filter((it) => !cache[it.id] || cache[it.id].bind === 'unlisted');
console.log(`Crafted items a Rogue could use at 45+: ${wanted.length}; tooltips to read: ${todo.length}`);
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (todo.length) {
      const it = todo.shift();
      const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${it.id}`, { headers: UA }).catch(() => null);
      if (!res) continue; // network hiccup: next run tries again
      const d = res.ok ? await res.json().catch(() => null) : null;
      if (!d?.tooltip) {
        cache[it.id] = { bind: 'unlisted' };
        continue;
      }
      const text = d.tooltip.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const req = text.match(new RegExp(`Requires (${NAMES.join('|')})`))?.[1] ?? null;
      cache[it.id] = { bind: /Binds when picked up/.test(text) ? 'pickup' : /Binds when equipped/.test(text) ? 'equip' : 'none', requires: req };
    }
  }),
);
mkdirSync(dirname(CACHE), { recursive: true });
writeFileSync(CACHE, JSON.stringify(cache));

const profs = {};
const unlisted = [];
for (const it of db.items) {
  const c = crafted(it);
  const t = cache[it.id];
  if (it.requiredProfession && PROF[it.requiredProfession]) profs[it.id] = PROF[it.requiredProfession];
  else if (t?.requires) profs[it.id] = t.requires;
  else if (c && PROF[c.profession]) {
    const bind = { 1: 'pickup', 2: 'equip', 3: 'none' }[it.bindType] ?? t?.bind;
    if (bind === 'pickup' || bind === 'unlisted') profs[it.id] = PROF[c.profession];
    if (bind === 'unlisted') unlisted.push(`${it.name} (${it.id})`);
  }
}
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'professions.json'), JSON.stringify(profs, null, 1));
const count = {};
for (const p of Object.values(profs)) count[p] = (count[p] ?? 0) + 1;
console.log(`Items that need a profession: ${Object.keys(profs).length}`, count);
if (unlisted.length) console.log(`Crafts Wowhead doesn't list yet, counted as Bind on Pickup: ${unlisted.join(', ')}`);
