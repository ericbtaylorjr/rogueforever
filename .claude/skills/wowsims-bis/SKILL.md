---
name: wowsims-bis
description: Find the best-in-slot gear for each WoWSims Forever raid boss from a base .siml, with each boss's zone, area types, mob type and creature family taken from the Rogue Handbook, at the fight length of that boss's fastest Warcraft Logs kill, compare the critical strike and expertise flasks, export a SIML and site link per boss, and publish the result to the Rogue Handbook and the user's Google Sheet together. Use when asked for BiS, gear optimization, "best gear for <boss>", per-boss gear, gear iteration on a saved setup, or to rerun the full raid analysis. Fast-forwards the local WoWSims checkout to origin/master and rebuilds its protobuf code first; never edits its source.
---

# wowsims-bis

Searches gear (items, random suffixes, enchants) per boss and writes `.siml` files and site links.

## Guardrails (the user's rule: a result with a wrong encounter is useless)

- Change **only gear, fight length and the flask choice below**. Talents, buffs, debuffs, other consumables, rotation
  options and the target dummy stay as in the user's base SIML.
- The encounter exceptions are **zone, area types, mob type and creature family**, which must match the Rogue Handbook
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
- **Fight length is the boss's fastest ranked kill on Warcraft Logs, to the nearest 30 s** (the user's rule, 1 Jan 2027; it was
  120 s everywhere before). In whole seconds as the site shows it, a tie goes down: 45 s is 30, 46 s is 60; never under 30.
  `scripts/killtimes.mjs` reads the speed rankings fresh for every run and `jobs.py` stops without its file. It prints
  `CHECK` where the second-fastest kill would give another length: open that log, and if the top kill is real keep it and say so.
- **Flask: both Flask of Natural Aggression (critical strike) and Flask of Natural Precision (expertise) are searched with the
  gear** on every Hyjal Summit and Barrow Deeps boss (`FLASKS` in jobs.py), and the winner goes in that boss's export. Each
  flask also gets a pass of its own, since expertise can want other gear around it.
- On Onyxia the flask is Flask of the Titans, not Supreme Power: spell power no longer helps Rogues, and the Natural flasks' bonus works in Hyjal and Barrow only, so they are not compared there.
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
  hand and Deadly Poison off hand; the rest use Deadly main hand and Instant off hand. The flask is the other (above).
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
1 Onyxia; on 1 Jan 2027's kill times that is 22 Subtlety groups and 1 Mutilate group. Bosses with identical
encounters and fight lengths share a group, so the count moves with the kill times. A boss added to the handbook changes these counts: use the printed ones.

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
   any "Wowhead doesn't list yet" crafts (counted as Bind on Pickup). Then `node $R/.claude/skills/wowsims-bis/scripts/killtimes.mjs run`
   (a few seconds; read its `CHECK` lines), then
   `BIS_SCALE=0.3 $R/.claude/skills/wowsims-bis/scripts/jobs.py sub.siml muti.siml run` (it stops without
   `run/professions.json` and `run/killtimes.json`). Compare the printed
   table with the handbook (`src/content/content.json`) by eye: zone, areas, mob type, family and fight length per boss. Multi-form
   bosses (Time-Lost Battalion, Sylvestris, Gharalis, Wild King) print several weighted lines; keep `SPLITS` unless
   Warcraft Logs shows a change (credentials are in `~/dev/wcl/.env`; never print them).
4. Smoke test first: `BIS_SCALE=0.03` into a scratch folder (crafts.mjs and jobs.py into it too), `bis.sh` on
   `muti.job.json`, expect `time_of_day night`, no excluded trinket, a `RESULT` line, a `professions` list in the group
   JSON that matches the export's profession lines, in a few minutes. This also runs the sync, so a stale or broken checkout fails
   here and not hours in.
5. Real run, in the background (`run_in_background`), Mutilate first then Subtlety, one command:
   `bis.sh run/muti.job.json && BIS_NO_SYNC=1 bis.sh run/sub.job.json` (the second does not need a second sync).
   It uses all CPUs for hours: about 4.5 before per-boss fight lengths, the trinket search and the second flask; see
   `references/learnings.md` for the latest timing. Do not poll in a loop and do not
   read `search.log` or `run.out` whole: `grep -E "==|RESULT" run/sub/search.log | tail`. Do not stop it to "speed it up".
6. When it ends: `WOWSIMCLI=<built wowsimcli> scripts/summarize.py run <count jobs.py printed>` (build one with `go build --tags=with_db -o <path>
   ./cmd/wowsimcli` in the WoWSims checkout). It checks every export and writes `RESULTS.md`; fix what it flags
   (a failed check means the result is not reportable). Then `scripts/verify-link.cjs` on three or four groups,
   always including Onyxia (zone 2159, Flask of the Titans) and one multi-form boss; the site DPS should be within about
   0.3% of the run's (multi-form: compare with that form's `perScenario` value, not the weighted number).
7. **Publish everywhere at once** (the user's standing ask, 1 Jan 2027: the Handbook and the Sheet are updated by the same run and stay in parity; no need to
   ask again once the checks in step 6 pass): `scripts/publish.mjs run --dry`, read the changes, then `scripts/publish.mjs run`. See "Publishing".
8. Report per the Reporting section below, and append timings and surprises to `references/learnings.md`.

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
node $R/.claude/skills/wowsims-bis/scripts/killtimes.mjs run              # run/killtimes.json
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
plus every item with a conditional or on-use effect, and **all trinkets**. Then per group: trinkets and flask (below), single slots with enchants, weapon and ring
pairs, every pair of slots, set-bonus mixes and pairs of sets, until a pass changes nothing. A change is kept only
if it beats the current set by two paired standard errors on a seed the screen did not use. Winners are then tried
on every other group. Finals use four fresh seeds.

## Trinkets and flask

A trinket's worth moves with the fight length more than any other slot's. Blackhand's Breadth is the example: 5% crit for 20 s
(doubled against Orcs and Ogres, which no boss here is) every 5 min is up for a third of a 60 s kill and a tenth of a 200 s one, while Seal of
the Dawn, Wild God's Favor or the Medallion count every second, but only on the right mob type, family or biome. So:

- Every group ranks every eligible trinket at its own length and encounter, then sims every pair of the best 60 with each
  flask, twice per pass. Pairs matter: many on-use trinkets share a cooldown category, so the second waits for the first.
- `<group>.json` and `RESULTS.md` hold, per boss: each strong trinket's best pair against the winner's (`trinkets`); the best pairs at 30 s
  less and 30 and 60 s more (`otherLengths`); each flask with its own best set and as a plain swap (`flasks`); and
  each on-use trinket pressed on the pull or held, against the rotation's timing (`trinketTiming`). The rotation presses on-use trinkets
  with the first Death Mark; Mutilate with Slice and Dice or Death Mark.
- **Read them before advising.** Name the pair for the boss's length, and the other pair when a slower kill changes it (most raids are slower
  than the fastest kill in the world). A difference under two standard errors is a tie: say so and prefer the trinket that needs no timing. Say when
  holding an on-use trinket beats the rotation by more than that; the site link can't show it.
- The rule against long cooldowns still applies. On-use trinkets with 5 to 15 min cooldowns are allowed and used once per pull.

## Publishing: the Handbook and the Sheet together

`scripts/publish.mjs <run>` is the only way results go out, so that both always show the same sims. It checks the run, plans the handbook change and
dry-runs the Sheet first; if any of that fails, neither changes. Then, per boss in the run:

- **Handbook**: `src/content/raidGear.json` (gear, enchants, flask, fight length; the Best Spec card reads all of it through `builds/raidBis.ts`),
  `src/content/raidSims.json` (the "View on WoWSims" link), `npm run dates` for every boss in the run, `npm run icons`, `npm run typecheck`. Never edit those two JSON files
  by hand except to correct a source line it printed as NEW.
- **Google Sheet**: below.

After it: read every `NEW` line it printed (an item or enchant the Handbook had never listed, described from the WoWSims database) and word its source as the Handbook does;
check one boss's card in a browser; add a changelog entry to `src/content/content.json` in the user's style if any boss's gear, flask or fight length changed. Tell the user
what changed per boss. **The live Handbook only changes when this is committed and pushed, which needs the user's yes**: ask for it right away,
since until then the Sheet is ahead of the live site.

A boss's current Handbook set is a candidate in every run and stays unless the new one wins by more than two standard errors and 0.5 DPS (`handbookKept`), so ties
don't churn the site. Its fight length, link and date still update.

If the Sheet is not connected the script stops. Use `--no-sheet` only when the user says to go ahead without it.

## The Google Sheet

"WoW Forever Raids - Rogue BiS per Boss": one table per raid, columns Encounter, SimDPS, Time (s). `publish.mjs` sets, per boss:
the encounter name's link to the wowsims.com sim (the setup the handbook's "View on WoWSims" link should hold), the whole-number DPS linked to the same
setup on the local dev site, and the fight length simmed. Nothing else in the Sheet changes, and if any boss has no match nothing is written.

- The Google Drive connection can only read the Sheet. Writing goes through a small Apps Script web app in the Sheet itself (`sheet/Code.gs`). Its
  address and token are in `~/wowsims-bis/sheet/config.json`: never print them, never commit them (this repository is public; keep the Sheet's link out of it too).
- **Connect once** (the user does this, in their Google account): `scripts/sheet.mjs setup`; in the Sheet, Extensions > Apps Script, replace the code with
  `~/wowsims-bis/sheet/Code.gs`; Services > + > Google Sheets API > Add; Deploy > New deployment > Web app, Execute as "Me", Who has access "Anyone"; then
  `scripts/sheet.mjs url <the web app address>`. "Anyone" means anyone with the address and the token. Redeploy (Manage deployments > Edit > New version) only if `Code.gs` changes.
- It refuses a run that failed `summarize.py` or ran under scale 0.3. A rerun of some bosses updates only their rows.
- A multi-form boss's DPS is the weighted mean; its link opens the first form, which can read a little differently.
- Well of Sorrow's number carries the user's own comment in the Sheet: the fight needs its own APL and energy and buff changes. Repeat that caveat.

## Verify before reporting

- `bosses.json` against the handbook.
- `wowsimcli siml parse` every export; diff one against the base SIML: only gear, enchant, encounter (with its duration) and flask lines.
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
database commit; runs before 1 Jan 2027 were all at 120 s, so their DPS and trinkets aren't comparable; runs up to 25 Dec 2026 were Undead, so their DPS isn't comparable with a Gnome run's): say which items changed and why the numbers moved (the rules, the new database, or noise).
`RESULTS.md`, the group JSONs and SIMLs stay in the run folder; the Handbook and the Sheet get the winners ("Publishing"). Give a table: boss, group, fight length, flask, trinkets, DPS, gain over the setup's gear, notable differences, and one link per form for
multi-form bosses; write the full links to `RESULTS.md` in the run folder (they are very long). The site link of a
multi-form boss opens one form, so its DPS reads lower than the weighted number: say so. Confirm any rule the user
states (exclusions, Night) is in the skill before the run, and ask before a multi-hour rerun.

## Keeping it true

`references/learnings.md` records traps and speed facts; append after a run.
