#!/usr/bin/env node
/**
 * Rogue Raid Audit, last step: node report.mjs <audit folder | night folder>   writes report.html there, one self-contained
 * page in the Rogue Handbook's dark theme (tokens, fonts and mark are read from this repo). Each pull needs audit.json,
 * compare.json and findings.json. A night folder (night.json from night.mjs, plus night-findings.json) puts every boss in
 * one page, with a navigation above the content that switches the whole report to that boss.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median, round, sum } from './lib.mjs';

const dir = resolve(process.argv[2]);
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const n0 = (x) => (x == null ? '–' : Math.round(x).toLocaleString('en-US'));
const n1 = (x) => (x == null ? '–' : Number(x).toLocaleString('en-US', { maximumFractionDigits: 1 }));
const b64 = (f) => readFileSync(join(REPO, f)).toString('base64');
const css = readFileSync(join(REPO, 'src/styles/index.css'), 'utf8');
const tokens = css.match(/:root \{([\s\S]*?)\n\}/)[1]; // the first :root block is the dark theme
const font = (fam, file, weight, extra = '') => `@font-face{font-family:"${fam}";font-weight:${weight};${extra}font-display:swap;src:url(data:font/woff2;base64,${b64(`src/assets/fonts/${file}`)}) format("woff2")}`;
const YOU = '#d8c22e', TOPC = '#4a9fd0', ONE = '#d9713f';

// ---------- small pieces ----------
const section = (id, title, lede, body) => `<section id="${id}"><h2>${esc(title)}</h2>${lede ? `<p class="lede">${lede}</p>` : ''}${body}</section>`;
const table = (head, rows, cls = '') => `<div class="scroll"><table class="${cls}"><thead><tr>${head.map((h, i) => `<th${i ? ' class="r"' : ''} scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x, i) => `<td${i ? ' class="r"' : ''}>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const more = (label, body) => `<details><summary>${esc(label)}</summary>${body}</details>`;
const legend = (items) => `<div class="legend">${items.map(([col, l, line]) => `<span><i class="${line ? 'ln' : ''}" style="background:${col}"></i>${esc(l)}</span>`).join('')}</div>`;

const tile = (k, v, sub) => `<div class="panel tile"><span>${esc(k)}</span><strong>${v}</strong><em>${sub}</em></div>`;
const W = 1000;
/** One pull: its header, sections and the links to them. Ids start with `pre`, so many pulls fit in one page. */
function boss(folder, pre) {
const read = (f) => JSON.parse(readFileSync(join(folder, f)));
const a = read('audit.json'), c = read('compare.json'), F = read('findings.json');
const me = a.me, T = me.T;
// ---------- charts (server-drawn SVG, tooltips by data-tip) ----------
const ticks = (max, step) => Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
function lineChart() {
  const H = 300, L = 48, R = 92, B = 28, P = 12;
  const long = T;
  const cut = (v) => v.slice(0, Math.ceil(long / 5));
  const topMed = cut(me.curve).map((_, i) => median(a.top.map((p) => p.curve[i])));
  const series = [['You', YOU, cut(me.curve)], ['Top 10 median', TOPC, topMed], [`#1 ${a.top[0].player}`, ONE, cut(a.top[0].curve)]];
  const max = Math.ceil(Math.max(...series.flatMap((s) => s[2]).filter(Boolean)) / 250) * 250;
  const x = (i) => L + (Math.min((i + 1) * 5, long) / long) * (W - L - R), y = (v) => P + (1 - v / max) * (H - P - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" data-line='${esc(JSON.stringify({ L, R, W, P, B, H, step: 5, long, series: series.map(([n, col, v]) => ({ n, col, v: v.map((z) => z && Math.round(z)) })) }))}' role="img" aria-label="Cumulative DPS over the fight">`;
  for (const v of ticks(max, 250)) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="ax e">${n0(v)}</text>`;
  for (const t of ticks(long, 20)) s += `<text x="${L + (t / long) * (W - L - R)}" y="${H - 8}" class="ax m">${t} s</text>`;
  const ends = series.map(([n, , v]) => ({ n: n.startsWith('#1') ? '#1' : n === 'You' ? 'You' : 'Top 10', v: v.at(-1), y: y(v.at(-1)) })).sort((p, q) => p.y - q.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16);
  for (const [, col, v] of series) s += `<polyline fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" points="${v.map((z, i) => (z == null ? '' : `${x(i).toFixed(1)},${y(z).toFixed(1)}`)).join(' ')}"/>`;
  for (const e of ends) s += `<text x="${W - R + 8}" y="${e.y + 4}" class="lb">${e.n} ${n0(e.v)}</text>`;
  return legend(series.map(([n, col]) => [col, n, 1])) + `<div class="plot">${s}<line class="cross" y1="${P}" y2="${H - B}"/></svg></div>`;
}

function timeline() {
  const L = 128, R = 12, row = 24;
  const x = (t) => L + (Math.max(0, Math.min(T, t)) / T) * (W - L - R);
  const bars = (list, col) => list.map((s) => [s.from, s.to, col, s.tip]);
  const spanOf = (re) => me.spans.filter((s) => re.test(s.name) && s.to > 0).map((s) => ({ from: s.from, to: s.to, tip: `${s.name}: ${n1(s.from)} to ${n1(s.to)} s` }));
  const cast = (n) => me.apl.rows.filter((r) => r.did === n);
  const off = (n) => me.casts.filter((k) => k.name === n);
  const lanes = [];
  lanes.push(['Target', me.segs.map((s, i) => [s.from, s.to, i % 2 ? '#3d3d4a' : '#2b2b34', `${s.target}: ${s.from} to ${s.to} s`, s.target])]);
  lanes.push(['Death Mark', me.marks.map((m) => [m.t, m.t + 6, m.lostToCap ? ONE : YOU, `Death Mark at ${m.t} s, ${m.cp} points: paid ${n0(m.paid)}${m.lostToCap ? `, ${n0(m.lostToCap)} lost to the cap` : ''}`])]);
  for (const n of ['Garrote', 'Rupture']) {
    const casts = cast(n);
    if (casts.length) lanes.push([n, casts.filter((k, i) => !(casts[i + 1] && casts[i + 1].t - k.t < 1.2)).map((k, i, all) => { const run = n === 'Garrote' ? 27 : 8 + 3 * (k.cp || 4); const to = Math.min(k.t + run, all[i + 1]?.t ?? T, T); return [k.t, to, TOPC, `${n} at ${k.t} s`]; })]);
  }
  const marks = (n) => cast(n).map((k) => ['dot', k.t, k.ok, `${n} at ${k.t} s, ${k.energy} energy, ${k.cp} points${k.ok ? '' : `. The APL wanted ${k.want === 'wait' ? 'to wait' : k.want}`}`]);
  for (const n of ['Hemorrhage', 'Shank', 'Ghostly Strike', 'Mutilate', 'Backstab', 'Sinister Strike', 'Eviscerate', 'Slice and Dice']) if (cast(n).length) lanes.push([n, marks(n)]);
  const cds = ['Major Frenzy Potion', 'Eureka!', 'Thistle Tea', 'Vanish', 'Preparation', 'Premeditation', 'Blood Fury', 'Berserking', 'Goblin Sapper Charge', 'Dense Dynamite', 'Sprint'].flatMap((n) => off(n).map((k) => ['press', k.t, n, `${n} at ${round(k.t)} s`]));
  lanes.push(['Cooldowns', cds]);
  const buffs = spanOf(/Frenzy Potion|Eureka|Holy Strength|Felstriker|Blood Fury|Berserking/);
  lanes.push(['Buffs and procs', bars(buffs, '#8a7bd1')]);
  lanes.push(['Windfury hits', me.wf.times.map((t) => ['dot', t, true, `Windfury at ${t} s`])]);
  lanes.push(['Not swinging', bars(me.away.filter((z) => z.s >= 0.5).map((z) => ({ from: z.from, to: z.to, tip: `No swing ${z.from} to ${z.to} s, raid at ${z.raid}% of its average` })), '#ff7070')]);
  lanes.push(['Idle, APL had a press', bars(me.apl.slow.filter((z) => z.s >= 0.8).map((z) => ({ from: z.from, to: z.from + z.s, tip: `${z.s} s idle from ${z.from} s at ${z.energy} energy. The APL wanted ${z.want}` })), '#ff7070')]);
  const H = lanes.length * row + 30;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Every press, buff and gap over the fight">`;
  for (const t of ticks(T, 10)) s += `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${H - 24}" class="grid"/>${t % 20 ? '' : `<text x="${x(t)}" y="${H - 8}" class="ax m">${t} s</text>`}`;
  lanes.forEach(([n, items], i) => {
    const y = i * row;
    s += `<text x="${L - 10}" y="${y + 16}" class="lane">${esc(n)}</text>`;
    for (const it of items) {
      if (it[0] === 'dot') s += `<g data-tip="${esc(it[3])}" tabindex="0"><rect x="${x(it[1]) - 5}" y="${y}" width="10" height="${row}" fill="transparent"/>${it[2] ? `<circle cx="${x(it[1])}" cy="${y + 12}" r="4" fill="${TOPC}"/>` : `<path d="M${x(it[1])} ${y + 5}l6 7-6 7-6-7z" fill="${ONE}"/>`}</g>`;
      else if (it[0] === 'press') s += `<g data-tip="${esc(it[3])}" tabindex="0"><rect x="${x(it[1]) - 5}" y="${y}" width="10" height="${row}" fill="transparent"/><rect x="${x(it[1]) - 1.5}" y="${y + 4}" width="3" height="16" rx="1.5" fill="#ededf0"/></g>`;
      else { const w = Math.max(2, x(it[1]) - x(it[0]) - 2); s += `<g data-tip="${esc(it[3])}" tabindex="0"><rect x="${x(it[0])}" y="${y + 5}" width="${w}" height="14" rx="3" fill="${it[2]}"/>${it[4] && w > 110 ? `<text x="${x(it[0]) + 8}" y="${y + 16}" class="in">${esc(it[4])}</text>` : ''}</g>`; }
    }
  });
  return `<div class="legend"><span><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="${TOPC}"/></svg>Matches the APL</span><span><svg width="14" height="14"><path d="M7 0l6 7-6 7-6-7z" fill="${ONE}"/></svg>Differs from the APL</span><span><i style="background:${YOU}"></i>Death Mark</span><span><i style="background:${ONE}"></i>Death Mark that hit its cap</span><span><i style="background:#ff7070"></i>Lost time</span></div><div class="plot wide">${s}</svg></div>`;
}

function markChart() {
  const H = 250, L = 48, R = 12, B = 44, P = 18;
  const top = median(a.top.filter((p) => p.marks.length).map((p) => sum(p.marks, (m) => m.paid) / p.marks.length));
  const max = Math.ceil(Math.max(top ?? 0, ...me.marks.map((m) => m.paid)) / 1000) * 1000;
  const y = (v) => P + (1 - v / max) * (H - P - B);
  const w = (W - L - R) / me.marks.length;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Damage of each Death Mark">`;
  for (const v of ticks(max, 1000)) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="ax e">${n0(v)}</text>`;
  me.marks.forEach((m, i) => {
    const cx = L + w * (i + 0.5), bw = Math.min(24, w - 8);
    s += `<g data-tip="${esc(`Pressed at ${m.t} s with ${m.cp} points: paid ${n0(m.paid)}. Direct hits ${n0(m.strikes)}, bleeds ${n0(m.bleeds)}, ${m.presses} presses inside${m.lostToCap ? `. ${n0(m.lostToCap)} lost to the cap` : ''}${m.up.length ? `. Up: ${m.up.join(', ')}` : ''}`)}" tabindex="0"><rect x="${cx - w / 2}" y="${P}" width="${w}" height="${H - P - B}" fill="transparent"/><path d="M${cx - bw / 2} ${y(0)}V${y(m.paid) + 4}q0-4 4-4h${bw - 8}q4 0 4 4V${y(0)}z" fill="${YOU}"/></g><text x="${cx}" y="${H - 26}" class="ax m">${m.t} s</text><text x="${cx}" y="${H - 10}" class="ax m dim">${m.cp} pts</text>`;
  });
  if (top) s += `<line x1="${L}" x2="${W - R}" y1="${y(top)}" y2="${y(top)}" stroke="${TOPC}" stroke-width="2"/><text x="${L + 6}" y="${y(top) - 7}" class="lb">Top 10 average ${n0(top)}</text>`;
  return `<div class="plot">${s}</svg></div>`;
}

function abilityBars() {
  const rows = a.abilities.filter((r) => Math.max(r.me, r.top) >= 7).slice(0, 12);
  const L = 168, R = 60, row = 38, H = rows.length * row, max = Math.max(...rows.flatMap((r) => [r.me, r.top]));
  const w = (v) => (v / max) * (W - L - R);
  const simOf = new Map(c.rows.map((r) => [r.name, r.sim?.dps]));
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="DPS by ability">`;
  rows.forEach((r, i) => {
    const y = i * row;
    s += `<g data-tip="${esc(`${r.name}: you ${n1(r.me)}, top 10 average ${n1(r.top)}${simOf.get(r.name) != null ? `, sim of your setup ${n1(simOf.get(r.name))}` : ''}`)}" tabindex="0"><rect x="0" y="${y}" width="${W}" height="${row}" fill="transparent"/><text x="${L - 10}" y="${y + 22}" class="lane">${esc(r.name)}</text><rect x="${L}" y="${y + 6}" width="${Math.max(1, w(r.me))}" height="11" rx="3" fill="${YOU}"/><rect x="${L}" y="${y + 19}" width="${Math.max(1, w(r.top))}" height="11" rx="3" fill="${TOPC}"/><text x="${L + w(r.me) + 6}" y="${y + 15}" class="ax">${n0(r.me)}</text><text x="${L + w(r.top) + 6}" y="${y + 28}" class="ax">${n0(r.top)}</text></g>`;
  });
  return legend([[YOU, 'You'], [TOPC, 'Top 10 average']]) + `<div class="plot">${s}</svg></div>`;
}

// A strip per measure: the top parses' range, their median, and you.
function strips(groups) {
  return a.metrics.filter((m) => groups.includes(m.group) && m.me != null && m.top != null).map((m) => {
    const lo = Math.min(m.low, m.me), hi = Math.max(m.high, m.me), span = hi - lo || 1;
    const p = (v) => 4 + (92 * (v - lo)) / span;
    const worse = m.good === 'up' ? m.me < m.low : m.good === 'down' ? m.me > m.high : false;
    const better = m.good === 'up' ? m.me > m.high : m.good === 'down' ? m.me < m.low : false;
    const mark = worse ? `<b class="bad">Worse than all ${a.top.length}</b>` : better ? `<b class="good">Better than all ${a.top.length}</b>` : '';
    return `<div class="strip"><div class="sn">${esc(m.name)}</div><div class="track" data-tip="${esc(`${m.name}: you ${n1(m.me)}, top median ${n1(m.top)}, top range ${n1(m.low)} to ${n1(m.high)}`)}" tabindex="0"><i class="range" style="left:${p(m.low)}%;width:${p(m.high) - p(m.low)}%"></i><i class="med" style="left:${p(m.top)}%"></i><i class="you" style="left:${p(m.me)}%"></i></div><div class="sv"><strong>${n1(m.me)}</strong> <span>vs ${n1(m.top)}</span>${mark}</div></div>`;
  }).join('');
}
const stripKey = `<div class="legend"><span><i class="k-you"></i>You</span><span><i class="ln" style="background:${TOPC};width:3px;height:14px"></i>Top 10 median</span><span><i style="background:#33333f;width:26px"></i>Top 10 range</span></div>`;

// ---------- sections ----------
const by = (w) => F.findings.filter((f) => f.who === w).sort((p, q) => q.dps - p.dps);
const tot = (w) => Math.round(sum(by(w), (f) => f.dps));
const card = (f) => `<article class="panel find by-${f.who}"><header><h3>${esc(f.title)}</h3><div class="val"><strong>${f.dps ? `${n1(f.dps)} DPS` : 'To test'}</strong><span>${esc(f.basis ?? '')}</span></div></header><p>${esc(f.evidence)}</p>${f.fix ? `<p class="fix"><strong>Fix:</strong> ${esc(f.fix)}</p>` : ''}</article>`;
const group = (w, title) => (by(w).length ? `<h3 class="gh"><span class="dot ${w}"></span>${title}<em>about ${tot(w)} DPS</em></h3><div class="cards">${by(w).map(card).join('')}</div>` : '');
const goal = a.goal.rogue;
const date = new Date(a.start).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
const url = `https://forever.warcraftlogs.com/reports/${a.code}?fight=${me.fight}&type=damage-done&source=${me.sourceID}`;

const ids = [['fixes', 'What to fix'], ['note', 'For your raid leader'], ['curve', 'DPS over time'], ['rotation', 'Rotation'], ['marks', 'Death Marks'], ['uptime', 'Cooldowns and uptime'], ['hits', 'Hits and crits'], ['raid', 'Raid buffs and debuffs'], ['consumables', 'Consumables'], ['gear', 'Gear and talents'], ['avoid', "Don't copy"], ['method', 'Method']];
const nav = ids;
const html = [];
html.push(`<header class="hero"><p class="eyebrow">Rogue Raid Audit · ${esc(a.zone ?? '')} · ${date}</p><h1>${esc(me.boss)}</h1><p class="sub">${esc(me.player)}, ${esc(me.build)} build, ${n1(T)} s ${me.kill ? 'kill' : 'wipe'}. <a href="${url}" rel="noreferrer">Open the log</a></p><div class="rule"></div>
<div class="tiles">${tile('Your DPS', n0(me.dps), a.percent != null ? `${a.percent}th percentile` : '')}${tile('#1 Rogue', n0(goal.dps), `${esc(goal.name)}, ${goal.T} s`)}${tile('Gap to #1', n0(goal.dps - me.dps), `${round((100 * (goal.dps - me.dps)) / me.dps, 0)}% more needed`)}${tile('Your setup in the sim', n0(c.base), `Middle 90%: ${n0(c.spread.p5)} to ${n0(c.spread.p95)}`)}</div></header>`);
html.push(`<section class="panel verdict"><h2>${esc(F.headline)}</h2><p>${esc(F.verdict)}</p></section>`);
html.push(section(pre + 'fixes', 'What to fix', 'Ordered by how much DPS each one is worth. “Sim” values come from WoWSims on your own gear. “Estimate” values are worked out from the log.', group('you', 'You') + group('raid', 'Your raid') + group('fight', 'The fight') + group('luck', 'Luck, nothing to fix') + (F.test?.length ? `<h3 class="gh">Worth testing</h3>${F.test.map((t) => `<div class="callout">${esc(t)}</div>`).join('')}` : '') + `<h3 class="gh"><span class="dot good"></span>Already right</h3><ul class="good">${F.good.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`));
if (F.raidNote) html.push(section(pre + 'note', 'For your raid leader', 'Ready to paste in Discord.', `<div class="panel pad"><pre>${esc(F.raidNote)}</pre><button type="button" class="copy">Copy</button></div>`));
html.push(section(pre + 'curve', 'DPS over time', 'Average DPS from the pull to each moment.', `<div class="panel pad">${lineChart()}</div>`));
html.push(section(pre + 'rotation', 'Rotation against the WoWSims APL', `Each press is compared with what the APL’s priority list wanted at that moment, given your energy, combo points, bleeds and cooldowns. You matched ${me.apl.okPct}%; the top 10 matched ${n1(median(a.top.map((p) => p.apl.okPct)))}% (median). A mismatch isn’t always a mistake: the APL assumes one target that never moves.`,
  `<div class="panel pad">${timeline()}</div><div class="panel pad">${stripKey}${strips(['Execution'])}</div>${more('Every press that differs', table(['Time', 'You', 'APL', 'Energy', 'Points', 'Garrote left', 'Rupture left', 'Mark ready in'], me.apl.rows.filter((r) => !r.ok).map((r) => [`${r.t} s`, esc(r.did), esc(r.want === 'wait' ? 'Wait' : r.want), r.energy, r.cp, `${r.remaining.garrote} s`, `${r.remaining.rupture} s`, `${r.markIn} s`])))}${more('Every idle stretch', table(['From', 'Length', 'APL wanted', 'You then pressed', 'Energy', 'Raid DPS, % of average'], me.apl.slow.map((r) => [`${r.from} s`, `${r.s} s`, esc(r.want), esc(r.then), r.energy, `${r.raid}%`])))}`));
if (me.marks.length) html.push(section(pre + 'marks', 'Death Marks', `Your average payout was ${n0(sum(me.marks, (m) => m.paid) / me.marks.length)}. A Mark stores a share of what you do for 6 s, so weak ones follow a dropped bleed, few presses or no crits.`, `<div class="panel pad">${markChart()}</div><div class="panel pad">${stripKey}${strips(['Death Mark', 'Bleeds'])}</div>${more('Every Death Mark', table(['Time', 'Late by', 'Points', 'Paid', 'Lost to cap', 'Direct hits', 'Bleeds', 'Presses', 'Special crits', 'Up during it'], me.marks.map((m, i) => [`${m.t} s`, `${a.dm[i].late} s`, m.cp, n0(m.paid), n0(m.lostToCap), n0(m.strikes), n0(m.bleeds), m.presses, m.crits, esc(m.up.join(', ') || '–')])))}`));
html.push(section(pre + 'uptime', 'Cooldowns and melee uptime', `You were swinging ${me.meleePct}% of the fight (top median ${n1(median(a.top.map((p) => p.meleePct)))}%).`,
  table(['Off the global cooldown', 'You', 'Top 10 using it', 'Top first use (median)', 'APL first wanted'], a.used.filter((u) => u.using >= 2 || u.me.length).map((u) => [esc(u.name), u.me.length ? u.me.map((t) => `${round(t)} s`).join(', ') : '<b class="bad">Not used</b>', `${u.using} of ${a.top.length}`, u.firstMedian != null ? `${u.firstMedian} s` : '–', (() => { const o = me.apl.offSummary.find((x) => x.name === u.name); return o ? `${o.firstWanted} s` : '–'; })()]))
  + `<h3 class="gh">Time out of melee</h3>${table(['From', 'To', 'Lost', 'Raid DPS, % of average'], me.away.filter((z) => z.s >= 0.5).map((z) => [`${z.from} s`, `${z.to} s`, `${n1(z.s)} s`, `${z.raid}%`]))}`));
html.push(section(pre + 'hits', 'Hits and crits', `The sim plays your exact gear and buffs 30,000 times. Abilities below the sim lost damage to fewer hits, fewer crits or smaller hits.`,
  `<div class="panel pad">${abilityBars()}</div>${table(['Ability', 'Gap to sim', 'From count', 'From crits', 'From size', 'Average hit, you / sim', 'Average crit, you / sim', 'Crit %, you / sim'], c.rows.filter((r) => r.sim && Math.max(r.me.dps, r.sim.dps) >= 7).map((r) => [esc(r.name), `<b class="${r.gap < -10 ? 'bad' : r.gap > 0 ? 'good' : ''}">${n1(r.gap)}</b>`, n1(r.fromCount), n1(r.fromCrit), n1(r.fromSize), `${n0(r.me.hit)} / ${n0(r.sim.hit)}`, r.me.crit || r.sim.crit ? `${n0(r.me.crit)} / ${n0(r.sim.crit)}` : '–', r.sim.critPct ? `${n1(r.me.critPct)} / ${n1(r.sim.critPct)}` : '–']))}<div class="panel pad">${stripKey}${strips(['Hits'])}</div>`));
const debRows = (d) => d.rows.map((r) => { const late = r.me && r.topAfter != null && r.me.fullAfter > r.topAfter + 3; const low = (r.me?.up ?? 0) < r.topUp - 12; return [esc(r.name === 'Sunder Armor' ? 'Sunder Armor (5 stacks)' : r.name), r.me ? `${late ? '<b class="bad">' : ''}${n1(r.me.fullAfter)} s${late ? '</b>' : ''}` : '–', r.topAfter != null ? `${r.topAfter} s` : '–', `${low ? '<b class="bad">' : ''}${r.me?.up ?? 0}%${low ? '</b>' : ''}`, `${r.topUp}%`, esc(r.me?.by ?? '–'), `${r.using} of ${r.of}`]; });
html.push(section(pre + 'raid', 'Raid buffs and debuffs', 'Seconds count from your first hit on that enemy. Uptime counts only the seconds you were hitting it.',
  a.debuffs.map((d) => `<h3 class="gh">${esc(d.target)}<em>lowest armor (${n0(d.floor)}) ${n1(Math.max(0, d.armorFull - d.first))} s after your first hit, top median ${n1(d.topFullAfter)} s</em></h3>${table(['Debuff', 'On after, you', 'Top median', 'Uptime, you', 'Top median', 'Applied by', 'Top 10 using it'], debRows(d))}`).join('')
  + `<h3 class="gh">Totems and attack power</h3>${table(['Moment', 'What changed'], [...a.wf.totems.drops.filter((d) => /Windfury|Totemic Call|Grace|Strength/.test(d.name)).map((d) => [d.t, `${esc(d.name)} (${esc(d.by)})`]), ...me.apSteps.slice(1).map((s, i) => [s[0], `Your attack power went from ${n0(me.apSteps[i][1])} to ${n0(s[1])}`])].sort((p, q) => p[0] - q[0]).map(([t, w]) => [`${t} s`, w]), 'left')}`
  + table(['Windfury', 'You', 'Top 10 median'], [['Hits per minute', n1((60 * me.wf.n) / T), n1(a.wf.rate)], ...a.wf.totems.far.map((x) => [`Your distance from the totem, ${x.from} to ${x.to} s`, `${x.median} yd (at most ${x.max})`, '–'])])));
const cons = a.auras.filter((x) => !x.raid && (x.using >= 2 || x.me)), rb = a.auras.filter((x) => x.raid && (x.using >= 2 || x.me));
const yes = (v) => (v ? '<b class="good">✓ Yes</b>' : '<b class="bad">✕ No</b>');
// Scorpok and R.O.I.D.S. don't stack and share a one hour cooldown: say which was up, and if none was, whether one could have been.
const LANDS = { 'Strike of the Scorpok': 'Ground Scorpok Assay', 'Rage of Ages': 'R.O.I.D.S.' };
const vd = (re) => c.variants.find((v) => re.test(v.name))?.diff, z = a.zanza, lost = z?.losses?.at(-1);
const landsUp = z?.up ?? null;
const landsBox = z ? (() => {
  const S = vd(/(add Ground Scorpok Assay|Ground Scorpok Assay for)/), R = vd(/add R\.O\.I\.D\.S\./), had = -(vd(/no (Ground Scorpok Assay|R\.O\.I\.D\.S\.)/) ?? 0);
  const ago = lost ? ` Your last one, ${lost.buff}, was lost ${lost.death ? 'when you died ' : ''}${Math.max(1, Math.round(z.at - lost.to))} minutes before this pull.` : '';
  const [title, tone, text] = landsUp === 'R.O.I.D.S.' ? ['R.O.I.D.S. was up', 'good', `Worth ${n1(had)} DPS here. Ground Scorpok Assay would give ${n1(S)} DPS more. The two don’t stack, so R.O.I.D.S. is the right pick once your Scorpoks are used.`]
    : landsUp ? ['Ground Scorpok Assay was up', 'good', `Worth ${n1(had)} DPS here, the best of the Blasted Lands buffs.`]
    : z.ready === 'yes' ? ['Neither Scorpok nor R.O.I.D.S. was up', 'bad', `Ground Scorpok Assay is worth ${n1(S)} DPS here, and R.O.I.D.S. ${n1(R)} if your Scorpoks are used.${ago} The shared one hour cooldown was over, so either could have been up.`]
    : ['Neither Scorpok nor R.O.I.D.S. could be up', '', `${ago.trim()} They share a one hour cooldown, and you had used one ${z.minutesSince[0] === z.minutesSince[1] ? Math.round(z.minutesSince[0]) : `${Math.round(z.minutesSince[0])} to ${Math.round(z.minutesSince[1])}`} minutes before the pull${z.ready === 'maybe' ? ', so it was only just ending' : ''}. Not a mistake on this pull. Scorpok would have been worth ${n1(S)} DPS.`];
  return `<div class="panel pad lands"><h3 class="${tone}">${title}</h3><p>${esc(text)}</p></div>`;
})() : '';
const slay = me.spans.filter((s) => /Slaying/.test(s.name));
html.push(section(pre + 'consumables', 'Consumables', `Stones: you had ${esc(a.stones.me.join(' and '))}. Most common in the top 10: ${esc(a.stones.top[0][0].replace(' + ', ' and '))} (${a.stones.top[0][1]} of ${a.top.length}).${slay.length ? ` ${esc(slay[0].name)} was up until ${n1(slay[0].to)} s.` : ''}`,
  `${landsBox}<div class="two">${table(['Up at the pull', 'You', 'Top 10'], cons.map((x) => [esc(LANDS[x.name] ?? x.name), !x.me && landsUp && LANDS[x.name] ? `<span class="alt">${esc(landsUp)} instead</span>` : yes(x.me), `${x.using} of ${a.top.length}`]))}${table(['Raid buff at the pull', 'You', 'Top 10'], rb.map((x) => [esc(x.name), yes(x.me), `${x.using} of ${a.top.length}`]))}</div><h3 class="gh">What each is worth on this fight</h3>${table(['Change', 'DPS'], c.variants.filter((v) => /^(consumable|raid)/.test(v.name)).sort((p, q) => q.diff - p.diff).map((v) => [esc(v.name.replace(/^\w+: /, '').replace(/^./, (z) => z.toUpperCase())), `<b class="${v.diff > 0.8 ? 'good' : ''}">${v.diff > 0 ? '+' : ''}${n1(v.diff)}</b>`]))}`));
html.push(section(pre + 'gear', 'Gear and talents', '', `${F.gear?.length ? `<ul class="plain">${F.gear.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}<h3 class="gh">Simmed changes</h3>${table(['Swap', 'DPS'], c.variants.filter((v) => /^(gear|talents)/.test(v.name)).sort((p, q) => q.diff - p.diff).map((v) => [esc(v.name.replace(/^gear: /, '').replace(/^talents: /, 'Talents: ')), `<b class="${v.diff > 0.8 ? 'good' : v.diff < -5 ? 'bad' : ''}">${v.diff > 0 ? '+' : ''}${n1(v.diff)}</b>`]))}${more('Your gear beside the top 10', table(['Slot', 'You', 'Item level, you / top', 'Top 10, most worn'], a.gear.map((g) => [esc(g.slot), esc(g.me), `${g.ilvl ?? '–'} / ${g.topIlvl ?? '–'}`, g.top.map(([n, k]) => `${esc(n)} (${k})`).join(', ')]), 'left'))}${more('Talents that differ from the most common top build', table(['Talent', 'You', 'Top 10: rank (parses)'], a.talents.map((t) => [esc(t.name), t.me, esc(t.top)])))}`));
html.push(section(pre + 'avoid', 'Don’t copy from the top parses', '', `<div class="cards">${F.avoid.map((x) => `<article class="panel find"><h3>${esc(x.what)}</h3><p>${esc(x.why)}</p></article>`).join('')}</div>`));
html.push(section(pre + 'method', 'Method and limits', '', `<ul class="plain"><li>Compared with the top ${a.top.length} Rogue parses on this boss (${a.builds.map(([b, n]) => `${n} ${esc(b)}`).join(', ')}; you play ${esc(me.build)}), places ${a.top[0].place} to ${a.top.at(-1).place} of the Warcraft Logs Rogue ranking on ${new Date(a.made).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. Top parses also carry good luck, so a difference from them is a question the sim answers.</li><li>WoWSims ${esc(a.wowsims)}, its current default Rogue APL, your logged gear, talents and consumables, ${n0(T)} s, one target that never moves. It can’t model target swaps, leaps or downtime, so its ${n0(c.base)} DPS is a ceiling for average luck, not a target you missed.</li><li>Battle Shout, Leader of the Pack and Moonkin Aura don’t show in logs unless they change during the fight. Attack power is used to spot missing ones; a missing crit aura can’t be seen.</li><li>#1 of any class on this boss: ${esc(a.goal.anyone.name)}, ${esc(a.goal.anyone.spec)} ${esc(a.goal.anyone.cls)}, ${n0(a.goal.anyone.dps)} DPS.</li></ul>${more('Top 10 used here', table(['Player', 'DPS', 'Length', 'APL match', 'Melee uptime', 'Average Mark'], a.top.map((p) => [`<a href="https://forever.warcraftlogs.com/reports/${p.report}?fight=${p.fight}" rel="noreferrer">${p.place}. ${esc(p.player)}</a>`, n0(p.dps), `${n0(p.T)} s`, `${p.apl.okPct}%`, `${p.meleePct}%`, n0(sum(p.marks, (m) => m.paid) / Math.max(1, p.marks.length))])))}`));

return { a, F, me, pre, html: html.join('\n'), nav: nav.filter(([id]) => html.some((h) => h.startsWith(`<section id="${pre}${id}"`))).map(([id, l]) => [pre + id, l]) };
}

// ---------- the page: one pull, or a night of them ----------
const isNight = existsSync(join(dir, 'night.json'));
const night = isNight ? JSON.parse(readFileSync(join(dir, 'night.json'))) : null;
const N = isNight && existsSync(join(dir, 'night-findings.json')) ? JSON.parse(readFileSync(join(dir, 'night-findings.json'))) : null;
const pulls = isNight ? night.pulls.filter((p) => !p.error) : [{ dir, fight: 0 }];
const missing = pulls.filter((p) => !existsSync(join(p.dir, 'findings.json')));
if (missing.length) throw new Error(`write findings.json first for: ${missing.map((p) => p.name ?? p.dir).join(', ')}`);
const B = pulls.map((p) => ({ ...boss(p.dir, isNight ? `f${p.fight}-` : ''), key: `f${p.fight}`, pull: p }));
const last = B[0].a;
// Warcraft Logs' own colors for a percentile, so the numbers read the same as there. The number itself is always shown.
const tier = (p) => (p == null ? '#8e8e9a' : p >= 100 ? '#e5cc80' : p >= 99 ? '#e268a8' : p >= 95 ? '#ff8a1f' : p >= 75 ? '#b56cf5' : p >= 50 ? '#4a9bff' : p >= 25 ? '#3fd63f' : '#a4a4b0');
const pct = (p) => (p == null ? '–' : Math.floor(p));
const label = (b) => { const same = B.filter((x) => x.me.boss === b.me.boss); return b.me.boss + (same.length > 1 ? ` (${b.me.kill ? 'kill' : 'attempt'}, #${b.me.fight})` : b.me.kill ? '' : ' (attempt)'); };
const views = [];
if (isNight) {
  const total = B.reduce((n, b) => n + b.me.T, 0);
  const avg = B.reduce((n, b) => n + (b.a.percent ?? 0), 0) / B.length;
  const day = new Date(night.start).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  const sumOf = (b, w) => Math.round(sum(b.F.findings.filter((f) => f.who === w), (f) => f.dps ?? 0));
  const rows = B.map((b) => [`<a href="#${b.key}">${esc(label(b))}</a>`, `<b class="tier" style="--t:${tier(b.a.percent)}">${pct(b.a.percent)}</b>`, n0(b.me.dps), n0(b.a.goal.rogue.dps), `${Math.round((100 * b.me.dps) / b.a.goal.rogue.dps)}%`, sumOf(b, 'you'), sumOf(b, 'raid'), sumOf(b, 'luck'), esc(b.F.findings.filter((f) => f.who === 'you').sort((p, q) => q.dps - p.dps)[0]?.title ?? '–')]);
  const item = (f) => `<article class="panel find by-${f.who ?? 'you'}"><header><h3>${esc(f.title)}</h3><div class="val"><strong>${esc(f.value ?? '')}</strong></div></header><p>${esc(f.evidence)}</p>${f.fix ? `<p class="fix"><strong>Fix:</strong> ${esc(f.fix)}</p>` : ''}</article>`;
  const grp = (w, t) => { const g = (N?.patterns ?? []).filter((f) => (f.who ?? 'you') === w); return g.length ? `<h3 class="gh"><span class="dot ${w}"></span>${t}</h3><div class="cards">${g.map(item).join('')}</div>` : ''; };
  const nav = [['all-table', 'Every boss'], ...(N?.patterns?.length ? [['all-patterns', 'What repeats']] : []), ...(N?.good?.length ? [['all-good', 'Already right']] : []), ...(N?.raidNote ? [['all-note', 'For your raid leader']] : [])];
  views.push({ key: 'all', nav, html: `<header class="hero"><p class="eyebrow">Rogue Raid Audit · ${esc(night.zone ?? '')} · ${day}</p><h1>${esc(N?.title ?? night.title)}</h1><p class="sub">${esc(night.player)}, ${B.length} ${B.every((b) => b.me.kill) ? 'kills' : 'pulls'}, ${Math.round(total / 60)} minutes of fighting. <a href="https://forever.warcraftlogs.com/reports/${night.code}" rel="noreferrer">Open the log</a></p><div class="rule"></div><div class="tiles">${tile('Average percentile', n1(Math.round(avg * 10) / 10), `Best ${pct(Math.max(...B.map((b) => b.a.percent ?? 0)))}, worst ${pct(Math.min(...B.map((b) => b.a.percent ?? 100)))}`)}${tile('Bosses at 99 or better', B.filter((b) => b.a.percent >= 99).length, `of ${B.length}`)}${tile('Closest to #1', `${Math.max(...B.map((b) => Math.round((100 * b.me.dps) / b.a.goal.rogue.dps)))}%`, esc([...B].sort((x, y) => y.me.dps / y.a.goal.rogue.dps - x.me.dps / x.a.goal.rogue.dps)[0].me.boss))}</div></header>${N ? `<section class="panel verdict"><h2>${esc(N.headline)}</h2><p>${esc(N.verdict)}</p></section>` : ''}`
    + section('all-table', 'Every boss', 'DPS you, your raid and luck left behind on each. Pick a boss for its full audit.', table(['Boss', 'Percentile', 'DPS', '#1 Rogue', 'Of #1', 'You', 'Raid', 'Luck', 'Your biggest fix'], rows, 'bosses'))
    + (N?.patterns?.length ? section('all-patterns', 'What repeats', 'Habits that cost you on more than one boss, so fixing one pays off all night.', grp('you', 'You') + grp('raid', 'Your raid')) : '')
    + (N?.good?.length ? section('all-good', 'Already right', '', `<ul class="good">${N.good.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`) : '')
    + (N?.raidNote ? section('all-note', 'For your raid leader', 'The whole night, ready to paste in Discord.', `<div class="panel pad"><pre>${esc(N.raidNote)}</pre><button type="button" class="copy">Copy</button></div>`) : '') });
}
views.push(...B.map((b) => ({ key: b.key, nav: b.nav, html: b.html })));
const picker = isNight ? `<nav class="picker" aria-label="Bosses"><a href="#all" data-go="all"><span>All bosses</span></a>${B.map((b) => `<a href="#${b.key}" data-go="${b.key}" title="${esc(label(b))}"><span>${esc(label(b).replace(/, [^(]*/, (x) => (x.endsWith(' ') ? ' ' : '')))}</span><b class="tier" style="--t:${tier(b.a.percent)}"><i class="sr">percentile </i>${pct(b.a.percent)}</b></a>`).join('')}</nav>` : '';
const heading = isNight ? `${N?.title ?? night.title} audit, ${B[0].me.player}` : `${B[0].me.boss} audit, ${B[0].me.player}`;

const style = `${font('Archivo', 'archivo-var-latin.woff2', 900, 'font-stretch:68% 80%;')}${font('Literata', 'literata-var-latin.woff2', '400 700')}${font('Source Sans 3', 'source-sans-var-latin.woff2', '400 700')}${font('IBM Plex Mono', 'plex-mono-500-latin.woff2', 500)}
:root{color-scheme:dark;${tokens}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:calc(var(--picker,0px) + 16px)}body{margin:0;background:var(--bg);color:var(--prose-ink);font:16px/1.6 "Source Sans 3",system-ui,sans-serif}
a{color:var(--accent)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.shell{display:grid;grid-template-columns:var(--rail-w) minmax(0,1fr)}
.rail{position:sticky;top:0;height:100vh;padding:22px 18px;border-right:1px solid var(--line);background:linear-gradient(var(--rail-a),var(--rail-b));overflow:auto}
.brand{display:flex;gap:10px;align-items:center;margin-bottom:26px}.brand img{width:30px;height:30px}.brand b{display:block;font:900 16px/1 "Archivo",sans-serif;font-stretch:72%;color:var(--ink)}.brand span{font-size:10.5px;font-weight:600;letter-spacing:.07em;color:var(--faint)}
.rail a{display:block;padding:7px 10px;border-radius:8px;color:var(--mute);text-decoration:none;font-size:14px}.rail a:hover{background:var(--panel);color:var(--ink)}
main{padding:44px clamp(16px,4vw,56px) 90px;max-width:1180px;width:100%}
.eyebrow{margin:0 0 10px;font-size:13px;color:var(--faint)}h1{font:900 clamp(44px,7vw,88px)/.9 "Archivo",sans-serif;font-stretch:68%;text-transform:uppercase;color:var(--ink);margin:0;text-wrap:balance}.sub{color:var(--lede-ink);font-size:18px;margin:14px 0 18px}.rule{height:4px;width:220px;background:linear-gradient(90deg,var(--accent),transparent);margin-bottom:26px}
h2{font:700 clamp(25px,3vw,34px)/1.15 "Literata",Georgia,serif;letter-spacing:-.012em;color:var(--ink);margin:0 0 10px}section{margin-top:58px}.lede{max-width:78ch;margin:0 0 18px;color:var(--lede-ink)}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px}.pad{padding:18px;margin-bottom:16px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.tile{padding:14px 16px}.tile span{display:block;font-size:13.5px;color:var(--mute)}.tile strong{display:block;font:600 32px/1.2 "Source Sans 3",sans-serif;color:var(--ink)}.tile em{font-style:normal;font-size:13.5px;color:var(--faint)}.tile:first-child strong{color:var(--accent)}
.verdict{margin-top:26px;padding:22px 24px;box-shadow:var(--glow)}.verdict h2{color:var(--accent)}.verdict p{margin:0;max-width:80ch;font-size:17px;color:var(--lede-ink)}
.gh{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;font:600 20px/1.25 "Literata",serif;color:var(--ink);margin:30px 0 12px}.gh em{font:400 14.5px "Source Sans 3",sans-serif;color:var(--faint)}
.dot{width:10px;height:10px;border-radius:50%;background:var(--faint)}.dot.you{background:var(--accent)}.dot.raid{background:var(--sky)}.dot.good{background:var(--venom)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:12px}.find{padding:16px 18px}.find header{display:flex;justify-content:space-between;gap:16px;align-items:start}.find h3{font:600 17.5px/1.3 "Literata",serif;color:var(--ink);margin:0}.find p{margin:9px 0 0;font-size:15px}.find .fix{color:var(--ink)}.fix strong{color:var(--venom)}.val{text-align:right;white-space:nowrap}.val strong{display:block;color:var(--accent);font-size:17px;line-height:1.25}.val span{font-size:12.5px;color:var(--faint)}.find.by-raid .val strong{color:var(--sky)}.find.by-luck .val strong{color:var(--mute)}
ul.good,ul.plain{margin:0;padding-left:20px;max-width:86ch}ul.good li::marker{content:"✓  ";color:var(--venom)}li{margin:6px 0}
.callout{border-left:2px solid var(--sky);background:rgba(var(--sky-rgb),.07);border-radius:0 8px 8px 0;padding:10px 14px;max-width:88ch;font-size:15px}
.scroll{overflow-x:auto;margin-bottom:16px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}table{border-collapse:collapse;width:100%;font-size:14.5px;font-variant-numeric:tabular-nums}th{font-weight:600;font-size:13px;color:var(--mute);text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:bottom}td{padding:8px 14px;border-bottom:1px solid rgba(255,255,255,.05)}tr:last-child td{border-bottom:0}td:first-child{color:var(--ink)}.r{text-align:right}table.left .r{text-align:left}
b.bad{color:var(--bad);font-weight:600}b.good{color:var(--venom);font-weight:600}.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:12px;align-items:start}
pre{margin:0 0 14px;white-space:pre-wrap;font:15px/1.6 "Source Sans 3",sans-serif;color:var(--ink)}button{font:600 14px "Source Sans 3",sans-serif;min-height:36px;padding:0 16px;border:0;border-radius:8px;background:var(--accent);color:#0b0b0d;cursor:pointer}[hidden]{display:none!important}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.picker{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:5px;margin:0 0 34px;padding:9px 0;background:var(--bg);border-bottom:1px solid var(--line)}.picker a{position:relative;flex:none;display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:0 8px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--prose-ink);font-size:13px;white-space:nowrap;text-decoration:none}.picker .tier{font-size:13px}.picker a:hover{background:var(--panel2);color:var(--ink)}.picker a[aria-current]{border-color:var(--accent);color:var(--ink);background:color-mix(in srgb,var(--accent) 10%,var(--panel))}.shell:has(.picker) main{padding-top:20px}.tier{color:var(--t);font:500 14px "IBM Plex Mono",monospace}.bosses td:last-child,.bosses th:last-child{text-align:left}.bosses td:first-child{white-space:nowrap}details{margin:0 0 12px}summary{cursor:pointer;color:var(--accent);padding:6px 0;font-size:15px}
.legend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13.5px;color:var(--mute);margin-bottom:12px}.legend span{display:inline-flex;align-items:center;gap:7px}.legend i{width:12px;height:12px;border-radius:3px;display:inline-block}.legend i.ln{height:3px;width:18px}.legend i.k-you{border-radius:50%;background:${YOU}}
.plot{overflow-x:auto}.chart{display:block;width:100%;min-width:640px;height:auto}.wide .chart{min-width:900px}.grid{stroke:rgba(255,255,255,.07)}.ax{fill:var(--faint);font-size:12.5px}.dim{fill:var(--dim)}.m{text-anchor:middle}.e{text-anchor:end}.lb{fill:var(--ink);font-size:13px;font-weight:600}.lane{fill:var(--prose-ink);font-size:12.5px;text-anchor:end}.in{fill:var(--ink);font-size:11.5px}.cross{stroke:rgba(255,255,255,.4);visibility:hidden}[data-tip]:hover rect:not([fill=transparent]),[data-tip]:hover path,[data-tip]:hover circle{filter:brightness(1.25)}
.strip{display:grid;grid-template-columns:minmax(150px,290px) minmax(120px,1fr) minmax(150px,210px);gap:14px;align-items:center;padding:7px 0;border-top:1px solid rgba(255,255,255,.05);font-size:14.5px}.track{position:relative;height:22px}.track:before{content:"";position:absolute;inset:10px 0;background:rgba(255,255,255,.05)}.range{position:absolute;top:6px;height:10px;border-radius:5px;background:#33333f}.med{position:absolute;top:3px;height:16px;width:3px;margin-left:-1px;background:${TOPC};border-radius:2px}.track .you{position:absolute;top:5px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:${YOU};box-shadow:0 0 0 2px var(--panel)}.sv{font-variant-numeric:tabular-nums}.sv strong{color:var(--ink)}.sv span{color:var(--faint)}.sv b{display:block;font-size:12.5px;line-height:1.3}
#tip{position:fixed;z-index:9;max-width:300px;padding:9px 12px;background:var(--surface-pop);border:1px solid rgba(255,255,255,.16);border-radius:9px;box-shadow:var(--tip-shadow);font-size:13.5px;line-height:1.45;color:var(--ink);pointer-events:none;visibility:hidden}#tip div{display:flex;gap:8px;align-items:center}#tip i{width:14px;height:3px;border-radius:2px}#tip span{color:var(--mute)}
footer{margin-top:70px;padding-top:18px;border-top:1px solid var(--line);font-size:13.5px;color:var(--faint)}
.lands{margin:0 0 16px}.lands h3{margin:0 0 4px}.lands h3.good{color:var(--venom)}.lands h3.bad{color:#ff8a80}.lands p{margin:0;max-width:72ch}.alt{color:var(--mute)}.for{margin:0 0 18px;color:var(--mute)}/* Little room: one row of bosses that scrolls sideways. */@media(max-width:900px),(max-height:620px){.picker{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}.picker a{min-height:40px}}@media(max-width:900px){.picker{margin-inline:calc(-1*clamp(16px,4vw,56px));padding-inline:clamp(16px,4vw,56px)}.shell{display:block}.rail{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:14px 16px}.brand{margin-bottom:10px}.rail nav{display:flex;overflow-x:auto}.rail a{white-space:nowrap}main{padding-top:28px}.strip{grid-template-columns:1fr auto}.track{grid-column:1/-1;grid-row:2}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}@media print{.rail,.picker{display:none}.shell{display:block}}`;
const script = `for(const cp of document.querySelectorAll('.copy'))cp.addEventListener('click',async()=>{const el=cp.previousElementSibling;try{await navigator.clipboard.writeText(el.textContent);cp.textContent='Copied'}catch{getSelection().selectAllChildren(el);cp.textContent='Selected, press Ctrl+C'}setTimeout(()=>{cp.textContent='Copy'},2500)});
// The address names the boss (#f45) or a section of one (#f45-raid), so links and the back button work.
const views=[...document.querySelectorAll('[data-view]')];if(document.querySelector('.picker')){const pk=document.querySelector('.picker');new ResizeObserver(()=>document.documentElement.style.setProperty('--picker',pk.offsetHeight+'px')).observe(pk);document.documentElement.style.setProperty('--picker',pk.offsetHeight+'px');const go=()=>{const h=decodeURIComponent(location.hash.slice(1)),key=(h.match(/^(all|f\\d+)/)||[])[1]||'all';for(const v of views)v.hidden=v.dataset.view!==key;for(const l of document.querySelectorAll('.picker a')){const on=l.dataset.go===key;on?l.setAttribute('aria-current','page'):l.removeAttribute('aria-current');if(on)pk.scrollTo({left:l.offsetLeft-(pk.clientWidth-l.offsetWidth)/2,behavior:'instant'})}const at=h!==key&&document.getElementById(h);if(at)at.scrollIntoView();else scrollTo({top:0,behavior:'instant'})};addEventListener('hashchange',go);go()}const tip=document.getElementById('tip');const place=(x,y)=>{const r=tip.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(innerWidth-r.width-8,x+14))+'px';tip.style.top=Math.max(8,y+16+r.height>innerHeight?y-r.height-12:y+16)+'px'};const hide=()=>{tip.style.visibility='hidden'};
for(const el of document.querySelectorAll('[data-tip]')){const show=(x,y)=>{tip.textContent=el.dataset.tip;tip.style.visibility='visible';place(x,y)};el.addEventListener('pointermove',e=>show(e.clientX,e.clientY));el.addEventListener('pointerleave',hide);el.addEventListener('focus',()=>{const r=el.getBoundingClientRect();show(r.left,r.bottom)});el.addEventListener('blur',hide)}
for(const svg of document.querySelectorAll('[data-line]')){const d=JSON.parse(svg.dataset.line),c=svg.querySelector('.cross');svg.addEventListener('pointermove',e=>{const r=svg.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*d.W;const i=Math.max(0,Math.min(d.series[0].v.length-1,Math.round((px-d.L)/(d.W-d.L-d.R)*d.long/d.step)-1));const at=Math.min((i+1)*d.step,d.long),x=d.L+at/d.long*(d.W-d.L-d.R);c.setAttribute('x1',x);c.setAttribute('x2',x);c.style.visibility='visible';tip.textContent='';const h=document.createElement('strong');h.textContent=at+' s';tip.append(h);for(const s of d.series){const row=document.createElement('div'),k=document.createElement('i'),v=document.createElement('strong'),n=document.createElement('span');k.style.background=s.col;v.textContent=s.v[i]==null?'–':s.v[i].toLocaleString('en-US');n.textContent=s.n;row.append(k,v,n);tip.append(row)}tip.style.visibility='visible';place(e.clientX,e.clientY)});svg.addEventListener('pointerleave',()=>{hide();c.style.visibility='hidden'})}`;
const side = views.map((v) => `<nav aria-label="Sections" data-view="${v.key}"${v === views[0] ? '' : ' hidden'}>${v.nav.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}</nav>`).join('');
const body = views.map((v) => `<div class="view" data-view="${v.key}"${v === views[0] ? '' : ' hidden'}>${v.html}</div>`).join('\n');
writeFileSync(join(dir, 'report.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(heading)} · Rogue Handbook</title><link rel="icon" href="data:image/png;base64,${b64('public/favicon-32x32.png')}"><style>${style}</style></head><body><div class="shell"><aside class="rail"><div class="brand"><img alt="" src="data:image/webp;base64,${b64('src/assets/icon-rogue.webp')}"><div><b>ROGUE HANDBOOK</b><span>THE COMFY WIZARD</span></div></div>${side}</aside><main>${picker}${B[0].me.player === 'Comfy Wizard' ? '' : `<p class="for">This report is written to ${esc(B[0].me.player)}: “you” means ${esc(B[0].me.player)}.</p>`}${body}<footer>Made from Warcraft Logs data and WoWSims Forever ${esc(last.wowsims)}.</footer></main></div><div id="tip" role="status"></div><script>${script}</script></body></html>`);
console.log(join(dir, 'report.html'));
