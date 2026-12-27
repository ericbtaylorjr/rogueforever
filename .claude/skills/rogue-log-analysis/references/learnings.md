# Learnings

## The API
- `sourceID` on the Buffs table gives every buff on that player, other players' included; `targetID` gives only their own.
- Debuff events by `sourceID` come back empty for enemies. The DamageDone table's `uptime` gives the player's own bleeds and poisons.
- Casts with `includeResources` carry energy, maximum, cost, combo points and attack power. Damage events carry the boss's armor.
- A graph needs `startTime` and `endTime`: with `fightIDs` alone its points span the whole report.
- `gear` order is the combat log's, not the sim's (`ORDER` in simjob.py). `talentTree.nodeID` equals the talent `id` in `src/content/talent-trees.json`.
- **Battle Shout, Leader of the Pack, Moonkin Aura and Trueshot Aura are never listed as up at the pull** (0 of 143 parses). They show only if
  they drop or are applied during the fight, so 0% can mean up throughout. The first run wrongly reported Battle Shout missing on 9 of 13 kills:
  raid members' attack power (`attackPower` on casts) fell by 115 only in the kills where the log shows it dropping.
- Strength of Earth and Grace of Air show the same way: 46 Strength and 85 Agility in `combatantinfo`, 170 attack power on this Rogue, 46 on a Mage.
- About 30% of top parses list no raid buffs at all (no Kings, Might, Mark or Fortitude): read that as not logged, not as missing.
- Whole-fight debuff uptime mixes in stalls, phases and adds; `uptime.mjs` counts only seconds the Rogue was hitting that enemy.
- Totems are not logged as buffs. Windfury shows only as hits per minute (about 11 with the totem up).
- "Restore Energy" is Thistle Tea. "Fire Shield" on a Rogue is Oil of Immolation. "Greater Strength" is the elixir, and never appears with Juju Power.

## Hemo Death Mark (2026-12-23, WoWSims 16d22dca51, a kill-geared Rogue near 1,150 sim DPS)
- Death Mark at 4+ points on cooldown is right. Only at 5: -1.5%. First one at 5, then 4+: -0.7%. Top parses have 75% of
  marks at 5 points because Shank comes just before the mark (within 7 s for 47% of marks), not because they wait. The sim, with the 4+ rule, has 68%.
- Slice and Dice: -3.7% without Improved Slice and Dice, -1.3% with it, though 47% of top parses press it.
- Precision 3 with Lethality 1, the most common top talents: -0.2%, no real difference.
- Flask of Natural Aggression +1.5%, Natural Precision +1.1%, Accuracy +0.6%, Titans 0. Ground Scorpok Assay 1.6%. Thistle Tea 1.5%. Juju Power over Greater Strength +0.2%.
- Greater Arcane Elixir and Elixir of Fire Power: 0.
- Oil of Immolation: never sim or recommend it (the user's rule, 27 Dec 2026). It resets the swing timer, a substantial DPS loss with slow weapons.
  If a log shows it ("Fire Shield"), tell the Rogue to stop using it.
- What losing each costs (baseline 1,193 with Battle Shout up): Sunder Armor 12.8%, Windfury Totem 8.4%, Strength of Earth with Grace of Air 6.4%,
  Battle Shout 3.9%, Faerie Fire 3.5%, a crit aura 2.3%, Gift of Arthas 1.5%, Curse of the Elements 0.8%. Hunter's Mark, both Judgements,
  Curse of Recklessness and Trueshot Aura: 0 in the sim.
- Pressing everything 1 s late costs only 0.5%.

## Do two buffs stack? Flask of Natural Aggression and Elixir of the Mongoose do (2026-12-26, WoWSims 38e7a8bce8)
- Logs: 2,701 Rogue pulls in 585 reports started with both auras up, so neither removes the other. Over 249 Rogue raid nights (about 534,000
  attacks), adding the flask with Mongoose up gave +2.6% crit (95% range 1.8 to 3.5). Adding Mongoose with the flask up gave +1.6% beyond its
  Agility (0.0 to 3.2; few Rogues run the flask without it). Loss from having both: 0.0% (-1.6 to +1.5; no stacking would be -2). Placebo, Flask of the Titans: -0.2% (-0.8 to +0.4).
- Sim, `sub.siml` in Hyjal: the flask adds exactly 2% crit with or without Mongoose, about 20 DPS (1264.0 neither, 1283.5 flask, 1303.6 Mongoose,
  1323.3 both). With Mongoose, Precision is 7 DPS lower and Titans 20 lower. In Onyxia's Lair the flask gives no crit.
- WoWSims' ruling R-0054 says only one 2% crit elixir counts (Mongoose, Grizzly, Owl, Sages, Whale), and that flasks stack with elixirs.
- Method, for the next buff: `combatantinfo` has crit rating, not percent buffs, so measure crit rates. Take Rogues who had the buff on only some
  pulls of one night (elixirs drop on death, flasks don't), and compare each with themselves: crits / attacks from the DamageDone table's
  `critHitCount`, `hitCount` and `missCount`, less Agility x 0.0345 and crit rating / 14, with a fixed effect per boss and errors clustered by Rogue night.
  Run a buff with no crit as a placebo. Leave out white hits of Rogues near the crit cap (few plain hits): added crit is wasted there.
- Cost: about 3 points a report for `combatantinfo` and 1 per Rogue pull for damage tables. `filterExpression` returns no `combatantinfo`; use `sourceID`.

## Bosses
- Time-Lost Battalion: a raid can stall for a minute or more between waves. Compare DPS before the stall, not the parse.
- Elder Minderel and Onyxia: long stretches out of melee are normal; compare with the raid's DPS in the same seconds.
