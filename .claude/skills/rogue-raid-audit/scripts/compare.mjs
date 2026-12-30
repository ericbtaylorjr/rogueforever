#!/usr/bin/env node
/**
 * Rogue Raid Audit, step 3: node compare.mjs <audit folder>   after sim.sh.
 * Sets the logged pull beside the sim of the same setup: casts, hit sizes, crit and miss rates, and where in the sim's
 * own spread of results the pull fell. Writes compare.json and compare.md.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { round, sum } from './lib.mjs';

const dir = resolve(process.argv[2]);
// The sim runs any talent string, even one the game wouldn't allow: never report one.
const legal = spawnSync('python3', ['-B', join(dirname(fileURLToPath(import.meta.url)), 'talents.py'), join(dir, 'sim.json')], { encoding: 'utf8' });
if (legal.status !== 0) throw new Error(legal.stdout + legal.stderr);
const a = JSON.parse(readFileSync(join(dir, 'audit.json')));
const s = JSON.parse(readFileSync(join(dir, 'sim-out.json')));
const NAME = { 1325758: 'Death Mark', 16511: 'Hemorrhage', 11275: 'Rupture', 11290: 'Garrote', 1329549: 'Shank', 14278: 'Ghostly Strike', 11300: 'Eviscerate', 10610: 'Windfury Totem', 11354: 'Deadly Poison IV', 11337: 'Instant Poison VI', 1241584: 'Mutilate', 11281: 'Backstab', 11269: 'Ambush', 11294: 'Sinister Strike', 6774: 'Slice and Dice', 1857: 'Vanish', 14183: 'Premeditation', 14185: 'Preparation', 7676: 'Thistle Tea', 10646: 'Goblin Sapper Charge', 18641: 'Dense Dynamite', 15851: 'Dragonbreath Chili', 1306683: 'Rumination', 23687: 'Lightning Strike' };
const sim = {};
for (const x of Object.values(s.actions)) {
  const id = x.ID.match(/\{(\w+)/)[1];
  const n = id === 'OtherActionAttack' ? 'Melee' : NAME[id] ?? id;
  const o = (sim[n] ??= { Casts: 0, Hits: 0, Crits: 0, Ticks: 0, CritTicks: 0, Misses: 0, Dodges: 0, Glances: 0, Damage: 0, CritDamage: 0 });
  for (const k of Object.keys(o)) o[k] += x[k];
}
const T = a.me.T;
const rows = [...new Set([...Object.keys(a.me.ability), ...Object.keys(sim)])].map((n) => {
  const m = a.me.ability[n], x = sim[n];
  if (!m && !(x?.Damage > 0)) return null;
  const tick = x && x.Ticks + x.CritTicks > x.Hits + x.Crits;
  const landed = x ? (tick ? x.Ticks + x.CritTicks : x.Hits + x.Crits + x.Glances) : null;
  const crits = x ? (tick ? x.CritTicks : x.Crits) : null;
  return {
    name: n, me: { dps: m?.dps ?? 0, casts: m?.casts ?? null, landed: m?.landed ?? 0, avg: m?.avg ?? null, hit: m?.hit ?? null, crit: m?.crit ?? null, critPct: m?.critPct ?? null, avoidPct: m?.avoidPct ?? null },
    sim: x ? { dps: round(x.Damage / T, 1), casts: round(x.Casts), landed: round(landed), avg: round(x.Damage / Math.max(0.01, landed), 0), hit: round((x.Damage - x.CritDamage) / Math.max(0.01, landed - crits), 0), crit: crits > 0.05 ? round(x.CritDamage / crits, 0) : null, critPct: round((100 * crits) / Math.max(0.01, landed)), avoidPct: round((100 * (x.Misses + x.Dodges)) / Math.max(0.01, landed + x.Misses + x.Dodges)) } : null,
  };
}).filter(Boolean).filter((r) => Math.max(r.me.dps, r.sim?.dps ?? 0) >= 2);
for (const r of rows) {
  if (!r.sim) continue;
  r.gap = round(r.me.dps - r.sim.dps, 1);
  // Three parts that add up to the gap: how many landed, how many of those crit, and how hard they hit.
  if (r.me.landed && r.sim.landed) {
    const c = r.sim.crit && r.me.crit ? (r.me.critPct - r.sim.critPct) / 100 * r.me.landed * (r.sim.crit - r.sim.hit) / T : 0;
    r.fromCount = round((r.me.landed - r.sim.landed) * r.sim.avg / T, 1);
    r.fromCrit = round(c, 1);
    r.fromSize = round(r.gap - r.fromCount - r.fromCrit, 1);
  }
  // Crits against the sim's rate, in standard errors: past 2 is unlikely to be plain luck.
  if (r.sim.critPct && r.me.landed >= 8) { const p = r.sim.critPct / 100; r.critZ = round((r.me.critPct / 100 - p) / Math.sqrt(p * (1 - p) / r.me.landed), 1); }
}
rows.sort((x, y) => (x.gap ?? 0) - (y.gap ?? 0));
const hist = Object.entries(s.hist).map(([b, n]) => [Number(b), n]).sort((x, y) => x[0] - y[0]);
const total = sum(hist, (h) => h[1]);
const at = (q) => { let n = 0; for (const [b, k] of hist) { n += k; if (n >= q * total) return b; } };
const base = s.rows[0].DPS;
const out = { base: round(base, 0), rows, variants: s.rows.slice(1).map((r) => ({ name: r.Name, dps: round(r.DPS, 0), diff: round(r.Diff, 1), pct: round((100 * r.Diff) / base, 1) })), percentile: round((100 * sum(hist.filter((h) => h[0] < a.me.dps), (h) => h[1])) / total, 1), spread: { p5: at(0.05), p25: at(0.25), p50: at(0.5), p75: at(0.75), p95: at(0.95), p99: at(0.99) }, hist, critLuck: round(sum(rows, (r) => r.fromCrit), 0) };
writeFileSync(join(dir, 'compare.json'), JSON.stringify(out));
const f = (x) => (x == null ? '-' : x);
const L = [`Sim of the same setup: ${out.base} DPS. The pull's ${a.me.dps} sits at the sim's ${out.percentile} percentile (5th ${out.spread.p5}, median ${out.spread.p50}, 95th ${out.spread.p95}, 99th ${out.spread.p99}). Crit luck across abilities: ${out.critLuck} DPS.`, '',
  '| Ability | You DPS | Sim | Gap | from count | from crits | from size | landed you/sim | hit you/sim | crit you/sim | crit% you/sim (z) | avoided% you/sim |', '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.name} | ${r.me.dps} | ${f(r.sim?.dps)} | ${f(r.gap)} | ${f(r.fromCount)} | ${f(r.fromCrit)} | ${f(r.fromSize)} | ${r.me.landed}/${f(r.sim?.landed)} | ${f(r.me.hit)}/${f(r.sim?.hit)} | ${f(r.me.crit)}/${f(r.sim?.crit)} | ${f(r.me.critPct)}/${f(r.sim?.critPct)} (${f(r.critZ)}) | ${f(r.me.avoidPct)}/${f(r.sim?.avoidPct)} |`)];
writeFileSync(join(dir, 'compare.md'), L.join('\n') + '\n');
console.log(L.join('\n'));
