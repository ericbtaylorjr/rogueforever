#!/usr/bin/env node
/**
 * Rogue Raid Audit, step 1: one Rogue's pull against the top Rogue parses of any build and the current WoWSims APL.
 *
 *   node audit.mjs <report link with fight=N> [--fight N|last] [--player "Comfy Wizard"] [--top 10] [--build same] [--out DIR]
 * --build same keeps only parses of the player's own build, for a rotation comparison when the top list plays another one.
 *
 * Writes DIR/audit.json (every number), DIR/audit.md (what to read) and prints the main lines. Reads Warcraft Logs only
 * ($WCL_DIR, default ~/dev/wcl) and the WoWSims checkout ($FOREVER_REPO, default ~/dev/forever; run sync.sh first).
 */
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zanza } from './zanza.mjs';
import { owner, median, query, rateLimit, readPull, round, sum } from './lib.mjs';
import { replay } from './apl.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const code = (args[0] ?? '').match(/reports\/(?:a:)?(\w+)/)?.[1] ?? args[0];
if (!code || code.startsWith('--')) throw new Error('usage: audit.mjs <report link> [--fight N|last] [--player NAME] [--top N] [--out DIR]');
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const FOREVER = process.env.FOREVER_REPO ?? join(homedir(), 'dev/forever');
const TOP = Number(opt('top', 10));
const SAME = opt('build') === 'same';
const player = opt('player', 'Comfy Wizard');
const aplPath = join(FOREVER, 'ui/specs/rogue/dps/apls/default.apl.json');
const trees = JSON.parse(readFileSync(join(REPO, 'src/content/talent-trees.json'))).trees;
const db = new Map(JSON.parse(readFileSync(join(FOREVER, 'assets/database/db.json'))).items.map((i) => [i.id, i]));
const handbook = JSON.parse(readFileSync(join(REPO, 'src/content/content.json')));

const rep = (await query(`{reportData{report(code:"${code}"){title startTime zone{name} fights{id name startTime encounterID kill difficulty friendlyPlayers} masterData{actors(type:"Player"){id name subType}}}}}`, {}, { ttl: 120 })).reportData.report;
const bosses = rep.fights.filter((f) => f.encounterID && f.difficulty !== 10);
let want = opt('fight', (args[0].match(/fight=(\w+)/) ?? [])[1]);
if (want === 'last') want = bosses.at(-1).id;
const fight = bosses.find((f) => f.id === Number(want));
if (!fight) throw new Error(`pass --fight with one of: ${bosses.map((f) => `${f.id} ${f.name}${f.kill ? '' : ' (wipe)'}`).join(', ')}`);

const pool = async (jobs, n = 5) => {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) { const k = i++; out[k] = await jobs[k]().catch((e) => ({ error: String(e.stack ?? e).slice(0, 400) })); } }));
  return out;
};
const vars = (p) => ({ 'Start In Stealth': true, ...(p.build === 'Backstab' ? { 'Use Backstab': true } : {}) });
const load = async (ref) => { const p = await readPull(ref); p.apl = replay(p, { aplPath, trees, vars: vars(p) }); delete p.live; return p; };

const me = await load({ report: code, fightID: fight.id, player });
// Scorpok or R.O.I.D.S.: which was up, and if neither, whether the shared cooldown allowed one.
const lands = await zanza(code, me.sourceID, fight.startTime);
// Rankings change all night: never from the client's endless cache.
const ranked = async (cls) => (await query(`{worldData{encounter(id:${fight.encounterID}){characterRankings(${cls ? `className:"${cls}",` : ''}metric:dps,difficulty:${fight.difficulty})}}}`, {}, { ttl: 3600 })).worldData.encounter.characterRankings.rankings ?? [];
const [rogues, everyone] = [await ranked('Rogue'), await ranked()];
const world = (list) => list.map((x, i) => ({ place: i + 1, name: x.name, cls: x.class, spec: x.spec, dps: round(x.amount, 0), T: round(x.duration / 1000, 0), ilvl: x.bracketData, report: x.report.code, fight: x.report.fightID, server: x.server?.region }));
const list = world(rogues);
const own = (await query(`{reportData{report(code:"${code}"){rankings(fightIDs:[${fight.id}],playerMetric:dps)}}}`, {}, { ttl: 900 })).reportData.report.rankings?.data?.[0]?.roles?.dps?.characters?.find((c) => c.name === player);
const top = [];
const failed = [];
for (let i = 0; i < list.length && top.length < TOP; i += TOP) {
  const got = await pool(list.slice(i, i + TOP).map((x) => async () => ({ ...(await load({ report: x.report, fightID: x.fight, player: x.name })), place: x.place, spec: x.spec })));
  for (const p of got) { if (p.error) failed.push(p.error); else if ((!SAME || p.build === me.build) && !(p.report === code && p.player === player) && top.length < TOP) top.push(p); }
  if (i >= 3 * TOP) break;
}
const peers = await pool(me.raid.filter((x) => x.cls === 'Rogue' && x.name !== player).map((x) => () => load({ report: code, fightID: fight.id, player: x.name })));

// ---- comparison rows ----
const A = (n, k) => (p) => p.ability[n]?.[k] ?? null;
const mainT = (p) => p.targets.filter((t) => t.share >= 15);
const M = [
  ['Result', 'DPS', (p) => p.dps, 'up'], ['Result', 'Fight length (s)', (p) => p.T], ['Result', 'Raid DPS', (p) => p.raidDps], ['Result', 'Median item level', (p) => p.ilvl], ['Result', 'Agility at the pull', (p) => p.stats.agi, 'up'], ['Result', 'Attack power, median press', (p) => median(p.casts.map((c) => c.ap)), 'up'],
  ['Execution', 'Presses that match the APL (%)', (p) => p.apl.okPct, 'up'], ['Execution', 'Global cooldowns used (% of fight)', (p) => p.apl.gcds.usedPct, 'up'], ['Execution', 'Free global cooldown with a press the APL wanted (% of fight)', (p) => p.apl.gcds.latePct, 'down'], ['Execution', 'Melee uptime (%)', (p) => p.meleePct, 'up'],
  ['Execution', 'Energy spent per minute', (p) => p.apl.gcds.energyPerMin, 'up'], ['Execution', 'Energy wasted (cap and overfill)', (p) => round(p.capped + sum(p.wasted, (w) => w.lost), 0), 'down'], ['Execution', 'Combo points wasted', (p) => p.cpWaste, 'down'], ['Execution', 'Hemorrhages per minute', (p) => round((60 * (p.ability.Hemorrhage?.casts ?? 0)) / p.T), 'up'],
  ['Death Mark', 'Casts per minute', (p) => round((60 * p.marks.length) / p.T, 2), 'up'], ['Death Mark', 'Average payout', (p) => round(sum(p.marks, (m) => m.paid) / p.marks.length, 0), 'up'], ['Death Mark', 'Average combo points', (p) => round(sum(p.marks, (m) => m.cp) / p.marks.length, 2), 'up'], ['Death Mark', 'Presses inside the 6 s', (p) => round(sum(p.marks, (m) => m.presses) / p.marks.length, 1), 'up'],
  ['Death Mark', 'Damage lost to the cap', (p) => sum(p.marks, (m) => m.lostToCap), null], ['Death Mark', 'First cast (s)', (p) => p.marks[0]?.t, 'down'], ['Death Mark', 'Never paid out', (p) => p.marks.filter((m) => !m.paid).length, 'down'],
  ['Bleeds', 'Garrote uptime on the target (%)', (p) => round(sum(p.targets, (t) => t.myBleeds.Garrote * t.secs) / sum(p.targets, (t) => t.secs), 0), 'up'], ['Bleeds', 'Rupture uptime on the target (%)', (p) => round(sum(p.targets, (t) => t.myBleeds.Rupture * t.secs) / sum(p.targets, (t) => t.secs), 0), 'up'],
  ['Hits', 'Hemorrhage average hit', A('Hemorrhage', 'hit'), 'up'], ['Hits', 'Hemorrhage average crit', A('Hemorrhage', 'crit'), 'up'], ['Hits', 'Hemorrhage crit chance (%)', A('Hemorrhage', 'critPct'), 'up'], ['Hits', 'White average hit (with glances)', A('Melee', 'hit'), 'up'], ['Hits', 'White average crit', A('Melee', 'crit'), 'up'], ['Hits', 'White crit chance (% of landed)', A('Melee', 'critPct'), 'up'], ['Hits', 'White swings per minute', (p) => p.white.perMin, 'up'], ['Hits', 'White missed (%)', (p) => p.table.miss, 'down'], ['Hits', 'White dodged (%)', (p) => p.table.dodge, 'down'], ['Hits', 'White parried (%, only from the front)', (p) => p.table.parry, 'down'],
  ['Hits', 'Garrote average tick', A('Garrote', 'avg'), 'up'], ['Hits', 'Rupture average tick', A('Rupture', 'avg'), 'up'],
  ['Raid', 'Windfury hits per minute', (p) => round((60 * p.wf.n) / p.T), 'up'], ['Raid', 'Damage lost to late armor debuffs (DPS)', (p) => round(sum(p.targets, (t) => t.armorLost) / p.T, 1), 'down'],
];
// A parse without the ability (another build) has no value and stays out of that row.
const num = (v) => (v == null || !Number.isFinite(v) ? null : v);
const metrics = M.map(([group, name, raw, good]) => { const get = (p) => num(raw(p)); const xs = top.map(get).filter((v) => v != null); return { group, name, good, me: get(me), top: xs.length ? round(median(xs), 2) : null, best: get(top[0]), low: xs.length ? Math.min(...xs) : null, high: xs.length ? Math.max(...xs) : null, of: xs.length, peers: peers.map((p) => (p.error ? null : get(p))) }; });

const abil = [...new Set([me, ...top].flatMap((p) => Object.keys(p.ability)))].map((n) => ({ name: n, me: me.ability[n]?.dps ?? 0, top: round(sum(top, (p) => p.ability[n]?.dps) / top.length), best: top[0].ability[n]?.dps ?? 0, using: top.filter((p) => p.ability[n]).length, meRow: me.ability[n] ?? null, topRow: Object.fromEntries(['n', 'casts', 'hit', 'crit', 'critPct', 'avg'].map((k) => [k, round(median(top.map((p) => p.ability[n]?.[k])))])) })).filter((x) => Math.max(x.me, x.top) >= 2).sort((a, b) => Math.max(b.me, b.top) - Math.max(a.me, a.top));

// Debuffs on each enemy: seconds from the Rogue's first hit to the debuff (Sunder: to 5 stacks), and uptime while hitting.
const DEB = ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Expose Armor', 'Gift of Arthas', 'Curse of the Elements', "Hunter's Mark", 'Stormstrike', "Blackhand's Breadth", 'Judgement of the Crusader', 'Judgement of Wisdom'];
const debuffs = mainT(me).map((t) => ({
  target: t.target, first: t.first, armor: t.armorSteps, floor: t.armorFloor, armorFull: t.armorFull, armorLostDps: round(t.armorLost / me.T, 1),
  topFullAfter: round(median(top.map((p) => p.targets.find((x) => x.target === t.target)).filter(Boolean).map((x) => Math.max(0, x.armorFull - x.first)))), topArmorLostDps: round(median(top.map((p) => { const x = p.targets.find((y) => y.target === t.target); return x ? x.armorLost / p.T : null; })), 1),
  rows: DEB.map((n) => { const o = top.map((p) => p.targets.find((x) => x.target === t.target)).filter(Boolean); const d = o.map((x) => x.debuffs[n]); return { name: n, me: t.debuffs[n], topUp: round(median(d.map((x) => x?.up ?? 0)), 0), topAfter: round(median(d.filter(Boolean).map((x) => x.fullAfter))), using: d.filter((x) => (x?.up ?? 0) >= 5).length, of: o.length }; }).filter((r) => r.me || r.using),
}));

// Consumables and buffs up at the pull, by how many top parses have them.
const RAID = /Kings|Might|Wild|Fortitude|Spirit|Brilliance|Intellect|Shadow Protection|Battle Shout|Pack|Moonkin|Trueshot|Blessing|Totem|Prayer|Fear Ward|Strength of Earth|Grace of Air|Windfury/;
const IGNORE = /Item - |Dirty Tricks|Quick Getaway|Stealth|Poised|Sprint|Premeditation|XP Boost|Boot Knife|Honor|Tracking|Find |Mount|Aspect|Hardcore|Aura Mastery/;
const seen = new Map();
for (const p of top) for (const n of new Set(p.pull.map((a) => a.name))) seen.set(n, (seen.get(n) ?? 0) + 1);
const auras = [...new Set([...me.pull.map((a) => a.name), ...seen.keys()])].filter((n) => !IGNORE.test(n)).map((n) => ({ name: n, me: me.pull.some((a) => a.name === n), using: seen.get(n) ?? 0, raid: RAID.test(n) && !/Elixir|Juju|Flask|Potion/.test(n) })).sort((a, b) => b.using - a.using);
const used = [...new Set([me, ...top].flatMap((p) => p.casts.filter((c) => !c.gcd).map((c) => c.name)))].map((n) => ({ name: n, me: me.casts.filter((c) => c.name === n).map((c) => c.t), using: top.filter((p) => p.casts.some((c) => c.name === n)).length, firstMedian: round(median(top.map((p) => p.casts.find((c) => c.name === n)?.t ?? null))), perParse: round(sum(top, (p) => p.casts.filter((c) => c.name === n).length) / top.length) })).sort((a, b) => b.using - a.using);
const ENCH = { 1643: 'Dense Sharpening Stone', 2506: 'Elemental Sharpening Stone' };
const stones = (p) => [15, 16].map((i) => ENCH[p.gear[i]?.temp] ?? (p.gear[i]?.temp ? `enchant ${p.gear[i].temp}` : 'none'));
const count = (xs) => Object.entries(xs.reduce((o, x) => ((o[x] = (o[x] ?? 0) + 1), o), {})).sort((a, b) => b[1] - a[1]);
const SLOT = ['Head', 'Neck', 'Shoulder', null, 'Chest', 'Waist', 'Legs', 'Feet', 'Wrist', 'Hands', 'Ring 1', 'Ring 2', 'Trinket 1', 'Trinket 2', 'Back', 'Main hand', 'Off hand', 'Ranged'];
const item = (id) => db.get(id)?.name ?? (id ? `item ${id}` : 'empty');
const ENCHANTED = [0, 1, 4, 6, 7, 8, 9, 14, 15, 16];
const gear = SLOT.map((s, i) => s && { slot: s, me: item(me.gear[i]?.id), id: me.gear[i]?.id, icon: me.gear[i]?.icon, speed: db.get(me.gear[i]?.id)?.weaponSpeed ?? null, ilvl: me.gear[i]?.ilvl ?? null, topIlvl: round(median(top.map((p) => p.gear[i]?.ilvl ?? null)), 0), enchanted: !!me.gear[i]?.enchant, shouldEnchant: ENCHANTED.includes(i), top: count(top.map((p) => item(p.gear[i]?.id))).slice(0, 3) }).filter(Boolean);
const node = new Map(trees.flatMap((t) => t.talents.map((x) => [x.id, { ...x, tree: t.name }])));
const rankOf = (p, id) => p.talents.find((t) => t[0] === id)?.[1] ?? 0;
const talents = [...node.values()].map((x) => ({ id: x.id, name: x.name, me: rankOf(me, x.id), top: count(top.map((p) => rankOf(p, x.id))).map(([r, n]) => `${r} (${n})`).join(', '), common: Number(count(top.map((p) => rankOf(p, x.id)))[0][0]) })).filter((x) => x.me !== x.common);

// Windfury: how unlikely each stretch without a proc is at the top parses' rate, which is how a missing totem shows.
const wfRate = median(top.map((p) => p.wf.n / (p.T * (p.meleePct / 100)))) ?? 0.18;
const wfT = [0, ...me.wf.times, me.T];
const wfGaps = wfT.slice(1).map((t, i) => { const away = sum(me.away.filter((a) => a.from >= wfT[i] && a.to <= t), (a) => a.s); return { from: wfT[i], to: t, s: round(t - wfT[i]), chance: round(100 * Math.exp(-wfRate * (t - wfT[i] - away)), 1) }; }).filter((g) => g.chance < 8);
// Totems: when they reached the boss, who else in melee got Windfury in the same stretch, and how far the Rogue stood from
// the shaman's last placement. Only all three together tell a missing totem from bad luck.
const totems = await (async () => {
  const f = `fightIDs:[${fight.id}]`;
  const sh = me.raid.filter((x) => x.cls === 'Shaman').map((x) => x.name);
  const r = (await query(`{reportData{report(code:"${code}"){fights(fightIDs:[${fight.id}]){startTime} masterData{abilities{gameID name} actors{id name type}}
    wf:events(${f},dataType:DamageDone,limit:10000,filterExpression:"ability.name = 'Windfury Totem'"){data}
    drop:events(${f},dataType:Summons,limit:1000){data} pos:events(${f},dataType:Casts,limit:10000,includeResources:true,filterExpression:"source.class = 'Shaman' or source.name = '${player.replace(/'/g, '')}'"){data}}}}`)).reportData.report;
  const S = r.fights[0].startTime, t = (e) => (e.timestamp - S) / 1000;
  const n = new Map(r.masterData.abilities.map((a) => [a.gameID, a.name])), who = new Map(r.masterData.actors.map((a) => [a.id, a.name]));
  const hits = {};
  for (const e of r.wf.data) (hits[who.get(e.sourceID)] ??= []).push(round(t(e)));
  const pos = {};
  for (const e of r.pos.data) if (e.x != null && e.resourceActor === 1) (pos[who.get(e.sourceID)] ??= []).push([t(e), e.x / 100, e.y / 100]);
  const near = (p, at) => (pos[p] ?? []).reduce((b, x) => (!b || Math.abs(x[0] - at) < Math.abs(b[0] - at) ? x : b), null);
  const drops = r.drop.data.filter((e) => /Totem/.test(n.get(e.abilityGameID)) && sh.includes(who.get(e.sourceID))).map((e) => ({ t: round(t(e)), name: n.get(e.abilityGameID), by: who.get(e.sourceID) }));
  // Windfury placements only (Totemic Call moves every totem to the shaman).
  const wfBy = drops.find((d) => d.name === 'Windfury Totem')?.by ?? null;
  const far = drops.filter((d) => d.by === wfBy && /Windfury Totem|Totemic Call/.test(d.name)).map((d, i, all) => {
    const c = near(d.by, d.t), to = all[i + 1]?.t ?? me.T;
    const ds = (pos[player] ?? []).filter((x) => x[0] >= d.t && x[0] < to).map((x) => Math.hypot(x[1] - c[1], x[2] - c[2]));
    return { from: d.t, to: round(to), what: d.name, max: ds.length ? round(Math.max(...ds), 0) : null, median: round(median(ds), 0), beyond: ds.length ? round((100 * ds.filter((x) => x > 30).length) / ds.length, 0) : null };
  });
  return { hits, drops, far };
})();
for (const g of wfGaps) g.others = sum(Object.entries(totems.hits).filter(([n]) => n !== player), ([, ts]) => ts.filter((t) => t > g.from && t < g.to).length);
// Death Marks not cast the moment they could be.
const dm = me.marks.map((m, i) => ({ t: m.t, readyAt: i ? round(me.marks[i - 1].t + 10) : 0, late: round(Math.max(0, m.t - (i ? me.marks[i - 1].t + 10 : 0))) }));
const curve = (p) => { const s = 5, out = []; let k = 0, n = 0; const h = p.hits; for (let t = s; t <= p.T + s; t += s) { while (k < h.length && h[k][0] <= t) n += h[k++][2]; out.push(round(n / Math.min(t, p.T), 0)); } return out; };
const enc = handbook.raids.flatMap((r) => r.encounters.map((e) => ({ ...e, raid: r.name }))).find((e) => { const [x, y] = [e.name.toLowerCase(), me.boss.toLowerCase()]; return x.startsWith(y) || y.startsWith(x); });

const slim = (p) => ({ ...p, hits: undefined, curve: curve(p), apl: { ...p.apl, rows: undefined, off: undefined } });
const out = {
  made: new Date().toISOString(), code, title: rep.title, zone: rep.zone?.name, start: rep.startTime, player, wowsims: execSync('git log -1 --format="%h %cs"', { cwd: FOREVER }).toString().trim(),
  percent: own?.rankPercent ?? null, rankNow: own?.rank ?? null, parses: own?.totalParses ?? null, goal: { rogue: list[0], anyone: world(everyone)[0], place: list.filter((x) => x.dps > me.dps).length + 1, listed: list.length },
  zanza: lands, me: { ...me, curve: curve(me), hits: undefined }, top: top.map(slim), peers: peers.map((p) => (p.error ? p : slim(p))), metrics, abilities: abil, debuffs, auras, used, stones: { me: stones(me), top: count(top.map((p) => stones(p).join(' + '))) }, gear, talents, wf: { rate: round(wfRate * 60), gaps: wfGaps, totems }, dm, list: list.slice(0, 25), encounter: enc ? { mobType: enc.mobType, biome: enc.biome, raid: enc.raid, strategy: enc.strategy, gear: (enc.gear ?? []).map((g) => ({ name: g.name, worn: me.gear.some((x) => x?.id === g.itemId), top: top.filter((p) => p.gear.some((x) => x?.id === g.itemId)).length })) } : null, builds: count(top.map((p) => p.build)), failed,
};
const slug = me.boss.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const OUT = resolve(opt('out', join(homedir(), 'rogue-raid-audit', `${code}-${fight.id}-${slug}${owner(player)}`)));
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'audit.json'), JSON.stringify(out));

// ---- audit.md: the digest to reason from ----
const L = [];
const tbl = (h, rows) => L.push('', `| ${h.join(' | ')} |`, `|${h.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`));
L.push(`# ${player}, ${me.boss} (${code}#${fight.id})`, '', `${me.dps} DPS, ${out.percent}% parse, ${me.T} s. #1 Rogue ${list[0].name} ${list[0].dps} (${list[0].T} s, ${list[0].spec}); #1 of any class ${out.goal.anyone?.name} ${out.goal.anyone?.dps} (${out.goal.anyone?.spec} ${out.goal.anyone?.cls}). Would place ${out.goal.place} among the ${list.length} listed Rogues. WoWSims ${out.wowsims}. Your build: ${me.build}. Compared with the top ${top.length} Rogue parses (${out.builds.map((b) => b.join(' ')).join(', ')}), places ${top.map((p) => p.place).join(', ')}.`);
tbl(['Measure', 'You', 'Top median', '#1', 'Top range', ...peers.map((p) => p.player ?? '?')], metrics.map((m) => [m.name, m.me, m.top, m.best, `${m.low} to ${m.high}`, ...m.peers]));
tbl(['Ability', 'You DPS', 'Top mean', 'You n / hit / crit / crit%', 'Top n / hit / crit / crit%'], abil.map((a) => [a.name, a.me, a.top, a.meRow ? `${a.meRow.casts ?? a.meRow.n} / ${a.meRow.hit} / ${a.meRow.crit} / ${a.meRow.critPct}` : '-', `${a.topRow.casts ?? a.topRow.n} / ${a.topRow.hit} / ${a.topRow.crit} / ${a.topRow.critPct}`]));
L.push('', '## Your presses that differ from the APL');
tbl(['t', 'You', 'APL', 'rule', 'energy', 'points', 'Garrote left', 'Rupture left', 'Mark in', 'Shank in', 'Ghostly in'], me.apl.rows.filter((r) => !r.ok).map((r) => [r.t, r.did, r.want, r.rule, r.energy, r.cp, r.remaining.garrote, r.remaining.rupture, r.markIn, r.shankIn, r.ghostlyIn]));
L.push('', '## Free global cooldowns the APL had a press for (raid = raid DPS as % of its average)');
tbl(['from', 's', 'APL wanted', 'you then', 'energy', 'raid %'], me.apl.slow.map((x) => [x.from, x.s, x.want, x.then, x.energy, x.raid]));
tbl(['Off the global cooldown', 'APL first wanted', 'energy', 'points', 'you pressed'], me.apl.offSummary.map((o) => [o.name, o.firstWanted, o.energy, o.cp, o.pressed.join(', ') || 'never']));
tbl(['Mark t', 'late', 'points', 'paid', 'stored', 'lost to cap', 'strikes', 'bleeds', 'presses', 'crits', 'up'], me.marks.map((m, i) => [m.t, dm[i].late, m.cp, m.paid, m.stored, m.lostToCap, m.strikes, m.bleeds, m.presses, m.crits, m.up.join('+')]));
L.push('', `Out of melee: ${me.away.map((a) => `${a.from}-${a.to} (${a.s} s, raid ${a.raid}%)`).join(', ')}. Energy lost: ${[...me.wasted.map((w) => `${w.from} ${w.lost} at ${w.t}`), ...me.cappedAt.map((c) => `cap ${c.lost} at ${c.from}-${c.to}`)].join(', ') || 'none'}.`, `Targets: ${me.segs.map((s) => `${s.target} ${s.from}-${s.to}`).join(', ')}. Top parses: ${top.map((p) => `${p.player} ${p.targets.map((t) => `${t.target} ${t.share}% (Garrote ${t.myBleeds.Garrote} Rupture ${t.myBleeds.Rupture})`).join(' ')}`).join('; ')}.`);
L.push('', '## Raid');
for (const d of debuffs) { L.push('', `${d.target}: your first hit ${d.first} s, lowest armor (${d.floor}) at ${d.armorFull} s, late armor cost ${d.armorLostDps} DPS (top median: ${d.topFullAfter} s after the first hit, ${d.topArmorLostDps} DPS). Armor steps ${d.armor.map((a) => a.join(':')).join(' ')}`); tbl(['Debuff', 'you up %', 's after your first hit', 'by', 'top up %', 'top s after', 'top using'], d.rows.map((r) => [r.name, r.me?.up ?? 0, r.me?.fullAfter ?? 'never', r.me?.by ?? '-', r.topUp, r.topAfter, `${r.using}/${r.of}`])); }
L.push('', `Attack power steps: ${me.apSteps.map((a) => a.join(' s: ')).join(', ')}. Top parses' first steps: ${top.slice(0, 5).map((p) => p.apSteps.slice(0, 5).map((a) => a.join(':')).join(' ')).join(' | ')}.`, `Totem and support casts: ${me.support.map((s) => `${s.t} ${s.name} (${s.by})`).join(', ') || 'none in the fight'}. Windfury ${out.wf.rate}/min in top parses; your long gaps: ${wfGaps.map((g) => `${g.from}-${g.to} (${g.chance}% chance, ${g.others} procs on the rest of the raid)`).join(', ') || 'none'}.`, `Totem placements: ${totems.drops.map((d) => `${d.t} ${d.name} (${d.by})`).join(', ') || 'none in the fight'}. First Windfury hit in the raid by player: ${Object.entries(totems.hits).map(([n, t]) => `${n} ${t[0]}`).join(', ')}. Your distance from the Windfury shaman's last placement: ${totems.far.map((x) => `${x.from}-${x.to} s ${x.median} yd, at most ${x.max}`).join('; ')}.`);
tbl(['Up at the pull', 'You', `Top (of ${top.length})`], auras.filter((a) => a.using >= 2 || a.me).map((a) => [a.name, a.me ? 'yes' : 'NO', a.using]));
tbl(['Pressed off the global cooldown', 'You at', 'Top using', 'Top first', 'per parse'], used.map((u) => [u.name, u.me.join(', ') || '-', u.using, u.firstMedian, u.perParse]));
L.push('', `Stones: you ${out.stones.me.join(' + ')}; top ${out.stones.top.map((x) => `${x[0]} (${x[1]})`).join(', ')}.`);
tbl(['Slot', 'You', 'Item level, you / top', 'Top'], gear.map((g) => [g.slot, g.me + (g.shouldEnchant && !g.enchanted ? ' (NO ENCHANT)' : ''), `${g.ilvl ?? '-'} / ${g.topIlvl ?? '-'}`, g.top.map((x) => `${x[0]} (${x[1]})`).join(', ')]));
if (out.encounter?.gear.length) L.push('', `Handbook's gear for this boss: ${out.encounter.gear.map((g) => `${g.name} (${g.worn ? 'worn' : 'not worn'}, top ${g.top}/${top.length})`).join(', ')}.`);
tbl(['Talent that differs', 'You', 'Top: rank (parses)'], talents.map((t) => [t.name, t.me, t.top]));
L.push('', `Rogue top list: ${out.list.slice(0, 15).map((x) => `${x.place} ${x.name} ${x.spec} ${x.dps} (${x.T} s)`).join(', ')}.`, `Raid: ${me.rank.map((x) => `${x.name} ${x.spec} ${x.cls} ${x.dps}`).join(', ')}.`);
writeFileSync(join(OUT, 'audit.md'), L.join('\n') + '\n');
console.log(`${OUT}\n${L[2]}`);
if (failed.length) console.log(`${failed.length} top parses failed: ${failed[0]}`);
const r = await rateLimit(); console.log(`Warcraft Logs points used this hour: ${Math.round(r.pointsSpentThisHour)} of ${r.limitPerHour}`);
