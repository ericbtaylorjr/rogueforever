---
name: wowsims-bis
description: Find the best-in-slot gear for each WoWSims Forever raid boss from a base .siml, with each boss's zone, area types, mob type and creature family taken from the Rogue Handbook, and export a SIML and site link per boss with only gear changed. Use when asked for BiS, gear optimization, "best gear for <boss>", per-boss gear, gear iteration on a saved setup, or to rerun the full raid analysis. Fast-forwards the local WoWSims checkout to origin/master and rebuilds its protobuf code first; never edits its source.
---

# wowsims-bis

Searches gear (items, random suffixes, enchants) per boss and writes `.siml` files and site links.

## Guardrails (the user's rule: a result with a wrong encounter is useless)

- Change **only gear**. Talents, buffs, debuffs, consumables, rotation options and the target dummy stay as in the
  user's base SIML.
- The exceptions are **zone, area types, mob type and creature family**, which must match the Rogue Handbook
  (`src/content/content.json` in this repo, `raids[].encounters[]`: `biome`, `mobType`). Zone ids: Hyjal
  Summit 16597, The Barrow Deeps 16871, Onyxia's Lair 2159. `scripts/jobs.py` reads them; never type them by hand,
  and compare its printed boss table with the handbook before a run.
- **Time of Day is Night** in every simulation and export (`time_of_day night`), whatever the base SIML says. The
  harness sets it; do not hand-edit it.
- **No long-cooldown on-use items.** Any item whose on-use cooldown is 20 minutes or more (`MAX_USE_COOLDOWN_MIN`
  in jobs.py; Gnomish Battle Chicken 30, Arcanite Dragonling 60, Heart of the Scale 30, Six Demon Bag 30, the
  field transporters) is never picked, and ids 10725 and 16022 are also in the job's `exclude`. The harness stops
  if a result still holds one (the base setup's own gear can). Do not offer such items as alternatives or caveats.
- **Alliance, Gnome**, as in the base SIMLs (the user's standard since 25 Dec 2026; it was Horde, Undead before). No Horde
  pass. The harness takes the faction from the base SIML's race and drops the other faction's items, including rewards
  only that faction's quests give. If the user supplies a SIML with another race, ask before running it.
- **Any two professions.** Gear that needs a profession (a Bind on Pickup craft, or "Requires <Profession>" on the item,
  from `scripts/crafts.mjs`; ring enchants count as Enchanting) may be picked, as long as a set needs no more than two.
  Each set is simmed with the professions it needs, plus the setup's Engineering in a free slot, so a set that drops
  Engineering also loses the setup's explosives (Dynamite, Sapper Charge); that is fair, it is what Engineering gives.
  The export's `profession1`/`profession2` lines are set to that pair: the only non-gear, non-encounter change.
- **Two copies of an item are allowed** (two of one weapon, ring or trinket) unless it is Unique or only quests give it
  (a quest is done once). An item with no recorded source is allowed and flagged. Say so when a result wears two.
- **Rune of the Guard Captain (19120) and Cleansed Vilebranch Medallion (270275) are never worn together**: they are the
  Horde and Alliance versions of one quest trinket, with the same stats. The harness rejects any set with both
  (`legal()`), and a Gnome run can only pick the Medallion. Report the Medallion.
- **Fight length stays the base SIML's 120 s** for every boss (the user's choice for now). Warcraft Logs kill times
  (`~/dev/wcl`, 9000 points/hour) are for cross-checks, not the encounter, unless the user changes this.
- On Onyxia the flask is Flask of the Titans, not Supreme Power: spell power no longer helps Rogues (Natural Aggression, the flask everywhere else since 26 Dec 2026, works in Hyjal and Barrow only).
- Well of Sorrow uses the Assassination Mutilate SIML; every other boss the Subtlety Hemo Death Mark SIML.
- **Check a base SIML before using it.** `references/base/sub.siml` is the user's 25 Dec 2026 setup. When the user gives a new
  one: its talents must equal the build's calculator link in `src/content/builds/`, its poison order must match the build's
  `poisons` there (rule below), and its rotation must equal
  `ui/specs/rogue/dps/apls/default.apl.json` in the synced checkout (compare `wowsimcli siml parse -json` output). The
  harness always runs that default rotation with `aplVars`, so a rotation in the SIML is otherwise ignored. Hemo Death Mark
  does not use Slice and Dice: its WoWSims preset is "Death Mark no Slice" (`005320012-320002-...`), and "Death Mark with
  Slice" (`005303012-320001-...`) is another build. Graft in the old base's `gear`,
  `item_swap` and `encounter` sections if the new one has none, and sim any difference you can't explain.
- **Same consumables in every base SIML and link** (the user's rule): when one changes, change `sub.siml`, `muti.siml` and
  every boss link. Poisons are the exception: Mutilate, and any build that takes the Venom talent, uses Instant Poison main
  hand and Deadly Poison off hand; the rest use Deadly main hand and Instant off hand. Onyxia's flask is the other.
- **Never use Oil of Immolation** (item 8956; the user's rule, 27 Dec 2026): not in a base SIML, a link, a variant or advice. Using it
  resets the swing timer, a substantial DPS loss with slow weapons that the sim doesn't show. If the user's new base SIML has it, remove it and say so.
- Latest data: `bis.sh` runs `scripts/sync.sh` first. It fetches `origin/master` of the WoWSims checkout
  (`$FOREVER_REPO`, default `~/dev/forever`), stashes tracked local edits, fast-forwards, restores them, rebuilds the generated Go protobuf code (`make sim/core/proto/api.pb.go`; a stale one fails the build, as after a `db.proto` change), and stops
  if the checkout is off master or has edits under `sim/`, `proto/`, `assets/` or `ui/specs`. The sim code, the item
  database and the rotation all come from that working tree. `run.meta` records both commits; report them. Pull
  this repository too, since the handbook is read from its working tree (`git status` should show no uncommitted
  `src/content` edits). Rerun on the same commit only with `BIS_NO_SYNC=1`.

## Full rerun runbook (all Forever raids: what the user asked for, and how the first run went)

The standing task: "determine the true best in slot gear for each boss in Onyxia's Lair, Hyjal Summit and Barrow Deeps
for Subtlety Hemo Death Mark, give me a SIML or sim link for each, plus a summary of confidence and caveats."
Well of Sorrow (Barrow Deeps) uses the Assassination Mutilate SIML instead. The user's two base setups are in
`references/base/sub.siml` and `muti.siml`; use them unchanged unless the user supplies new ones (then use theirs and
say so). Expect 23 rows in `bosses.json` (jobs.py prints the count last): 13 Hyjal, 9 Barrow (Well of Sorrow on Mutilate),
1 Onyxia; that is 19 Subtlety groups (`sub01`-`sub19`) and 1 Mutilate group (`muti01`). Bosses with identical
encounters share a group. A boss added to the handbook changes these counts: use the printed ones.

0. **Latest WoWSims first (the user's standing ask).** Run `scripts/sync.sh` before anything else, so the sim code,
   the item database (`assets/database/db.json`) and the generated protobuf code are origin/master's, as the
   `leveling-milestone-gear` skill does. Report the commit and database date it prints. If it stops (off master, local
   commits, edits under `sim/` etc., fetch failed), tell the user and do not run on a stale checkout.
1. Confirm the rules above are in force (Night, long-cooldown exclusion, local links). Do not ask the user again.
2. `RUN=~/wowsims-bis/<yyyy-mm-dd>-rerun; mkdir -p $RUN; cp references/base/*.siml $RUN` (never overwrite an
   earlier run folder; the first run is in `~/wowsims-bis/bosses`).
   Use all CPU cores; start the real run only when the user asks for it.
3. `cd $RUN; node $R/.claude/skills/wowsims-bis/scripts/crafts.mjs run` (after the sync: it reads db.json; reads new
   Wowhead tooltips, cached in `~/wowsims-bis/cache/tooltips.json`; a few seconds). Read its counts per profession and
   any "Wowhead doesn't list yet" crafts (counted as Bind on Pickup). Then
   `BIS_SCALE=0.3 $R/.claude/skills/wowsims-bis/scripts/jobs.py sub.siml muti.siml run` (it stops without
   `run/professions.json`). Compare the printed
   table with the handbook (`src/content/content.json`) by eye: zone, areas, mob type, family per boss. Multi-form
   bosses (Time-Lost Battalion, Sylvestris, Gharalis, Wild King) print several weighted lines; keep `SPLITS` unless
   Warcraft Logs shows a change (credentials are in `~/dev/wcl/.env`; never print them).
4. Smoke test first: `BIS_SCALE=0.03` into a scratch folder (crafts.mjs and jobs.py into it too), `bis.sh` on
   `muti.job.json`, expect `time_of_day night`, no excluded trinket, a `RESULT` line, a `professions` list in the group
   JSON that matches the export's profession lines, in a few minutes. This also runs the sync, so a stale or broken checkout fails
   here and not hours in.
5. Real run, in the background (`run_in_background`), Mutilate first then Subtlety, one command:
   `bis.sh run/muti.job.json && BIS_NO_SYNC=1 bis.sh run/sub.job.json` (the second does not need a second sync).
   It uses all CPUs for about 4.5 hours (muti about 1 h, sub groups 2-17 min each). Do not poll in a loop and do not
   read `search.log` or `run.out` whole: `grep -E "==|RESULT" run/sub/search.log | tail`. Do not stop it to "speed it up".
6. When it ends: `WOWSIMCLI=<built wowsimcli> scripts/summarize.py run <count jobs.py printed>` (build one with `go build -o <path>
   ./cmd/wowsimcli` in the WoWSims checkout). It checks every export and writes `RESULTS.md`; fix what it flags
   (a failed check means the result is not reportable). Then `scripts/verify-link.cjs` on three or four groups,
   always including Onyxia (zone 2159, Flask of the Titans) and one multi-form boss; the site DPS should be within about
   0.3% of the run's (multi-form: compare with that form's `perScenario` value, not the weighted number).
7. Report per the Reporting section below, and append timings and surprises to `references/learnings.md`.

Run it from a session whose working directory is the WoWSims checkout or this repo; the harness is compiled with a
Go overlay, so neither repo is written, and `sync.sh` only fast-forwards the WoWSims checkout.

## Rerun one boss

Build the full job as in the runbook, then copy `run/sub.job.json` keeping only that boss's group (its id is in
`bosses.json`) and give it its own `out`. To see whether a changed setting or a WoWSims update moved the gear, put the old
and new versions in as two groups of one job. `run/` never goes over an earlier run's folder.

## Run it by hand

```
cd ~/wowsims-bis/<run folder>   # runs live outside the repos; give jobs.py absolute paths or run from here
R=~/dev/rogueforever
node $R/.claude/skills/wowsims-bis/scripts/crafts.mjs run                 # run/professions.json
$R/.claude/skills/wowsims-bis/scripts/jobs.py sub.siml muti.siml run     # prints the boss table: check it
$R/.claude/skills/wowsims-bis/scripts/bis.sh run/sub.job.json            # in the background, hours
$R/.claude/skills/wowsims-bis/scripts/bis.sh run/muti.job.json
```

`BIS_SCALE` (read by jobs.py) multiplies every iteration count: 0.05 for a smoke test, 0.3 for a real run (about
8 minutes for a job's first group on 32 cores), 1 for an overnight one. A job file's `exclude` takes item ids to
keep out; `maxUseCooldownMin` drops on-use items by cooldown.

Output, per group of bosses with identical encounters: `<group>.json` (DPS, gain over the setup's gear, gear rows
with flags, three runners-up per slot, links), `<group>_<k>.siml` (one per creature or form), `search.log`.
`bosses.json` maps bosses to groups. Read the JSON; never read `search.log` or `run.out` whole.

## Bosses with several creatures or forms

A setup holds one mob type and family, so `SPLITS` in `jobs.py` scores a gear set as the weighted mean of one sim
per creature or form. Weights are Rogue damage shares from Warcraft Logs (client: `~/dev/wcl/wcl.mjs`, outside both repos; ranked zone
ids are in its README). Re-measure them when a fight changes:

- **Several creatures:** `table(dataType: DamageDone, viewBy: Target, sourceClass: "Rogue")` over the top kills.
- **One boss with forms:** `scripts/form-shares.mjs <encounter> <npc> <buffId=Label,...>`, which gives the damage and time
  share per form. The forms are buffs on the boss.

**A form with no confirmed family gets its own row with family `""`.** Never fold it into another form's family: The Wild
King ran as 82% Elf until 25 Dec 2026, when only 32% of the damage lands while he is one. The handbook lists every label
a boss ever has, not when, so the per-form evidence has to come from the logs; `references/wild-king-forms.md` is the worked
example (which spells prove a type, and the traps). List the highest-weight form first: its SIML is the primary link.
jobs.py stops on a boss whose types its split does not cover, but it can't tell that a weight is wrong.

If `perScenario` in a result is the same for every form, the set holds no family bonus and the split can't change its DPS.

## The search

Pool from the site's gear picker data (`db.json`, not the leftover items): Phase 1, level 60, uncommon or better,
Alliance (the base SIML's faction), cloth or leather, Rogue weapons, any profession (at most two per set, checked on every candidate). One broad screen per job keeps each slot's 90 strongest
plus every item with a conditional bonus. Then per group: single slots with enchants, weapon, ring and trinket
pairs, every pair of slots, set-bonus mixes and pairs of sets, until a pass changes nothing. A change is kept only
if it beats the current set by two paired standard errors on a seed the screen did not use. Winners are then tried
on every other group. Finals use four fresh seeds.

## Verify before reporting

- `bosses.json` against the handbook.
- `wowsimcli siml parse` every export; diff one against the base SIML: only gear, enchant, encounter and flask lines.
- `time_of_day night` is in every export and no result holds an excluded item (grep the group JSONs).
- Each result's `professions` are in its export, and no set needs more than two (summarize.py checks the first).
- Open a link in a browser (links point at the local dev site, `http://127.0.0.1:8081/forever/rogue/dps/#...`, the
  user's development site; `BIS_LINK_BASE` overrides it; start the dev server if it does not answer) and compare the site's DPS and encounter settings with the run's.

## Caveats to state every time

State confidence per result, not one blanket claim: high where the set is shared by many bosses and the runner-up
slots trail by more than two standard errors, lower where an alternative is within noise (the JSON's `alternatives`
hold three per slot with diffs). Then these, as they apply:

- Best found, not proven best (a heuristic search).
- Heuristic caveats: The APL plus the simple options stand in for the site's built
rotation (verified within 0.1% on Well of Sorrow at the first run), and the site also lists extra potions and
conjured items for it. Effects the sim does not model count as nothing. Items with no source in the database may be
unobtainable (list them; the group JSON flags them). PvP-rank weapons can appear; name the non-PvP runner-up. The
handbook's types are taken as given: the handbook marks Time-Lost Battalion's Winged tentative and EV-0323 shows
Vaelorian takes no Winged bonus, so it is dropped (tell the user). Nythus himself is Plant (confirmed by the user), so he is run as
Plant only. Multi-form bosses are weighted by Rogue damage share in Warcraft
Logs, one SIML per form; the primary link is the highest-weight form. Phase 1 items only, Alliance (Gnome), any two
professions (name the pair each result uses; Bind on Pickup crafts need the player to have that profession). State the exclusion rule, Night, the commits used, and that a pull changed the database since
the first run.

## Reporting

Compare with the previous run when one exists (`~/wowsims-bis/bosses`, which used Dragonling and daytime and an older
database commit; runs up to 25 Dec 2026 were Undead, so their DPS isn't comparable with a Gnome run's): say which items changed and why the numbers moved (the rules, the new database, or noise).
Results stay in the run folder (`RESULTS.md`, group JSONs, SIMLs); the user has not decided how the handbook will show
them, so do not edit the handbook with them. Give a table: boss, group, DPS, gain over the setup's gear, notable differences, and one link per form for
multi-form bosses; write the full links to `RESULTS.md` in the run folder (they are very long). The site link of a
multi-form boss opens one form, so its DPS reads lower than the weighted number: say so. Confirm any rule the user
states (exclusions, Night) is in the skill before the run, and ask before a multi-hour rerun.

## Keeping it true

`references/learnings.md` records traps and speed facts; append after a run.

## If the user asks to put results in the handbook

Boss gear is in `src/content/builds/raidBis.ts` and its links in `src/content/raidSims.json`. After changing either, run
`npm run dates`: it stamps the "Last updated" note of each boss whose gear or link changed. After a rerun that changed
nothing, stamp all bosses with `npm run dates -- boss:`, or one with `npm run dates -- "boss:<name>"`.
