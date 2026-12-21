#!/usr/bin/env node
/**
 * Every item in the WoWSims Forever database with a conditional affix (a bonus that only applies against
 * one mob type, in one biome, or against one creature family), filtered to what a Rogue can use.
 *
 *   node scripts/gear-research/affix-gear.mjs --mob dragonkin
 *   node scripts/gear-research/affix-gear.mjs --area swamp --min-level 50
 *   node scripts/gear-research/affix-gear.mjs --family troll --all-classes
 *   node scripts/gear-research/affix-gear.mjs --mob undead --tooltips      # add the Wowhead effect text
 *   node scripts/gear-research/affix-gear.mjs --list                       # the mob types, biomes and families
 *   node scripts/gear-research/affix-gear.mjs --mob giant --json out.json  # also write the rows as JSON
 *
 * Flags: --offline (skip the git fetch), --all-classes (include items a Rogue can't equip, marked),
 *        --min-level N (required level), --offline.
 * Mob types, biomes ("areaTypes") and creature families are the enums in wowsims/forever proto/common.proto.
 * The database tags an item with a mob type / area when it has an effect that depends on it, but it does not
 * store the effect text, so --tooltips reads it from nether.wowhead.com/forever (one request per item).
 */
import { writeFileSync } from 'node:fs';
import { loadDb, syncForever } from './forever.mjs';

const MOB = { 1: 'Beast', 2: 'Demon', 3: 'Dragonkin', 4: 'Elemental', 5: 'Giant', 6: 'Humanoid', 7: 'Mechanical', 8: 'Undead' };
const AREA = {
  1: 'Forest/Grassland', 2: 'Mountainous', 3: 'Snowy', 4: 'Desert', 5: 'Swamp', 6: 'Wasteland', 7: 'Haunted', 8: 'Cavernous',
  9: 'Volcanic', 10: 'Strongholds/Cities', 11: 'Day', 12: 'Night', 13: 'Water', 14: 'Spring', 15: 'Summer', 16: 'Autumn', 17: 'Winter',
};
const FAMILY = {
  1: 'Naga', 2: 'Satyr', 3: 'Aquatic', 4: 'Earth Elemental', 5: 'Fire Elemental', 6: 'Mountain Giant', 7: 'Swine', 8: 'Plant', 9: 'Troll',
  10: 'Orc', 11: 'Ogre', 12: 'Wolf', 13: 'Worgen', 14: 'Murloc', 15: 'Furbolg', 16: 'Dwarf', 17: 'Dinosaur', 18: 'Serpentine',
  19: 'Elf', 20: 'Winged',
};
const STAT = {
  0: 'Str', 1: 'Agi', 2: 'Sta', 3: 'Int', 4: 'Healing', 5: 'Spell Dmg', 12: 'Spell Pierce', 13: 'Spi', 14: 'AP', 15: 'RAP', 17: 'Hit', 18: 'Crit',
  19: 'Haste', 20: 'Armor Pen', 21: 'Expertise', 22: 'Defense', 25: 'Dodge', 26: 'Parry', 27: 'Armor', 29: 'Health', 30: 'Mana', 31: 'MP5',
  32: 'Arcane Res', 33: 'Fire Res', 34: 'Frost Res', 35: 'Nature Res', 36: 'Shadow Res', 38: 'Armor (base)', 39: 'HP5',
};
const SLOT = { 1: 'Head', 2: 'Neck', 3: 'Shoulder', 4: 'Back', 5: 'Chest', 6: 'Wrist', 7: 'Hands', 8: 'Waist', 9: 'Legs', 10: 'Feet', 11: 'Ring', 12: 'Trinket', 13: 'Weapon', 14: 'Ranged' };
const WEAPON = { 1: 'Axe', 2: 'Dagger', 3: 'Fist', 4: 'Mace', 5: 'Held in off-hand', 6: 'Polearm', 7: 'Shield', 8: 'Staff', 9: 'Sword' };
const RANGED = { 1: 'Bow', 2: 'Crossbow', 3: 'Gun', 4: 'Thrown', 5: 'Wand', 6: 'Idol', 7: 'Libram', 8: 'Totem', 9: 'Sigil' };
const ARMOR = { 1: 'Cloth', 2: 'Leather', 3: 'Mail', 4: 'Plate' };
const ROGUE_CLASS = 4;

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const val = (n) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const byName = (table, s) => {
  const k = Object.keys(table).find((k) => table[k].toLowerCase().replace(/[^a-z]/g, '') === String(s).toLowerCase().replace(/[^a-z]/g, ''));
  if (k === undefined) throw new Error(`Unknown "${s}". Choose from: ${Object.values(table).join(', ')}`);
  return Number(k);
};

if (flag('list')) {
  console.log('Mob types (--mob):', Object.values(MOB).join(', '));
  console.log('Biomes / conditions (--area):', Object.values(AREA).join(', '));
  console.log('Creature families (--family):', Object.values(FAMILY).join(', '));
  process.exit(0);
}
const mob = val('mob') ? byName(MOB, val('mob')) : undefined;
const area = val('area') ? byName(AREA, val('area')) : undefined;
const family = val('family') ? byName(FAMILY, val('family')) : undefined;
if ([mob, area, family].filter((x) => x !== undefined).length !== 1) {
  console.error('Give exactly one of --mob, --area or --family (or --list).');
  process.exit(1);
}
const minLevel = Number(val('min-level') ?? 0);

/** Can a Rogue equip this? Returns null if yes, else the reason. */
function rogueBlock(it) {
  if (it.classAllowlist && !it.classAllowlist.includes(ROGUE_CLASS)) return 'class-locked';
  if (it.type === 14) return it.rangedWeaponType >= 6 ? 'relic (idol, libram, totem, sigil)' : it.rangedWeaponType === 5 ? 'wand' : null;
  if (it.type === 13) {
    if (it.weaponType === 7) return 'shield';
    if (it.handType === 4 || [6, 8].includes(it.weaponType)) return 'two-hand';
    return null; // 1H axe/dagger/fist/mace/sword and held-in-off-hand
  }
  if (it.armorType >= 3) return ARMOR[it.armorType].toLowerCase();
  return null;
}

const info = syncForever({ offline: flag('offline') });
const { db } = loadDb();
const npc = new Map(db.npcs.map((n) => [n.id, n.name]));
const zone = new Map(db.zones.map((z) => [z.id, z.name]));
const fmt = (stats) => Object.entries(stats ?? {}).map(([k, v]) => `${STAT[k] ?? `stat${k}`} ${v}`).join(', ');

function matches(it) {
  const o = Object.values(it.scalingOptions ?? {});
  if (mob !== undefined) return it.mobTypes?.includes(mob) || o.some((s) => s.mobTypeStats?.some((m) => m.mobTypes.includes(mob)));
  if (area !== undefined) return it.areaTypes?.includes(area) || o.some((s) => s.areaStats?.some((a) => a.areaType === area));
  return it.creatureFamilies?.includes(family);
}

function source(it) {
  const out = [];
  for (const s of it.sources ?? []) {
    if (s.drop) out.push(`${npc.get(s.drop.npcId) ?? `npc ${s.drop.npcId}`} (${zone.get(s.drop.zoneId) ?? `zone ${s.drop.zoneId}`})`);
    else if (s.quest) out.push(`Quest: ${s.quest.name}`);
    else if (s.crafted) out.push('Crafted');
    else out.push(Object.keys(s)[0]);
  }
  return [...new Set(out)].slice(0, 3).join('; ') || 'none recorded';
}

// Conditional stats are a dense array under `unitStats` (a sparse map under `stats` before Dec 2026).
const condStats = (x) => (x.unitStats ? Object.fromEntries((x.unitStats.stats ?? []).map((v, i) => [i, v]).filter(([, v]) => v)) : (x.stats ?? {}));

const rows = db.items.filter(matches).map((it) => {
  const so = it.scalingOptions?.['0'] ?? Object.values(it.scalingOptions ?? {})[0] ?? {};
  const cond = [
    ...(so.mobTypeStats ?? []).filter((m) => mob === undefined || m.mobTypes.includes(mob)).map((m) => fmt(condStats(m))),
    ...(so.areaStats ?? []).filter((a) => area === undefined || a.areaType === area).map((a) => fmt(condStats(a))),
  ].join(' | ');
  return {
    id: it.id,
    name: it.name,
    slot: it.type === 13 ? [WEAPON[it.weaponType], it.handType === 4 ? '2H' : ''].filter(Boolean).join(' ') : it.type === 14 ? RANGED[it.rangedWeaponType] ?? 'Ranged' : `${SLOT[it.type] ?? it.type}${it.armorType ? ` ${ARMOR[it.armorType]}` : ''}`,
    level: it.reqLvl ?? null,
    ilvl: so.ilvl ?? null,
    dps: so.unroundedDps ? +so.unroundedDps.toFixed(1) : null,
    base: fmt(so.stats ?? {}),
    conditionalStats: cond,
    hasEffect: !!it.itemEffects?.length,
    conditions: [...(it.mobTypes ?? []).map((m) => MOB[m]), ...(it.areaTypes ?? []).map((a) => AREA[a]), ...(it.creatureFamilies ?? []).map((f) => FAMILY[f])],
    source: source(it),
    rogue: rogueBlock(it) ?? 'ok',
  };
}).filter((r) => (r.level ?? 0) >= minLevel || r.level === null && minLevel === 0)
  .sort((a, b) => (a.rogue === 'ok' ? 0 : 1) - (b.rogue === 'ok' ? 0 : 1) || (b.level ?? 0) - (a.level ?? 0) || (b.ilvl ?? 0) - (a.ilvl ?? 0));

if (flag('tooltips')) {
  for (const r of rows.filter((r) => flag('all-classes') || r.rogue === 'ok')) {
    const d = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${r.id}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }).then((x) => x.json()).catch(() => null);
    const t = (d?.tooltip ?? '').replace(/<br ?\/?>/g, '\n').replace(/<\/(tr|td|th)>/g, ' ').replace(/<[^>]+>/g, '');
    r.effectText = t.split('\n').map((l) => l.trim()).filter((l) => /^(Equip|Use|Chance on hit|\(2\) Set)|Dragonkin|against|vs /i.test(l) && !/^Sell/.test(l)).join(' / ');
  }
}

const label = mob !== undefined ? `mob type ${MOB[mob]}` : area !== undefined ? `biome ${AREA[area]}` : `creature family ${FAMILY[family]}`;
console.log(`# Rogue gear with a ${label} affix`);
console.log(`Forever master ${info.head.slice(0, 10)} (database changed ${info.dbDate.slice(0, 10)}). ${rows.length} tagged items, ${rows.filter((r) => r.rogue === 'ok').length} usable by a Rogue.\n`);
const show = rows.filter((r) => flag('all-classes') || r.rogue === 'ok');
for (const r of show) {
  console.log(`- **${r.name}** (${r.id}) | ${r.slot} | req ${r.level ?? 'none'} / ilvl ${r.ilvl ?? '?'}${r.dps ? ` | ${r.dps} DPS` : ''}${r.rogue !== 'ok' ? ` | NOT USABLE: ${r.rogue}` : ''}`);
  console.log(`  base: ${r.base || 'none'}${r.conditionalStats ? ` | conditional: ${r.conditionalStats}` : ''}${r.hasEffect && !r.effectText ? ' | has a proc/effect (use --tooltips for text)' : ''}`);
  if (r.effectText) console.log(`  effect: ${r.effectText}`);
  console.log(`  source: ${r.source}`);
}
if (!flag('all-classes') && rows.length > show.length) console.log(`\n(${rows.length - show.length} more not usable by a Rogue; rerun with --all-classes to list them.)`);
if (val('json')) writeFileSync(val('json'), JSON.stringify(rows, null, 2));
