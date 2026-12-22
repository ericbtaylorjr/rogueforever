import { links } from '../links';
import raidSims from '../raidSims.json';
import type { GearItem } from '../types';
import { bisAlt, bisPieces, bisRings, bisTrinkets, bisWeapons, quest, trinkets, weaponWith, wraithfangKnives, type Piece } from './shared';

/*
 * Best in Slot per raid boss: the highest simulated gear for that boss's top spec, from WoWSims
 * (2 minute fight, the boss's own mob type and biome). Each boss changes a few slots of one shared set.
 */

const sealOfTheDawn: Piece = {
  itemId: 13209,
  name: 'Seal of the Dawn',
  quality: 'rare',
  source: 'Quest: The Active Agent',
  sourceLinks: [quest('The Active Agent', 5213, 'the-active-agent')],
};
const royalSeal: Piece = {
  itemId: 18465,
  name: "Royal Seal of Eldre'Thalas",
  quality: 'rare',
  source: 'Quest: Garona: A Study on Stealth and Treachery',
  sourceLinks: [quest('Garona: A Study on Stealth and Treachery', 7498, 'garona-a-study-on-stealth-and-treachery')],
};
const wildGodsFavor: Piece = { itemId: 278487, name: "Wild God's Favor", quality: 'epic', source: 'The Wild King (Hyjal Summit)' };
const chargedEyeball: Piece = { itemId: 280032, name: "Bolt's Charged Eyeball", quality: 'rare', source: "Bolt (The Shaper's Terrace)" };
const houndmastersRifle: Piece = { itemId: 11629, name: "Houndmaster's Rifle", quality: 'rare', source: 'Houndmaster Grebmar (Blackrock Depths)' };
const rune = bisAlt.runeGuardCaptain;
const { maelstrom } = bisTrinkets;
const heart = trinkets.heartOfWyrmthalak;

const elementalSlayer = { enchant: 'Lesser Elemental Slayer', enchantSpellId: 13655 };

interface BossGear {
  trinkets: [Piece, Piece];
  /** Defaults to Deathbringer with Crusader. */
  mainHand?: GearItem;
  /** Defaults to Eskhandar's Left Claw with +15 Agility. */
  offHand?: GearItem;
  /** Defaults to Crystalstring Hornbow. */
  ranged?: Piece;
  neck?: GearItem;
  wrists?: GearItem;
}

const gearFor = (b: BossGear): GearItem[] => {
  const x = bisPieces;
  return [
    x.head, b.neck ?? x.collar, x.shoulders, x.back, x.chest, b.wrists ?? x.wrists, x.hands, x.waist, x.legs,
    { ...x.feet, enchant: '+7 Agility', enchantSpellId: 20023 },
    { slot: 'Ring 1', ...bisRings.fallenAmbition },
    { slot: 'Ring 2', ...bisRings.loop },
    { slot: 'Trinket 1', ...b.trinkets[0] },
    { slot: 'Trinket 2', ...b.trinkets[1] },
    b.mainHand ?? weaponWith('Main hand', bisWeapons.deathbringer, 'crusader'),
    b.offHand ?? weaponWith('Off hand', bisWeapons.leftClaw, 'agility'),
    { slot: 'Ranged', ...(b.ranged ?? bisAlt.hornbow) },
  ];
};

const knucklebreaker = weaponWith('Main hand', bisAlt.knucklebreaker, 'crusader');
const abyssWrists: GearItem = { ...bisPieces.wrists, ...bisAlt.bandsOfTheAbyss };

const humanoid = gearFor({ trinkets: [royalSeal, rune], mainHand: knucklebreaker });
const humanoidMaelstrom = gearFor({ trinkets: [royalSeal, maelstrom], mainHand: knucklebreaker });
const beast = gearFor({ trinkets: [wildGodsFavor, maelstrom], ranged: houndmastersRifle });
const dragonkin = gearFor({ trinkets: [maelstrom, rune], ranged: bisAlt.javelin });
const heartMaelstrom = gearFor({ trinkets: [heart, maelstrom] });

interface EncounterBis {
  spec: string;
  gear: GearItem[];
  /** Shown above the table, e.g. a likely upgrade that can't be simulated yet. */
  note?: string;
}

const hemo = (gear: GearItem[], note?: string): EncounterBis => ({ spec: 'Subtlety Hemo Death Mark', gear, note });

/** Delete once both proc rates are verified and simulated. */
const demonWeapons =
  "Right Tusk of Umbrinoth and Quel'Shalla, the Perfect Darkness are not currently included due to unconfirmed proc rates, but are very likely Best in Slot. They will be added once their proc rates are verified, if they are Best in Slot.";

/** Keyed by encounter name in content.json. */
export const encounterBis: Record<string, EncounterBis | undefined> = {
  // Barrow Deeps
  Chillhowl: hemo(beast),
  'Elder Tangleclaw': hemo(humanoid),
  'Khalith the Dreadspinner & Broodweaver Arrax': hemo(beast),
  'Well of Sorrow': {
    spec: 'Mutilate Assassination',
    gear: gearFor({
      trinkets: [maelstrom, rune],
      neck: bisPieces.locket,
      mainHand: { slot: 'Main hand', ...bisWeapons.secarealas, ...elementalSlayer },
      offHand: weaponWith('Off hand', bisWeapons.felstriker, 'crusader'),
    }),
  },
  Amethrax: hemo(heartMaelstrom),
  "Del'lynar Songwood": hemo(humanoidMaelstrom),
  'Ravus and Darlissa': hemo(heartMaelstrom, demonWeapons),
  'Sonya Darkhallow': hemo(humanoidMaelstrom),
  Umbrinoth: hemo(heartMaelstrom, demonWeapons),
  // Hyjal Summit
  Bandalar: hemo(humanoid),
  'Ancient of Decay': hemo(gearFor({ trinkets: [maelstrom, rune] })),
  'Time-Lost Battalion': hemo(dragonkin),
  'Sylvestris Dusksong': hemo(gearFor({ trinkets: [wildGodsFavor, rune], ranged: houndmastersRifle })),
  'Old Gloomlurker': hemo(gearFor({ trinkets: [maelstrom, rune], offHand: { slot: 'Off hand', ...bisWeapons.leftClaw, ...elementalSlayer } })),
  'Gharalis the Abyssal': hemo(gearFor({ trinkets: [sealOfTheDawn, chargedEyeball], wrists: abyssWrists, ranged: wraithfangKnives })),
  'Kathris the Haunted': hemo(gearFor({ trinkets: [sealOfTheDawn, rune], wrists: abyssWrists, ranged: wraithfangKnives })),
  'Anara Chillwind': hemo(humanoid),
  'Elder Minderel': hemo(humanoid),
  'Tracker Stillwind': hemo(humanoid),
  'Council of Thorns': hemo(humanoid),
  'Nythus the Dreambound': hemo(dragonkin),
  'The Wild King': hemo(humanoid),
  // Onyxia's Lair
  Onyxia: hemo(gearFor({ trinkets: [maelstrom, heart], ranged: bisAlt.javelin })),
};

const simSettings: Record<string, string | undefined> = raidSims;

/** The WoWSims link for an encounter's Best in Slot sim. raidSims.json holds the part after the `#`: the whole setup, encoded by WoWSims. */
export const encounterSimUrl = (encounter: string): string | undefined => {
  const settings = simSettings[encounter];
  return settings && `${links.wowsims}#${settings}`;
};
