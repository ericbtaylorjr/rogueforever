// Look up creature type and family from Blizzard's Game Data API.
//   node scripts/creature-lookup.mjs 3 7 <creatureId>...  [--ns=static-classic-us] [--region=us]
// Credentials: BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET, from the environment or .env.local
// (create a client at https://develop.battle.net/access/clients). .env.local is gitignored.
import { existsSync, readFileSync } from 'node:fs';

if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const ids = process.argv.slice(2).filter((a) => /^\d+$/.test(a));
const region = flags.region ?? 'us';
const namespace = flags.ns ?? `static-classic-${region}`;
const { BLIZZARD_CLIENT_ID: id, BLIZZARD_CLIENT_SECRET: secret } = process.env;

if (!id || !secret || !ids.length) {
  console.error('Usage: node scripts/creature-lookup.mjs <creatureId>... [--ns=static-classic-us] [--region=us]\n' +
    'Needs BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET (environment or .env.local).');
  process.exit(1);
}

const tokenRes = await fetch('https://oauth.battle.net/token', {
  method: 'POST',
  headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
  body: 'grant_type=client_credentials',
});
if (!tokenRes.ok) { console.error('Token request failed:', tokenRes.status, await tokenRes.text()); process.exit(1); }
const { access_token } = await tokenRes.json();

for (const cid of ids) {
  const url = `https://${region}.api.blizzard.com/data/wow/creature/${cid}?namespace=${namespace}&locale=en_US`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${access_token}` } });
  if (!res.ok) { console.log(`${cid}\tHTTP ${res.status}`); continue; }
  const c = await res.json();
  console.log([cid, c.name, c.type?.name ?? '-', c.family?.name ?? '-'].join('\t'));
}
