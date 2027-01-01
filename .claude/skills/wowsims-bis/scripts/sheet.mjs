#!/usr/bin/env node
// Puts a finished run into the user's Google Sheet: encounter name -> wowsims.com link, whole DPS -> local dev link, seconds.
//
// sheet.mjs setup              writes ~/wowsims-bis/sheet/Code.gs with a fresh token, and says how to deploy it (once)
// sheet.mjs url <web-app-url>  stores the deployed address
// The update itself is part of publish.mjs, which writes the Handbook from the same run.
//
// The Sheet's web app address and token are in ~/wowsims-bis/sheet/config.json (mode 600), outside this public repo. Never print them.
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.BIS_SHEET_DIR || join(homedir(), 'wowsims-bis/sheet');
const CONFIG = join(DIR, 'config.json');
const SITE = 'https://www.wowsims.com/forever/rogue/dps/'; // links.wowsims in the handbook
const LOCAL = 'http://127.0.0.1:8081/forever/rogue/dps/';
const SHORT = { 'Khalith the Dreadspinner & Broodweaver Arrax': ['Khalith & Broodweaver'] }; // The Sheet's own names.

const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const config = () => (existsSync(CONFIG) ? read(CONFIG) : {});
const save = (c) => {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(CONFIG, JSON.stringify(c, null, 1), { mode: 0o600 });
  chmodSync(CONFIG, 0o600);
};

export function rowsOf(run) {
  const bosses = read(join(run, 'bosses.json'));
  return bosses.map((b) => {
    const r = read(join(run, b.spec, `${b.group}.json`));
    // A boss with several forms has one link per form: the first is its main one, as in the handbook. Its DPS is the weighted mean.
    const settings = r.links[b.scenarios[0].name].split('#')[1];
    return { names: [b.boss, ...(SHORT[b.boss] || [])], settings, simUrl: `${SITE}#${settings}`, dps: Math.round(r.dps), localUrl: `${LOCAL}#${settings}`, seconds: b.duration };
  });
}

async function main([what, arg]) {
  if (what === 'setup') {
    const c = { ...config(), token: config().token || randomBytes(24).toString('hex') };
    save(c);
    const file = join(DIR, 'Code.gs');
    writeFileSync(file, readFileSync(join(SKILL, 'sheet/Code.gs'), 'utf8').replace('__TOKEN__', c.token), { mode: 0o600 });
    console.log(`Wrote ${file}. Deploy steps: SKILL.md, "The Google Sheet".`);
    return;
  }
  if (what === 'url') {
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(arg || '')) throw new Error('expected https://script.google.com/macros/s/.../exec');
    save({ ...config(), url: arg });
    console.log('Stored.');
    return;
  }
  throw new Error('usage: sheet.mjs setup | url <web-app-url>   (publish.mjs updates the Sheet)');
}

/** Stops unless summarize.py passed on the run and it was simmed at a real accuracy. */
export function requireFinished(run) {
  const checked = existsSync(join(run, 'checked.json')) ? read(join(run, 'checked.json')) : {};
  if (!checked.ok) throw new Error('summarize.py has not passed on this run');
  if (!(checked.scale >= 0.3)) throw new Error(`a run at scale ${checked.scale} is a smoke test, not a result`);
}

/** Sends the rows to the Sheet's web app; dry changes nothing. Returns what changed (or would). */
export async function send(rows, dry) {
  const { url, token } = config();
  if (!url || !token) throw new Error('the Google Sheet is not connected yet: see "The Google Sheet" in SKILL.md, or pass --no-sheet');
  const res = await fetch(url, { method: 'POST', body: JSON.stringify({ token, dry, rows: rows.map(({ settings, ...r }) => r) }) });
  const text = await res.text();
  let out;
  try { out = JSON.parse(text); } catch { throw new Error(`the Sheet's web app answered ${res.status} without JSON: is it deployed with access "Anyone"?`); }
  if (!out.ok) throw new Error([`the Sheet: ${out.error}`, ...(out.problems || [])].join('\n  '));
  return out.changed;
}
export const show = (changed) => changed.map((c) => `${c.name}: DPS ${c.dps[0] || '-'} -> ${c.dps[1]}, time ${c.seconds[0] || '-'} -> ${c.seconds[1]}`);

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
