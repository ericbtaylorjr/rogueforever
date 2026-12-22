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
- Horde/Undead only (no Alliance pass), any two professions. The database flags almost no profession requirement (3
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
  with both. Only this pair is covered; other Alliance-only quest items are still in the pool, and `references/base/*.siml`
  still wear the Medallion (same stats).
- Trap: the dev site on 8081 serves whatever `dist` was last built, so links can show an old sim after a sync. A build
  of the run's commit in a scratch clone takes about a minute; all 25 form links then matched within 0.14%.
- verify-link.cjs opens only the first form and waits a fixed 100 s; the site settles in a few seconds when idle.
