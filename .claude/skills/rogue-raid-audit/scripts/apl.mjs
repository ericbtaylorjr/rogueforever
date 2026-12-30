/**
 * Replays a pull against the WoWSims Rogue APL (ui/specs/rogue/dps/apls/default.apl.json of the checkout), read as data:
 * at every moment a global cooldown was free, which press the APL's priority list wanted and what the Rogue did.
 * An APL value this file doesn't know stops the run, so an APL change can't be misread silently.
 */
import { readFileSync } from 'node:fs';
import { GCD, PREP_RESETS, REGEN, SPELLS, round, sum } from './lib.mjs';

const num = (v) => (v === 'true' ? true : v === 'false' ? false : v.endsWith('ms') ? parseFloat(v) / 1000 : v.endsWith('m') ? parseFloat(v) * 60 : parseFloat(v));
const spellKey = (id) => id.spellId ?? id.itemId ?? (/OffensivePotion/.test(id.otherId ?? '') ? 'potion' : id.otherId);
const RACIAL_NAMES = /^(Eureka!|Blood Fury|Berserking)$/;
const POTIONS = /Frenzy Potion|Mighty Rage|Potion of (Beast|Demon|Elemental)/;

export function replay(p, { aplPath, trees, vars = {} }) {
  const apl = JSON.parse(readFileSync(aplPath, 'utf8'));
  const { costs, energyAt, cpAt, auraAt, myRemaining, myDebuff, casts, T } = p.live;
  const defs = new Map(apl.valueVariables.map((v) => [v.name, v.value]));
  for (const [k, v] of Object.entries(vars)) { if (!defs.has(k)) throw new Error(`the APL has no variable ${k}`); defs.set(k, { const: { val: String(v) } }); }
  const ranks = new Map(p.talents);
  const all = trees.flatMap((t) => t.talents);
  const talent = (id, rank = 1) => all.some((t) => t.spells.includes(id) && (ranks.get(t.id) ?? 0) >= rank);
  const isTalent = (id) => all.some((t) => t.spells.includes(id));
  const nameOf = (key) => SPELLS[key]?.name;
  const pressed = new Set(casts.map((c) => c.name));
  const RACIAL = new Set([1259812, 20572, 1259799]);
  const known = (key) => (RACIAL.has(key) ? pressed.has(nameOf(key)) : pressed.has(nameOf(key)) ? true : isTalent(key) ? talent(key) : key === 7676 || key === 'potion' ? true : [1329549, 11290, 11275, 11300, 6774, 11198, 11269, 11281, 11294, 1857].includes(key));
  const match = (key) => (key === 'potion' ? (c) => POTIONS.test(c.name) : (c) => c.name === nameOf(key));
  // Presses before the pull, seen as an aura that was already up.
  const early = { Premeditation: p.pull.some((a) => a.name === 'Premeditation') || p.spans.some((a) => a.name === 'Premeditation' && a.from === 0) ? -2 : null };
  const ready = (key, t) => {
    const cd = SPELLS[key]?.cd;
    if (!cd) return 0;
    const n = nameOf(key);
    let last = casts.filter((c) => match(key)(c) && c.t < t - 0.004).at(-1)?.t ?? early[n] ?? null;
    if (last == null) return 0;
    if (last + cd <= t + 0.08) return 0; // the server allows a cooldown press this early
    if (PREP_RESETS.includes(n) && casts.some((c) => c.name === 'Preparation' && c.t > last && c.t < t)) return 0;
    return Math.max(0, last + cd - t);
  };
  const cost = (key, t) => {
    const s = SPELLS[key];
    let c = costs[s?.name] ?? s?.cost ?? 0;
    if (s?.finisher && auraAt(1329285, t)) c -= 10; // Boot Knife's discount on the next finisher
    return c;
  };
  const DEBUFFS = { 11290: 'Garrote', 11275: 'Rupture', 16511: 'Hemorrhage', 1325758: 'Death Mark' };

  function evaluator(t, u) {
    const E = energyAt(t), cp = cpAt(t);
    const memo = new Map();
    const id = (x) => x.spellId?.spellId ?? x.auraId?.spellId ?? x.talentId?.spellId;
    const ev = (v) => {
      const [k, x] = Object.entries(v).find(([n]) => n !== 'uuid');
      switch (k) {
        case 'const': return num(x.val);
        case 'variableRef': { if (!memo.has(x.name)) { if (!defs.has(x.name)) throw new Error(`APL variable ${x.name} is not defined`); memo.set(x.name, ev(defs.get(x.name))); } return memo.get(x.name); }
        case 'and': return x.vals.every(ev);
        case 'or': return x.vals.some(ev);
        case 'not': return !ev(x.val);
        case 'cmp': { const a = ev(x.lhs), b = ev(x.rhs); return { OpEq: a === b, OpNe: a !== b, OpLt: a < b, OpLe: a <= b, OpGt: a > b, OpGe: a >= b }[x.op]; }
        case 'math': { const a = ev(x.lhs), b = ev(x.rhs); return { OpAdd: a + b, OpSub: a - b, OpMul: a * b, OpDiv: a / b }[x.op]; }
        case 'currentEnergy': return E;
        case 'currentComboPoints': return cp;
        case 'currentTime': return t;
        case 'remainingTime': return T - t;
        case 'frontOfTarget': return false;
        case 'talentIsKnown': return talent(id(x), x.talentId.rank ?? 1);
        case 'spellIsKnown': return known(spellKey(x.spellId));
        case 'spellIsReady': return known(spellKey(x.spellId)) && ready(spellKey(x.spellId), t) === 0;
        case 'spellTimeToReady': return ready(spellKey(x.spellId), t);
        case 'spellFullCooldown': return SPELLS[spellKey(x.spellId)]?.cd ?? 0;
        case 'spellCurrentCost': return cost(spellKey(x.spellId), t);
        case 'dotIsActive': return DEBUFFS[id(x)] ? !!myDebuff(DEBUFFS[id(x)], u, t) : false;
        case 'dotRemainingTime': return myRemaining(DEBUFFS[id(x)], u, t);
        case 'auraIsActive': return x.sourceUnit ? !!myDebuff(DEBUFFS[id(x)] ?? '?', u, t) : !!auraAt(id(x), t);
        case 'auraRemainingTime': return x.sourceUnit ? myRemaining(DEBUFFS[id(x)] ?? 'Hemorrhage', u, t) : Math.max(0, (auraAt(id(x), t)?.to ?? t) - t);
        default: throw new Error(`apl.mjs does not know the APL value "${k}": add it`);
      }
    };
    const usable = (key) => {
      const s = SPELLS[key];
      if (!s) throw new Error(`apl.mjs does not know the APL spell ${key}: add it to SPELLS in lib.mjs`);
      if (!known(key) || ready(key, t) > 0 || E < cost(key, t)) return false;
      if (s.finisher && cp < 1) return false;
      if ((s.name === 'Garrote' || s.name === 'Ambush') && !auraAt(1787, t) && !(s.name === 'Garrote' && auraAt(1329326, t))) return false;
      return true;
    };
    return { ev, usable, E, cp };
  }

  // The first usable press the list wants; onGCD picks between presses that take a global cooldown and those that don't.
  function wants(t, u, onGCD) {
    const s = evaluator(t, u);
    const walk = (list, path) => {
      for (const [i, item] of list.entries()) {
        const a = item.action;
        const rule = path ?? i;
        if (a.condition && !s.ev(a.condition)) continue;
        if (a.groupReference) { const hit = walk(apl.groups.find((g) => g.name === a.groupReference.groupName).actions, rule); if (hit) return hit; continue; }
        if (a.castSpell) {
          const key = spellKey(a.castSpell.spellId);
          const spell = SPELLS[key];
          if (!spell) throw new Error(`apl.mjs does not know the APL spell ${JSON.stringify(a.castSpell.spellId)}: add it to SPELLS in lib.mjs`);
          if ((spell.gcd !== false) === onGCD && s.usable(key)) return { name: spell.name, rule };
          continue;
        }
        if (a.strictSequence) {
          const wait = a.strictSequence.actions[0].waitUntil;
          // Pooling for the racial only counts when the player is about to press it; one held for a later phase isn't pooling.
          const soon = casts.some((c) => RACIAL_NAMES.test(c.name) && c.t >= t - 0.1 && c.t <= t + 4);
          if (wait) { if (soon && !s.ev(wait.condition) && onGCD) return { name: 'pool', rule }; continue; }
          const first = spellKey(a.strictSequence.actions[0].castSpell.spellId);
          if (!onGCD && s.usable(first)) return { name: nameOf(first), rule };
          continue;
        }
        if (a.autocastOtherCooldowns) continue; // trinkets and racials: see the cooldown section of the audit
        throw new Error(`apl.mjs does not know the APL action ${Object.keys(a)}: add it`);
      }
      return null;
    };
    return { ...s, want: walk(apl.priorityList, null) };
  }

  const gcd = casts.filter((c) => c.gcd);
  const rows = gcd.map((c) => {
    const w = wants(c.t - 0.03, c.u, true); // just before the press: its own effects (stealth ending, points) land in the same moment
    const want = w.want?.name ?? 'wait';
    return { t: round(c.t, 2), did: c.name, want, rule: w.want?.rule ?? null, energy: round(w.E, 0), cp: w.cp, ok: want === c.name || (/Garrote|Rupture/.test(c.name) && myRemaining(c.name, c.u, c.t - 0.03) < 1.5 && want === 'wait'), target: p.live.unitName(c.u), remaining: { garrote: round(myRemaining('Garrote', c.u, c.t)), rupture: round(myRemaining('Rupture', c.u, c.t)) }, markIn: round(ready(1325758, c.t)), shankIn: round(ready(1329549, c.t)), ghostlyIn: round(ready(14278, c.t)) };
  });
  // Time a global cooldown sat free while the APL had a press it could afford, by the press it wanted.
  const STEP = 0.1;
  const late = [];
  let used = 0, waiting = 0;
  const targetAt = (t) => (gcd.find((c) => c.t >= t) ?? gcd.at(-1)).u;
  const marks = [{ t: -GCD }, ...gcd, { t: T, end: true }];
  for (let i = 1; i < marks.length; i++) {
    const free = Math.max(0, marks[i - 1].t + GCD);
    const from = i === 1 ? 0 : free;
    used += Math.min(GCD, marks[i].t - marks[i - 1].t);
    let run = null;
    for (let t = from + 0.05; t < marks[i].t; t += STEP) {
      const w = wants(t, targetAt(t), true).want;
      if (!w || w.name === 'pool') { waiting += STEP; run = null; continue; }
      if (!run) late.push((run = { from: round(t), s: 0, want: w.name }));
      run.s = round(run.s + STEP, 2);
      run.then = marks[i].name ?? 'end';
      run.energy ??= round(energyAt(t), 0);
    }
  }
  // Under 0.45 s is a human (and lag) reaction, not a mistake; the rest counts in full.
  const slow = late.filter((x) => x.s >= 0.45).map((x) => ({ ...x, raid: p.live.raidShare(x.from, x.from + x.s) }));
  // Presses off the global cooldown: when the APL first wanted each, and when it came.
  const off = [];
  const cur = new Map();
  for (let t = 0.05; t < T; t += STEP) {
    const u = targetAt(t);
    const w = wants(t, u, false).want;
    for (const [n, o] of cur) if (n !== w?.name) { const c = casts.find((x) => (n === 'Offensive potion' ? POTIONS.test(x.name) : x.name === n) && x.t >= o.from - 0.2 && x.t <= t + 0.2); off.push({ ...o, name: n, to: round(t), pressed: c ? round(c.t) : null }); cur.delete(n); }
    if (w && !cur.has(w.name)) cur.set(w.name, { from: round(t), energy: round(energyAt(t), 0), cp: cpAt(t), rule: w.rule });
  }
  for (const [n, o] of cur) off.push({ ...o, name: n, to: round(T), pressed: null });
  const offPressed = casts.filter((c) => !c.gcd && Object.values(SPELLS).some((s) => s.name === c.name)).map((c) => ({ t: round(c.t), name: c.name, energy: c.energy, cp: c.cp, wanted: wants(c.t, targetAt(c.t), false).want?.name === c.name }));
  // One line per press off the global cooldown: first wanted, pressed when, and for how long the APL kept asking.
  const offSummary = [...new Set(off.map((o) => o.name))].map((n) => {
    const w = off.filter((o) => o.name === n);
    return { name: n, firstWanted: w[0].from, energy: w[0].energy, cp: w[0].cp, windows: w.length, wantedFor: round(sum(w, (x) => x.to - x.from)), pressed: casts.filter((c) => (n === 'Offensive potion' ? POTIONS.test(c.name) : c.name === n)).map((c) => round(c.t)) };
  });
  return {
    offSummary, rows, okPct: round((100 * rows.filter((r) => r.ok).length) / rows.length, 0), slow, slowS: round(sum(slow, (x) => x.s)), off, offPressed,
    gcds: { used: gcd.length, max: Math.floor(T / GCD), usedPct: round((100 * used) / T), waitPct: round((100 * waiting) / T), latePct: round((100 * sum(late, (x) => x.s)) / T), energyPerMin: round((60 * (sum(gcd, (c) => (c.missed ? 0 : costs[c.name] ?? c.cost)))) / T) },
  };
}
