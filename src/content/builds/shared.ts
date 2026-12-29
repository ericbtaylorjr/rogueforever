import type { GearAlternative, GearItem, GearSetId, ProTip, Rotation, RotationStep, StatPriority, TalentTree } from '../types';

/** Talent point split, Assassination / Combat / Subtlety, in each tree's colour. */
export const points = (assassination: number, combat: number, subtlety: number): TalentTree[] => [
  { name: 'Assassination', pts: assassination, color: '#7BE06B' },
  { name: 'Combat', pts: combat, color: '#FF6B5E' },
  { name: 'Subtlety', pts: subtlety, color: '#B98BFF' },
];

/**
 * The calculator with nothing spent: every build starts here until its talents are worked out
 * (after the Nov 2 rework). Paste the build's own link over it; `npm run talents -- --fix` then
 * fills `points(a, c, s)`.
 */
export const BLANK_TALENTS = 'https://www.wowhead.com/forever/talent-calc/rogue';

/** Stat weights that haven't been worked out yet: the Stats card says so. */
export const noStats: StatPriority = { relativeTo: 'Attack Power', stats: [] };

/** A rotation that hasn't been written yet. */
export const noRotation: Rotation = { opener: [], steps: [], tips: [] };

/**
 * Rotation lines every build shares, worded once so a row of the WoWSims APL reads the
 * same in every build that can fire it. Regenerate a build's rows with `npm run apl -- <spec>/<id>`.
 */
/** Shank, on cooldown whenever you won't cap energy (the APL's 80 energy or less; Boot Knife builds also need 3 combo points or fewer). */
export const shankStep: RotationStep = {
  press: 'Shank',
  note: "On cooldown, whenever you won't cap energy.",
};

/** Garrote as both end game Hemo builds (Subtlety Death Mark, Assassination Seal Fate) word it. */
export const endgameGarroteStep: RotationStep = { press: 'Garrote', note: 'Keep up at all times. Use Ghostly Strike as prio to allow reapply, else save Vanish as a backup if not available to reapply.' };

export const sliceAndDiceStep: RotationStep = {
  press: 'Slice and Dice',
  note: "Only once it has fallen off, with however many combo points you have. Don't refresh it early.",
};

export const tip = {
  meleeUptime: {
    text: 'Melee uptime is very important. Start attacking the moment the tank engages, and stay in melee range as much as possible.',
  },
  adrenalineRush: { text: 'Adrenaline Rush on cooldown, as long as Slice and Dice is up.' },
  /** Pre-rework APL wording: only the leveling builds still use it, until they are redone. */
  bladeFlurry: { text: 'Blade Flurry on cooldown, unless Slice and Dice has 2s or less left.' },
  premeditation: { text: 'Premeditation on cooldown, while you have 3 combo points or fewer.' },
  trinkets: { text: 'Trinkets on cooldown, once Slice and Dice is up. Trolls use Berserking on cooldown too.' },
  thistleTea: { text: 'Thistle Tea at 15 energy or less, while you have under 3 combo points.' },
  /** Pre-rework APL wording: only the leveling builds still use it, until they are redone. */
  pool: (builder: string): ProTip => ({
    text: `Pool energy in the last 2s of Slice and Dice. Only ${builder} at 0 combo points or 75+ energy, so you can reapply it the moment it falls off.`,
  }),
  vanishGarrote: {
    text: 'Consider fitting in a Vanish into Garrote right after the opener. It lets you be aggressive with your damage and resets your threat. Garrote needs you behind the target.',
    sweaty: true,
  },
  /** The shorter Vanish tip: Assassination Mutilate and Combat Backstab. */
  vanishGarroteWhenReady: {
    text: 'Cast Vanish into Garrote whenever Vanish comes back off cooldown and you have enough energy for the Garrote.',
    sweaty: true,
  },
  fightEnd: (letGo = 'Slice and Dice'): ProTip => ({
    text: `In the last 6s of the fight, Eviscerate at 3+ combo points and let ${letGo} go.`,
    sweaty: true,
  }),
} satisfies Record<string, ProTip | ((...args: never[]) => ProTip)>;

/**
 * One tip per race with a DPS racial. The APL times them around Adrenaline Rush, so builds
 * without it just use them on cooldown. Night Elves hold Cold Blood while Elune's Light is up.
 */
export const racialTips = ({
  adrenalineRush,
  coldBlood = true,
  bladeFlurry = true,
}: {
  adrenalineRush: boolean;
  coldBlood?: boolean;
  /** The build has Blade Flurry: the APL pairs Blood Fury with it. */
  bladeFlurry?: boolean;
}): ProTip[] => {
  const orcs: ProTip = {
    text: bladeFlurry
      ? 'Orcs: Blood Fury while Blade Flurry is up, and Blood Fury then Blade Flurry whenever Blade Flurry is ready.'
      : 'Orcs: Blood Fury on cooldown.',
  };
  return adrenalineRush
    ? [
        orcs,
        {
          text: "Night Elves: Elune's Light, then Adrenaline Rush, holding Adrenaline Rush until both are ready. Use Elune's Light on its own when Adrenaline Rush is 1.9 min or more away, and save Cold Blood until Elune's Light ends.",
        },
        {
          text: "Gnomes: pool to 90 energy, then Eureka! during Adrenaline Rush or whenever Adrenaline Rush is further away than Eureka!'s cooldown. During Eureka!, Thistle Tea at 25 energy or less.",
        },
      ]
    : [
        orcs,
        {
          text: coldBlood
            ? "Night Elves: Elune's Light on cooldown, and save Cold Blood until Elune's Light ends."
            : "Night Elves: Elune's Light on cooldown.",
        },
        {
          text: 'Gnomes: pool to 90 energy, then Eureka! on cooldown. During Eureka!, Thistle Tea at 25 energy or less.',
        },
      ];
};

/**
 * Adds the Riposte tip to a build that takes the Riposte talent (Combat tree, row 3): macro it with
 * the build's builder so it fires whenever it's available after a parry. It sits before the pooling tip.
 * The APL doesn't cast Riposte, so this is a talent tip, not a rotation row.
 */
export const withRiposte = (rotation: Rotation, builder: string): Rotation => {
  const riposte: ProTip = { text: `Macro Riposte with ${builder} so it fires whenever it's available after a parry.` };
  const at = rotation.tips.findIndex((t) => t.text.startsWith('Pool energy'));
  const index = at < 0 ? rotation.tips.length : at;
  return { ...rotation, tips: [...rotation.tips.slice(0, index), riposte, ...rotation.tips.slice(index)] };
};

/**
 * A leveling build's version of an endgame-style rotation: no opener at all, no
 * racial or Thistle Tea tips, the offensive Vanish tip swapped for a defensive one, and the trinket and
 * cooldown tips folded into one line about pairing them (and your racial) on a powerful mob or big pull.
 * `cooldowns` names the cooldown tips it replaces, in the order the rotation lists them (e.g. Adrenaline
 * Rush, Blade Flurry).
 */
export const forLeveling = (rotation: Rotation, cooldowns: string[]): Rotation => {
  const folded = new Set<ProTip>([tip.adrenalineRush, tip.bladeFlurry, tip.trinkets]);
  const isVanish = (t: ProTip) => /Vanish into (Garrote|Ambush)/.test(t.text);
  const defensive: ProTip = { text: 'Use Vanish and Evasion as defensive abilities if threat becomes an issue.' };
  const isRacial = (t: ProTip) => /^(Orcs|Night Elves|Gnomes):/.test(t.text);
  const firstFolded = rotation.tips.findIndex((t) => folded.has(t));
  const list = cooldowns.length > 1 ? `${cooldowns.slice(0, -1).join(', ')} and ${cooldowns.at(-1)}` : cooldowns[0];
  const paired: ProTip = { text: `Pair your trinkets and racial with ${list} on a powerful mob or big pull.` };
  return {
    ...rotation,
    opener: [],
    tips: rotation.tips.flatMap((t, i) =>
      i === firstFolded
        ? [paired]
        : isVanish(t)
          ? [defensive]
          : folded.has(t) || isRacial(t) || t === tip.thistleTea
            ? []
            : [t],
    ),
  };
};

/**
 * Level 60 gear that hasn't been listed yet. Blizzard has confirmed a full
 * itemization pass for Forever, so Classic Era BiS lists would be wrong at launch.
 */
export const noEndgameGear: Record<GearSetId, GearItem[]> = { prebis: [], bis: [] };

export type Piece = Omit<GearItem, 'slot'>;

/**
 * Pre-raid BiS: the slots every end game build shares, plus what differs per build (trinkets, leg
 * enchant, weapons). One WoWSims gear export per build; see the update-endgame-gear skill.
 * Precisely Calibrated Boomstick, Teebu's Blazing Longsword and Flurry Axe have no source in the Forever database; they're BoE drops.
 */
/** Ranged alternative for every build. Zevrim Thornhoof is in Dire Maul. */
const satyrsBow: GearAlternative = {
  itemId: 18323,
  name: "Satyr's Bow",
  quality: 'rare',
  source: 'Zevrim Thornhoof (Dire Maul)',
};

const deepJungleRifle: GearAlternative = {
  itemId: 280020,
  name: 'Deep Jungle Rifle',
  quality: 'rare',
  source: "Thunderhoof (The Shaper's Terrace)",
};

export const quest = (text: string, id: number, slug: string) => ({ text, href: `https://www.wowhead.com/forever/quest=${id}/${slug}` });
const undermineReals = {
  text: 'Tarnished Undermine Reals',
  href: 'https://www.wowhead.com/forever/currency=3469/tarnished-undermine-real',
  wowhead: { kind: 'currency', id: 3469 },
} as const;
const DM_TRIBUTE = 'Dire Maul North Tribute Chest';

/** Easier or cheaper options listed under the shared slots (collapsed). */
const beadsOfOgreMight: GearAlternative = {
  itemId: 22150,
  name: 'Beads of Ogre Might',
  quality: 'rare',
  source: 'Quest: Falrin\'s Vendetta',
  sourceLinks: [quest("Falrin's Vendetta", 8949, 'falrins-vendetta')],
};
const capeOfTheBlackBaron: GearAlternative = {
  itemId: 13340,
  name: 'Cape of the Black Baron',
  quality: 'rare',
  source: 'Baron Rivendare (Stratholme)',
};
const devilsaurGauntlets: GearAlternative = { itemId: 15063, name: 'Devilsaur Gauntlets', quality: 'rare', source: 'Leatherworking' };
const devilsaurLeggings: GearAlternative = { itemId: 15062, name: 'Devilsaur Leggings', quality: 'rare', source: 'Leatherworking' };
const theramorePauldrons: GearAlternative = {
  itemId: 271955,
  name: 'Theramore Pauldrons',
  quality: 'epic',
  source: 'Darkspear Islands exalted reputation',
  faction: 'Alliance',
};
const darkspearPauldrons: GearAlternative = {
  itemId: 272105,
  name: 'Darkspear Pauldrons',
  quality: 'epic',
  source: 'Darkspear Islands exalted reputation',
  faction: 'Horde',
};
const shadowcraftCap: GearAlternative = { itemId: 16707, name: 'Shadowcraft Cap', quality: 'rare', source: 'Darkmaster Gandling (Scholomance)' };
const shadowcraftTunic: GearAlternative = { itemId: 16721, name: 'Shadowcraft Tunic', quality: 'rare', source: 'General Drakkisath (Blackrock Spire)' };
const shadowcraftBracers: GearAlternative = {
  itemId: 16710,
  name: 'Shadowcraft Bracers',
  quality: 'rare',
  source: 'Instructor Malicia (Scholomance), Scholomance and Stratholme trash',
};
const shadowcraftBoots: GearAlternative = { itemId: 16711, name: 'Shadowcraft Boots', quality: 'rare', source: 'Rattlegore (Scholomance)' };
/** Every Darkmantle piece shares one source: the set's Wowhead page. */
const darkmantleSource = {
  source: 'Tier 0.5 upgrade',
  sourceLinks: [{ text: 'Tier 0.5 upgrade', href: 'https://www.wowhead.com/forever/item-set=512/darkmantle-armor#comments' }],
} satisfies Pick<GearAlternative, 'source' | 'sourceLinks'>;

/** Dungeon, crafted, reputation and BoE alternatives every end game build lists under the matching slot. */
const eyeOfRend: GearAlternative = { itemId: 12587, name: 'Eye of Rend', quality: 'rare', source: 'Warchief Rend Blackhand (Blackrock Spire)' };
const maskOfTheUnforgiven: GearAlternative = { itemId: 13404, name: 'Mask of the Unforgiven', quality: 'rare', source: 'The Unforgiven (Stratholme)' };
const pendantOfCelerity: GearAlternative = { itemId: 22340, name: 'Pendant of Celerity', quality: 'rare', source: 'Lord Valthalak (Blackrock Spire)' };
const imperialJewel: GearAlternative = { itemId: 11933, name: 'Imperial Jewel', quality: 'rare', source: 'Emperor Dagran Thaurissan (Blackrock Depths)' };
const darkmantleSpaulders: GearAlternative = { itemId: 22008, name: 'Darkmantle Spaulders', quality: 'rare', ...darkmantleSource };
const shadowcraftSpaulders: GearAlternative = { itemId: 16708, name: 'Shadowcraft Spaulders', quality: 'rare', source: 'Cannon Master Willey (Stratholme)' };
const cloakOfTheHonorGuard: GearAlternative = { itemId: 20073, name: 'Cloak of the Honor Guard', quality: 'epic', source: 'Arathi Basin exalted reputation', faction: 'Alliance' };
const deathguardsCloak: GearAlternative = { itemId: 20068, name: "Deathguard's Cloak", quality: 'epic', source: 'Arathi Basin exalted reputation', faction: 'Horde' };
const blackveilCape: GearAlternative = { itemId: 11626, name: 'Blackveil Cape', quality: 'rare', source: 'High Interrogator Gerstahn (Blackrock Depths)' };
const dawnArmor: GearAlternative = { itemId: 252483, name: 'Dawn Armor', quality: 'epic', boe: true, source: 'Leatherworking' };
const timbermawTunic: GearAlternative = { itemId: 252484, name: 'Timbermaw Tunic', quality: 'epic', source: 'Leatherworking' };
const bracersOfTheEclipse: GearAlternative = { itemId: 18375, name: 'Bracers of the Eclipse', quality: 'rare', source: 'Prince Tortheldrin (Dire Maul)' };
const deepfuryBracers: GearAlternative = { itemId: 13120, name: 'Deepfury Bracers', quality: 'rare', boe: true, source: 'BoE Drop' };
const darkmantleGrips: GearAlternative = { itemId: 226828, name: 'Darkmantle Grips', quality: 'epic', ...darkmantleSource };
const shadowcraftGloves: GearAlternative = { itemId: 16712, name: 'Shadowcraft Gloves', quality: 'rare', source: "Shadow Hunter Vosh'gajin (Blackrock Spire)" };
const shadowcraftBelt: GearAlternative = { itemId: 16713, name: 'Shadowcraft Belt', quality: 'rare', source: 'Blackrock Spire trash' };
const shadowcraftPants: GearAlternative = { itemId: 16709, name: 'Shadowcraft Pants', quality: 'rare', source: 'Baron Rivendare (Stratholme)' };
const swiftwalkerBoots: GearAlternative = { itemId: 12553, name: 'Swiftwalker Boots', quality: 'rare', source: 'Princess Moira Bronzebeard (Blackrock Depths)' };
const mongooseBoots: GearAlternative = { itemId: 18506, name: 'Mongoose Boots', quality: 'rare', source: 'Leatherworking' };
const blackcrow: GearAlternative = { itemId: 12651, name: 'Blackcrow', quality: 'rare', source: "Shadow Hunter Vosh'gajin (Blackrock Spire)" };

const mightOfTheTimbermaw: GearAlternative = { itemId: 19044, name: 'Might of the Timbermaw', quality: 'rare', source: 'BoE Drop' };
const defilersLeatherGirdle: GearAlternative = {
  itemId: 20190,
  name: "Defiler's Leather Girdle",
  quality: 'rare',
  source: 'Arathi Basin honored reputation',
  faction: 'Horde',
};
const highlandersLeatherGirdle: GearAlternative = {
  itemId: 20045,
  name: "Highlander's Leather Girdle",
  quality: 'rare',
  source: 'Arathi Basin honored reputation',
  faction: 'Alliance',
};
const darkmantleBelt: GearAlternative = { itemId: 22002, name: 'Darkmantle Belt', quality: 'rare', ...darkmantleSource };
const blackstoneRing: GearAlternative = { itemId: 17713, name: 'Blackstone Ring', quality: 'rare', source: 'Princess Theradras (Maraudon)' };
const tarnishedElvenRing: GearAlternative = { itemId: 18500, name: 'Tarnished Elven Ring', quality: 'rare', source: DM_TRIBUTE };

/** The Trinket 2 alternative every end game build lists: no Blackhand's Breadth or Hand of Justice to chase. */
const highborneResearchTablet: GearAlternative = {
  itemId: 260205,
  name: 'Highborne Research Tablet',
  quality: 'uncommon',
  source: 'Quest: Your Final Reward',
  sourceLinks: [{ text: 'Your Final Reward', href: 'https://www.wowhead.com/forever/quest=89053/your-final-reward' }],
  faction: 'Alliance',
  note: 'Equivalent, or even slightly better.',
};

/** Trinket 2 alternatives. A build's own Trinket 2 is left out of its list, so nothing shows twice. */
const trinketAlternatives: GearAlternative[] = [
  highborneResearchTablet,
  { itemId: 11815, name: 'Hand of Justice', quality: 'rare', source: 'Emperor Dagran Thaurissan (Blackrock Depths)' },
  { itemId: 272437, name: 'Adaptive Combat Assistant', quality: 'rare', source: undermineReals.text, sourceLinks: [undermineReals] },
  { itemId: 18537, name: 'Counterattack Lodestone', quality: 'rare', source: DM_TRIBUTE },
  { itemId: 280065, name: 'Behemoth Bones', quality: 'rare', source: '—' },
  {
    itemId: 270275,
    name: 'Cleansed Vilebranch Medallion',
    quality: 'uncommon',
    source: 'Quest: Saving Sharpbeak',
    sourceLinks: [quest('Saving Sharpbeak', 2994, 'saving-sharpbeak')],
    faction: 'Alliance',
  },
  {
    itemId: 19120,
    name: 'Rune of the Guard Captain',
    quality: 'uncommon',
    source: 'Quest: Job Opening: Guard Captain of Revantusk Village',
    sourceLinks: [quest('Job Opening: Guard Captain of Revantusk Village', 7862, 'job-opening-guard-captain-of-revantusk-village')],
    faction: 'Horde',
  },
];

const preRaidShared: Record<string, GearItem> = {
  head: { slot: 'Head', itemId: 226829, name: 'Darkmantle Cap', quality: 'epic', ...darkmantleSource, enchant: '+8 Agility', enchantSpellId: 15401, alternatives: [shadowcraftCap, eyeOfRend, maskOfTheUnforgiven] },
  neck: { slot: 'Neck', itemId: 15411, name: 'Mark of Fordring', quality: 'rare', source: 'Quest: In Dreams', sourceLinks: [{ text: 'In Dreams', href: 'https://www.wowhead.com/forever/quest=5944' }], alternatives: [beadsOfOgreMight, pendantOfCelerity, imperialJewel], enchant: '+5 Agility', enchantSpellId: 13365 },
  shoulders: { slot: 'Shoulders', itemId: 15058, name: 'Stormshroud Shoulders', quality: 'rare', source: 'Elemental Leatherworking (BoE)', alternatives: [theramorePauldrons, darkspearPauldrons, darkmantleSpaulders, shadowcraftSpaulders] },
  back: { slot: 'Back', itemId: 272414, name: "Howler's Furs", quality: 'rare', source: 'Tarnished Undermine Reals', sourceLinks: [{ text: 'Tarnished Undermine Reals', href: 'https://www.wowhead.com/forever/currency=3469/tarnished-undermine-real', wowhead: { kind: 'currency', id: 3469 } }], enchant: '+5 Agility', enchantSpellId: 1219587, alternatives: [capeOfTheBlackBaron, cloakOfTheHonorGuard, deathguardsCloak, blackveilCape] },
  chest: { slot: 'Chest', itemId: 15056, name: 'Stormshroud Armor', quality: 'rare', source: 'Elemental Leatherworking (BoE)', enchant: 'Greater Stats', enchantSpellId: 19988, alternatives: [{ itemId: 226825, name: 'Darkmantle Tunic', quality: 'epic', ...darkmantleSource }, shadowcraftTunic, dawnArmor, timbermawTunic] },
  wrists: { slot: 'Wrists', itemId: 226830, name: 'Darkmantle Bracers', quality: 'rare', ...darkmantleSource, enchant: '+9 Agility', enchantSpellId: 1248599, alternatives: [shadowcraftBracers, bracersOfTheEclipse, deepfuryBracers] },
  hands: { slot: 'Hands', itemId: 21278, name: 'Stormshroud Gloves', quality: 'rare', source: 'Elemental Leatherworking (BoE)', enchant: '+10 Agility', enchantSpellId: 20012, alternatives: [devilsaurGauntlets, darkmantleGrips, shadowcraftGloves] },
  waist: { slot: 'Waist', itemId: 272395, name: "Assassin's Waistguard", quality: 'epic', source: 'Tarnished Undermine Reals', sourceLinks: [{ text: 'Tarnished Undermine Reals', href: 'https://www.wowhead.com/forever/currency=3469/tarnished-undermine-real', wowhead: { kind: 'currency', id: 3469 } }], alternatives: [mightOfTheTimbermaw, defilersLeatherGirdle, highlandersLeatherGirdle, darkmantleBelt, shadowcraftBelt] },
  feet: { slot: 'Feet', itemId: 226831, name: 'Darkmantle Footpads', quality: 'epic', ...darkmantleSource, enchant: 'Minor Speed', enchantSpellId: 13889, alternatives: [shadowcraftBoots, swiftwalkerBoots, mongooseBoots] },
  ring1: { slot: 'Ring 1', itemId: 19325, name: "Don Julio's Band", quality: 'epic', source: 'Alterac Valley exalted reputation' },
  ring2: { slot: 'Ring 2', itemId: 272408, name: "Cutthroat's Signet", quality: 'rare', source: 'Tarnished Undermine Reals', sourceLinks: [{ text: 'Tarnished Undermine Reals', href: 'https://www.wowhead.com/forever/currency=3469/tarnished-undermine-real', wowhead: { kind: 'currency', id: 3469 } }], alternatives: [blackstoneRing, tarnishedElvenRing] },
  ranged: { slot: 'Ranged', itemId: 2100, name: 'Precisely Calibrated Boomstick', quality: 'epic', source: 'BoE Drop', alternatives: [satyrsBow, deepJungleRifle, blackcrow] },
};

const stormshroudShoulders: GearAlternative = { itemId: 15058, name: 'Stormshroud Shoulders', quality: 'rare', source: 'Elemental Leatherworking (BoE)' };
const stormshroudGloves: GearAlternative = { itemId: 21278, name: 'Stormshroud Gloves', quality: 'rare', source: 'Elemental Leatherworking (BoE)' };
const stormshroudPantsAlt: GearAlternative = { itemId: 15057, name: 'Stormshroud Pants', quality: 'rare', source: 'Elemental Leatherworking (BoE)' };

/** The slots the Devilsaur builds (Combat and both Hemo builds) swap out of the Stormshroud set, with Dawn Armor. */
const devilsaurSlots = {
  shoulders: { slot: 'Shoulders', itemId: 226826, name: 'Darkmantle Spaulders', quality: 'rare', ...darkmantleSource, alternatives: [stormshroudShoulders, theramorePauldrons, darkspearPauldrons, shadowcraftSpaulders] },
  chest: { slot: 'Chest', itemId: 252483, name: 'Dawn Armor', quality: 'epic', boe: true, source: 'Leatherworking', enchant: 'Greater Stats', enchantSpellId: 19988, alternatives: [{ itemId: 226825, name: 'Darkmantle Tunic', quality: 'epic', ...darkmantleSource }, shadowcraftTunic, timbermawTunic] },
  hands: { slot: 'Hands', itemId: 15063, name: 'Devilsaur Gauntlets', quality: 'rare', source: 'Leatherworking', enchant: '+10 Agility', enchantSpellId: 20012, alternatives: [stormshroudGloves, darkmantleGrips, shadowcraftGloves] },
  legs: { slot: 'Legs', itemId: 15062, name: 'Devilsaur Leggings', quality: 'rare', source: 'Leatherworking', enchant: '+8 Agility', enchantSpellId: 15401, alternatives: [stormshroudPantsAlt, shadowcraftPants] },
} as const satisfies Record<string, GearItem>;

const stormshroudPants: Piece = { itemId: 15057, name: 'Stormshroud Pants', quality: 'rare', source: 'Elemental Leatherworking (BoE)' };
const darkmantlePants: Piece = { itemId: 226827, name: 'Darkmantle Pants', quality: 'rare', ...darkmantleSource };
/** Mutilate's chest: Darkmantle Tunic, with the Stormshroud Armor the shared Pre-raid list uses ahead of it as an alternative. */
const mutilateChest: GearItem = {
  slot: 'Chest',
  itemId: 226825,
  name: 'Darkmantle Tunic',
  quality: 'epic',
  ...darkmantleSource,
  enchant: 'Greater Stats',
  enchantSpellId: 19988,
  alternatives: [{ itemId: 15056, name: 'Stormshroud Armor', quality: 'rare', source: 'Elemental Leatherworking (BoE)' }, shadowcraftTunic, dawnArmor, timbermawTunic],
};
/** The leg enchants the builds use (none is also an option). */
const legEnchant = {
  none: {},
  agility: { enchant: '+8 Agility', enchantSpellId: 15401 },
  rapidity: { enchant: 'Rapidity', enchantSpellId: 22841 },
} as const;

export const trinkets = {
  handOfJustice: { itemId: 11815, name: 'Hand of Justice', quality: 'rare', source: 'Emperor Dagran Thaurissan (Blackrock Depths)' },
  heartOfWyrmthalak: { itemId: 22321, name: 'Heart of Wyrmthalak', quality: 'rare', source: 'Overlord Wyrmthalak (Blackrock Spire)' },
  blackhandsBreadth: { itemId: 13965, name: "Blackhand's Breadth", quality: 'rare', source: "Quest: General Drakkisath's Demise / For The Horde!", sourceLinks: [{ text: "General Drakkisath's Demise", href: 'https://www.wowhead.com/forever/quest=5102' }, { text: 'For The Horde!', href: 'https://www.wowhead.com/forever/quest=4974' }] },
} as const satisfies Record<string, Piece>;

export const crusader = { enchant: 'Crusader', enchantSpellId: 20007 };
const agilityWeapon = { enchant: '+15 Agility', enchantSpellId: 23794 };

export const weapons = {
  felstriker: { itemId: 12590, name: 'Felstriker', quality: 'epic', source: 'Warchief Rend Blackhand (Blackrock Spire)' },
  distractingDagger: { itemId: 18392, name: 'Distracting Dagger', quality: 'rare', source: 'Prince Tortheldrin (Dire Maul)' },
  persuader: { itemId: 22384, name: 'Persuader', quality: 'epic', source: 'Blacksmithing' },
  teebus: { itemId: 1728, name: "Teebu's Blazing Longsword", quality: 'epic', source: 'BoE Drop' },
  flurryAxe: { itemId: 871, name: 'Flurry Axe', quality: 'epic', source: 'BoE Drop' },
} as const satisfies Record<string, Piece>;

/** Main hand alternatives for the Combat Sinister Strike, Venom and both Hemo builds. Sword of Zeal has no source in the database; it's a BoE drop. */
export const combatMainHandAlternatives: GearAlternative[] = [
  weapons.teebus,
  { itemId: 6622, name: 'Sword of Zeal', quality: 'rare', source: 'BoE Drop' },
  { itemId: 811, name: 'Axe of the Deep Woods', quality: 'epic', source: 'BoE Drop' },
  { itemId: 11684, name: 'Ironfoe', quality: 'epic', source: 'Emperor Dagran Thaurissan (Blackrock Depths)' },
  { itemId: 12940, name: "Dal'Rend's Sacred Charge", quality: 'rare', source: 'Warchief Rend Blackhand (Blackrock Spire)' },
];

/** Daggers listed under more than one hand. */
const alcorsSunrazor: GearAlternative = { itemId: 14555, name: "Alcor's Sunrazor", quality: 'epic', source: 'BoE Drop' };
const bonescraper: GearAlternative = { itemId: 13368, name: 'Bonescraper', quality: 'rare', source: 'Baron Rivendare (Stratholme)' };

/** Off hand alternatives for the Combat Sinister Strike and Venom builds, ahead of Distracting Dagger. */
export const combatOffHandAlternatives: GearAlternative[] = [
  { itemId: 12939, name: "Dal'Rend's Tribal Guardian", quality: 'rare', source: 'Warchief Rend Blackhand (Blackrock Spire)' },
  weapons.felstriker,
  alcorsSunrazor,
  bonescraper,
];

export const theLobotomizer: GearAlternative = { itemId: 19324, name: 'The Lobotomizer', quality: 'epic', source: 'Alterac Valley exalted reputation' };
const heartseeker: GearAlternative = { itemId: 12783, name: 'Heartseeker', quality: 'rare', source: 'Blacksmithing' };

/** Main hand dagger alternatives the dagger builds share; Mutilate adds The Lobotomizer and Heartseeker, Backstab adds Heartseeker. */
export const daggerMainHandAlternatives: GearAlternative[] = [
  alcorsSunrazor,
  { itemId: 12709, name: "Pip's Skinner", quality: 'rare', source: 'The Beast (Blackrock Spire)' },
  bonescraper,
];
export const backstabMainHandAlternatives: GearAlternative[] = [...daggerMainHandAlternatives, heartseeker];
/** Off hand alternatives for both Hemo builds, ahead of Distracting Dagger. */
export const hemoOffHandAlternatives: GearAlternative[] = [weapons.flurryAxe, bonescraper];
export const mutilateMainHandAlternatives: GearAlternative[] = [
  ...daggerMainHandAlternatives,
  theLobotomizer,
  heartseeker,
];

/** Off hand dagger alternatives for Assassination Mutilate. */
export const mutilateOffHandAlternatives: GearAlternative[] = [
  { itemId: 286613, name: "King Mosh's Tooth", quality: 'rare', source: "King Mosh (Un'Goro Crater)" },
  bonescraper,
  { itemId: 5267, name: 'Scarlet Kris', quality: 'rare', source: 'BoE Drop' },
  { itemId: 14024, name: 'Frightalon', quality: 'rare', source: 'Kirtonos the Herald (Scholomance)' },
];

/** A main hand or off hand with its enchant: Crusader or the +15 Agility weapon enchant. */
export const weaponWith = (slot: 'Main hand' | 'Off hand', item: Piece, enchant: 'crusader' | 'agility'): GearItem => ({
  slot,
  ...item,
  ...(enchant === 'crusader' ? crusader : agilityWeapon),
});

interface PreRaid {
  /** Trinket 2. Trinket 1 is always Heart of Wyrmthalak. */
  trinket: Piece;
  legs: keyof typeof legEnchant;
  /** Devilsaur set: Darkmantle Spaulders, Dawn Armor, Devilsaur Gauntlets and Leggings (legs is ignored). */
  devilsaur?: boolean;
  mainHand: [Piece, 'crusader' | 'agility'];
  offHand: [Piece, 'crusader' | 'agility'];
  /** Main hand alternatives for this build, collapsed under its main hand. */
  mainHandAlternatives?: GearAlternative[];
  /** Off hand alternatives for this build, listed before Distracting Dagger. */
  offHandAlternatives?: GearAlternative[];
  /** Best in Slot picks for this build. */
  bis?: BestInSlot;
}

/** Pre-raid BiS for one build, plus its Best in Slot when given. */
export const preRaidGear = (b: PreRaid): Record<GearSetId, GearItem[]> => {
  const p = preRaidShared;
  // Distracting Dagger is the off hand alternative wherever it isn't already the pick.
  const offHandAlternatives = [...(b.offHandAlternatives ?? []), weapons.distractingDagger].filter((a) => a.itemId !== b.offHand[0].itemId);
  const d = b.devilsaur ? devilsaurSlots : undefined;
  return {
    prebis: [
      p.head, p.neck, d ? d.shoulders : p.shoulders, p.back, d ? d.chest : mutilateChest, p.wrists, d ? d.hands : p.hands, p.waist,
      d ? d.legs : { slot: 'Legs', ...stormshroudPants, ...legEnchant[b.legs], alternatives: [darkmantlePants, devilsaurLeggings, shadowcraftPants] },
      p.feet, p.ring1, p.ring2,
      { slot: 'Trinket 1', ...trinkets.heartOfWyrmthalak },
      { slot: 'Trinket 2', ...b.trinket, alternatives: trinketAlternatives.filter((a) => a.itemId !== b.trinket.itemId) },
      {
        ...weaponWith('Main hand', ...b.mainHand),
        ...(b.mainHandAlternatives && { alternatives: b.mainHandAlternatives }),
      },
      {
        ...weaponWith('Off hand', ...b.offHand),
        ...(offHandAlternatives.length > 0 && { alternatives: offHandAlternatives }),
      },
      p.ranged,
    ],
    bis: b.bis ? bestInSlot(b.bis) : [],
  };
};

/** Best in Slot: the pieces the builds share and the few they swap. */
export const bisPieces = {
  head: { slot: 'Head', itemId: 278488, name: 'Thaloruun, Crown of the Wild King', quality: 'epic', source: 'The Wild King (Hyjal Summit)', enchant: '+8 Agility', enchantSpellId: 15401 },
  locket: { slot: 'Neck', itemId: 279498, name: 'Locket of Forbidden Love', quality: 'epic', source: 'Ravus and Darlissa (Barrow Deeps)', enchant: '+5 Agility', enchantSpellId: 13365 },
  collar: { slot: 'Neck', itemId: 18205, name: "Eskhandar's Collar", quality: 'epic', source: "Onyxia (Onyxia's Lair)", enchant: '+5 Agility', enchantSpellId: 13365 },
  shoulders: { slot: 'Shoulders', itemId: 280876, name: 'Grimstitch Spaulders', quality: 'epic', source: 'Kathris the Haunted (Hyjal Summit)' },
  back: { slot: 'Back', itemId: 18204, name: "Eskhandar's Pelt", quality: 'epic', source: 'Chillhowl (Barrow Deeps)', enchant: '+5 Agility', enchantSpellId: 1219587 },
  chest: { slot: 'Chest', itemId: 280879, name: 'Grimstitch Chestpiece', quality: 'epic', source: 'The Wild King (Hyjal Summit)', enchant: 'Greater Stats', enchantSpellId: 19988 },
  wrists: { slot: 'Wrists', itemId: 278948, name: 'Destructive Bindings', quality: 'epic', source: 'Umbrinoth (Barrow Deeps)', enchant: '+9 Agility', enchantSpellId: 1248599 },
  hands: { slot: 'Hands', itemId: 280875, name: 'Grimstitch Gloves', quality: 'epic', source: 'Ravus and Darlissa (Barrow Deeps)', enchant: '+10 Agility', enchantSpellId: 20012 },
  waist: { slot: 'Waist', itemId: 278308, name: 'Moonsplitter Cord', quality: 'epic', source: 'Anara Chillwind (Hyjal Summit)' },
  legs: { slot: 'Legs', itemId: 280872, name: 'Grimstitch Pants', quality: 'epic', source: 'Sonya Darkhallow (Barrow Deeps)', enchant: '+8 Agility', enchantSpellId: 15401 },
  feet: { slot: 'Feet', itemId: 280878, name: 'Grimstitch Boots', quality: 'epic', source: 'Tracker Stillwind (Hyjal Summit)', enchant: 'Minor Speed', enchantSpellId: 13889 },
} as const satisfies Record<string, GearItem>;

export const bisRings = {
  fallenAmbition: { itemId: 280212, name: 'Band of Fallen Ambition', quality: 'epic', source: 'The Wild King (Hyjal Summit)' },
  uncertainCircle: { itemId: 278945, name: 'The Uncertain Circle', quality: 'epic', source: "Del'lynar Songwood (Barrow Deeps)" },
  loop: { itemId: 278433, name: 'Loop of Lingering Echoes', quality: 'epic', source: 'Gharalis the Abyssal (Hyjal Summit)' },
} as const satisfies Record<string, Piece>;

export const bisWeapons = {
  secarealas: { itemId: 278461, name: "Secare'alas, Edge of Shattering Skies", quality: 'epic', source: 'Nythus the Dreambound (Hyjal Summit)' },
  felstriker: weapons.felstriker,
  rumination: { itemId: 278218, name: 'Rumination', quality: 'epic', source: 'Time-Lost Battalion (Hyjal Summit)' },
  leftClaw: { itemId: 18202, name: "Eskhandar's Left Claw", quality: 'epic', source: 'Bandalar, Summit Guardian (Hyjal Summit)' },
  deathbringer: { itemId: 17068, name: 'Deathbringer', quality: 'epic', source: "Onyxia (Onyxia's Lair)" },
  razor: { itemId: 272596, name: "Premier High Warlord's Razor", quality: 'epic', source: 'PvP (Rank 14)' },
  quelshalla: { itemId: 276786, name: "Quel'Shalla, the Perfect Darkness", quality: 'epic', source: 'Sonya Darkhallow (Barrow Deeps, quest)' },
} as const satisfies Record<string, Piece>;

export const bisTrinkets = {
  vilebranchMedallion: trinketAlternatives.find((a) => a.itemId === 270275) as GearAlternative,
  maelstrom: { itemId: 19289, name: 'Darkmoon Card: Maelstrom', quality: 'epic', source: 'Quest: Darkmoon Elementals Deck' },
  rightTusk: { itemId: 280573, name: 'Right Tusk of Umbrinoth', quality: 'epic', source: 'Umbrinoth (Barrow Deeps)' },
} as const satisfies Record<string, Piece>;

export const wraithfangKnives: GearItem = { slot: 'Ranged', itemId: 278260, name: 'Wraithfang Knives', quality: 'epic', source: 'Time-Lost Battalion (Hyjal Summit)' };

interface BestInSlot {
  /** Which build this is, for the alternatives that only some builds list. */
  build: 'mutilate' | 'backstab' | 'other';
  neck: 'locket' | 'collar';
  /** Ring 1, then Ring 2. */
  rings: [keyof typeof bisRings, keyof typeof bisRings];
  /** Trinket 2. Trinket 1 is always Heart of Wyrmthalak. */
  trinket: keyof typeof bisTrinkets;
  /** Both hands carry Crusader. */
  mainHand: keyof typeof bisWeapons;
  offHand: keyof typeof bisWeapons;
  /** A main hand alternative only this build lists, shown first. */
  mainHandAlternative?: keyof typeof bisWeapons;
}

const bandalar = 'Bandalar, Summit Guardian (Hyjal Summit)';
const sylvestris = 'Sylvestris Dusksong (Hyjal Summit)';
const chillhowl = 'Chillhowl (Barrow Deeps)';

export const bisAlt = {
  grimstitchMask: { itemId: 280877, name: 'Grimstitch Mask', quality: 'epic', source: "Onyxia (Onyxia's Lair)" },
  festeringMadness: { itemId: 278237, name: 'Mask of Festering Madness', quality: 'epic', source: 'Ancient of Decay (Hyjal Summit)' },
  locket: { itemId: 279498, name: 'Locket of Forbidden Love', quality: 'epic', source: 'Ravus and Darlissa (Barrow Deeps)' },
  seed: { itemId: 278271, name: 'Seed of Unreason', quality: 'epic', source: 'Ancient of Decay (Hyjal Summit)' },
  toothPendant: { itemId: 18404, name: 'Onyxia Tooth Pendant', quality: 'epic', source: 'Quest: For All To See / Celebrating Good Times' },
  collar: { itemId: 18205, name: "Eskhandar's Collar", quality: 'epic', source: "Onyxia (Onyxia's Lair)" },
  craftedSpaulders: {
    itemId: 273930,
    name: 'Grimstitch Spaulders',
    quality: 'epic',
    source: 'Leatherworking',
    crafted: true,
    note: 'Shoulder slot options are limited, so crafting these is a good place to start.',
  },
  phantomCloak: { itemId: 278259, name: 'Phantom Commander Cloak', quality: 'epic', source: 'Time-Lost Battalion (Hyjal Summit)' },
  omenfurPelt: { itemId: 278962, name: 'Omenfur Pelt', quality: 'epic', source: 'Elder Tangleclaw (Barrow Deeps)' },
  scarletfangVest: { itemId: 278935, name: 'Scarletfang Vest', quality: 'epic', source: 'Khalith the Dreadspinner (Barrow Deeps)' },
  lightlessVest: { itemId: 278509, name: 'Vest of the Lightless Sky', quality: 'epic', source: bandalar },
  dawnArmor,
  nightwardenBindings: { itemId: 278977, name: 'Nightwarden Bindings', quality: 'epic', source: 'Sonya Darkhallow (Barrow Deeps)' },
  bandsOfTheAbyss: { itemId: 278435, name: 'Bands of the Abyss', quality: 'epic', source: 'Gharalis the Abyssal (Hyjal Summit)' },
  stillwindsBindings: { itemId: 278502, name: "Stillwind's Bindings", quality: 'epic', source: 'Tracker Stillwind (Hyjal Summit)', note: 'Good if you are wielding two swords.' },
  stolenDivinity: { itemId: 280209, name: 'Gloves of Stolen Divinity', quality: 'epic', source: 'The Wild King (Hyjal Summit)' },
  ironRavenTalons: { itemId: 279503, name: 'Talons of the Iron Raven', quality: 'epic', source: 'Sonya Darkhallow (Barrow Deeps)' },
  godhunterGrips: { itemId: 278390, name: 'Godhunter Grips', quality: 'epic', source: 'Tracker Stillwind (Hyjal Summit)' },
  loversGuile: { itemId: 278965, name: "Lover's Guile", quality: 'epic', source: 'Ravus and Darlissa (Barrow Deeps)' },
  assassinsWaistguard: { itemId: 272395, name: "Assassin's Waistguard", quality: 'epic', source: undermineReals.text, sourceLinks: [undermineReals] },
  dusksongDungarees: { itemId: 278294, name: 'Dusksong Dungarees', quality: 'epic', source: sylvestris },
  nightsaberLeggings: { itemId: 279488, name: 'Nightsaber Leggings', quality: 'epic', source: 'Council of Thorns (Hyjal Summit)' },
  stillwaterStriders: { itemId: 278930, name: 'Stillwater Striders', quality: 'epic', source: 'Well of Sorrow (Barrow Deeps)' },
  grovewalkerTreads: { itemId: 278211, name: 'Grovewalker Treads', quality: 'epic', source: bandalar },
  foreststalkerTreads: { itemId: 278480, name: 'Foreststalker Treads', quality: 'epic', source: 'Elder Minderel (Hyjal Summit)' },
  loop: { itemId: 278433, name: 'Loop of Lingering Echoes', quality: 'epic', source: 'Gharalis the Abyssal (Hyjal Summit)' },
  uncertainCircle: { itemId: 278945, name: 'The Uncertain Circle', quality: 'epic', source: "Del'lynar Songwood (Barrow Deeps)" },
  donJulios: { itemId: 19325, name: "Don Julio's Band", quality: 'epic', source: 'Alterac Valley exalted reputation' },
  wardensSignet: { itemId: 275981, name: "Warden's Signet of Ferocity", quality: 'epic', source: 'The Watchers exalted reputation' },
  battleChicken: { itemId: 10725, name: 'Gnomish Battle Chicken', quality: 'common', source: 'Engineering' },
  runeGuardCaptain: trinketAlternatives.find((a) => a.itemId === 19120) as GearAlternative,
  vilebranchMedallion: trinketAlternatives.find((a) => a.itemId === 270275) as GearAlternative,
  rumination: { itemId: 278218, name: 'Rumination', quality: 'epic', source: 'Time-Lost Battalion (Hyjal Summit)' },
  knucklebreaker: { itemId: 278555, name: 'Deepscar Knucklebreaker', quality: 'epic', source: chillhowl },
  edgeOfObsession: { itemId: 278670, name: 'Edge of Obsession', quality: 'epic', source: 'Ravus and Darlissa (Barrow Deeps)' },
  secarealas: { itemId: 278461, name: "Secare'alas, Edge of Shattering Skies", quality: 'epic', source: 'Nythus the Dreambound (Hyjal Summit)' },
  razor: { itemId: 272596, name: "Premier High Warlord's Razor", quality: 'epic', source: 'PvP (Rank 14)' },
  grandMarshalsDirk: { itemId: 272843, name: "Premier Grand Marshal's Dirk", quality: 'epic', source: 'PvP (Rank 14)' },
  grandMarshalsHandaxe: { itemId: 272839, name: "Premier Grand Marshal's Handaxe", quality: 'epic', source: 'PvP (Rank 14)' },
  grandMarshalsSwiftblade: { itemId: 272859, name: "Premier Grand Marshal's Swiftblade", quality: 'epic', source: 'PvP (Rank 14)' },
  felstriker: { ...weapons.felstriker },
  leftClaw: { itemId: 18202, name: "Eskhandar's Left Claw", quality: 'epic', source: bandalar },
  stormwraithsTalon: { itemId: 278220, name: "Stormwraith's Talon", quality: 'epic', source: sylvestris },
  hornbow: { itemId: 278666, name: 'Crystalstring Hornbow', quality: 'epic', source: chillhowl },
  javelin: { itemId: 228165, name: "Dragonslayer's Javelin", quality: 'epic', source: "Onyxia (Onyxia's Lair)" },
  boomstick: { itemId: 2100, name: 'Precisely Calibrated Boomstick', quality: 'epic', source: 'BoE Drop' } as GearAlternative,
} satisfies Record<string, GearAlternative>;

/** Best in Slot alternatives per slot. `only` limits an item to those builds; `not` leaves it off them. An item already Best in Slot in the same slot (or ring and trinket pair) isn't repeated. */
type AltRule = { item: GearAlternative; only?: BestInSlot['build'][]; not?: BestInSlot['build'][] };
const bisAlternatives: Record<string, AltRule[]> = {
  Head: [{ item: bisAlt.grimstitchMask }, { item: bisAlt.festeringMadness }],
  Neck: [{ item: bisAlt.locket }, { item: bisAlt.seed }, { item: bisAlt.toothPendant }, { item: bisAlt.collar }],
  Shoulders: [{ item: bisAlt.craftedSpaulders }],
  Back: [{ item: bisAlt.phantomCloak }, { item: bisAlt.omenfurPelt }],
  Chest: [{ item: bisAlt.scarletfangVest }, { item: bisAlt.lightlessVest }, { item: bisAlt.dawnArmor }],
  Wrists: [{ item: bisAlt.nightwardenBindings }, { item: bisAlt.bandsOfTheAbyss }, { item: bisAlt.stillwindsBindings }],
  Hands: [{ item: bisAlt.stolenDivinity }, { item: bisAlt.ironRavenTalons }, { item: bisAlt.godhunterGrips }],
  Waist: [{ item: bisAlt.loversGuile }, { item: bisAlt.assassinsWaistguard }],
  Legs: [{ item: bisAlt.dusksongDungarees }, { item: bisAlt.nightsaberLeggings }],
  Feet: [{ item: bisAlt.stillwaterStriders }, { item: bisAlt.grovewalkerTreads }, { item: bisAlt.foreststalkerTreads }],
  'Ring 2': [{ item: bisAlt.loop }, { item: bisAlt.uncertainCircle }, { item: bisAlt.donJulios }, { item: bisAlt.wardensSignet }],
  'Trinket 1': [{ item: bisAlt.battleChicken }, { item: bisAlt.runeGuardCaptain }, { item: bisAlt.vilebranchMedallion }],
  'Main hand': [
    { item: bisWeapons.deathbringer, not: ['mutilate', 'backstab'] },
    { item: bisAlt.rumination, not: ['mutilate', 'backstab'] },
    { item: bisAlt.knucklebreaker, not: ['mutilate', 'backstab'] },
    { item: bisAlt.grandMarshalsHandaxe, not: ['mutilate', 'backstab'] },
    { item: bisAlt.edgeOfObsession, only: ['mutilate', 'backstab'] },
    { item: bisAlt.secarealas, only: ['mutilate', 'backstab'] },
    { item: bisAlt.razor, only: ['mutilate', 'backstab'] },
    { item: bisAlt.grandMarshalsDirk, only: ['backstab'] },
  ],
  'Off hand': [
    { item: bisAlt.felstriker, not: ['mutilate'] },
    { item: bisAlt.leftClaw, not: ['mutilate'] },
    { item: bisAlt.stormwraithsTalon, not: ['mutilate'] },
    { item: bisAlt.grandMarshalsSwiftblade, not: ['mutilate'] },
    { item: bisAlt.secarealas, only: ['mutilate', 'backstab'] },
  ],
  Ranged: [{ item: bisAlt.hornbow }, { item: bisAlt.javelin }, { item: bisAlt.boomstick }],
};

/** Best in Slot for one build: Heart of Wyrmthalak plus the build's own Trinket 2, Wraithfang Knives thrown. */
export const bestInSlot = (b: BestInSlot): GearItem[] => {
  const x = bisPieces;
  const list: GearItem[] = [
    x.head, x[b.neck], x.shoulders, x.back, x.chest, x.wrists, x.hands, x.waist, x.legs, x.feet,
    { slot: 'Ring 1', ...bisRings[b.rings[0]] },
    { slot: 'Ring 2', ...bisRings[b.rings[1]] },
    { slot: 'Trinket 1', ...trinkets.heartOfWyrmthalak },
    {
      slot: 'Trinket 2',
      ...bisTrinkets[b.trinket],
      alternativesNote:
        'Use this slot to swap in trinkets with conditional bonuses for a specific mob type or biome, like the ones under Gear to consider for each raid encounter.',
    },
    weaponWith('Main hand', bisWeapons[b.mainHand], 'crusader'),
    weaponWith('Off hand', bisWeapons[b.offHand], 'crusader'),
    wraithfangKnives,
  ];
  // Rings and trinkets are worn in pairs, so an item Best in Slot in either slot isn't an alternative to the other.
  const pair = (slot: string) => (slot.startsWith('Ring') ? 'Ring' : slot.startsWith('Trinket') ? 'Trinket' : slot);
  return list.map((item) => {
    const worn = new Set(list.filter((i) => pair(i.slot) === pair(item.slot)).map((i) => i.itemId));
    const alts = (bisAlternatives[item.slot] ?? [])
      .filter((r) => (!r.only || r.only.includes(b.build)) && (!r.not || !r.not.includes(b.build)) && !worn.has(r.item.itemId))
      .map((r) => r.item);
    if (item.slot === 'Main hand' && b.mainHandAlternative) alts.unshift(bisWeapons[b.mainHandAlternative]);
    return alts.length ? { ...item, alternatives: alts } : item;
  });
};
