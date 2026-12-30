#!/usr/bin/env node
/**
 * Rogue Raid Audit, a whole night: every kill in a report, one after the other (attempts only with --attempts).
 *
 *   node night.mjs <report link> [--player "Comfy Wizard"] [--attempts] [--fights 2,11] [--resume]
 *
 * Another player's folders end in the name (…-night-other-rogue), so nobody's report is overwritten.
 * For each pull: audit, sim job, sim (one seed of 10,000 runs, about 22 s; within 0.6 DPS of the full run), compare, draft.
 * Writes ~/rogue-raid-audit/<code>-night/night.json with the folder of each pull. --resume skips pulls already done.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { owner, query } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i < 0 ? null : args[i + 1]; };
const has = (n) => args.includes(`--${n}`);
const code = (args[0] ?? '').match(/reports\/(?:a:)?(\w+)/)?.[1] ?? args[0];
if (!code || code.startsWith('--')) throw new Error('usage: night.mjs <report link> [--player NAME] [--attempts] [--fights 2,11] [--resume]');
const player = opt('player') ?? 'Comfy Wizard';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(homedir(), 'rogue-raid-audit');
const rep = (await query(`{reportData{report(code:"${code}"){title startTime zone{name} fights{id name encounterID kill difficulty friendlyPlayers} masterData{actors(type:"Player"){id name subType}}}}}`, {}, { ttl: 60 })).reportData.report;
const ids = rep.masterData.actors.filter((x) => x.name === player && x.subType === 'Rogue').map((x) => x.id);
if (!ids.length) throw new Error(`no Rogue ${player}; Rogues here: ${rep.masterData.actors.filter((x) => x.subType === 'Rogue').map((x) => x.name).join(', ')}`);
// boss=N in the link is one encounter; -2 and the like mean all of them.
const boss = Number((args[0].match(/[?&#]boss=(-?\d+)/) ?? [])[1] ?? 0);
const only = opt('fights')?.split(',').map(Number);
const fights = rep.fights.filter((f) => f.encounterID && f.difficulty !== 10 && (boss <= 0 || f.encounterID === boss) && (only ? only.includes(f.id) : f.kill || has('attempts')));
const absent = fights.filter((f) => !f.friendlyPlayers.some((x) => ids.includes(x)));
const todo = fights.filter((f) => !absent.includes(f));
console.log(`${todo.length} pulls${absent.length ? `; ${player} was not in ${absent.map((f) => f.name).join(', ')}` : ''}`);

const run = (cmd, a) => new Promise((ok, no) => { const p = spawn(cmd, a); let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d)); p.on('close', (c) => (c ? no(new Error((err || out).slice(-700))) : ok(out))); });
const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const pulls = todo.map((f) => ({ fight: f.id, name: f.name, kill: !!f.kill, dir: join(root, `${code}-${f.id}-${slug(f.name)}${owner(player)}`) }));
const done = (p) => has('resume') && existsSync(join(p.dir, 'compare.json')) && statSync(join(p.dir, 'compare.json')).mtimeMs > statSync(join(p.dir, 'audit.json')).mtimeMs;
const at = Date.now(), say = (p, s) => console.log(`${String(Math.round((Date.now() - at) / 1000)).padStart(4)} s  ${p.fight} ${p.name}: ${s}`);

// Audits wait on Warcraft Logs, so three run at once. Each sim uses every core, so sims run one at a time behind them.
let sims = Promise.resolve();
const queue = [...pulls];
const worker = async () => {
  for (let p; (p = queue.shift());) {
    if (done(p)) { say(p, 'already done'); continue; }
    try { await run('node', [join(here, 'audit.mjs'), code, '--fight', String(p.fight), '--player', player, '--out', p.dir]); } catch (e) { p.error = `audit: ${e.message}`; say(p, p.error); continue; }
    sims = sims.then(async () => {
      try {
        await run('python3', ['-B', join(here, 'simjob.py'), p.dir, '--quick']);
        await run(join(here, '../../rogue-log-analysis/scripts/sim.sh'), [join(p.dir, 'sim.json')]);
        await run('node', [join(here, 'compare.mjs'), p.dir]);
        say(p, 'done');
      } catch (e) { p.error = `sim: ${e.message}`; say(p, p.error); }
    });
  }
};
await Promise.all([worker(), worker(), worker()]);
await sims;
for (const p of pulls.filter((x) => !x.error)) { try { await run('node', [join(here, 'draft.mjs'), p.dir]); const a = JSON.parse(readFileSync(join(p.dir, 'audit.json'))); Object.assign(p, { dps: a.me.dps, percent: a.percent, best: a.goal.rogue?.dps }); } catch (e) { p.error = `draft: ${e.message}`; say(p, p.error); } }
const OUT = resolve(root, `${code}-night${owner(player)}`);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'night.json'), JSON.stringify({ code, title: rep.title, zone: rep.zone?.name, start: rep.startTime, player, pulls }, null, 1));
console.log(`${OUT}\n${pulls.map((p) => `${p.fight} ${p.name}: ${p.error ? `FAILED ${p.error.slice(0, 160)}` : `${p.dps} DPS, ${p.percent}%, #1 ${p.best}`}`).join('\n')}`);
