import { links } from '../links';
import raidGear from '../raidGear.json';
import raidSims from '../raidSims.json';
import type { GearItem } from '../types';

/*
 * Best in Slot per raid boss: the highest simulated gear for that boss's top spec, from WoWSims, at the fight length
 * and with the boss's own mob type and biome. raidGear.json (the gear, flask and fight length) and raidSims.json (the
 * links) are written together from one run by the wowsims-bis skill (scripts/publish.mjs there), so they always
 * describe the same setup. Don't edit either by hand.
 */

interface EncounterBis {
  spec: string;
  /** Fight length simmed, in seconds. */
  seconds: number;
  flask: string;
  gear: GearItem[];
  /** Shown above the table, e.g. a likely upgrade that can't be simulated yet. */
  note?: string;
}

interface RaidGear {
  /** Every item worn below, by item id, without slot or enchant. */
  items: Record<string, Omit<GearItem, 'slot'>>;
  bosses: Record<string, Omit<EncounterBis, 'gear'> & { gear: Pick<GearItem, 'slot' | 'itemId' | 'enchant' | 'enchantSpellId'>[] }>;
}

const { items, bosses } = raidGear as RaidGear;

/** Keyed by encounter name in content.json. */
export const encounterBis: Record<string, EncounterBis | undefined> = Object.fromEntries(
  Object.entries(bosses).map(([boss, b]) => [boss, { ...b, gear: b.gear.map((g) => ({ ...items[g.itemId], ...g })) }]),
);

const simSettings: Record<string, string | undefined> = raidSims;

/** The WoWSims link for an encounter's Best in Slot sim. raidSims.json holds the part after the `#`: the whole setup, encoded by WoWSims. */
export const encounterSimUrl = (encounter: string): string | undefined => {
  const settings = simSettings[encounter];
  return settings && `${links.wowsims}#${settings}`;
};
