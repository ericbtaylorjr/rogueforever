---
name: affix-gear
description: List Rogue-usable gear with a conditional affix (a bonus that only applies against one mob type, in one biome, or against one creature family) from the WoWSims Forever item database. Use when asked which gear has a Dragonkin, Undead, Humanoid (any mob type), biome (Swamp, Cavernous, Snowy, Day/Night, seasons…) or creature-family (Troll, Murloc…) affix, or whether such gear beats standard BiS for a boss.
---

# Affix gear lookup

`scripts/gear-research/affix-gear.mjs` reads the WoWSims Forever database (`~/dev/forever`, always
`origin/master`, fetched first; state the commit and database date in your answer) and lists every item
whose bonus depends on the target or the place. It never edits the Handbook.

```
node scripts/gear-research/affix-gear.mjs --list                       # valid mob types, biomes, families
node scripts/gear-research/affix-gear.mjs --mob dragonkin --tooltips   # one mob type, with effect text
node scripts/gear-research/affix-gear.mjs --area cavernous             # one biome / condition
node scripts/gear-research/affix-gear.mjs --family troll
```

Exactly one of `--mob`, `--area`, `--family`. Optional: `--tooltips` (adds the effect text from Wowhead
Forever, one request per usable item; the database has the tag and the conditional stats but **not** the
text of procs and effects), `--min-level N`, `--all-classes` (also list what a Rogue can't equip),
`--json file` (write the rows), `--offline` (skip the git fetch; only if the user agrees to stale data).

## What the database tags

- **Mob type** (`mobTypes`, `mobTypeStats`): Beast, Demon, Dragonkin, Elemental, Giant, Humanoid, Mechanical,
  Undead. Conditional stats such as "+12 AP against Dragonkin" are in `mobTypeStats`; procs that scale
  against a type (Secare'alas, Drakefang Butcher) are tagged but their numbers are only in the tooltip.
- **Biome / condition** (`areaTypes`, `areaStats`): Forest/Grassland, Mountainous, Snowy, Desert, Swamp,
  Wasteland, Haunted, Cavernous, Volcanic, Strongholds/Cities, plus Day, Night, Water and the four seasons.
- **Creature family** (`creatureFamilies`): Naga, Satyr, Aquatic, Earth/Fire Elemental, Mountain Giant,
  Swine, Plant, Troll, Orc, Ogre, Wolf, Worgen, Murloc, Furbolg, Dwarf, Dinosaur, Serpentine, Elf, Winged.

The enums live in `~/dev/forever/proto/common.proto` (`MobType`, `AreaType`, `CreatureFamily`); if the
script prints a number it doesn't know, the enum grew: update the tables at the top of the script.

## Rogue usability (what the script filters)

Equippable means: not class-locked away from Rogue (class 4); cloth or leather armor only (no mail, plate);
one-hand axe, dagger, fist, mace or sword; held-in-off-hand items; bow, crossbow, gun or thrown (no wands, and no idols, librams, totems or sigils).
Excluded and reported as a count: two-handers, shields, staves, polearms, mail, plate, class-locked items.

**Equippable is not the same as useful.** Spell damage, healing, mana, resistance and block items pass the
filter. Say so in the answer instead of listing them as options; the useful ones carry Agility, Attack Power,
Hit, Crit, Haste, Expertise, Armor Penetration, or an on-hit proc that scales with the affix.

## Writing the answer

1. Group the output: **usable and relevant**, **equippable but no value to a Rogue**, **not usable**.
2. For each relevant item give the slot, level, DPS or stats, the conditional bonus and the source. A source
   of "none recorded" means the database hasn't got it yet: say so, don't guess a boss.
3. Judge each against the current Handbook pick for the slot (`src/content/builds/*.ts`, `shared.ts` for the
   Pre-raid BiS), by raw numbers first. Flat AP-against-type bonuses are small (usually 12–42 AP): only
   worth it when the fight is long against that type and the item's base stats are competitive.
4. Procs that are spells (Nature, Fire…) can miss and be resisted: treat any DPS you compute as an upper
   bound, and offer a WoWSims comparison if it looks close. Don't claim a sim result you haven't run.
5. Don't put results in the Handbook unless asked; then follow `update-endgame-gear` for gear lists.

## Mapping to bosses

- **Mob type** per boss is in `src/content/content.json` (`raids[].encounters[].mobType`, which can list
  several: Time-Lost Battalion is Humanoid, Giant and Dragonkin; Sylvestris is Humanoid then Beast). It also
  holds the sub-types (creature families) worked out from Warcraft Logs, e.g. "Undead, Dinosaur", so run
  `--family` for those too; "(Tentative)" marks one that isn't confirmed.
- **Biome** is only known per **zone** in the database (`zones[].areaTypes`): Hyjal Summit is
  Forest/Grassland + Mountainous, The Barrow Deeps is Haunted + Cavernous, Onyxia's Lair is Cavernous +
  Volcanic. There is no per-boss biome in the database (the sim's encounter data holds only generic
  targets), so a boss-level claim needs another source. Warcraft Logs gear and buff data cannot show it:
  gear has no affix field and no biome aura was found. Say so if asked to confirm a biome for one boss.

## Known results

- Dragonkin (Dec 12 2026, master 09ff1b358c): 14 items, 9 equippable by a Rogue, only **Secare'alas** (dagger,
  3.1 PPM Nature proc tripled vs Dragonkin, no source recorded yet) is a real upgrade candidate. The
  Dragonslayer's Javelin (Onyxia thrown, +24 AP vs Dragonkin) is a marginal ranged-slot option. Re-run
  rather than trusting this line; the database changes several times a day.
- Sub-types (Dec 21 2026, master 078a20c8a1; simmed on 4 builds in BiS and pre-raid gear): only **Bolt's Charged
  Eyeball** (Dinosaur, Gharalis: +0.4 to +2.4%), **Darkmoon Card: Maelstrom** (Aquatic, Well of Sorrow: about +2%)
  and **Secare'alas** (Winged: up to +2.3% pre-raid) gain. The Plant weapons and trinkets, Hammer of Expertise
  (Earth Elemental) and Gahz'rilla Fang (Aquatic) lose DPS, and Scented Runewood Brooch (Furbolg) is about even.
  Prism of Duality (Elf) procs on harmful spellcasts and Stoneshatter on ranged shots: no Rogue proc in the logs.
