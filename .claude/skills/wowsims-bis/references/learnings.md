# Learnings and open improvements

## Run log
- 2026-12-18, rogue, first run: 1390.0 -> 1411.4 (+21.4, paired error 0.63). 62 min for 5 seeds, 12500 iterations.
  Grimstitch already worn; no set mix beat it. All five seeds converged to the same gear.

## Traps
- Random suffix options absent from `db.RandomSuffixes` panic the bulk sim; the pool keeps only known ones.
- `AllResults: true` on thousands of candidates is far too slow; use `TopResults`.
- Rings, trinkets and weapons need the `Freeze*Slot` settings or the combination count explodes.
- The bulk sim adjusts weapon imbues per lane; re-simming original vs best with the CLI confirmed no skew.
- A background job's "completed" notification can come from its launcher shell; check with `ps`.

## Open improvements (do in this order)
1. Search enchants and gems per slot (the harness only carries the slot's enchant).
2. Run seeds in parallel or cut rounds when a seed converges in round 1 (the run is about an hour).
3. Reuse the set stage across bosses of one phase when only the encounter differs; it rarely changes.
4. Check profession skill requirements and item sources (drop vs crafted) for a realistic pool.
5. Build the site's potion and conjured actions into the APL stand-in.
- 2026-12-21, per-boss rewrite (23 bosses, Sub and Muti). The old harness never compared two-handers or weapon pairs
  and did not check armor type in its set stage.
- Trap: `database.Load()` merges leftover items and enchants the gear picker does not offer (enchant id 1, "Sharpen
  Blade"). Pool from db.json.
- Trap: one enchant effect id has several rows (2564 is Phase 1 on weapons, Phase 2 on gloves): judge the row that
  fits the item.
- Logs: Vaelorian takes no Winged bonus (EV-0323); the handbook's tentative Winged is left out.

## 2026-12-21 full run (24 results, 20 sub groups + 1 muti)
- Timings on 32 cores at BIS_SCALE 0.3: muti 1 group ~1h; sub groups 4-17 min each (identical-encounter bosses
  share a group; the later groups warm-start and finish in ~2 min); whole run ~4.5 h wall.
- The first run allowed Arcanite Dragonling (21 of 24 winners) and ran in day; the user's rule is no long-cooldown
  on-use items and Night everywhere. Ask for such standing rules before the first run; they were not written down.
- Site DPS for a multi-form boss link is the first form's, not the weighted mean.
- Bosses with the same areas, mob type and family give the same set (Gharalis = Kathris; Bandalar = Council = Anara).
- Chicken (10725) never won; Dragonling won because of its on-use burst, which the sim counts once per fight.
- Time of day is `Encounter.time_of_day` (AreaTypeNight); the SIML key is `time_of_day night`.

## 2026-12-21 moved to rogueforever
- The skill lives in rogueforever/.claude/skills/wowsims-bis; runs stay in ~/wowsims-bis (outside both repos).
- bis.sh runs sync.sh: fetch + fast-forward of ~/dev/forever (FOREVER_REPO), stash/pop around tracked edits, proto
  regeneration. Without the regeneration a pull that touches proto/ fails with "undefined field" in sim/core.
- A pull changes db.json (item sources, drops), so rerun the whole analysis after one; results name the commit.

## 2026-12-21 review (decisions by the user)
- `~/wowsims-bis/bosses` is the morning run (day, Dragonling allowed, commit bccf32c811): none of its SIMLs has
  `time_of_day night`, so summarize.py's checks fail on it. It is a "before the rules" baseline only; no run under the
  current rules existed at the time of the review.
- Sync the WoWSims checkout to origin/master (database and proto build) before every run; keep local dev-site links.
- Well of Sorrow on Mutilate, every other boss on Subtlety Hemo Death Mark. No "Nythus without Plant": Nythus is Plant.
- Results stay in the run folder until the user decides on the handbook UI.
- Open improvement 1 (enchant search) is done: the single-slot pass searches enchants. Gems are not searched.
- One faction only, any two professions (Horde/Undead at the time; Alliance/Gnome since 25 Dec 2026). The database flags almost no profession requirement (3
  Tailoring items, no enchants): Bind on Pickup crafts carry no "Requires" line, so crafts.mjs reads the bind type and
  any "Requires <Profession>" from Wowhead tooltips (Dec 21: 321 crafts read, 73 items need a profession). Ring enchants
  count as Enchanting. The sim gates set bonuses (`MeetsProfession`) and explosives (Engineering) on the player's
  professions, so each candidate is simmed with its own pair.
- db.json has `bindType` (1 pickup, 2 equip, 3 none); it matched Wowhead's tooltip on all 321 crafts, so crafts.mjs
  uses it and reads tooltips only for "Requires <Profession>" (the database lacks it: Engineering reflectors). With
  every level counted, 370 items need a profession; the 73 Rogue-wearable 45+ entries are unchanged.
- Smoke test Dec 21 (forever 4af434ec04, BIS_SCALE 0.03): Well of Sorrow 1241.3 -> 1272.1 (+30.8, se 1.0) in ~3 min,
  professions [Engineering], export profession/zone/areas/Night correct, sync stash/pop of skills-lock.json clean. It
  picked Secare'alas in both hands: the item is not Unique in the database or on Wowhead, so legal() allows it.
- User rules, Dec 21: two copies allowed unless Unique or quest-only (legal() + questOnly()); fight length stays 120 s,
  WCL kill times not used for the encounter for now. WCL access confirmed (9000 points/hour; fastest Well of Sorrow kills
  98-99 s, Dec 17-21).

## 2026-12-22 full rerun (first under the current rules; forever 4af434ec04; results in ~/wowsims-bis/2026-12-22-final)
- Timings, 32 cores, BIS_SCALE 0.3: 4 h in all (muti 13 min, sub groups 4-23 min each, then about 40 min of finals).
- Trap: `eligible()` checks an item's own faction restriction, not its quest's. Rune of the Guard Captain (Horde quest)
  and Cleansed Vilebranch Medallion (Alliance quest) are the same trinket, and four winners wore both. Worked around by
  putting every item whose sources are all Alliance into the job's `exclude` and rerunning the six groups that held the
  Medallion (91 min). Fixed afterwards by the user's rule: `legal()` rejects a set
  with both. Since the move to Gnome (25 Dec), `eligible()` also
  drops items that only the other faction's quests give, so no `exclude` list is needed for them.
- Trap: the dev site on 8081 serves whatever `dist` was last built, so links can show an old sim after a sync. A build
  of the run's commit in a scratch clone takes about a minute; all 25 form links then matched within 0.14%.
- verify-link.cjs opens only the first form and waits a fixed 100 s; the site settles in a few seconds when idle.

## 2026-12-25 The Wild King only, old and new split (forever 9cb908d22f; results in ~/wowsims-bis/2026-12-25-wild-king)
- 49 min for two groups at BIS_SCALE 0.3 (31 and 9 min of search, then finals; the group order was new split first).
- Old split (0.82 Elf / 0.18 Winged) and new (0.57 none / 0.32 Elf / 0.11 Winged) found the same set at 1389.8 DPS (se 0.28),
  identical in every form: no Elf or Winged item earns its slot, so the wrong split had not cost anything here.
- What moved was the WoWSims update: Quel'Shalla got a proc rate (2 PPM, EV-0338, one warrior's logs) and takes the main
  hand from Deepscar Knucklebreaker, about +3 DPS at 120 s, +10 at 60 s, +4 at 300 s. Right Tusk of Umbrinoth got one too
  (Demons), and Deathbringer went to 2 PPM, so the 22 Dec results for the other bosses predate three weapon changes.
- Scores aren't comparable with 22 Dec's: the base SIML's consumables changed too.
- Ranged is a tie: Boomstick, Javelin and Crystalstring Hornbow within about 1 DPS. So is Medallion against Rune (same
  trinket for the other faction): report the Medallion, the standard is now Gnome (it was the Rune while runs were Undead).
- The user's new SIML came with Instant main hand and Deadly off hand. The build uses Deadly/Instant, which also simmed
  about 3 DPS higher at 60, 120 and 300 s, so the base keeps that. The APL in it was the synced default, only with Start In
  Stealth on (as `aplVars` sets) and one Dirty Deeds check without its rank.
- Quick check of a set: append the SIML's `apl:` section (without `simple:` and `cooldowns:`) to an export and run
  `wowsimcli sim --infile x.siml`: 12500 iterations in under a second, and it matched the harness within 0.3 DPS.

## 2026-12-25 Every Humanoid and Demon boss (forever 9cb908d22f; results in ~/wowsims-bis/2026-12-25-humanoid-demon)
- 9 groups in 1 h 55 min at BIS_SCALE 0.3. Quel'Shalla wins the main hand on all of them, over Knucklebreaker or Deathbringer,
  by 3-5 DPS at 120 s and 5-11 at 60 s; the proc works on any target. Right Tusk of Umbrinoth only procs on Demons: +36 there
  over the next trinket, and behind the Rune by 13 on The Wild King. Both with the Demon set: +52 at 120 s.
- The search's ranged picks (Boomstick, Wraithfang Knives) never beat the site's Crystalstring Hornbow head to head: ties.
- Not rerun yet on this commit: the bosses with no Humanoid or Demon part, though Quel'Shalla and the Deathbringer change could
  move them too.
- Compare with the site's list, not only the setup's gear: decode the boss's `raidSims.json` link for its gear, and sim both
  sets on the run's export (weighting the forms). Council of Thorns and The Wild King used to share one link.
- Later the same day the user made Quel'Shalla the main hand on every Hemo boss. Against Deathbringer, same gear otherwise, at
  120 s: +3.5 to +4.6 on Chillhowl, Khalith, Amethrax, Ancient of Decay, Old Gloomlurker and Nythus, +1.0 on Onyxia, and about
  -1.3 (se 0.6) on Gharalis (crocodile form) and Kathris, where it is ahead at 300 s (+2). Those bosses had this swap, not a
  full search.

## 2026-12-27 Oil of Immolation removed; Deathbringer against Quel'Shalla (forever 98b4a38efc; a swap, not a search)
- The user's rule: no Oil of Immolation anywhere. Taking it out cost 0 to 4 sim DPS on the Hemo bosses and about 8 on
  Well of Sorrow (site sim; the APL stand-in used here showed 0 for Mutilate, so trust the site for that boss).
- Same gear and consumables, only the main hand changed, 8 paired seeds of 12,500: Deathbringer wins 20 of 22 Hemo bosses by 7.5 to 10.3 DPS.
  Quel'Shalla stays on Ravus and Darlissa and Umbrinoth (Demon, Right Tusk of Umbrinoth) by 1.7 (se 0.26). The site agreed on all 22.
  This reverses the 25 Dec result above; the cause was not looked into. Multi-form bosses were simmed in their link's form only.
- To edit a link, decode it (base64, zlib, IndividualSimSettings protobuf), change the field and encode it again. One 12,500 iteration sim takes about 7 s
  on one core: run bosses in parallel.

## 2026-12-27 Deepscar Knucklebreaker against Deathbringer on every Humanoid boss (forever 98b4a38efc; a swap, not a search)
- Same method as the Deathbringer test above. Knucklebreaker wins by 2.9 to 3.6 DPS (se 0.2-0.3, 8/8 seeds) on Elder Tangleclaw, Del'lynar
  Songwood, Sonya Darkhallow, Bandalar, Anara Chillwind, Elder Minderel, Tracker Stillwind, Council of Thorns and The Wild King (all three
  forms). The site sims agreed.
- Deathbringer stays on Time-Lost Battalion (-8.8 weighted) and Sylvestris Dusksong (-8.5): Knucklebreaker's 42 attack power only counts
  against Humanoids, and it loses 13-14 DPS on their other creatures or form. Time-Lost Battalion's link opens the Humanoid form, where it wins
  by 3, so score every form (jobs.py `SPLITS`), not only the link's.

## 2027-01-01 per-boss fight length, trinket search, flask comparison, Google Sheet (tested on forever 27016c4c45; no full run yet)
- Before this, trinkets were trimmed and shortlisted from single swaps, and the trim ran on the first group only, at 120 s: an on-use
  trinket that is best in a 60 s kill could be dropped before its boss came up.
- The Sheet: a linked number stays a number only through the Sheets API (`textFormat.link`); rich text would turn it into text.
- Timing at BIS_SCALE 0.3, 32 cores, 60 s bosses: 10 min of search and about 4 min of finals per group (two groups, 27 min). 23 groups: expect
  5 to 6 hours. The four-minute finals are the trinket, flask and fight-length tables.
- Test results (Anara Chillwind, Ravus and Darlissa, two groups only, so nothing tried other bosses' winners): Chained Essence of Eranikus takes a trinket slot at 60 s and
  loses it by 90 s (-8 to the Medallion on Anara, -2.5 to Maelstrom on Ravus). It is a poison cloud around the wearer: check in a log that it hits the boss for
  what the sim says before advising it. Natural Precision trailed Aggression by 4.6 and 2.5. The site matched a 60 s export within 0.1%.
- Blackhand's Breadth pairs best with Natural Precision, since its crit overlaps with the critical strike flask: why trinkets and flask are searched together.
- `wowsimcli` must be built with `--tags=with_db`, or every export "does not parse".
- The Handbook's boss gear moved from hand-written pieces in raidBis.ts to raidGear.json, so a run can write it; all 23 bosses compared identical after the move.
- Enchants: the database's `spellId` is the effect; the Handbook links the spell that applies it (`applySpellIds`).

## 2027-01-01 first full run at per-boss fight lengths (forever ecea465565, BIS_SCALE 0.3, all 23 bosses, published)
- It took 9 h 55 min, not 5 to 6: search 7 h 15 min (7 to 22 min a group, but The Wild King 53, Time-Lost Battalion 49, Sylvestris 29, Umbrinoth 60) and finals
  2 h 40 min. Time grows with fight length times the number of forms.
- 13 bosses kept the Handbook's set. The ten others won by 1.4 (Time-Lost Battalion) to 14.3 (Ravus and Darlissa). Most of the higher DPS on the Sheet is the
  shorter fight, not gear: compare with `handbookGain`, never with the old numbers.
- The Sheet's old Time-Lost Battalion number (1,395) was Vaelorian's form alone; the new one is the weighted mean of three forms (that form alone: 1,406).
- Site against run: Onyxia, Ravus and Darlissa, Ancient of Decay, and one form of Time-Lost Battalion all within 0.1%.
- Chained Essence of Eranikus won a slot at 60 s on Ravus and Darlissa and Ancient of Decay, still not checked against a log.
