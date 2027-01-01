#!/usr/bin/env node
// Fight length per boss from Warcraft Logs' fastest ranked kill.   Usage: killtimes.mjs <run-dir>
//
// Writes <run-dir>/killtimes.json, which jobs.py needs. The rule (the user's, 1 Jan 2027): the fastest kill in whole
// seconds, as Warcraft Logs shows it, to the nearest 30 s; a tie goes down (45 s -> 30, 46 s -> 60); never under 30.
// Client and credentials: ~/dev/wcl (WCL_DIR). About 1 point per boss; always asks for fresh rankings.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const roundKill = (seconds) => Math.max(30, Math.ceil((Math.floor(seconds) - 15) / 30) * 30);

const ZONES = { 'Hyjal Summit': 3002, 'Barrow Deeps': 3003, "Onyxia's Lair": 3001 };
// Warcraft Logs writes "Bandalar, Summit Guardian" and "Khalith the Dreadspinner", so one name starting the other is a match.
const plain = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const same = (a, b) => plain(a).startsWith(plain(b)) || plain(b).startsWith(plain(a));

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error('usage: killtimes.mjs <run-dir>');
  const { query, zones } = await import(pathToFileURL(join(process.env.WCL_DIR || join(homedir(), 'dev/wcl'), 'wcl.mjs')));
  const handbook = process.env.HANDBOOK || join(dirname(fileURLToPath(import.meta.url)), '../../../../src/content/content.json');
  const { raids } = JSON.parse(readFileSync(handbook, 'utf8'));
  const all = (await zones()).flatMap((e) => e.zones);
  const kills = {};
  for (const raid of raids) {
    const zone = all.find((z) => z.id === ZONES[raid.name]);
    if (!zone) throw new Error(`no Warcraft Logs zone for ${raid.name}`);
    for (const boss of raid.encounters) {
      const match = zone.encounters.filter((e) => same(e.name, boss.name));
      if (match.length !== 1) throw new Error(`${boss.name}: ${match.length} Warcraft Logs encounters match`);
      const d = await query('query($e:Int!){worldData{encounter(id:$e){fightRankings(metric:speed)}}}', { e: match[0].id }, { fresh: true });
      const r = d.worldData.encounter.fightRankings.rankings;
      if (!r?.length) throw new Error(`${boss.name}: no ranked kills`);
      const [top, next] = r.map((x) => x.duration / 1000);
      const duration = roundKill(top);
      // A top kill far ahead of the next one, and changing the answer, can be a broken log: look at it before the run.
      const check = next && roundKill(next) !== duration ? `second kill ${next.toFixed(1)} s would give ${roundKill(next)} s` : '';
      kills[boss.name] = { duration, fastest: top, second: next ?? null, check,
        log: `https://forever.warcraftlogs.com/reports/${r[0].report.code}?fight=${r[0].report.fightID}` };
      console.log(`${boss.name.padEnd(46)} ${top.toFixed(1).padStart(6)} s -> ${duration} s${check && `   CHECK: ${check}`}`);
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'killtimes.json'), JSON.stringify({ read: new Date().toISOString(), kills }, null, 1));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
