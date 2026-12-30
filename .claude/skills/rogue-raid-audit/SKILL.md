---
name: rogue-raid-audit
description: Rogue Raid Audit. Critique one Rogue boss pull, or every boss kill of a raid night in one report (default player Comfy Wizard), from a Warcraft Logs link against the latest WoWSims Rogue APL, the sim of the logged setup and the top 10 Rogue parses, covering cooldown alignment, global cooldowns, melee uptime, hits, crits and Death Marks, raid buffs and debuffs with how fast they land, and missing consumables. Answers in the terminal, or as an HTML report in the Rogue Handbook's dark theme with a boss picker. Use when the user asks to audit a log, a fight, a pull or all kills, asks why a parse was low or how to reach #1, or asks a follow-up about an audit.
---

# Rogue Raid Audit

Goal: #1 damage in the world on every encounter. Be critical: name every loss, put a DPS value on it, and say who can fix it.
Read `references/priorities.md` (what this user cares about) and `references/learnings.md` (what the numbers mean, traps) first.

## Input

A Warcraft Logs link or code. The player defaults to Comfy Wizard.

- **One boss** (`fight=N`, `fight=last`, or a boss the user names): audit only that pull, with "One boss" below.
- **Several bosses** (no fight in the link, `boss=-2`, or the user asks for all kills): "Several bosses" below. **Kills only.**
  Include attempts (`--attempts`) only when the user asks for attempts in words; `wipes=` in a link doesn't count.

One boss: answer in the terminal, and add the HTML when the user says `html` or "report". Several bosses: always build the HTML, since its
boss picker is how the user moves between them, and answer with the short version in the terminal.

## One boss (about 2 minutes)

`S` is this skill's `scripts` folder. The audit prints its output folder, `D`.

1. `../wowsims-bis/scripts/sync.sh` brings the WoWSims checkout to the latest master, so the APL and sim are current.
2. `node $S/audit.mjs "<link>" [--fight N] [--player "Name"] [--top 10]` writes `D/audit.json` and `audit.md`. Read `audit.md`.
   It compares with the top Rogue parses of any build. If most of them play another build, say so and whether the switch pays (sim it), then
   rerun with `--build same --out <other folder>` to judge the rotation.
3. `python3 $S/simjob.py D` writes `sim.json`. Add a variant for each idea the audit raises, then
   `../rogue-log-analysis/scripts/sim.sh D/sim.json` (about 50 s; 10,000 runs on 3 seeds).
   It includes a swap to what most top parses wear in each slot. That is the whole gear check: no wider gear search in an audit.
4. `node $S/compare.mjs D` writes `compare.md`: each ability against the sim, split into count, crits and size, and the value of every variant.
5. `node $S/draft.mjs D` writes `draft.md`: the usual losses with a DPS value each. It is a first draft. Check every line against
   `audit.md`, then judge the findings (rules below) and write `D/findings.json`.
6. Answer in the terminal. For HTML: `node $S/report.mjs D` writes `D/report.html`, one self-contained file. Screenshot it and look before giving the path.

## Several bosses (about 6 minutes of scripts for 14 kills, then the judging)

1. Sync as above.
2. `node $S/night.mjs "<link>" [--player "Name"] [--fights 2,11] [--attempts] [--resume]`, in the background. It runs steps 2 to 5 for each
   kill (sim on one seed) and writes `~/rogue-raid-audit/<code>-night/night.json`. A `boss=N` above 0 in the link limits it to that boss.
   `--resume` skips pulls already done.
3. Read every `draft.md`, and `audit.md` where a line looks odd. Write a `findings.json` in **each** pull's folder; the report stops and
   lists any that are missing. Judge each boss by itself: the same rules apply.
4. Compare the pulls with each other. Agility and attack power at the pull, flask, Scorpok, stones: a buff missing on one boss only shows this way.
5. Write `night-findings.json` in the night folder:
   `{ "title", "headline", "verdict", "patterns": [{ "who": "you|raid", "title", "value", "evidence", "fix" }], "good": [], "raidNote" }`.
   Count how many bosses a pattern hit from the findings files, not from memory.
6. `node $S/report.mjs <night folder>` writes one `report.html`. The navigation at the top of the content lists every boss with the damage
   percentile, stays in view while scrolling, and switches the whole report to it; "All bosses" is the overview. Links go straight to a boss: `report.html#f45`.
   Open it, click through every boss, and check a narrow screen before giving the path.

**Another player** (`--player "Name"`, the full name from the log): the folders end in the name (`<code>-night-other-rogue`), so the reports
stand side by side. Never write into another player's folder. The page says who "you" is. Judge that player's own habits; don't reuse findings.

`D` is `~/rogue-raid-audit/<code>-<fight>-<boss>/`, outside the repo because it holds players' names. Never commit it.

## findings.json

```
{ "headline", "verdict",
  "findings": [{ "title", "who": "you|raid|fight|luck", "dps", "basis": "sim|sim, scaled|estimate", "evidence", "fix" }],
  "gear": ["..."], "raidNote": "...",
  "good": ["..."], "avoid": [{ "what", "why" }], "test": ["..."] }
```

- `gear`: two to four general remarks from the gear table: missing enchants, item level against the top, slots where most top parses agree on
  something else, the handbook's items for this boss. Use the simmed swaps for DPS numbers, and give none for a swap that wasn't simmed.
- `raidNote`: a short message the user can paste to the raid leader in Discord. What went well first, then what to tighten, two to four bullets each.
  Friendly, written as requests, about the raid only: no DPS math, no blaming a named player for a mistake.

The verdict leads with the result and the biggest reasons, and says plainly whether #1 was reachable on this pull.

## Rules for a finding

- **A difference from top parses is a question. The sim answers it.** Top parses also carry good luck. If the sim says their habit loses DPS, put it under `avoid`.
- **Give each finding its cost in this pull**, not the value of the whole ability. Say `estimate` when it was worked out by hand.
- **Check luck first.** Procs and crits: use the z values and the sim's spread. A low Windfury count is only a raid problem if the
  audit shows no totem, too much distance, or nobody else getting procs in the gap.
- **Blame a gap on the player only when the raid was hitting** (raid DPS beside each gap; under about 70% of average it is the fight).
- **Late is not lost.** Pooled energy that gets spent later costs little: 0.5 s late on every press sims at about -3 DPS.
- **An APL mismatch can be right.** The APL assumes one target that never moves. Check phase changes, target swaps and the kill time.
- **A buff missing from the log is not missing from the raid.** Prove it with attack power.
- **Count a loss once.** A late totem and the low Windfury it caused are one loss: split the number between raid and luck.
- Don't add up findings past the gap to the sim, and say how much stays unexplained.
- **Totems: the raid's or the player's?** `draft.md` puts each attack power drop beside the other Rogues. Shared, it is the raid's; alone, it is where the
  player stood. The same goes for Windfury distance: compare with the other Rogue's `wf.totems.far` before blaming the raid.
- **Scorpok or R.O.I.D.S.** (`zanza` in `audit.json`): with R.O.I.D.S. up, acknowledge it and give what Scorpok would add; it is no mistake once the
  Scorpoks are used. With neither up, it is a finding only when `ready` is `yes`. On `no` or `maybe`, say the cooldown was still running.
- Compare the raid's debuffs per target: seconds from the first hit on it, uptime while hitting it, who applied it.
- **Recommend only talents the game allows.** The sim runs any build. A row needs enough points in the rows above it, and some talents need another one.
  `scripts/talents.py D` lists every legal one-point move; `simjob.py` tries only legal builds and `compare.mjs` refuses the rest. Name both ends of
  a move, and don't suggest dropping a point that holds up a row.
- The handbook's encounter strategy is in `audit.json` under `encounter`. If the top parses play it differently, tell the user; don't edit it unasked.
- Recommend only what fits the user's standards: no Oil of Immolation, Gnome for sims of a new setup.

## Terminal answer

Verdict and numbers (DPS, parse, #1, sim) in two or three sentences. Then a table of fixes for the player sorted by DPS (what, evidence, fix),
one for the raid, then luck, what is already right, gear remarks, what not to copy from top parses, and last the raid note in a code block to copy. Short sentences, no em dashes.

For several bosses: the verdict, one table with a row per boss (boss, percentile, DPS, #1, biggest fix), what repeats for the player and for the
raid, and the report's path. The raid note and the details stay in the report.

## Learn from the user

When the user asks a follow-up about an audit, answer it, then in the same turn:
- add what they wanted to know to `references/priorities.md`;
- if a script didn't already print it, add it to `audit.mjs` (and to `report.mjs` if it belongs in the report);
- put any new mechanic or trap in `references/learnings.md`, with the log that showed it.
Tell them in one line what changed. Ask a question when an answer would change what the audit checks.
