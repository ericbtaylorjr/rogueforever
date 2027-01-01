#!/usr/bin/env node
// Puts one checked run everywhere at once: the Rogue Handbook (gear, flask, fight length, links, dates, icons) and the
// user's Google Sheet, so both always show the same sims.   Usage: publish.mjs <run-dir> [--dry] [--no-sheet]
//
// Everything that can fail is tried first (the run's checks, the handbook plan, a dry run of the Sheet), so a problem
// leaves both as they were. --no-sheet is for when the user says to go ahead without the Sheet. It never commits or pushes.
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, write } from './handbook.mjs';
import { requireFinished, rowsOf, send, show } from './sheet.mjs';

const ROOT = process.env.HANDBOOK_ROOT || join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const args = process.argv.slice(2);
const dry = args.includes('--dry'), sheet = !args.includes('--no-sheet');
const run = resolve(args.find((a) => !a.startsWith('--')) ?? '');
const npm = (...a) => execFileSync('npm', ['run', '-s', ...a], { cwd: ROOT, stdio: 'inherit' });

try {
  if (!dry) requireFinished(run);
  const p = await plan(run);
  const rows = rowsOf(run);
  console.log(`Handbook:\n  ${p.changes.join('\n  ')}`);
  if (p.news.length) console.log(`Read these in raidGear.json:\n  ${p.news.join('\n  ')}`);
  if (sheet) console.log(`Google Sheet:\n  ${show(await send(rows, true)).join('\n  ')}`);
  if (dry) {
    console.log('Dry run: nothing written.');
  } else {
    write(p);
    npm('dates', '--', ...rows.map((r) => `boss:${r.names[0]}`)); // Every boss was re-simmed, so each gets today's date.
    npm('icons');
    npm('typecheck');
    if (sheet) await send(rows, false);
    console.log(`Updated the Handbook's files${sheet ? ' and the Google Sheet' : '; the Google Sheet was NOT updated'} for ${rows.length} bosses. The live Handbook changes when this is committed and pushed.`);
  }
} catch (e) {
  console.error(`Stopped: ${e.message}`);
  process.exit(1);
}
