---
name: rogue-log-analysis
description: Rogue Log Analysis. Review a Rogue's boss kills in a Warcraft Logs report against the top parses of the same spec and against WoWSims, and say where to improve apart from gear (cooldowns, rotation, energy and combo points, consumables, buffs, debuffs, downtime). Use when the user gives a Warcraft Logs report link or code and asks to analyze, review or compare it, or asks what top parses do differently.
---

# Rogue Log Analysis

Input: a Warcraft Logs (Forever) report link or code, the Rogue's name if the report has several, and optionally a SIML.
Output: a ranked list of improvements with a DPS value for each, then one short section per boss.

## Needs

- `~/dev/wcl` (or `$WCL_DIR`): the API client, with credentials in its `.env`. Never print them. 9000 points an hour;
  14 kills against 10 top parses each cost about 1,600 points on a first run, and little on a rerun (responses are cached).
- `~/dev/forever` (or `$FOREVER_REPO`): the WoWSims checkout. Only read; never edit it. Say which commit was used.
- Report files go to `~/rogue-log-analysis/<code>/`, outside the repo: they hold players' names. Don't commit them.

## Steps

1. `node scripts/analyze.mjs <link> --player "Name"` (about 25 s). It stops and lists the Rogues if a name is needed.
   `--top N` (default 10), `--spec`, `--wipes`. Read any `check ...` line it prints.
2. Read `tables.md`: the overall table, then the bosses with the lowest DPS ratio. `analysis.json` has the rest
   (every cast use, Death Mark, gap, aura, debuff and gear piece, for the player and each top parse).
3. `python3 scripts/simjob.py <dir>/analysis.json ["Boss"]` writes `sim.json`: the player's own logged gear, talents,
   race and consumables, with variants. If the user gives a SIML or APL, set `base` or `apl` in it to theirs. Add a
   variant for each new idea, then `scripts/sim.sh <dir>/sim.json` (about 40 s).
   For raid buffs and debuffs, `node scripts/uptime.mjs <dir>/analysis.json` (about 20 s) writes `uptime.md`: uptime on the enemy being hit,
   per boss, against the top parses, and `uptime.json` with who applied each and every raid member's buffs.
4. Decide each finding with the rules below, write `RESULTS.md` in the report folder, and answer in the chat.

## Rules for a finding

- **A difference from top parses is a question, not a finding.** Sim it. Top parses picked for DPS also carry lucky
  crits, longer cooldown windows and better raid buffs. If the sim says a common habit loses DPS, say so and don't
  recommend it.
- **Blame a gap on the player only when the raid was hitting.** Each gap prints the raid's DPS as a % of its fight
  average. Under about 70% it is the fight or the raid's plan: report it apart, not as a mistake.
- **Pooling is not idling.** Gaps of 4 to 7 s with energy under the cap are waits for Death Mark. Compare "idle with
  energy" with the top median first.
- **Sort by who can fix it**: the player (rotation, consumables), the raid leader (groups, totems, shouts, debuffs),
  nobody (crit luck). Leave out gear, as asked, but name it when it explains a number (hit and misses).
- **A buff missing from the log is not missing from the raid.** Battle Shout, Leader of the Pack, Moonkin Aura and Trueshot Aura show only when they
  change mid-fight. Prove an absence with attack power before reporting it (see learnings).
- **Check luck.** One kill has about 35 Hemorrhages: its crit rate moves by 8 points either way. Pool kills before
  calling a crit or miss rate different.
- Check that a logged effect matches the sim before giving the sim's number; where they disagree, give the lower one and say so.
- Say what the comparison can't show: only the build of the player is compared (a Death Mark player against Death Mark
  parses), and WCL doesn't log every totem or aura.

## Report

Lead with the verdict and the parse percentiles, then a table of findings ordered by DPS (what, evidence, value, who
fixes it), then what is already right, then what top parses do that would not help, then one line per boss. State the
SIML, the APL and the WoWSims commit, and that numbers are for the logged gear at the median fight length.

`references/learnings.md` holds what the numbers mean and the traps found so far; append to it after a run.
