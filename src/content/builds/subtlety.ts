import { levelingGearFor } from '../gear';
import type { Build, ProTip, Rotation, RotationStep, StatPriority } from '../types';
import { combatMainHandAlternatives, endgameGarroteStep, hemoOffHandAlternatives, points, preRaidGear, trinkets, weapons, racialTips, tip, withRiposte } from './shared';

/** Subtlety Hemo Death Mark (slow main hand) weights from its own WoWSims run. */
const hemoDeathMarkStats: StatPriority = {
  relativeTo: 'Attack Power',
  stats: [
    { stat: 'Agility', ep: 1.96 },
    { stat: 'Crit Rating', ep: 1.76, op: '>' },
    { stat: 'Expertise Rating', ep: 1.58, op: '>' },
    { stat: 'Hit Rating', ep: 1.48, op: '>' },
    { stat: 'Haste Rating', ep: 1.13, op: '>' },
    { stat: 'Strength', ep: 1.10, op: '>' },
    { stat: 'Attack Power', ep: 1.00, op: '>' },
    { stat: 'Spell Piercing', ep: 0.52, op: '>' },
    { stat: 'Armor Penetration', ep: 0.26, op: '>' },
    { stat: 'Stamina', ep: 0.01, op: '>' },
  ],
};

/** Subtlety Questing weights from its own WoWSims run (hit, crit, haste and expertise converted from per 1% at 10, 14, 10 and 10 rating). */
const questingStats: StatPriority = {
  relativeTo: 'Attack Power',
  stats: [
    { stat: 'Expertise Rating', ep: 2.32 },
    { stat: 'Agility', ep: 1.7, op: '>' },
    { stat: 'Crit Rating', ep: 1.26, op: '>' },
    { stat: 'Strength', ep: 1.0, op: '>' },
    { stat: 'Attack Power', ep: 1.0, op: '=' },
    { stat: 'Hit Rating', ep: 0.82, op: '>' },
    { stat: 'Haste Rating', ep: 0.78, op: '>' },
    { stat: 'Spell Piercing', ep: 0.19, op: '>' },
    { stat: 'Armor Penetration', ep: 0.13, op: '>' },
    { stat: 'Stamina', ep: 0.01, op: '>' },
  ],
};

/** Subtlety Dungeons weights from its own WoWSims run (hit, crit, haste and expertise converted from per 1% at 10, 14, 10 and 10 rating). */
const dungeonsStats: StatPriority = {
  relativeTo: 'Attack Power',
  stats: [
    { stat: 'Agility', ep: 1.59 },
    { stat: 'Expertise Rating', ep: 1.43, op: '>' },
    { stat: 'Crit Rating', ep: 1.27, op: '>' },
    { stat: 'Strength', ep: 1.0, op: '>' },
    { stat: 'Attack Power', ep: 1.0, op: '=' },
    { stat: 'Hit Rating', ep: 0.86, op: '>' },
    { stat: 'Spell Piercing', ep: 0.17, op: '>' },
    { stat: 'Armor Penetration', ep: 0.12, op: '>' },
    { stat: 'Haste Rating', ep: 0.06, op: '>' },
    { stat: 'Stamina', ep: 0.01, op: '>' },
  ],
};

/** Preparation waits for Vanish, Ghostly Strike and Premeditation to all be on cooldown. */
const preparationTip: ProTip = {
  text: "Preparation when Vanish, Ghostly Strike and Premeditation are all on cooldown and you're at 85 energy or less.",
};
/** Hemo Death Mark's Rupture. */
const endgameRuptureStep: RotationStep = { press: 'Rupture', note: "With 4 or more combo points, whenever it isn't on the target, with more than 6s left in encounter." };
const ruptureStep = { press: 'Rupture', note: "With 3 or more combo points, whenever it isn't on the target." };

/**
 * "Subtlety Hemo Death Mark" (slow main hand, Start In Stealth on, Death Mark and Boot Knife talented, Ghostly Strike
 * for Garrote): `npm run apl -- subtlety/hemo-death-mark`. No Cold Blood in these talents; Eviscerate is only a finisher at the end of the fight.
 */
const hemoDeathMarkRotation: Rotation = {
  opener: [
    'Sprint (-3s)',
    'Premeditation (-2s)',
    'Slice and Dice (-1s)',
    { text: 'Evasion + Major Frenzy Potion + Trinket + Racial + Vanish + Garrote', icon: 'Garrote' },
    'Shank',
    'Death Mark',
    'Hemorrhage to 4CP',
    'Rupture',
  ],
  steps: [
    endgameGarroteStep,
    {
      press: 'Shank',
      note: "On cooldown, whenever you won't cap energy, at 3 combo points or fewer. Boot Knife adds 2 combo points.",
    },
    { press: 'Death Mark', note: 'With 4 or more combo points and more than 6s left in encounter.' },
    endgameRuptureStep,
    {
      press: 'Slice and Dice',
      note: 'With 3 or less combo points, ONLY when Garrote, Death Mark, and Rupture are already active on the target.',
    },
    {
      press: 'Ghostly Strike',
      note: 'With under 5 combo points, when Garrote has 4s or less left, so the next Garrote needs no Stealth.',
    },
    {
      press: 'Hemorrhage',
      note: 'With under 5 combo points, while Garrote has 6s or more left or you have more than 75 energy.',
    },
    { press: 'Eviscerate', note: 'Only if the fight is about to end and you have more than 3 combo points.' },
  ],
  tips: [
    {
      text: 'A simpler variant of this build is available: skip the Improved Slice and Dice talent and remove Slice and Dice from the rotation. It yields about 2-4% less damage, but is still completely viable and less prone to player error, which may ultimately yield more output than playing the main build poorly.',
      links: {
        'simpler variant': 'https://www.wowhead.com/forever/talent-calc/rogue/vgakgd005320011-320003-025210231321101151_t5/0CDEhj1AB2bbCeDGHjKpnMsrTv1F',
      },
    },
    tip.meleeUptime,
    tip.premeditation,
    { text: 'Trinkets on cooldown. Trolls use Berserking on cooldown too.' },
    ...racialTips({ adrenalineRush: false, coldBlood: false, bladeFlurry: false }),
    { text: 'Thistle Tea at 25 energy or less, while Death Mark is up and you have under 3 combo points.' },
    preparationTip,
  ],
};

const swapMacroTip: ProTip = {
  text: 'This rotation uses weapon swap macros, which can be found in the Macros section. If you prefer not to swap, always use Slow MH, ignore Stealth and start with Ghostly Strike instead.',
};
const sinisterForHemoTip: ProTip = {
  text: 'Use Sinister Strike in place of Hemorrhage as your combo point builder until you have unlocked the Hemorrhage talent.',
};
const subtletyShank = {
  press: 'Shank',
  note: "On cooldown, whenever you won't cap energy, at 3 combo points or fewer. Boot Knife adds 2 combo points.",
};
const deathMarkStep = { press: 'Death Mark', note: 'With 4+ combo points.' };

/** Subtlety leveling steps, the same for Questing and Dungeons. */
const levelingSteps: RotationStep[] = [
  { press: 'Ambush', note: 'Use weapon swap macro to equip Dagger with Stealth.' },
  {
    press: 'Ghostly Strike',
    note: 'With under 5 combo points, when Garrote has 4s or less left, or has 21s or more left with 2s or more of Hemorrhage left on the target. Macro in your slow main hand if weapon swapping.',
  },
  {
    press: 'Garrote',
    note: "Whenever it isn't on the target. Ghostly Strike beforehand means it needs no Stealth.",
  },
  subtletyShank,
  {
    press: 'Hemorrhage',
    note: "Your combo point builder when you cannot Ambush, until you have 5 combo points, while Garrote has 8s or more left and Ghostly Strike's buff is down. At 75+ energy, use it whenever you have under 5 combo points.",
  },
  deathMarkStep,
  ruptureStep,
];

/**
 * Subtlety Questing, simplified from the APL run with these talents (`npm run apl -- subtlety/questing`): no opener,
 * and no Thistle Tea or potion. Ambush needs a dagger in the main hand, so this build swaps weapons.
 */
const levelingQuestingRotation: Rotation = withRiposte(
  {
    opener: [],
    steps: levelingSteps,
    tips: [
      swapMacroTip,
      sinisterForHemoTip,
      tip.meleeUptime,
      tip.premeditation,
      preparationTip,
      { text: 'Pair your trinkets and racial with Death Mark on a powerful mob or big pull.' },
      { text: 'Use Vanish and Evasion as defensive abilities if threat becomes an issue.' },
    ],
  },
  'Hemorrhage',
);

/**
 * Subtlety Dungeons (`npm run apl -- subtlety/dungeons`): no opener, no Thistle Tea or potion.
 * Ambush needs a dagger in the main hand, so this build swaps weapons.
 */
const levelingDungeonsRotation: Rotation = {
  opener: [],
  steps: levelingSteps,
  tips: [
    swapMacroTip,
    sinisterForHemoTip,
    tip.meleeUptime,
    tip.premeditation,
    preparationTip,
    { text: 'Pair your trinkets and racial with Death Mark on a powerful mob or big pull.' },
    { text: 'Use Vanish and Evasion as defensive abilities if threat becomes an issue.' },
  ],
};

export const subtlety: Build[] = [
  {
    id: 'hemo-death-mark',
    spec: 'subtlety',
    phase: 'endgame',
    name: 'Hemo Death Mark',
    grade: 'S',
    rank: 1,
    talents: points(14, 6, 31),
    talentNote:
      'A Subtlety bleed build: Garrote is kept up at all times (Ghostly Strike lets you reapply it, with Vanish as a backup), Hemorrhage builds combo points, and Shank adds 2 more through Boot Knife. Death Mark and Rupture finish, and Slice and Dice follows once Garrote, Death Mark and Rupture are all active. Open with Premeditation, Slice and Dice, Garrote, Shank, Death Mark, Hemorrhage to 4 combo points and Rupture.',
    keyTalents: [],
    link: 'https://www.wowhead.com/forever/talent-calc/rogue/vgakgd005303012-320001-025210231321101151_t0_r95/0CDFh1ABf2bbCGeDHjKMnprsTv0J',
    stats: hemoDeathMarkStats,
    gear: preRaidGear({
      trinket: trinkets.blackhandsBreadth,
      legs: 'agility',
      devilsaur: true,
      mainHand: [weapons.persuader, 'crusader'],
      mainHandAlternatives: [weapons.felstriker, ...combatMainHandAlternatives],
      offHand: [weapons.flurryAxe, 'crusader'],
      offHandAlternatives: [weapons.felstriker, ...hemoOffHandAlternatives.filter((a) => a.itemId !== weapons.flurryAxe.itemId)],
      bis: { build: 'other', neck: 'collar', rings: ['fallenAmbition', 'uncertainCircle'], trinket: 'vilebranchMedallion', mainHand: 'deathbringer', offHand: 'leftClaw' },
    }),
    rotation: hemoDeathMarkRotation,
    poisons: { mainHand: 'Deadly Poison', offHand: 'Instant Poison' },
  },
  {
    id: 'questing',
    spec: 'subtlety',
    phase: 'leveling',
    activity: 'questing',
    name: 'Questing',
    grade: 'A',
    rank: 1,
    talents: points(3, 17, 31),
    talentNote:
      'A Subtlety build around Ambush from Stealth, then Ghostly Strike, Garrote and Hemorrhage for combo points, with Shank adding more through Boot Knife. Use Death Mark at 4+ combo points and keep Rupture up. Swap to a dagger for Ambush.',
    keyTalents: [],
    link: 'https://www.wowhead.com/forever/talent-calc/rogue/vkndmh021-3200330112002-305223031301001151_t0/0B1B2CFeejKhnDhhsrATv1AEffjKfhP0c',
    stats: questingStats,
    gear: levelingGearFor('subtlety', 'questing'),
    rotation: levelingQuestingRotation,
  },
  {
    id: 'dungeons',
    spec: 'subtlety',
    phase: 'leveling',
    activity: 'dungeons',
    name: 'Dungeons',
    grade: 'A',
    rank: 1,
    talents: points(14, 6, 31),
    talentNote:
      'A Subtlety build around Ambush from Stealth, then Ghostly Strike, Garrote and Hemorrhage for combo points, with Shank adding more through Boot Knife. Use Death Mark at 4+ combo points and keep Rupture up. Swap to a dagger for Ambush.',
    keyTalents: [],
    link: 'https://www.wowhead.com/forever/talent-calc/rogue/v2005302211-320001-025233031301001151_t0/1B2CFDjKhnhheesrebbTv0CDffhGj1Af',
    stats: dungeonsStats,
    gear: levelingGearFor('subtlety', 'dungeons'),
    rotation: levelingDungeonsRotation,
  },
];
