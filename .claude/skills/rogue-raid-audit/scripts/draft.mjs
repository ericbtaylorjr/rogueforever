#!/usr/bin/env node
/**
 * Rogue Raid Audit, step 4: node draft.mjs <audit folder>   after compare.mjs.
 * Prices the usual losses the same way on every boss and lists what the judge needs to see. Writes draft.json and
 * draft.md. A draft is not a verdict: read it, drop what the fight explains, then write findings.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { median, round, sum } from './lib.mjs';

const dir = resolve(process.argv[2]);
const read = (f) => JSON.parse(readFileSync(join(dir, f)));
const a = read('audit.json'), c = read('compare.json'), me = a.me, T = me.T;
const V = (re) => c.variants.find((v) => re.test(v.name))?.diff ?? null;
const metric = (n) => a.metrics.find((m) => m.name.startsWith(n)) ?? {};
const row = (n) => c.rows.find((r) => r.name === n);
const busy = (x) => x.raid >= 70;
const out = [];
const add = (who, title, dps, basis, facts) => { if (dps == null || dps >= 0.8) out.push({ who, title, dps: dps == null ? null : round(dps), basis, facts }); };

// Energy thrown away, at what the sim says Thistle Tea's 100 energy is worth here.
const tea = -(V(/no Thistle Tea/) ?? 0), frenzy = -(V(/no Major Frenzy/) ?? 0);
const lost = me.capped + sum(me.wasted, (w) => w.lost);
const usedAt = (n) => a.used.find((u) => u.name === n)?.me ?? [];
if (!usedAt('Thistle Tea').length) add('you', 'No Thistle Tea', tea, 'sim', 'never drunk');
if (!usedAt('Major Frenzy Potion').length && !usedAt('Mighty Rage Potion').length) add('you', 'No Major Frenzy Potion', frenzy, 'sim', `top using it ${a.used.find((u) => u.name === 'Major Frenzy Potion')?.using ?? 0}/${a.top.length}`);
add('you', 'Energy wasted', (lost * tea) / 100, 'estimate', `${round(lost, 0)} energy (top median ${metric('Energy wasted').top}): ${[...me.wasted.map((w) => `${w.from} ${w.lost} at ${w.t}`), ...me.cappedAt.map((x) => `cap ${x.lost} at ${x.from}-${x.to}`)].join(', ')}`);

// Death Marks that no longer fit in the fight because earlier ones came late while the raid was hitting.
if (me.marks.length) {
  const away = (from, to) => sum([...me.away, ...me.apl.slow].filter((x) => !busy(x) && x.from >= from - 1 && x.from <= to), (x) => x.s);
  const late = a.dm.map((d, i) => ({ ...d, own: Math.max(0, d.late - (i ? away(d.readyAt, d.t) : 3)), cp: me.marks[i].cp }));
  const paid = sum(me.marks, (m) => m.paid) / me.marks.length;
  const tail = T - 6 - me.marks.at(-1).t, own = sum(late, (d) => d.own);
  const missed = Math.max(0, Math.floor((own + tail) / 10));
  // The combo points went into something else, worth about a third of a Mark.
  add('you', 'Death Marks that never fit', (missed * paid * 0.65) / T, 'estimate', `${me.marks.length} cast, ${missed} more possible. Late while the raid was hitting: ${late.filter((d) => d.own > 1.5).map((d) => `${d.t} s by ${round(d.own)} s (${d.cp} points)`).join(', ') || 'none'}. Last at ${me.marks.at(-1).t} of ${T} s`);
  // A fifth point was free when the player stood at 4 waiting for the Mark with a builder in reach: a quarter more payout, less what the point
  // would have done in another finisher.
  const held = me.marks.filter((m, i) => i && m.cp === 4 && me.apl.slow.some((x) => busy(x) && x.s >= 1 && /Hemorrhage|Shank/.test(x.want) && x.from + x.s > m.t - 4 && x.from < m.t));
  add('you', 'Waited at 4 points for Death Mark', (sum(held, (m) => m.paid) * 0.25 * 0.6) / T, 'estimate', `${held.length} Marks: ${held.map((m) => `${m.t} s paid ${m.paid}`).join(', ')}. Average points ${metric('Average combo points').me} (top ${metric('Average combo points').top})`);
  // A Mark pays after 6 s. One pressed later than that before the end pays nothing; Eviscerate would have.
  const evis = row('Eviscerate')?.sim?.avg ?? 1300;
  const dead = me.marks.filter((m) => m.paid < 50);
  if (dead.length) add('you', 'Death Mark that never paid', sum(dead, (m) => (m.t > T - 6 ? (evis * m.cp) / 4.5 : paid * 0.65)) / T, 'estimate', dead.map((m) => `${m.t} s, ${m.cp} points, ${m.t > T - 6 ? `the boss died ${round(T - m.t)} s later` : 'its target left'}`).join('; '));
  const weak = me.marks.filter((m) => m.paid < paid * 0.75);
  out.push({ who: 'info', title: 'Weak Marks', facts: `average ${round(paid, 0)} (top ${metric('Average payout').top}): ${weak.map((m) => `${m.t} s ${m.cp}cp ${m.paid} [strikes ${m.strikes} bleeds ${m.bleeds} presses ${m.presses}]`).join(', ') || 'none'}; lost to cap ${sum(me.marks, (m) => m.lostToCap)}` });
}
// Time off the boss beyond the top parses' median, at the damage that only comes from swinging.
const swing = sum(['Melee', 'Windfury Totem', 'Deadly Poison IV', 'Instant Poison VI'], (n) => me.ability[n]?.dps ?? 0);
const off = me.away.filter((x) => busy(x) && x.s >= 1);
const extra = Math.max(0, Math.min(sum(off, (x) => x.s), ((metric('Melee uptime').top - me.meleePct) / 100) * T));
add('you', 'Out of melee while the raid was hitting', (extra * swing) / T, 'estimate', `${me.meleePct}% against ${metric('Melee uptime').top}%: ${me.away.filter((x) => x.s >= 1).map((x) => `${x.from}-${x.to} (raid ${x.raid}%)`).join(', ')}`);
for (const n of ['Garrote', 'Rupture']) { const m = metric(`${n} uptime`); if (m.me < m.top - 4) add('you', `${n} uptime`, ((m.top - m.me) / Math.max(m.me, 20)) * (me.ability[n]?.dps ?? 0) * 0.6, 'estimate', `${m.me}% against ${m.top}%`); }
// Scorpok or R.O.I.D.S. They don't stack and share a one hour cooldown, so R.O.I.D.S. is right once the Scorpoks are used, and with neither up
// it is only the player's loss if one could have been used.
const z = a.zanza ?? {}, scorpok = V(/(add Ground Scorpok Assay|Ground Scorpok Assay for)/), roids = V(/add R\.O\.I\.D\.S\./);
const gone = z.losses?.at(-1), why = gone ? `last one was ${gone.buff}, lost ${gone.death ? 'to a death ' : ''}at ${gone.to} min; pull at ${z.at} min, ${z.minutesSince?.join(' to ')} min after its use` : 'never used in this log';
if (z.up === 'R.O.I.D.S.') out.push({ who: 'info', title: 'R.O.I.D.S. up instead of Scorpok', facts: `worth ${-(V(/no R\.O\.I\.D\.S\./) ?? 0)} DPS; Scorpok would be ${scorpok} more. Fine once the Scorpoks are used: acknowledge it, don't list it as a mistake` });
else if (!z.up && z.ready === 'yes') add('you', 'No Scorpok or R.O.I.D.S.', scorpok, 'sim', `R.O.I.D.S. would give ${roids}. ${why}`);
else if (!z.up) out.push({ who: 'info', title: 'No Scorpok or R.O.I.D.S., and the cooldown was still running', facts: `${why}. Not a mistake on this pull${z.ready === 'maybe' ? ' (it ended about then)' : ''}` });
for (const v of c.variants.filter((x) => /^(consumable|gear|talents)/.test(x.name) && !/Scorpok|R\.O\.I\.D/.test(x.name) && x.diff >= 0.8).sort((x, y) => y.diff - x.diff)) add('you', v.name, v.diff, 'sim', '');
for (const g of a.gear.filter((x) => x.shouldEnchant && !x.enchanted)) out.push({ who: 'you', title: `No enchant: ${g.slot}`, dps: null, basis: '', facts: g.me });

// The raid.
const secs = sum(me.targets, (t) => t.secs);
const goa = -(V(/no Gift of Arthas/) ?? 0);
const main = me.targets.filter((t) => t.share >= 15);
const lack = sum(main, (t) => (1 - (t.debuffs['Gift of Arthas']?.up ?? 0) / 100) * t.secs) / secs;
const topLack = 1 - Math.max(0, ...a.debuffs.flatMap((d) => d.rows.filter((r) => r.name === 'Gift of Arthas').map((r) => r.topUp / 100)), 0);
add('raid', 'Gift of Arthas missing', goa * lack, 'sim, scaled', `missing ${round(100 * lack, 0)}% of the time (top about ${round(100 * topLack, 0)}%): ${a.debuffs.map((d) => { const r = d.rows.find((x) => x.name === 'Gift of Arthas'); return `${d.target} ${r?.me ? `${r.me.up}% from ${r.me.fullAfter} s` : 'never'}, top ${r?.topUp ?? 0}% from ${r?.topAfter ?? '-'} s, ${r?.using ?? 0}/${r?.of ?? 0} using`; }).join('; ')}`);
add('raid', 'Late armor debuffs', sum(a.debuffs, (d) => d.armorLostDps), 'log', a.debuffs.map((d) => `${d.target}: lowest ${d.floor} after ${round(Math.max(0, d.armorFull - d.first))} s (top ${d.topFullAfter} s), ${d.armorLostDps} DPS (top ${d.topArmorLostDps}); ${d.rows.filter((r) => /Sunder|Faerie|Reckless|Expose/.test(r.name)).map((r) => `${r.name} ${r.me ? `${r.me.up}% from ${r.me.fullAfter} s by ${r.me.by}` : 'never'} (top ${r.topUp}% from ${r.topAfter} s)`).join(', ')}`).join('; '));

// Strength of Earth and Grace of Air are +170 attack power: a jump that size late in the fight is when they arrived.
const ap = me.apSteps.map((x, i, all) => ({ t: x[0], up: i ? x[1] - all[i - 1][1] : 0 }));
const big = ap.filter((x) => Math.abs(x.up) >= 160 && Math.abs(x.up) <= 180), left = big.filter((x) => x.up < 0);
const both = -(V(/no Strength of Earth/) ?? 0);
const bare = [];
if (big[0]?.up > 0 && big[0].t > 3) { const fell = me.apSteps.find((x) => x[0] < big[0].t && x[1] <= me.apSteps[0][1] - 100); bare.push([fell && fell[0] > 12 ? fell[0] : Math.max(1, me.segs[0].from), big[0].t]); }
// They can come back one at a time, so the gap ends when the attack power is about where it was, and gaps don't overlap.
me.apSteps.forEach((x, i, all) => {
  if (!i || x[1] - all[i - 1][1] > -160 || x[1] - all[i - 1][1] < -180 || x[0] < (bare.at(-1)?.[1] ?? 0)) return;
  bare.push([x[0], all.slice(i + 1).find((y) => y[1] >= all[i - 1][1] - 45)?.[0] ?? T]);
});
if (bare.length) add('raid', 'Without Strength of Earth and Grace of Air', (both * sum(bare, ([f, t]) => t - f)) / T, 'sim, scaled', `170 attack power missing ${bare.map(([f, t]) => `${f}-${t} s`).join(', ')}`);
// Every drop of totem size beside the raid's other Rogues, with the seconds they lost too: shared means the totems, alone means where the player stood.
const falls = (p) => p.apSteps.flatMap(([t, v], i, all) => { const d = i ? v - all[i - 1][1] : 0; return d <= -120 && d >= -180 ? [{ from: t, to: all.slice(i + 1).find((y) => y[1] >= all[i - 1][1] - 45)?.[0] ?? p.T }] : []; });
const mates = a.peers.filter((p) => p.apSteps);
const alsoLost = (x, p) => { let n = 0; for (let t = x.from; t < x.to; t += 0.1) if (falls(p).some((y) => t >= y.from && t < y.to)) n += 0.1; return round(n); };
if (mates.length) out.push({ who: 'info', title: 'Attack power drops beside the other Rogues', facts: falls(me).map((x) => `${x.from}-${x.to} s (${mates.map((p) => `${p.player} without it for ${alsoLost(x, p)} of ${round(x.to - x.from)} s`).join(', ')})`).join('; ') || 'none' });
out.push({ who: 'info', title: 'Attack power', facts: `at the pull ${me.apSteps[0]?.[1]}, agility ${me.stats.agi}; dropped by 160 or more at ${left.map((x) => `${x.t} s`).join(', ') || 'never'}. Compare the pull's agility across the night: about 85 lower with no later jump means Grace of Air never came` });
for (const x of a.wf.totems.far.filter((y) => y.beyond >= 20)) out.push({ who: 'raid', title: 'Out of Windfury range', dps: null, basis: '', facts: `${x.from}-${x.to} s: ${x.beyond}% of the time more than 30 yd from the totem` });

// Luck: procs and crits against the sim.
const wf = row('Windfury Totem');
const gaps = a.wf.gaps.map((g) => `${g.from}-${g.to} (${g.chance}%, others ${g.others})`).join(', ') || 'none';
if (wf?.sim) out.push({ who: wf.gap < 0 ? 'luck' : 'info', title: 'Windfury', dps: round(-wf.gap), basis: 'sim', facts: `${me.wf.n} procs, landed ${wf.me.landed ?? '-'}; rate/min ${round((60 * me.wf.n) / T)} against ${a.wf.rate}; long gaps ${gaps}; distance ${a.wf.totems.far.map((x) => `${x.from}-${x.to} s ${x.median} yd max ${x.max}, beyond 30 yd ${x.beyond}%`).join('; ')}` });
const crit = sum(c.rows.filter((r) => r.name !== 'Windfury Totem'), (r) => r.fromCrit);
out.push({ who: crit < 0 ? 'luck' : 'info', title: crit < 0 ? 'Crits below the expected rate' : 'Crits above the expected rate', dps: round(-crit), basis: 'sim', facts: c.rows.filter((r) => Math.abs(r.fromCrit) >= 4).map((r) => `${r.name} ${r.me.critPct}% against ${r.sim.critPct}%`).join(', ') });

writeFileSync(join(dir, 'draft.json'), JSON.stringify(out, null, 1));
const L = [`# ${me.boss} #${me.fight}: ${me.dps} DPS, ${a.percent}%, ${T} s ${me.kill ? 'kill' : 'wipe'}. #1 ${a.goal.rogue.dps} (${a.goal.rogue.T} s), top median ${metric('DPS').top}. Sim ${Math.round(c.base)} (${c.spread.p5} to ${c.spread.p95}). Builds ${a.builds.map((b) => b.join(' ')).join(', ')}. Raid rank ${me.rank.findIndex((x) => x.name === me.player) + 1}, raid DPS ${me.raidDps} (top ${metric('Raid DPS').top}); peers ${a.peers.map((p) => `${p.player} ${p.dps}`).join(', ')}`,
  `Handbook: ${(a.encounter?.strategy ?? []).map((s) => `${s.heading}: ${s.lines.map((l) => l.text ?? l).join(' ')}`).join(' / ')}`,
  `Targets: ${me.targets.filter((t) => t.share >= 3).map((t) => `${t.target} ${t.share}%`).join(', ')}. Path ${me.segs.map((s) => `${s.target} ${s.from}-${s.to}`).join(', ').slice(0, 400)}. Top targets: ${a.top.slice(0, 4).map((p) => p.targets.filter((t) => t.share >= 5).map((t) => `${t.target} ${t.share}%`).join('+')).join(' | ')}`,
  ...['you', 'raid', 'luck', 'info'].flatMap((w) => out.filter((o) => o.who === w).sort((x, y) => (y.dps ?? 0) - (x.dps ?? 0)).map((o) => `- ${w}: ${o.title}${o.dps != null ? ` ${o.dps} DPS (${o.basis})` : ''}. ${o.facts}`)),
  `Worse than all top: ${a.metrics.filter((m) => m.me != null && m.top != null && ((m.good === 'up' && m.me < m.low) || (m.good === 'down' && m.me > m.high))).map((m) => `${m.name} ${m.me} (${m.top})`).join('; ')}`,
  `Better than all top: ${a.metrics.filter((m) => m.me != null && m.top != null && ((m.good === 'up' && m.me > m.high) || (m.good === 'down' && m.me < m.low))).map((m) => `${m.name} ${m.me} (${m.top})`).join('; ')}`,
  `Execution: ${a.metrics.filter((m) => /Execution|Bleeds/.test(m.group)).map((m) => `${m.name} ${m.me}/${m.top}`).join('; ')}`,
  `Idle with a press: ${me.apl.slow.filter((x) => x.s >= 1.5).map((x) => `${x.from} ${x.s} s e${x.energy} want ${x.want} raid ${x.raid}%`).join(', ')}`,
  `Off cooldown: ${a.used.filter((u) => u.using >= 3 || u.me.length).map((u) => `${u.name} ${u.me.map((t) => round(t, 0)).join('/') || 'NEVER'} (${u.using} top, first ${u.firstMedian}; APL ${me.apl.offSummary.find((o) => o.name === u.name)?.firstWanted ?? '-'})`).join(', ')}`,
  `Missing at the pull: ${a.auras.filter((x) => !x.me && x.using >= 3 && !(z.up && /Scorpok|Rage of Ages/.test(x.name))).map((x) => `${x.name} ${x.using}/${a.top.length}`).join(', ') || 'nothing'}. Stones ${a.stones.me.join('+')}`,
  `AP steps ${me.apSteps.slice(0, 7).map((s) => s.join(':')).join(' ')}; totems ${a.wf.totems.drops.filter((d) => d.t < 25 && /Windfury|Totemic Call|Grace|Strength/.test(d.name)).map((d) => `${d.t} ${d.name}`).join(', ')}`,
  `Gap to sim by ability: ${c.rows.filter((r) => r.sim && Math.abs(r.gap) >= 8).map((r) => `${r.name} ${r.gap} (count ${r.fromCount}, crit ${r.fromCrit}, size ${r.fromSize})`).join('; ')}`,
  `Gear swaps: ${c.variants.filter((v) => /^gear/.test(v.name)).sort((x, y) => y.diff - x.diff).slice(0, 5).map((v) => `${v.name.slice(6)} ${v.diff}`).join(', ')}`,
  `Rotation variants: ${c.variants.filter((v) => /^rotation/.test(v.name)).map((v) => `${v.name.slice(10)} ${v.diff}`).join(', ')}`];
writeFileSync(join(dir, 'draft.md'), L.join('\n') + '\n');
console.log(L.join('\n'));
