#!/usr/bin/env node
/**
 * Raid buff and debuff uptime for the kills in an analysis.json, against the same top parses.
 *
 *   node uptime.mjs <dir>/analysis.json      writes <dir>/uptime.json and uptime.md
 *
 * Debuffs: of the seconds the Rogue was hitting an enemy, the share with the debuff on that enemy, so stalls, phases and
 * adds don't count against anyone. Buffs: share of the fight on the Rogue, and for the player's own raid on every member.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const path = resolve(process.argv[2]);
const { query, rateLimit } = await import(pathToFileURL(join(process.env.WCL_DIR ?? join(homedir(), 'dev/wcl'), 'wcl.mjs')).href);
const { bosses } = JSON.parse(readFileSync(path, 'utf8'));
const base = (n) => (n ?? '?').replace(/ \(Rank \d+\)$/, '');
const pct = (x) => Math.round(1000 * x) / 10;

async function events(code, fight, args) {
  const out = [];
  for (let from = fight.startTime; ;) {
    const r = (await query(`{reportData{report(code:"${code}"){e:events(fightIDs:[${fight.id}],startTime:${from},endTime:${fight.endTime},${args},limit:10000){data nextPageTimestamp}}}}`)).reportData.report.e;
    out.push(...r.data);
    if (!r.nextPageTimestamp) return out;
    from = r.nextPageTimestamp;
  }
}

async function measure(p, own) {
  const head = (await query(`{reportData{report(code:"${p.report}"){masterData{actors{id name type subType petOwner} abilities{gameID name}} fights(fightIDs:[${p.fight}]){id startTime endTime friendlyPlayers}}}}`)).reportData.report;
  const fight = head.fights[0];
  const actors = new Map(head.masterData.actors.map((a) => [a.id, a]));
  const names = new Map(head.masterData.abilities.map((a) => [a.gameID, base(a.name)]));
  const me = head.masterData.actors.find((a) => a.type === 'Player' && a.name === p.player && a.subType === 'Rogue');
  const [hits, deb] = await Promise.all([
    events(p.report, fight, `sourceID:${me.id},dataType:DamageDone`), events(p.report, fight, 'hostilityType:Enemies,dataType:Debuffs')]);
  // Seconds the Rogue landed a direct hit, by target.
  const secs = new Map();
  for (const e of hits) if (!e.tick && e.sourceID === me.id && e.amount > 0) secs.set(`${Math.floor((e.timestamp - fight.startTime) / 1000)}|${e.targetID}.${e.targetInstance ?? 1}`, e.timestamp);
  // Each debuff's spans per target and caster. One removed without an apply was up from the pull.
  const spans = new Map();
  const open = new Map();
  const by = {};
  const put = (n, target, a, b, src, stacks) => {
    const k = `${n}|${target}`;
    if (!spans.has(k)) spans.set(k, []);
    spans.get(k).push([a, b, stacks]);
    const who = actors.get(actors.get(src)?.petOwner ?? src)?.name ?? '?';
    ((by[n] ??= {})[who] ??= 0);
    by[n][who] += (b - a) / 1000;
  };
  for (const e of deb) {
    const n = names.get(e.abilityGameID) ?? String(e.abilityGameID);
    const target = `${e.targetID}.${e.targetInstance ?? 1}`;
    const k = `${e.abilityGameID}|${target}|${e.sourceID}`;
    const o = open.get(k);
    if (e.type === 'applydebuff') { if (o) put(n, target, o[0], e.timestamp, e.sourceID, o[1]); open.set(k, [e.timestamp, 1, n, target, e.sourceID]); }
    else if (e.type === 'applydebuffstack' || e.type === 'removedebuffstack') { if (o) put(n, target, o[0], e.timestamp, e.sourceID, o[1]); open.set(k, [e.timestamp, e.stack ?? (o?.[1] ?? 1) + 1, n, target, e.sourceID]); }
    else if (e.type === 'removedebuff') { put(n, target, o ? o[0] : fight.startTime, e.timestamp, e.sourceID, o?.[1] ?? 1); open.delete(k); }
    else if (e.type === 'refreshdebuff' && !o) open.set(k, [fight.startTime, 1, n, target, e.sourceID]);
  }
  for (const [, [t, stacks, n, target, src]] of open) put(n, target, t, fight.endTime, src, stacks);
  const debuffs = {};
  const all = [...secs].map(([k, t]) => [k.split('|')[1], t]);
  for (const n of new Set([...spans.keys()].map((k) => k.split('|')[0]))) {
    const up = all.filter(([g, t]) => (spans.get(`${n}|${g}`) ?? []).some(([a, b]) => t >= a && t <= b)).length;
    debuffs[n] = pct(up / Math.max(1, all.length));
  }
  const full = all.filter(([g, t]) => (spans.get(`Sunder Armor|${g}`) ?? []).some(([a, b, s]) => t >= a && t <= b && s >= 5)).length;
  debuffs['Sunder Armor x5'] = pct(full / Math.max(1, all.length));
  let raid;
  if (own) {
    const ids = fight.friendlyPlayers;
    const r = (await query(`{reportData{report(code:"${p.report}"){${ids.map((i) => `p${i}:table(fightIDs:[${p.fight}],sourceID:${i},dataType:Buffs)`).join(' ')}
      done:table(fightIDs:[${p.fight}],dataType:DamageDone)}}}`)).reportData.report;
    raid = ids.map((i) => {
      const t = r[`p${i}`].data;
      const d = r.done.data.entries.find((x) => x.id === i);
      return { name: actors.get(i).name, cls: actors.get(i).subType, spec: (d?.icon ?? '').split('-')[1] ?? '', dps: Math.round((d?.total ?? 0) / ((fight.endTime - fight.startTime) / 1000)),
        buffs: Object.fromEntries((t?.auras ?? []).map((a) => [base(a.name), Math.min(100, pct(a.totalUptime / t.totalTime))])) };
    });
  }
  return { player: p.player, seconds: all.length, T: p.T, windfury: p.windfury, buffs: p.buffs, debuffs, by, raid };
}

const jobs = bosses.flatMap((b) => [[b, b.me, true], ...b.top.map((p) => [b, p, false])]);
const out = new Map(bosses.map((b) => [b.boss, { boss: b.boss, top: [] }]));
let i = 0;
let failed = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < jobs.length) {
    const [b, p, own] = jobs[i++];
    try {
      const m = await measure(p, own);
      if (own) out.get(b.boss).me = m; else out.get(b.boss).top.push(m);
    } catch (e) { failed++; if (failed < 4) console.log(b.boss, p.player, String(e).slice(0, 200)); }
  }
}));
writeFileSync(join(dirname(path), 'uptime.json'), JSON.stringify([...out.values()]));
const KEY = ['Sunder Armor', 'Sunder Armor x5', 'Faerie Fire', 'Curse of the Elements', 'Curse of Recklessness', 'Gift of Arthas', "Hunter's Mark", 'Judgement of the Crusader', 'Judgement of Wisdom', 'Judgement of Light', 'Shadow Weaving', 'Fire Vulnerability', 'Stormstrike', 'Thunder Clap', 'Demoralizing Shout', 'Demoralizing Roar', 'Insect Swarm', 'Vindication'];
const mid = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };
const mean = (xs) => Math.round((10 * xs.reduce((a, b) => a + b, 0)) / Math.max(1, xs.length)) / 10;
const kills = [...out.values()].filter((b) => b.me && b.top.length);
const md = ['# Raid uptime', '', 'Debuffs: % of the seconds the Rogue was hitting an enemy with the debuff on that enemy. Per boss: you / top median / second best top parse.', '',
  `| Debuff | You | Top median | Best | Top parses using it | ${kills.map((b) => b.boss).join(' | ')} |`, `|---|---|---|---|---|${kills.map(() => '---').join('|')}|`];
const row = (name, get, uses) => {
  const c = kills.map((b) => { const t = b.top.map(get).sort((x, y) => y - x); return [get(b.me), mid(t), t[1] ?? t[0]]; });
  md.push(`| ${name} | ${mean(c.map((x) => x[0]))} | ${mean(c.map((x) => x[1]))} | ${mean(c.map((x) => x[2]))} | ${uses} | ${c.map((x) => x.map((v) => Math.round(v * 10) / 10).join(' / ')).join(' | ')} |`);
};
for (const n of KEY) row(n, (p) => p.debuffs[n] ?? 0, `${Math.round((100 * kills.flatMap((b) => b.top).filter((p) => (p.debuffs[n] ?? 0) >= 5).length) / kills.flatMap((b) => b.top).length)}%`);
row('Windfury hits a minute of hitting', (p) => Math.round((600 * p.windfury) / Math.max(1, p.seconds)) / 10, '');
writeFileSync(join(dirname(path), 'uptime.md'), md.join('\n') + '\n');
console.log(`${jobs.length - failed} fights measured, ${failed} failed`, await rateLimit());
