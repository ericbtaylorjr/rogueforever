#!/usr/bin/env node
/**
 * Rogue Log Analysis: one Rogue's boss kills in a Warcraft Logs report against the top parses of the same spec.
 *
 *   node analyze.mjs <report url or code> [--player "Name"] [--spec Subtlety] [--top 10] [--wipes] [--out DIR]
 *
 * Writes DIR/analysis.json (every number) and DIR/tables.md (the comparison to read). Reads only; needs the client in
 * $WCL_DIR (default ~/dev/wcl), which holds the API credentials and caches every response.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const code = (args[0] ?? '').match(/reports\/(\w+)/)?.[1] ?? args[0];
if (!code || code.startsWith('--')) throw new Error('usage: analyze.mjs <report url or code> [--player NAME] [--spec S] [--top N] [--wipes] [--out DIR]');
const TOP = Number(opt('top', 10));
const OUT = resolve(opt('out', join(homedir(), 'rogue-log-analysis', code)));
const { query, rankings, rateLimit } = await import(pathToFileURL(join(process.env.WCL_DIR ?? join(homedir(), 'dev/wcl'), 'wcl.mjs')).href);

// Energy per second, and the cooldowns (s) an analysis measures use against. From WoWSims' spell data.
const REGEN = 10;
const CD = { 'Death Mark': 10, Shank: 10, 'Ghostly Strike': 20, Premeditation: 120, Vanish: 300, Preparation: 600 };
const POTION_CD = 120;
// Casts that take no global cooldown, or are not presses.
const OFF_GCD = /Potion|Eureka|Blood Fury|Berserking|Elune|Evasion|Sprint|Vanish|Premeditation|Restore Energy|Melee|Cold Blood|Adrenaline|Blade Flurry|Sapper|Dynamite|Grenade|Kick/;
const AVOID = new Set([0, 7, 8, 10, 14]); // miss, dodge, parry, immune, resist
const base = (n) => (n ?? '?').replace(/ \(Rank \d+\)$/, '');
const round = (x, d = 1) => (x == null || Number.isNaN(x) ? null : Number(x.toFixed(d)));
const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null;
};

async function parse(report, fightID, player, withRaid = false) {
  const head = (await query(
    `query($c:String!,$f:[Int]){reportData{report(code:$c){masterData{actors{id name type subType gameID} abilities{gameID name}}
      fights(fightIDs:$f){id name encounterID kill startTime endTime enemyNPCs{id gameID}}}}}`, { c: report, f: [fightID] })).reportData.report;
  const actor = head.masterData.actors.filter((a) => a.type === 'Player' && a.name === player && a.subType === 'Rogue')[0];
  if (!actor) return null;
  const f = `fightIDs:[${fightID}]`;
  const s = `${f},sourceID:${actor.id}`;
  const r = (await query(`{reportData{report(code:"${report}"){
    ci:events(${s},dataType:CombatantInfo,limit:10){data}
    cast:events(${s},dataType:Casts,limit:10000,includeResources:true){data}
    res:events(${s},dataType:Resources,limit:10000){data}
    dmg:events(${s},dataType:DamageDone,limit:10000,includeResources:true){data nextPageTimestamp}
    done:table(${s},dataType:DamageDone) buffs:table(${s},dataType:Buffs)
    ${withRaid ? `raid:graph(${f},startTime:${head.fights[0].startTime},endTime:${head.fights[0].endTime},dataType:DamageDone)` : ''}
    debuffs:table(${f},hostilityType:Enemies,dataType:Debuffs) deaths:table(${f},dataType:Deaths)}}}`)).reportData.report;
  const names = new Map(head.masterData.abilities.map((a) => [a.gameID, base(a.name)]));
  const actors = new Map(head.masterData.actors.map((a) => [a.id, a]));
  const fight = head.fights[0];
  return measure({ r, names, actors, fight, actor, report });
}

function measure({ r, names, actors, fight, actor, report }) {
  const T = (fight.endTime - fight.startTime) / 1000;
  const at = (e) => (e.timestamp - fight.startTime) / 1000;
  const res = (e, type) => e.classResources?.find((c) => c.type === type);
  const casts = r.cast.data.filter((e) => e.type === 'cast' && e.abilityGameID !== 1 && e.sourceID === actor.id).map((e) => ({
    t: at(e), name: names.get(e.abilityGameID) ?? String(e.abilityGameID), id: e.abilityGameID,
    energy: res(e, 3)?.amount, max: res(e, 3)?.max, cost: res(e, 3)?.cost ?? 0, cp: res(e, 4)?.amount, ap: e.attackPower,
  }));
  const own = r.dmg.data.filter((e) => e.sourceID === actor.id);
  const total = r.dmg.data.reduce((n, e) => n + e.amount + (e.absorbed ?? 0), 0);
  const of = (n) => casts.filter((c) => c.name === n);
  // The raid's DPS over a stretch as a % of its fight average: a low one means nobody could hit, not a mistake.
  const series = r.raid?.data?.series?.find((x) => x.name === 'Total' || x.id === 'Total');
  const raidShare = (from, to) => {
    if (!series) return null;
    const step = series.pointInterval / 1000;
    const start = series.pointStart > fight.startTime / 2 ? (series.pointStart - fight.startTime) / 1000 : series.pointStart / 1000;
    const all = series.data.map((v, i) => [start + i * step, v]);
    const inside = all.filter(([t]) => t >= from - step / 2 && t <= to + step / 2);
    const mean = (x) => x.reduce((n, [, v]) => n + v, 0) / Math.max(1, x.length);
    return round((100 * mean(inside)) / Math.max(1, mean(all)), 0);
  };

  // Energy: what the bar would have gained past its maximum between two casts, plus the waste the log states.
  let capped = 0;
  const capAt = [];
  const gains = r.res.data.filter((e) => e.resourceChangeType === 3).map((e) => ({ t: at(e), n: e.resourceChange, waste: e.waste ?? 0 }));
  const bar = casts.filter((c) => c.energy != null);
  for (let i = 1; i < bar.length; i++) {
    const a = bar[i - 1], b = bar[i];
    const got = gains.filter((g) => g.t > a.t && g.t <= b.t).reduce((n, g) => n + g.n, 0);
    if (b.energy < b.max - 1) continue;
    const lost = Math.max(0, a.energy - a.cost + got + REGEN * (b.t - a.t) - b.max);
    capped += lost;
    if (lost >= 10) capAt.push([round(a.t), round(b.t), round(lost, 0)]);
  }
  // Idle: time past 1.5 s between two global cooldowns while the next cast already had energy to spare.
  const gcd = casts.filter((c) => !OFF_GCD.test(c.name));
  let idle = 0;
  const gaps = [];
  for (let i = 1; i < gcd.length; i++) {
    const d = gcd[i].t - gcd[i - 1].t;
    if (d > 1.5 && gcd[i].energy != null && gcd[i].energy >= gcd[i].cost + REGEN * (d - 1.5)) idle += d - 1.5;
    if (d > 4) gaps.push([round(gcd[i - 1].t), round(gcd[i].t), gcd[i].energy, raidShare(gcd[i - 1].t + 1, gcd[i].t)]);
  }
  const white = own.filter((e) => e.abilityGameID === 1).map((e) => ({ t: at(e), hit: e.hitType }));
  let swingGap = 0;
  for (let i = 1; i < white.length; i++) if (white[i].t - white[i - 1].t > 3) swingGap += white[i].t - white[i - 1].t - 3;

  const uses = (n) => {
    const c = of(n);
    const first = c[0]?.t;
    const cd = CD[n];
    const possible = cd ? Math.max(c.length, Math.floor((T - (first ?? 0)) / cd) + 1) : null;
    const spacing = c.slice(1).map((x, i) => x.t - c[i].t);
    return { n: c.length, possible, first: round(first), spacing: round(median(spacing)), times: c.map((x) => round(x.t)) };
  };
  const marks = of('Death Mark');
  const ticks = own.filter((e) => names.get(e.abilityGameID) === 'Death Mark');
  const markRows = marks.map((m) => {
    const inside = casts.filter((c) => c.t > m.t && c.t <= m.t + 6);
    return {
      t: round(m.t), cp: m.cp, energy: m.energy, hemos: inside.filter((c) => c.name === 'Hemorrhage').length, casts: inside.filter((c) => !OFF_GCD.test(c.name)).length,
      damage: ticks.filter((e) => at(e) > m.t + 4 && at(e) < m.t + 8).reduce((n, e) => n + e.amount, 0),
    };
  });
  const entries = r.done.data.entries;
  const dots = {};
  for (const e of entries) if (e.uptime) dots[base(e.name)] = Math.max(dots[base(e.name)] ?? 0, round((100 * e.uptime) / (T * 1000), 0));
  const damage = {};
  for (const e of entries) damage[base(e.name)] = (damage[base(e.name)] ?? 0) + e.total / T;
  const hits = (n) => {
    const h = own.filter((e) => names.get(e.abilityGameID) === n && !e.tick);
    const landed = h.filter((e) => !AVOID.has(e.hitType));
    return { n: h.length, crit: round((100 * landed.filter((e) => e.hitType === 2).length) / Math.max(1, landed.length), 0) };
  };
  const aura = (t) => Object.fromEntries((t?.data?.auras ?? []).map((a) => [base(a.name), Math.min(100, round((100 * a.totalUptime) / t.data.totalTime, 0))]));
  const byTarget = {};
  for (const e of r.dmg.data) {
    const n = actors.get(e.targetID)?.name ?? '?';
    byTarget[n] = (byTarget[n] ?? 0) + e.amount;
  }
  const mainName = Object.entries(byTarget).sort((a, b) => b[1] - a[1])[0]?.[0];
  const armor = own.filter((e) => e.resourceActor === 2 && e.armor != null && actors.get(e.targetID)?.name === mainName && !e.tick).map((e) => ({ t: at(e), a: e.armor }));
  const potions = casts.filter((c) => /Potion/.test(c.name) && !/Heal|Protection|Mana|Rejuv/.test(c.name));
  const ci = r.ci.data[0];
  const waste = r.res.data.filter((e) => e.resourceChangeType === 4).reduce((n, e) => n + (e.waste ?? 0), 0);
  return {
    report, fight: fight.id, boss: fight.name, encounterID: fight.encounterID, player: actor.name, T: round(T), dps: round(total / T, 0), truncated: !!r.dmg.nextPageTimestamp,
    ilvl: round(median((ci?.gear ?? []).filter((g, i) => g.id && i !== 3 && i !== 18).map((g) => g.itemLevel))),
    ap: round(casts.reduce((n, c) => n + (c.ap ?? 0), 0) / Math.max(1, casts.filter((c) => c.ap).length), 0), agi: ci?.agility, critRating: ci?.critMelee,
    build: marks.length ? 'Death Mark' : of('Mutilate').length ? 'Mutilate' : of('Backstab').length ? 'Backstab' : 'other',
    talents: (ci?.talentTree ?? []).map((t) => `${t.nodeID}:${t.rank}`).sort(),
    opener: casts.filter((c) => c.t < 14).map((c) => `${round(c.t)} ${c.name}${c.cp ? ` (${c.cp})` : ''}`),
    casts: Object.fromEntries([...new Set(casts.map((c) => c.name))].map((n) => [n, of(n).length])),
    cpm: round((60 * gcd.length) / T), hemoPM: round((60 * of('Hemorrhage').length) / T), cappedEnergy: round(capped + gains.reduce((n, g) => n + g.waste, 0), 0),
    cappedPM: round((60 * (capped + gains.reduce((n, g) => n + g.waste, 0))) / T), idle: round(idle), idlePct: round((100 * idle) / T), gaps, capAt, raidGapShare: capAt.map((c) => raidShare(c[0], c[1])), swingGapPct: round((100 * swingGap) / T), wastedCP: waste,
    marks: markRows, markAvg: round(markRows.reduce((n, m) => n + m.damage, 0) / Math.max(1, markRows.length), 0), markFives: round((100 * markRows.filter((m) => m.cp === 5).length) / Math.max(1, markRows.length), 0), markCP: round(markRows.reduce((n, m) => n + (m.cp ?? 0), 0) / Math.max(1, markRows.length), 2),
    markEnergy: round(median(markRows.map((m) => m.energy)), 0), markCasts: round(markRows.reduce((n, m) => n + m.casts, 0) / Math.max(1, markRows.length)),
    use: Object.fromEntries(Object.keys(CD).map((n) => [n, uses(n)])),
    potions: potions.map((p) => [round(p.t), p.name]), potionPossible: Math.floor(T / POTION_CD) + 1,
    other: casts.filter((c) => OFF_GCD.test(c.name) || !/Hemorrhage|Shank|Garrote|Rupture|Death Mark|Ghostly/.test(c.name)).map((c) => `${round(c.t)} ${c.name}`),
    dots, damage: Object.fromEntries(Object.entries(damage).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, round(v, 0)])),
    white: { ...hits('Melee'), front: round((100 * white.filter((w) => w.hit === 8 || w.hit === 4 || w.hit === 5).length) / Math.max(1, white.length)) , miss: round((100 * white.filter((w) => w.hit === 0).length) / Math.max(1, white.length)), dodge: round((100 * white.filter((w) => w.hit === 7).length) / Math.max(1, white.length)) },
    hemo: hits('Hemorrhage'), windfury: hits('Windfury Totem').n,
    pull: (ci?.auras ?? []).map((a) => base(a.name)), buffs: aura(r.buffs), debuffs: aura(r.debuffs),
    armor: round(armor.reduce((n, a) => n + a.a, 0) / Math.max(1, armor.length), 0), armorLate: round(median(armor.filter((a) => a.t > 15).map((a) => a.a)), 0),
    byTarget: Object.fromEntries(Object.entries(byTarget).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, round((100 * v) / total, 0)])),
    died: (r.deaths.data.entries ?? []).filter((d) => d.id === actor.id).map((d) => round((d.timestamp - fight.startTime) / 1000)),
    gear: (ci?.gear ?? []).map((g) => ({ id: g.id, enchant: g.permanentEnchant, temp: g.temporaryEnchant, ilvl: g.itemLevel })),
  };
}

const pool = async (jobs, n = 6) => {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < jobs.length) { const k = i++; out[k] = await jobs[k]().catch((e) => ({ error: String(e).slice(0, 300) })); }
  }));
  return out;
};

const rep = (await query(`query($c:String!){reportData{report(code:$c){title startTime owner{name} rankedCharacters{name classID}
  masterData{actors(type:"Player"){id name subType}} fights{id name encounterID kill difficulty startTime endTime friendlyPlayers}}}}`, { c: code }, { ttl: 600 })).reportData.report;
const rogues = rep.masterData.actors.filter((a) => a.subType === 'Rogue');
const player = opt('player') ?? (rogues.length === 1 ? rogues[0].name : null);
const me = rogues.find((a) => a.name === player);
if (!me) throw new Error(`pass --player with one of: ${rogues.map((a) => a.name).join(', ')}`);
// Ranked raid encounters use the low ids; dungeon runs and trash have none worth comparing.
const raid = (f) => f.encounterID >= 3337 && f.encounterID <= 3349 || f.encounterID >= 3483 && f.encounterID <= 3491 || f.encounterID === 251084;
const fights = rep.fights.filter((f) => raid(f) && (f.kill || args.includes('--wipes')) && f.friendlyPlayers.includes(me.id));
const ranks = (await query(`query($c:String!,$f:[Int]){reportData{report(code:$c){rankings(fightIDs:$f,playerMetric:dps)}}}`, { c: code, f: fights.map((f) => f.id) }, { ttl: 3600 })).reportData.report.rankings;
const pct = new Map((ranks?.data ?? []).map((d) => [d.fightID, [...(d.roles.dps.characters ?? [])].find((c) => c.name === player)]));

const mine = await pool(fights.map((f) => () => parse(code, f.id, player, true)));
const bosses = await pool(fights.map((f, i) => async () => {
  const spec = opt('spec', pct.get(f.id)?.spec ?? 'Subtlety');
  const list = (await rankings(f.encounterID, { className: 'Rogue', specName: spec, difficulty: f.difficulty })).characterRankings.rankings ?? [];
  const top = (await pool(list.slice(0, TOP + 5).map((x) => () => parse(x.report.code, x.report.fightID, x.name)), 3))
    .map((p, k) => p && !p.error ? { ...p, ranked: round(list[k].amount, 0) } : null)
    .filter((p) => p && p.build === mine[i].build && !(p.player === player && p.report === code)).slice(0, TOP);
  return { boss: f.name, encounterID: f.encounterID, spec, percent: pct.get(f.id)?.rankPercent ?? null, me: mine[i], top };
}), 3);

// ---- tables.md ----
const med = (top, get) => median(top.map((p) => { try { return get(p); } catch { return null; } }));
const rows = [
  ['Fight length (s)', (p) => p.T], ['DPS', (p) => p.dps], ['Median item level', (p) => p.ilvl], ['Attack power (avg over casts)', (p) => p.ap], ['Agility at pull', (p) => p.agi],
  ['Global-cooldown casts per min', (p) => p.cpm], ['Hemorrhages per min', (p) => p.hemoPM], ['Idle with energy (% of fight)', (p) => p.idlePct], ['Not swinging (% of fight)', (p) => p.swingGapPct],
  ['Energy lost to the cap per min', (p) => p.cappedPM], ['Combo points wasted', (p) => p.wastedCP],
  ['Death Marks (share of possible, %)', (p) => round((100 * p.use['Death Mark'].n) / p.use['Death Mark'].possible, 0)], ['Damage per Death Mark', (p) => p.markAvg], ['Combo points per Death Mark', (p) => p.markCP],
  ['Death Marks at 5 points %', (p) => p.markFives], ['Energy at Death Mark', (p) => p.markEnergy], ['Casts inside Death Mark', (p) => p.markCasts], ['Shanks (share of possible, %)', (p) => round((100 * p.use.Shank.n) / p.use.Shank.possible, 0)],
  ['Garrote uptime %', (p) => p.dots.Garrote ?? 0], ['Rupture uptime %', (p) => p.dots.Rupture ?? 0], ['Hemorrhage uptime %', (p) => p.dots.Hemorrhage ?? 0], ['Deadly Poison uptime %', (p) => p.dots['Deadly Poison IV'] ?? 0],
  ['Potion time (s)', (p) => p.potions[0]?.[0] ?? null], ['White crit %', (p) => p.white.crit], ['White parried or blocked %', (p) => p.white.front], ['White missed %', (p) => p.white.miss], ['White dodged %', (p) => p.white.dodge],
  ['Hemorrhage crit %', (p) => p.hemo.crit], ['Windfury hits per min', (p) => round((60 * p.windfury) / p.T)], ['Boss armor after 15 s', (p) => p.armorLate],
];
const lines = [`# ${player}: ${rep.title} (${code})`, '', `Compared with up to ${TOP} top ${bosses[0]?.spec} parses per boss with the same build. Medians.`, '', '| Boss | Parse % | DPS | Top median | Ratio |', '|---|---|---|---|---|'];
for (const b of bosses) lines.push(`| ${b.boss} | ${b.percent} | ${b.me.dps} | ${med(b.top, (p) => p.dps)} | ${round(b.me.dps / med(b.top, (p) => p.dps), 2)} |`);
lines.push('', '## All kills, median of the per-boss numbers', '', '| Measure | You | Top |', '|---|---|---|');
for (const [n, get] of rows) lines.push(`| ${n} | ${round(median(bosses.map((b) => get(b.me))))} | ${round(median(bosses.map((b) => med(b.top, get))))} |`);
// Logged only when they drop or are applied during the fight, never as up at the pull: 0% can mean up throughout.
const UNSEEN = new Set(['Battle Shout', 'Leader of the Pack', 'Moonkin Aura', 'Trueshot Aura']);
const share = (b, key, n) => round((100 * b.top.filter((p) => (key === 'pull' ? p.pull.includes(n) : (p[key][n] ?? 0) >= 5)).length) / Math.max(1, b.top.length), 0);
for (const b of bosses) {
  lines.push('', `## ${b.boss}`, '', `Parse ${b.percent}%. Top parses: ${b.top.map((p) => `${p.player} ${p.dps} (${p.T}s)`).join(', ')}.`, '', '| Measure | You | Top median |', '|---|---|---|');
  for (const [n, get] of rows) lines.push(`| ${n} | ${get(b.me)} | ${round(med(b.top, get))} |`);
  const abil = [...new Set([...Object.keys(b.me.damage), ...b.top.flatMap((p) => Object.keys(p.damage))])].map((n) => [n, b.me.damage[n] ?? 0, round(b.top.reduce((s, p) => s + (p.damage[n] ?? 0), 0) / Math.max(1, b.top.length), 0)]).filter((x) => Math.max(x[1], x[2]) >= 8).sort((x, y) => y[2] - x[2]);
  lines.push('', 'DPS by ability (you / top mean): ' + abil.map((x) => `${x[0]} ${x[1]}/${x[2]}`).join(', '));
  lines.push('', `Your opener: ${b.me.opener.join(' > ')}`, '', `Best parse's opener: ${b.top[0]?.opener.join(' > ')}`);
  lines.push('', `Your Death Marks (t, points, energy, casts inside, damage): ${b.me.marks.map((m) => `${m.t}/${m.cp}/${m.energy}/${m.casts}/${m.damage}`).join('  ')}`);
  lines.push('', `Your gaps over 4 s: ${b.me.gaps.map((g) => `${g[0]}-${g[1]} (${g[2]} energy, raid at ${g[3]}% of its average)`).join(', ') || 'none'}. Deaths: ${b.me.died.join(', ') || 'none'}. Targets: ${Object.entries(b.me.byTarget).map(([k, v]) => `${k} ${v}%`).join(', ')}.`);
  lines.push('', `Energy lost at the cap (from, to, energy, raid DPS as % of its average): ${b.me.capAt.map((c, i) => `${c[0]}-${c[1]} ${c[2]} (${b.me.raidGapShare[i]}%)`).join(', ') || 'none'}.`);
  for (const key of ['buffs', 'debuffs']) {
    const all = [...new Set([...Object.keys(b.me[key]), ...b.top.flatMap((p) => Object.keys(p[key]))])].map((n) => [n, b.me[key][n] ?? 0, share(b, key, n), round(med(b.top.filter((p) => p[key][n]), (p) => p[key][n]), 0)]);
    lines.push('', `${key} most top parses have and you lack or run lower (you % / share of parses / their uptime %): ` + (all.filter((x) => !(key === 'buffs' && UNSEEN.has(x[0])) && x[2] >= 40 && x[1] < x[3] - 12).map((x) => `${x[0]} ${x[1]}/${x[2]}/${x[3]}`).join(', ') || 'none'));
  }
  lines.push('', `Your other casts: ${b.me.other.join(', ')}`);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'analysis.json'), JSON.stringify({ code, title: rep.title, player, bosses }, null, 1));
writeFileSync(join(OUT, 'tables.md'), lines.join('\n') + '\n');
console.log(`${fights.length} kills, ${bosses.reduce((n, b) => n + b.top.length, 0)} top parses -> ${OUT}`);
for (const b of bosses) if (b.top.length < TOP || b.me.error || b.me.truncated) console.log(`check ${b.boss}: ${b.top.length} top parses ${b.me.error ?? ''}${b.me.truncated ? ' damage events truncated' : ''}`);
console.log(await rateLimit());
