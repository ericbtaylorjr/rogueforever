#!/usr/bin/env node
/**
 * Keep the "Last updated" dates on stat weights, Pre-raid BiS / Best in Slot lists and each raid boss's
 * Best Spec card (src/content/updated.json): `npm run dates` after any change to them.
 *
 * Every list is stored with a fingerprint of its data. The script stamps only the lists whose data changed,
 * so a piece shared by several builds dates each build it moved, and nothing else. Wording (item names,
 * sources, notes) doesn't count as a change. Never edit the JSON by hand.
 *
 * A list that was re-simmed and came out the same is stamped by naming it, or a prefix of it:
 *   npm run dates -- stats:assassination/mutilate
 *   npm run dates -- boss:
 * `npm run dates -- --check` writes nothing and fails if any list still needs its date.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src/content/updated.json');

const hash = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 10);
const piece = (i) => [i.slot, i.itemId, i.enchant, i.enchantSpellId, (i.alternatives ?? []).map((a) => [a.itemId, a.enchant])];

/** `{ 'stats:<spec>/<build>' | 'prebis:…' | 'bis:…' | 'boss:<encounter>': fingerprint }` for the content under `root`. */
export async function fingerprints(root = ROOT) {
  const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const out = {};
    for (const spec of ['assassination', 'combat', 'subtlety']) {
      const builds = (await server.ssrLoadModule(`/src/content/builds/${spec}.ts`))[spec];
      for (const b of builds) {
        const key = `${spec}/${b.id}`;
        if (b.stats.stats.length) out[`stats:${key}`] = hash([b.stats.relativeTo, b.stats.stats.map((s) => [s.stat, s.ep])]);
        if (b.phase !== 'endgame') continue;
        for (const set of ['prebis', 'bis']) if (b.gear[set].length) out[`${set}:${key}`] = hash(b.gear[set].map(piece));
      }
    }
    if (existsSync(join(root, 'src/content/builds/raidBis.ts'))) {
      const { encounterBis, encounterSimUrl } = await server.ssrLoadModule('/src/content/builds/raidBis.ts');
      for (const [boss, b] of Object.entries(encounterBis)) out[`boss:${boss}`] = hash([b.spec, b.gear.map(piece), encounterSimUrl(boss)]);
    }
    return out;
  } finally {
    await server.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const named = args.filter((a) => a !== '--check');
  const old = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const now = await fingerprints();

  const unknown = named.filter((n) => !Object.keys(now).some((k) => k.startsWith(n)));
  if (unknown.length) {
    console.error(`No list matches: ${unknown.join(', ')}\nLists:\n  ${Object.keys(now).join('\n  ')}`);
    process.exit(1);
  }

  const updated = new Date().toISOString();
  const stamped = Object.keys(now).filter((k) => old[k]?.hash !== now[k] || named.some((n) => k.startsWith(n)));
  if (check) {
    if (stamped.length) console.error(`Run \`npm run dates\`. Changed since their date:\n  ${stamped.join('\n  ')}`);
    process.exit(stamped.length ? 1 : 0);
  }
  const next = Object.fromEntries(Object.entries(now).map(([k, h]) => [k, stamped.includes(k) ? { updated, hash: h } : old[k]]));
  writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(stamped.length ? `Stamped ${updated}:\n  ${stamped.join('\n  ')}` : 'Nothing changed; every date is current.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
