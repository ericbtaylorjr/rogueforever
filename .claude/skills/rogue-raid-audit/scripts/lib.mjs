/** Rogue Raid Audit: reads one Rogue's pull from Warcraft Logs into plain numbers. Used by audit.mjs. */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const { query, rateLimit } = await import(pathToFileURL(join(process.env.WCL_DIR ?? join(homedir(), 'dev/wcl'), 'wcl.mjs')).href);

export const round = (x, d = 1) => (x == null || Number.isNaN(x) || !Number.isFinite(x) ? null : Number(x.toFixed(d)));
export const sum = (xs, f = (x) => x) => xs.reduce((n, x) => n + (f(x) ?? 0), 0);
export const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null;
};
const base = (n) => (n ?? '?').replace(/ \(Rank \d+\)$/, '');
const AVOID = new Set([0, 7, 8, 10, 14]); // miss, dodge, parry, immune, resist

// Rogue presses, by the ids the WoWSims APL uses. cd in seconds; gcd false = off the global cooldown.
export const SPELLS = {
  11290: { name: 'Garrote', cost: 50 }, 16511: { name: 'Hemorrhage', cost: 35 }, 1329549: { name: 'Shank', cost: 5, cd: 10 },
  1325758: { name: 'Death Mark', cost: 25, cd: 10, finisher: true }, 11275: { name: 'Rupture', cost: 25, finisher: true },
  11300: { name: 'Eviscerate', cost: 35, finisher: true }, 6774: { name: 'Slice and Dice', cost: 25, finisher: true },
  11198: { name: 'Expose Armor', cost: 25, finisher: true }, 14278: { name: 'Ghostly Strike', cost: 40, cd: 20 },
  11269: { name: 'Ambush', cost: 60 }, 11281: { name: 'Backstab', cost: 60 }, 1241584: { name: 'Mutilate', cost: 60 }, 11294: { name: 'Sinister Strike', cost: 45 },
  14183: { name: 'Premeditation', cost: 0, cd: 120, gcd: false }, 1857: { name: 'Vanish', cost: 0, cd: 300, gcd: false },
  14185: { name: 'Preparation', cost: 0, cd: 600, gcd: false }, 14177: { name: 'Cold Blood', cost: 0, cd: 180, gcd: false },
  13877: { name: 'Blade Flurry', cost: 25, cd: 120 }, 13750: { name: 'Adrenaline Rush', cost: 0, cd: 300, gcd: false },
  1259812: { name: 'Eureka!', cost: 0, cd: 120, gcd: false }, 20572: { name: 'Blood Fury', cost: 0, cd: 120, gcd: false }, 1259799: { name: 'Berserking', cost: 0, cd: 180, gcd: false },
  7676: { name: 'Thistle Tea', cost: 0, cd: 300, gcd: false }, potion: { name: 'Offensive potion', cost: 0, cd: 120, gcd: false },
};
// Preparation resets these (talents_subtlety.go registerPreparation).
export const PREP_RESETS = ['Cold Blood', 'Premeditation', 'Vanish', 'Ghostly Strike', 'Blade Flurry', 'Adrenaline Rush', 'Shank'];
export const REGEN = 10;
export const GCD = 1;
const GCD_NAMES = new Set(Object.values(SPELLS).filter((s) => s.gcd !== false).map((s) => s.name));
const AOE = /Sapper|Dynamite|Grenade|Dragonbreath|Blade Flurry/;
const PHYSICAL_HIT = /^(Melee|Hemorrhage|Shank|Ghostly Strike|Eviscerate|Backstab|Ambush|Mutilate|Sinister Strike|Windfury Totem)$/;
const ARMOR_K = 5500; // 400 + 85 x 60 (WoWSims EV-0256 reads armor the same way).
export const throughArmor = (a) => 1 - a / (a + ARMOR_K);

export async function events(code, fight, args) {
  const out = [];
  for (let from = fight.startTime; ;) {
    const e = (await query(`{reportData{report(code:"${code}"){e:events(fightIDs:[${fight.id}],startTime:${from},endTime:${fight.endTime + 1},${args},limit:10000){data nextPageTimestamp}}}}`)).reportData.report.e;
    out.push(...e.data);
    if (!e.nextPageTimestamp) return out;
    from = e.nextPageTimestamp;
  }
}

/** Everything the audit needs from one pull of one Rogue. */
export async function readPull({ report, fightID, player, sourceID }) {
  const ask = `{reportData{report(code:"${report}"){masterData{actors{id name type subType petOwner gameID} abilities{gameID name}}
    fights(fightIDs:[${fightID}]){id name encounterID difficulty kill startTime endTime friendlyPlayers bossPercentage}}}}`;
  let head = (await query(ask)).reportData.report;
  // Warcraft Logs answers with an empty report while one is still uploading, and the client keeps that answer: ask again.
  if (!head.masterData?.actors || !head.fights?.[0]) head = (await query(ask, {}, { fresh: true })).reportData.report;
  if (!head.masterData?.actors || !head.fights?.[0]) throw new Error(`${report}#${fightID} is not readable yet: is the log still uploading?`);
  const fight = head.fights[0];
  const actors = new Map(head.masterData.actors.map((a) => [a.id, a]));
  const names = new Map(head.masterData.abilities.map((a) => [a.gameID, base(a.name)]));
  const me = head.masterData.actors.find((a) => a.type === 'Player' && a.subType === 'Rogue' && (sourceID ? a.id === sourceID : a.name === player) && fight.friendlyPlayers.includes(a.id));
  if (!me) throw new Error(`no Rogue ${player ?? sourceID} in ${report}#${fightID}`);
  const f = `fightIDs:[${fightID}]`;
  const s = `${f},sourceID:${me.id}`;
  const r = (await query(`{reportData{report(code:"${report}"){
    ci:events(${s},dataType:CombatantInfo,limit:10){data} cast:events(${s},dataType:Casts,limit:10000,includeResources:true){data}
    res:events(${s},dataType:Resources,limit:10000){data} buf:events(${f},targetID:${me.id},dataType:Buffs,limit:10000){data}
    done:table(${f},dataType:DamageDone) deaths:events(${f},dataType:Deaths,limit:100){data}
    raid:graph(${f},startTime:${fight.startTime},endTime:${fight.endTime},dataType:DamageDone)}}}`)).reportData.report;
  const support = `dataType:Casts,filterExpression:"type = 'cast' and ability.name in ('Windfury Totem','Grace of Air Totem','Strength of Earth Totem','Battle Shout','Gift of Arthas','Curse of Recklessness','Totemic Recall','Tranquil Air Totem')"`;
  const [dmg, deb, sup] = await Promise.all([
    events(report, fight, `sourceID:${me.id},dataType:DamageDone,includeResources:true`), events(report, fight, 'hostilityType:Enemies,dataType:Debuffs'), events(report, fight, support)]);
  return measure({ r, dmg, deb, sup, fight, actors, names, me, report });
}

function measure({ r, dmg, deb, sup, fight, actors, names, me, report }) {
  const T = (fight.endTime - fight.startTime) / 1000;
  const at = (e) => (e.timestamp - fight.startTime) / 1000;
  const unit = (e) => `${e.targetID}.${e.targetInstance ?? 1}`;
  const unitName = (u) => { const [id, n] = u.split('.'); return (actors.get(+id)?.name ?? '?') + (n === '1' ? '' : ` ${n}`); };
  const ci = r.ci.data[0] ?? {};
  const hits = dmg.map((e) => ({
    t: at(e), id: e.abilityGameID, name: e.sourceID === me.id ? names.get(e.abilityGameID) ?? '?' : 'Pet', u: unit(e), amount: e.amount + (e.absorbed ?? 0),
    type: e.hitType, tick: !!e.tick, aoe: !!e.isAoE, armor: e.resourceActor === 2 ? e.armor : null,
  }));
  const total = sum(hits, (h) => h.amount);

  // ---- presses, energy and combo points ----
  const res = (e, type) => e.classResources?.find((c) => c.type === type);
  const missed = (id, t) => hits.some((h) => h.id === id && !h.tick && AVOID.has(h.type) && Math.abs(h.t - t) < 0.08);
  const casts = r.cast.data.filter((e) => e.type === 'cast' && e.abilityGameID !== 1 && e.sourceID === me.id).map((e) => {
    const raw = names.get(e.abilityGameID) ?? String(e.abilityGameID);
    const name = raw === 'Restore Energy' ? 'Thistle Tea' : raw;
    return { t: at(e), id: e.abilityGameID, name, u: unit(e), gcd: GCD_NAMES.has(name), energy: res(e, 3)?.amount ?? null, max: res(e, 3)?.max ?? null, cost: res(e, 3)?.cost ?? 0, logCP: res(e, 4)?.amount ?? null, ap: e.attackPower ?? null, missed: missed(e.abilityGameID, at(e)) };
  });
  const gains = r.res.data.filter((e) => e.resourceChangeType === 3).map((e) => ({ t: at(e), n: e.resourceChange, waste: e.waste ?? 0, from: names.get(e.abilityGameID) }));
  const cpGains = r.res.data.filter((e) => e.resourceChangeType === 4).map((e) => ({ t: at(e), n: e.resourceChange, waste: e.waste ?? 0, from: names.get(e.abilityGameID) }));
  const finisher = (c) => Object.values(SPELLS).some((x) => x.finisher && x.name === c.name);
  const max = median(casts.map((c) => c.max)) ?? 100;
  // Combo points: the log states them on landed finishers only. Points placed before the pull are read back from the first one.
  const spend = casts.filter((c) => finisher(c) && c.logCP != null).map((c) => ({ t: c.t, spend: true }));
  const firstFin = casts.find((c) => finisher(c) && c.logCP != null);
  const start = firstFin ? Math.max(0, firstFin.logCP - sum(cpGains.filter((g) => g.t < firstFin.t - 0.005), (g) => g.n - g.waste)) : 0;
  const cpSteps = [...spend, ...cpGains].sort((a, b) => a.t - b.t || (a.spend ? -1 : 1));
  const cpAt = (t) => {
    let cp = start;
    for (const x of cpSteps) { if (x.t >= t - 0.004) break; cp = x.spend ? 0 : Math.min(5, cp + x.n); }
    return cp;
  };
  const bar = casts.filter((c) => c.energy != null);
  // Energy between two presses, read back from the later one, which the log states exactly.
  const energyAt = (t) => {
    const next = bar.find((c) => c.t >= t);
    if (!next) { const last = bar.at(-1); return last ? Math.min(max, last.energy - (last.missed ? 0 : last.cost) + REGEN * (t - last.t)) : max; }
    if (next === bar[0]) return max;
    return Math.max(0, Math.min(max, next.energy - REGEN * (next.t - t) - sum(gains.filter((g) => g.t >= t && g.t < next.t), (g) => g.n - g.waste)));
  };
  for (const c of casts) c.cp = c.logCP ?? cpAt(c.t);
  // What each press really took from the bar (the log prints the cost before talents): median over clean pairs of presses.
  const took = {};
  for (let i = 1; i < bar.length; i++) {
    const a = bar[i - 1], b = bar[i];
    if (a.missed || !a.cost || b.energy >= b.max - 1 || b.t - a.t > 6 || r.buf.data.some((e) => e.type === 'removebuff' && /Boot Knife|Poised|Eureka/.test(names.get(e.abilityGameID)) && at(e) >= a.t - 0.05 && at(e) <= a.t + (/Eureka/.test(names.get(e.abilityGameID)) ? 8 : 0.05))) continue;
    (took[a.name] ??= []).push(a.energy + sum(gains.filter((g) => g.t >= a.t && g.t < b.t), (g) => g.n - g.waste) + REGEN * (b.t - a.t) - b.energy);
  }
  const costs = Object.fromEntries(Object.entries(took).map(([n, xs]) => [n, Math.max(0, 5 * Math.round(median(xs) / 5))]).filter(([n]) => took[n].length > 1));
  let capped = 0;
  const cappedAt = [];
  for (let i = 1; i < bar.length; i++) {
    const a = bar[i - 1], b = bar[i];
    if (b.energy < b.max - 0.5) continue;
    const lost = Math.max(0, a.energy - (a.missed ? 0 : a.cost) + sum(gains.filter((g) => g.t > a.t && g.t <= b.t), (g) => g.n - g.waste) + REGEN * (b.t - a.t) - b.max);
    if (lost > 1) { capped += lost; cappedAt.push({ from: round(a.t), to: round(b.t), lost: round(lost, 0) }); }
  }
  const wasted = gains.filter((g) => g.waste > 0).map((g) => ({ t: round(g.t), from: g.from === 'Restore Energy' ? 'Thistle Tea' : g.from, lost: g.waste }));

  // ---- auras on the Rogue ----
  const pull = (ci.auras ?? []).map((a) => ({ id: a.ability, name: base(a.name), by: actors.get(a.source)?.name }));
  const spans = [];
  const open = new Map(pull.map((a) => [a.id, { t: 0, name: a.name, by: a.by }]));
  for (const e of r.buf.data) {
    const o = open.get(e.abilityGameID);
    const name = names.get(e.abilityGameID) ?? String(e.abilityGameID);
    if (e.type === 'applybuff') { if (!o) open.set(e.abilityGameID, { t: at(e), name, by: actors.get(e.sourceID)?.name }); }
    else if (e.type === 'removebuff') { spans.push({ id: e.abilityGameID, name, from: o?.t ?? 0, to: at(e), by: o?.by ?? actors.get(e.sourceID)?.name }); open.delete(e.abilityGameID); }
  }
  for (const [id, o] of open) spans.push({ id, name: o.name, from: o.t, to: T, by: o.by, end: true });
  const auraAt = (id, t) => spans.find((a) => a.id === id && a.from <= t - 0.004 && a.to >= t - 0.004);

  // ---- debuffs on enemies ----
  const dspans = new Map();
  const dopen = new Map();
  const put = (k, x) => { if (!dspans.has(k)) dspans.set(k, []); dspans.get(k).push(x); };
  for (const e of deb) {
    const name = names.get(e.abilityGameID) ?? String(e.abilityGameID);
    const mine = e.sourceID === me.id;
    const u = unit(e);
    const k = `${e.abilityGameID}|${u}|${e.sourceID}`;
    const o = dopen.get(k);
    const close = () => put(`${name}|${u}`, { from: o.t, to: at(e), stacks: o.stacks, by: actors.get(actors.get(e.sourceID)?.petOwner ?? e.sourceID)?.name, mine, cast: o.cast });
    if (e.type === 'applydebuff') { if (o) close(); dopen.set(k, { t: at(e), stacks: 1, cast: at(e), name, u, mine, src: e.sourceID }); }
    else if (e.type === 'refreshdebuff') { if (o) close(); dopen.set(k, { t: o ? at(e) : 0, stacks: o?.stacks ?? 1, cast: at(e), name, u, mine, src: e.sourceID, refresh: true }); }
    else if (/debuffstack$/.test(e.type)) { if (o) close(); dopen.set(k, { t: at(e), stacks: e.stack ?? (o?.stacks ?? 1) + 1, cast: at(e), name, u, mine, src: e.sourceID }); }
    else if (e.type === 'removedebuff') { if (o) close(); else put(`${name}|${u}`, { from: 0, to: at(e), stacks: 1, by: actors.get(e.sourceID)?.name, mine, cast: 0 }); dopen.delete(k); }
  }
  for (const o of dopen.values()) put(`${o.name}|${o.u}`, { from: o.t, to: T, stacks: o.stacks, by: actors.get(actors.get(o.src)?.petOwner ?? o.src)?.name, mine: o.mine, cast: o.cast, end: true });
  const debuff = (name, u) => dspans.get(`${name}|${u}`) ?? [];
  // How long the Rogue's own bleeds run: the longest one that ended by itself.
  const DUR = { Garrote: 27, Rupture: 20, Hemorrhage: 15 };
  for (const n of Object.keys(DUR)) {
    const ran = [...dspans].filter(([k]) => k.startsWith(`${n}|`)).flatMap(([, d]) => d.filter((x) => x.mine && !x.end && x.from > 0 && !d.some((y) => y.mine && Math.abs(y.from - x.to) < 0.01)).map((x) => x.to - x.cast));
    if (ran.length) DUR[n] = Math.max(...ran);
  }
  const myDebuff = (name, u, t) => debuff(name, u).find((x) => x.mine && x.from <= t - 0.004 && x.to > t);
  const myRemaining = (name, u, t) => {
    const d = myDebuff(name, u, t);
    if (!d) return 0;
    const later = debuff(name, u).filter((x) => x.mine && x.from >= d.from);
    let end = d.to; // follow back-to-back refreshes only as far as this application would have run
    const natural = !later.some((x) => Math.abs(x.from - d.to) < 0.01) && !d.end;
    if (!natural) end = d.cast + DUR[name];
    return Math.max(0, end - t);
  };

  // ---- which enemy, when ----
  const direct = hits.filter((h) => !h.tick && !h.aoe && !AOE.test(h.name) && PHYSICAL_HIT.test(h.name));
  const segs = [];
  for (const h of direct) { const l = segs.at(-1); if (l && l.u === h.u) { l.to = h.t; l.n++; } else segs.push({ u: h.u, target: unitName(h.u), from: h.t, to: h.t, n: 1 }); }
  const units = [...new Set(direct.map((h) => h.u))].map((u) => ({ u, n: direct.filter((h) => h.u === u).length })).filter((x) => x.n >= Math.max(4, 0.04 * direct.length)).map((x) => x.u);
  const secs = new Map();
  for (const h of direct) secs.set(`${Math.floor(h.t)}|${h.u}`, { u: h.u, t: h.t });
  const KEY = ['Sunder Armor', 'Expose Armor', 'Faerie Fire', 'Curse of Recklessness', 'Gift of Arthas', 'Curse of the Elements', "Hunter's Mark", 'Stormstrike', "Blackhand's Breadth", 'Judgement of the Crusader', 'Judgement of Wisdom', 'Armor Shatter', 'Puncture Armor', 'Expose Weakness', 'Hemorrhage'];
  const targets = units.map((u) => {
    const first = direct.find((h) => h.u === u).t;
    const mineSecs = [...secs.values()].filter((x) => x.u === u);
    const arm = hits.filter((h) => h.u === u && h.armor != null).map((h) => [round(h.t), h.armor]);
    const steps = arm.filter((a, i) => !i || a[1] !== arm[i - 1][1]);
    const floor = Math.min(...arm.map((a) => a[1]));
    const debuffs = Object.fromEntries(KEY.map((n) => {
      const d = debuff(n, u);
      if (!d.length) return [n, null];
      const firstUp = Math.min(...d.map((x) => x.from));
      const full = n === 'Sunder Armor' ? d.filter((x) => x.stacks >= 5).map((x) => x.from) : [firstUp];
      return [n, {
        firstUp: round(firstUp), after: round(Math.max(0, firstUp - first)), full: full.length ? round(Math.min(...full)) : null, fullAfter: full.length ? round(Math.max(0, Math.min(...full) - first)) : null,
        up: round((100 * mineSecs.filter((s) => d.some((x) => x.from <= s.t && x.to >= s.t)).length) / mineSecs.length, 0),
        by: [...new Set(d.map((x) => x.by))].join(', '),
      }];
    }));
    // Damage the missing armor debuffs cost: every weapon hit rescaled to the lowest armor this enemy reached.
    const lostRows = hits.filter((h) => h.u === u && h.armor != null && PHYSICAL_HIT.test(h.name) && !h.tick);
    const lost = sum(lostRows, (h) => h.amount * (throughArmor(floor) / throughArmor(h.armor) - 1));
    const at = (t) => steps.filter((x) => x[0] <= t).at(-1)?.[1];
    return { target: unitName(u), first: round(first), secs: mineSecs.length, share: round((100 * sum(hits.filter((h) => h.u === u), (h) => h.amount)) / total, 0), armorSteps: steps, armorFloor: floor, armorFull: steps.find((x) => x[1] === floor)?.[0], armorLost: round(lost, 0), armorAt5: at(first + 5), debuffs, myBleeds: Object.fromEntries(['Garrote', 'Rupture'].map((n) => [n, round((100 * mineSecs.filter((s) => myDebuff(n, u, s.t)).length) / mineSecs.length, 0)])) };
  });

  // ---- abilities ----
  const abilities = {};
  for (const h of hits) {
    const k = h.name;
    const a = (abilities[k] ??= { hits: [], crits: [], avoid: 0, n: 0, total: 0, tick: h.tick });
    a.n++; a.total += h.amount;
    if (AVOID.has(h.type)) a.avoid++; else (h.type === 2 ? a.crits : a.hits).push(h.amount);
  }
  const mean = (xs) => (xs.length ? round(sum(xs) / xs.length, 0) : null);
  const ability = Object.fromEntries(Object.entries(abilities).sort((a, b) => b[1].total - a[1].total).map(([k, a]) => [k, {
    dps: round(a.total / T, 1), share: round((100 * a.total) / total), n: a.n, casts: casts.filter((c) => c.name === k).length || null, landed: a.hits.length + a.crits.length,
    hit: mean(a.hits), crit: mean(a.crits), critPct: round((100 * a.crits.length) / Math.max(1, a.hits.length + a.crits.length)), avoidPct: round((100 * a.avoid) / a.n), avg: mean([...a.hits, ...a.crits]),
  }]));
  const white = hits.filter((h) => h.id === 1);
  const pctOf = (f) => round((100 * white.filter(f).length) / Math.max(1, white.length));
  const table = { crit: pctOf((h) => h.type === 2), glance: pctOf((h) => h.type === 6), miss: pctOf((h) => h.type === 0), dodge: pctOf((h) => h.type === 7), parry: pctOf((h) => h.type === 8), hit: pctOf((h) => h.type === 1) };

  // ---- melee uptime: time with no swing past what the slower gap between two swings explains ----
  const SWING = 1.9;
  const times = [0, ...white.map((h) => h.t), T];
  const away = [];
  for (let i = 1; i < times.length; i++) { const g = times[i] - times[i - 1]; const free = i === 1 ? 0.3 : SWING; if (g > free + 0.2) away.push({ from: round(times[i - 1] + (i === 1 ? 0 : free)), to: round(times[i]), s: round(g - free, 2) }); }
  const step = (r.raid?.data?.series ?? []).find((x) => x.name === 'Total' || x.id === 'Total');
  const raidShare = (from, to) => {
    if (!step) return null;
    const w = step.pointInterval / 1000;
    const rows = step.data.map((v, i) => [i * w, v]);
    const inside = rows.filter(([t]) => t >= from - w && t <= to + w / 2);
    return round((100 * sum(inside, (x) => x[1]) / Math.max(1, inside.length)) / (sum(rows, (x) => x[1]) / rows.length), 0);
  };
  for (const a of away) a.raid = raidShare(a.from, a.to);

  // ---- Death Marks ----
  const marks = casts.filter((c) => c.name === 'Death Mark').map((c) => {
    const pay = hits.find((h) => h.name === 'Death Mark' && h.tick && h.t > c.t + 5 && h.t < c.t + 7.5);
    const end = (pay?.t ?? c.t + 6) - 0.005;
    const inside = hits.filter((h) => h.t > c.t && h.t < end && h.u === c.u && h.name !== 'Death Mark');
    const bleeds = inside.filter((h) => h.tick && /Garrote|Rupture/.test(h.name));
    const strikes = inside.filter((h) => !h.tick && /^(Melee|Hemorrhage|Shank|Ghostly Strike|Eviscerate|Backstab|Ambush|Mutilate|Sinister Strike|Garrote)$/.test(h.name));
    const stored = 0.12 * c.cp * (sum(strikes, (h) => h.amount) + 2 * sum(bleeds, (h) => h.amount));
    return {
      t: round(c.t), cp: c.cp, energy: c.energy, target: unitName(c.u), missed: c.missed, paid: pay?.amount ?? 0, strikes: round(sum(strikes, (h) => h.amount), 0), bleeds: round(sum(bleeds, (h) => h.amount), 0), stored: round(stored, 0), ratio: round((pay?.amount ?? 0) / Math.max(1, stored), 2),
      presses: casts.filter((x) => x.gcd && x.t > c.t && x.t <= c.t + 6).length, builders: casts.filter((x) => /Hemorrhage|Shank|Ghostly/.test(x.name) && x.t > c.t && x.t <= c.t + 6).length,
      crits: strikes.filter((h) => h.type === 2 && h.id !== 1).length, white: strikes.filter((h) => h.id === 1 && h.amount).length,
      up: [...new Set(spans.filter((a) => /Potion|Eureka|Blood Fury|Berserking|Holy Strength|Felstriker|Elune|Adrenaline/.test(a.name) && !a.name.includes('Slaying') && a.from < c.t + 6 && a.to > c.t).map((a) => a.name))],
      bothBleeds: ['Garrote', 'Rupture'].filter((n) => myDebuff(n, c.u, c.t + 0.1)).join('+') || 'none',
    };
  });

  // Coup de Grace multiplies every payout, so the usual payout / stored ratio is it; a lower ratio means the cap was hit.
  const ratios = marks.filter((m) => m.paid && m.stored > 200).map((m) => m.ratio).sort((a, b) => a - b);
  const coup = ratios.length ? ratios[Math.floor(ratios.length * 0.7)] : 1.2;
  for (const m of marks) { m.lostToCap = m.paid && m.ratio < coup - 0.04 ? round(m.stored * coup - m.paid, 0) : 0; }
  const support = sup.map((e) => ({ t: round(at(e)), name: names.get(e.abilityGameID), by: actors.get(e.sourceID)?.name })).filter((x) => x.t <= T);

  // ---- attack power steps: how totems, shouts and potions show when the log lists no aura ----
  const ap = casts.filter((c) => c.ap);
  const apSteps = ap.filter((c, i) => !i || c.ap !== ap[i - 1].ap).map((c) => [round(c.t), c.ap]);
  const gearOK = (ci.gear ?? []).filter((g) => g.id);
  const done = r.done.data.entries;
  return {
    report, fight: fight.id, boss: fight.name, encounterID: fight.encounterID, difficulty: fight.difficulty, kill: fight.kill, player: me.name, sourceID: me.id, T: round(T, 1), dps: round(total / T, 1), total,
    raidDps: round(sum(done, (d) => d.total) / T, 0), rank: done.map((d) => ({ name: d.name, cls: d.type, spec: (d.icon ?? '').split('-')[1] ?? '', dps: round(d.total / T, 0) })).sort((a, b) => b.dps - a.dps),
    raid: fight.friendlyPlayers.map((i) => ({ name: actors.get(i)?.name, cls: actors.get(i)?.subType })),
    ilvl: round(median(gearOK.filter((g) => g.itemLevel > 1 && g !== ci.gear[18]).map((g) => g.itemLevel))), stats: { agi: ci.agility, str: ci.strength, crit: ci.critMelee, haste: ci.hasteMelee },
    gear: (ci.gear ?? []).map((g) => ({ id: g.id, enchant: g.permanentEnchant, temp: g.temporaryEnchant, ilvl: g.itemLevel, icon: g.icon })), talents: (ci.talentTree ?? []).map((t) => [t.nodeID, t.rank]),
    build: marks.length ? 'Death Mark' : casts.some((c) => c.name === 'Mutilate') ? 'Mutilate' : casts.some((c) => c.name === 'Backstab') ? 'Backstab' : 'other',
    max, casts: casts.map((c) => ({ ...c, t: round(c.t, 2), target: unitName(c.u), raidShare: undefined })), pull, spans: spans.map((x) => ({ ...x, from: round(x.from, 2), to: round(x.to, 2) })),
    capped: round(capped, 0), cappedAt, wasted, cpWaste: sum(cpGains, (g) => g.waste), ability, table, white: { n: white.length, perMin: round((60 * white.length) / T) }, wf: { n: hits.filter((h) => h.name === 'Windfury Totem').length, times: hits.filter((h) => h.name === 'Windfury Totem').map((h) => round(h.t)) },
    away, meleePct: round(100 * (1 - sum(away, (a) => a.s) / T)), firstHit: round(hits[0]?.t), segs: segs.filter((x) => x.n > 1 || segs.length < 12).map((x) => ({ target: x.target, from: round(x.from), to: round(x.to), n: x.n })), targets, marks, coup, apSteps, support, costs,
    deaths: r.deaths.data.filter((d) => d.targetID === me.id).map((d) => round(at(d))), raidDeaths: r.deaths.data.filter((d) => actors.get(d.targetID)?.type === 'Player').map((d) => ({ t: round(at(d)), name: actors.get(d.targetID).name })),
    raidGraph: step ? { every: step.pointInterval / 1000, data: step.data.map((v) => Math.round(v)) } : null, hits: hits.map((h) => [round(h.t, 2), h.name, h.amount, h.type, h.tick ? 1 : 0, unitName(h.u)]),
    // Live lookups for the APL replay; not written to disk.
    live: { costs, energyAt, cpAt, auraAt, myRemaining, myDebuff, casts, T, unitName, raidShare },
  };
}

/** Folder ending: nothing for the default player, the name for anyone else, so two players' reports never share a folder. */
export const owner = (player) => (player === 'Comfy Wizard' ? '' : `-${player.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
