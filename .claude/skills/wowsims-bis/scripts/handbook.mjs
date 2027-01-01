#!/usr/bin/env node
// Writes a checked run into the Rogue Handbook: src/content/raidGear.json (gear, flask, fight length) and raidSims.json (links).
//
// handbook.mjs <run-dir> [--dry]     normally called by publish.mjs, which also stamps dates and updates the Google Sheet.
//
// Names, sources and enchant labels come from what the Handbook already says about an item. An item it has never listed
// is described from the WoWSims database and printed as NEW: read its source line, and correct it in raidGear.json if it reads badly.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rowsOf } from './sheet.mjs';

const ROOT = process.env.HANDBOOK_ROOT || join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const GEAR = join(ROOT, 'src/content/raidGear.json');
const SIMS = join(ROOT, 'src/content/raidSims.json');
const SLOTS = { Head: 'Head', Neck: 'Neck', Shoulder: 'Shoulders', Back: 'Back', Chest: 'Chest', Wrist: 'Wrists', Hands: 'Hands', Waist: 'Waist', Legs: 'Legs', Feet: 'Feet',
  Finger1: 'Ring 1', Finger2: 'Ring 2', Trinket1: 'Trinket 1', Trinket2: 'Trinket 2', MainHand: 'Main hand', OffHand: 'Off hand', Ranged: 'Ranged' };
const SPECS = { sub: 'Subtlety Hemo Death Mark', muti: 'Mutilate Assassination' };
const QUALITY = { 1: 'common', 2: 'uncommon', 3: 'rare', 4: 'epic', 5: 'legendary' };
const PROF = { 1: 'Alchemy', 2: 'Blacksmithing', 3: 'Enchanting', 4: 'Engineering', 5: 'Herbalism', 8: 'Leatherworking', 9: 'Mining', 10: 'Skinning', 11: 'Tailoring' };
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** Every item and enchant the Handbook's end game lists describe, by item id and by enchant spell id. */
async function known(gear) {
  const items = new Map(Object.values(gear.items).map((i) => [i.itemId, i]));
  const enchants = new Map();
  const visit = (x) => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(visit);
    if (x.enchantSpellId && x.enchant) enchants.has(x.enchantSpellId) || enchants.set(x.enchantSpellId, x.enchant);
    if (x.itemId && x.name && x.source) {
      const { slot, enchant, enchantSpellId, alternatives, alternativesNote, note, ...piece } = x;
      if (!items.has(x.itemId)) items.set(x.itemId, piece);
    }
    Object.values(x).forEach(visit);
  };
  visit(gear);
  const { createServer } = await import(join(ROOT, 'node_modules/vite/dist/node/index.js'));
  const server = await createServer({ root: ROOT, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    for (const f of ['shared', 'assassination', 'combat', 'subtlety']) visit({ ...(await server.ssrLoadModule(`/src/content/builds/${f}.ts`)) });
  } finally {
    await server.close();
  }
  return { items, enchants };
}

function describe(it, db) {
  const zone = (id) => db.zones.find((z) => z.id === id)?.name.replace(/^The Barrow Deeps$/, 'Barrow Deeps');
  const sources = [], links = [];
  for (const s of it.sources ?? []) {
    if (s.quest && s.quest.faction === 2) continue; // Horde only; the sets are for Alliance
    if (s.quest) {
      sources.push(`Quest: ${s.quest.name}`);
      const slug = s.quest.name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      links.push({ text: s.quest.name, href: `https://www.wowhead.com/forever/quest=${s.quest.id}/${slug}` });
    } else if (s.crafted) sources.push(PROF[s.crafted.profession] ?? 'Crafted');
    else if (s.drop) {
      const npc = db.npcs.find((n) => n.id === s.drop.npcId);
      const z = zone(s.drop.zoneId ?? npc?.zoneId);
      const who = npc?.name ?? s.drop.otherName;
      sources.push(who ? `${who}${z ? ` (${z})` : ''}` : z ? `Drop (${z})` : 'Drop');
    } else if (s.soldBy) sources.push(`Vendor (${zone(s.soldBy.zoneId) ?? s.soldBy.npcName})`);
    else if (s.rep) sources.push('Reputation reward');
  }
  const text = [...new Set(sources)].slice(0, 2).join(' / ');
  const crafted = (it.sources ?? []).some((s) => s.crafted);
  return { itemId: it.id, name: it.name, quality: QUALITY[it.quality] ?? 'common', source: text || (it.bindType === 2 ? 'BoE Drop' : 'Unknown source'),
    ...(links.length && { sourceLinks: links.filter((l) => text.includes(l.text)) }), ...(it.bindType === 2 && { boe: true }), ...(crafted && it.bindType === 1 && { bop: true }) };
}

/** What a run puts in the Handbook: { gear, sims, changes: [boss lines], news: [lines to read] }. Writes nothing. */
export async function plan(run) {
  const gear = read(GEAR), sims = read(SIMS);
  const db = read(join(process.env.FOREVER_REPO || join(homedir(), 'dev/forever'), 'assets/database/db.json'));
  const { items, enchants } = await known(gear);
  const byId = new Map(db.items.map((i) => [i.id, i]));
  const changes = [], news = [];
  const links = new Map(rowsOf(run).map((r) => [r.names[0], r.settings]));
  for (const b of read(join(run, 'bosses.json'))) {
    const r = read(join(run, b.spec, `${b.group}.json`));
    const old = gear.bosses[b.boss];
    if (!old) throw new Error(`${b.boss} is not in raidGear.json`);
    const next = { spec: SPECS[b.spec], seconds: b.duration, flask: r.flask, gear: r.gear.map((g) => {
      const it = byId.get(g.id);
      const slot = SLOTS[g.slot];
      if (!slot || !it) throw new Error(`${b.boss}: no handbook slot or database item for ${g.slot} ${g.name}`);
      if (!items.has(g.id)) {
        items.set(g.id, { ...describe(it, db) });
        news.push(`NEW item ${g.name} (${g.id}): "${items.get(g.id).source}"`);
      }
      const row = { slot, itemId: g.id };
      if (g.suffix) { row.name = g.name; news.push(`${b.boss}: ${g.name} has a random suffix; its tooltip shows the plain item`); }
      if (g.enchantId) {
        // applySpellIds are the spells that put the enchant on (what the Handbook links); spellId is only its effect.
        const spells = db.enchants.filter((e) => e.effectId === g.enchantId && (e.type === it.type || (e.extraTypes ?? []).includes(it.type)))
          .flatMap((e) => [...(e.applySpellIds ?? []), e.spellId]).filter(Boolean);
        const spell = spells.find((id) => enchants.has(id)) ?? spells[0];
        row.enchant = enchants.get(spell) ?? g.enchant.replace(/^Enchant [\w ]+ - /, '');
        if (spell) row.enchantSpellId = spell;
        if (!enchants.has(spell)) news.push(`NEW enchant on ${slot}: "${row.enchant}" (spell ${spell ?? 'unknown'}${spells.length > 1 ? `, one of ${spells.join(', ')}` : ''})`);
      }
      return row;
    }) };
    const was = new Map(old.gear.map((g) => [g.slot, g])), diff = [];
    const text = (g) => (g ? `${g.name ?? items.get(g.itemId).name}${g.enchant ? ` [${g.enchant}]` : ''}` : 'empty');
    for (const slot of Object.values(SLOTS)) {
      const a = was.get(slot), z = next.gear.find((g) => g.slot === slot);
      if (text(a) !== text(z)) diff.push(`${slot} ${text(a)} -> ${text(z)}`);
    }
    if (old.flask !== next.flask) diff.push(`${old.flask} -> ${next.flask}`);
    if (old.seconds !== next.seconds) diff.push(`${old.seconds} s -> ${next.seconds} s`);
    changes.push(`${b.boss}: ${diff.join('; ') || 'same gear'}`);
    gear.bosses[b.boss] = next;
    sims[b.boss] = links.get(b.boss);
  }
  const worn = new Set(Object.values(gear.bosses).flatMap((b) => b.gear.map((g) => g.itemId)));
  gear.items = Object.fromEntries([...worn].sort((a, b) => a - b).map((id) => [id, items.get(id)]));
  return { gear, sims, changes, news: [...new Set(news)] };
}

const lines = (o) => Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
export function write({ gear, sims }) {
  writeFileSync(GEAR, `{\n "items": {\n${lines(gear.items)}\n },\n "bosses": {\n${lines(gear.bosses)}\n }\n}\n`);
  writeFileSync(SIMS, readFileSync(SIMS, 'utf8').includes('\n') ? `${JSON.stringify(sims, null, 2)}\n` : JSON.stringify(sims));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [run, flag] = process.argv.slice(2);
  if (!run || !existsSync(run)) { console.error('usage: handbook.mjs <run-dir> [--dry]'); process.exit(1); }
  const p = await plan(resolve(run));
  console.log([...p.changes, ...p.news].join('\n'));
  if (flag !== '--dry') write(p);
}
