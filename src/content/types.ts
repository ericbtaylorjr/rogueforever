export type SpecId = 'assassination' | 'combat' | 'subtlety';

export interface Spec {
  id: SpecId;
  name: string;
  weapon: string;
  color: string;
  color2: string;
  tier: string;
  role: string;
  tag: string;
}

export interface TalentTree {
  name: string;
  pts: number;
  color: string;
}

/** One button in the rotation loop, with an optional short "when" or "how long". */
export interface RotationStep {
  press: string;
  note?: string;
}

/** Something to do well: cooldowns, items and the finer points the loop leaves out. */
export interface ProTip {
  text: string;
  sweaty?: boolean;
  /** Phrases in `text` that link out (phrase to URL). Other spell and item names still link to Wowhead. */
  links?: Record<string, string>;
}

/** S best to D worst. `X` is a placeholder for a build that hasn't been graded yet. */
export type MetaGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'X';

/** One opener step. An object picks the icon shown for a batched macro (the first spell named is the default). */
export type OpenerStep = string | { text: string; icon: string };

/** Opener, the repeating rotation and pro tips. Empty arrays render as a "coming soon" note. */
export interface Rotation {
  opener: OpenerStep[];
  steps: RotationStep[];
  tips: ProTip[];
}

/** Level 60 end game, or the road there. Leveling builds swap Gear to milestone items. */
export type BuildPhase = 'endgame' | 'leveling';

interface BuildBase {
  /** Unique within its spec; goes in the URL as `?build=`. */
  id: string;
  spec: SpecId;
  /** Short label. The spec is shown beside it, so no spec prefix: "Backstab", not "Combat Backstab". */
  name: string;
  /** Meta grade, S best to D worst, or the `X` placeholder. */
  grade: MetaGrade;
  /** Position in its Meta breakdown ranking across every spec, 1 = best. */
  rank: number;
  /**
   * Still on pre-rework (Nov 2) data. Shows a "pre-rework" note on Talents, Stats and Rotation.
   * Delete the field once the build's talents, weights and rotation have been redone;
   * `npm run talent-audit` lists the builds still flagged.
   */
  stale?: boolean;
  /** Empty until the build is worked out; the Talents card then shows only its note. */
  talents: TalentTree[];
  talentNote: string;
  keyTalents: string[];
  /** Optional talent calculator link. */
  link?: string;
  stats: StatPriority;
  rotation: Rotation;
  /** Poison on each weapon, when the build doesn't use the default in the Rotation copy. */
  poisons?: { mainHand: string; offHand: string };
}

/** A level 60 build: ranked against every spec's level 60 builds, geared from pre-raid BiS to BiS. */
export interface EndgameBuild extends BuildBase {
  phase: 'endgame';
  gear: Record<GearSetId, GearItem[]>;
}

export type LevelingActivity = 'questing' | 'dungeons';

/** A leveling build, geared by milestone items and ranked against every spec's builds for the same activity. */
export interface LevelingBuild extends BuildBase {
  phase: 'leveling';
  activity: LevelingActivity;
  gear: LevelingItem[];
}

/**
 * Everything the spec sections show comes from the active build: Talents, Stats,
 * Gear and Rotation. Builds that agree on something share the same constant.
 */
export type Build = EndgameBuild | LevelingBuild;

export type SimSetId = 'st' | 'cleave' | 'forever';
export type LevelingSetId = 'questing' | 'dungeons' | 'levelingSummary';

export interface SimSet {
  label: string;
  note: string;
  rows?: Record<SpecId, number>;
  pending?: boolean;
}

export interface ForeverOutlook {
  id: SpecId;
  arrow: string;
  arrowColor: string;
  why: string;
}

/** An official Blizzard source (news.blizzard.com, worldofwarcraft.blizzard.com or a blue post). */
export interface ForeverSource {
  label: string;
  url: string;
}

/** One "New to Rogue?" entry. Blizzard-sourced entries cite it; plain tips leave `sources` empty. */
export interface GuideEntry {
  title: string;
  cat: string;
  hue: string;
  body: string;
  impact?: string;
  /** Link the spells, talents and items named in the text to Wowhead, with tooltips. */
  wowhead?: boolean;
  sources: ForeverSource[];
}

export interface Poison {
  name: string;
  where: string;
  hue: string;
  hue2: string;
  /** CSS length — height of the liquid inside the vial. */
  fill: string;
  tag: 'Core' | 'Situational' | 'Utility';
  note: string;
}

export interface Consumable {
  /** name */
  n: string;
  /** category */
  k: string;
  note: string;
  /** sweaty-only */
  s?: boolean;
  /** casual-only: a simpler stand-in listed only while sweaty tips are off */
  c?: boolean;
}

export interface BuffGroup {
  label: string;
  note: string;
  items: { n: string; s?: boolean }[];
}

export interface RaidPhase {
  n: string;
  lines: string[];
}

/** An item named in an encounter's drops or gear list. Icons and tooltips come from `npm run icons` (`item:<id>`). */
export interface EncounterItem {
  itemId: number;
  name: string;
  quality: ItemQuality;
  /** Why it matters here, shown under the name. */
  note?: string;
  /** Gear list: only this faction can get it, shown as a tag. Unset means both. */
  faction?: 'Alliance' | 'Horde';
  /** Drops table: the equipment slot ("Back", "Off Hand"...). */
  slot?: string;
  /** Drops table: how good it is for a Rogue. Shown as "TBD" until set. */
  value?: DropValue;
}

export type DropValue = 'Bad' | 'Good' | 'Great' | 'Amazing';

/** One phase of a fight's strategy: a sub-heading (with the health % where it matters) and short bullets. */
export interface StrategyPhase {
  heading: string;
  /** A plain string, or `{ text, sweaty: true }` for a bullet that only shows while sweaty tips are on. */
  lines: (string | { text: string; sweaty: true })[];
}

/** One boss fight. Empty sections render a "coming soon" line, so an encounter can be filled in piece by piece. */
export interface Encounter {
  name: string;
  /** Creature type (Beast, Dragonkin...), then any sub-type, comma separated: "Humanoid, Elf". Add "(Tentative)" after one that isn't confirmed. Forever's conditional affixes key off it. Shown as "TBD" until set. */
  mobType?: string;
  /** Biome type (Grassland...). Same: conditional affixes key off it. Shown as "TBD" until set. */
  biome?: string;
  /** A tip shown at the top of the encounter, e.g. a caveat about how current the strategy is. */
  tip?: string;
  /** A quick strategy, one entry per phase: a sub-heading and brief bullets, with the Rogue-specific tips folded in. */
  strategy: StrategyPhase[];
  /** Loot from this encounter that matters to a Rogue, shown as a table (item, slot, value). */
  drops: EncounterItem[];
  /** Gear worth considering for this fight (resistance, immunity, utility). */
  gear: EncounterItem[];
}

export interface Raid {
  name: string;
  abbr: string;
  hue: string;
  tag: string;
  summary: string;
  phases: RaidPhase[];
  /** In-game order. Each expands on its own inside the raid. */
  encounters: Encounter[];
}

export interface Tool {
  kicker: string;
  name: string;
  color: string;
  body: string;
  /** Link-out label. Omitted for cards with their own actions (Comfy's UI). */
  cta?: string;
  disabled?: boolean;
}

export interface Macro {
  name: string;
  description: string;
  code: string;
}

export interface ChangelogEntry {
  date: string;
  text: string;
  /** Phrases in `text` to link, opening in a new tab. */
  links?: Record<string, string>;
}

export interface NavGroup {
  label: string;
  /** `spec`: these sections change with the active spec and take its colour. */
  scope?: 'spec';
  items: { id: string; label: string }[];
}

export interface Theme {
  bg: string;
  panel: string;
  panel2: string;
  line: string;
  tex: string;
  glowA: number;
}

export type IntensityId = 'subtle' | 'shadow' | 'venom';

/**
 * Real gear schema. The design ships 17 styled-but-empty slot rows on purpose:
 * Blizzard has confirmed a full itemization pass for Forever, so a Classic Era
 * BiS list would be wrong at launch. Drop items in here and the table fills.
 */
export type ItemQuality = 'poor' | 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface GearItem {
  slot: string;
  itemId: number;
  name: string;
  quality: ItemQuality;
  source: string;
  /**
   * Parts of `source` that link to Wowhead Forever (a quest, a currency): each `text` is found in
   * `source` and becomes a link to `href`, with a live tooltip when `wowhead` is set.
   */
  sourceLinks?: { text: string; href: string; wowhead?: { kind: 'item' | 'spell' | 'currency'; id: number } }[];
  /** Bind on equip, so it can be bought or traded. Unset for everything else. */
  boe?: boolean;
  /** A crafted item that binds when picked up, so only the crafter can use it. Unset for everything else. */
  bop?: boolean;
  /** Crafted by a profession (a different item from the tier piece of the same name). Shown as a tag. */
  crafted?: boolean;
  enchant?: string;
  /** Easier or cheaper options to chase instead of this item; they show under its row, collapsed. */
  alternatives?: GearAlternative[];
  /** A note shown first in the item's alternatives panel (the panel opens even with no alternatives). */
  alternativesNote?: string;
  /** The enchant's spell id on Wowhead Forever; makes `enchant` a link with a tooltip. */
  enchantSpellId?: number;
  /**
   * The item is in the Forever database but Wowhead doesn't list it yet: it shows its tooltip
   * (`tooltip`, Wowhead's markup, built by scripts/gear-research) but doesn't link out.
   * `icon` is the icon file name, since Wowhead can't tell us. The research drops all three
   * the next time it finds the item on Wowhead.
   */
  noWowhead?: boolean;
  tooltip?: string;
  icon?: string;
}

/** An alternative to a gear list's item: same fields, plus who can use it and how it compares. */
export interface GearAlternative extends Omit<GearItem, 'slot' | 'alternatives'> {
  /** Only this faction can get it. Unset means both. */
  faction?: 'Alliance' | 'Horde';
  /** How it compares with the item it stands in for ("Equivalent, or slightly better."). */
  note?: string;
}

export type GearSetId = 'prebis' | 'bis';

/** One stat in a spec's priority, weighted in EP relative to the priority's `relativeTo` stat (= 1). */
export interface StatWeight {
  stat: string;
  ep: number;
}

/** A stat priority reads left to right; `op` joins a stat to the one before it. */
export interface StatPriority {
  /** The stat every EP is measured against. */
  relativeTo: string;
  stats: (StatWeight & { op?: '>' | '=' })[];
}

export type Faction = 'Both' | 'Alliance' | 'Horde';

/** A leveling milestone: an item worth chasing, and the level to aim for it by. */
export interface LevelingItem extends Omit<GearItem, 'enchant'> {
  level: number;
  faction: Faction;
}

/** One race in the race meta list. */
export interface Race {
  name: string;
  /** Short summary of the race's racial abilities. */
  racials: string;
  /** `null` while a race can't be graded yet. */
  grade: MetaGrade | null;
  /** One line on what the race brings, or why it can't be graded. */
  note: string;
  /** Phrases inside `note` that link out, phrase to URL. */
  noteLinks?: Record<string, string>;
}

/** One profession in the profession meta list. */
export interface Profession {
  name: string;
  kind: 'Primary' | 'Gathering';
  /** `null` while a profession can't be graded yet. */
  grade: MetaGrade | null;
  /** One line on what the profession brings a Rogue. */
  note: string;
}

export interface Content {
  specs: Spec[];
  specIndex: Record<SimSetId, SimSet>;
  levelingIndex: Record<LevelingSetId, SimSet>;
  foreverOutlook: ForeverOutlook[];
  guide: GuideEntry[];
  races: Race[];
  poisons: Poison[];
  consumables: Consumable[];
  buffGroups: BuffGroup[];
  professions: Profession[];
  gearSlots: string[];
  raids: Raid[];
  tools: Tool[];
  macros: Macro[];
  changelog: ChangelogEntry[];
  nav: NavGroup[];
  themes: Record<IntensityId, Theme>;
}
