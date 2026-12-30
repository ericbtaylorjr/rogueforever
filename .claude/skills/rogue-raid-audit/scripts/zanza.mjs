/**
 * The Blasted Lands buff: Ground Scorpok Assay (+25 Agility, logged as "Strike of the Scorpok") or R.O.I.D.S. (+25 Strength, "Rage of Ages").
 * Only one can be up, each lasts an hour or until death, and they share a one hour cooldown. So whether a missing one was a mistake
 * depends on when the last one was used: this follows the buff through the whole report, wipes and trash included.
 */
import { query } from './lib.mjs';

const HOUR = 3600000;
export const BUFFS = { 10669: 'Ground Scorpok Assay', 10667: 'R.O.I.D.S.' };

export async function zanza(code, sourceID, at) {
  const rep = (await query(`{reportData{report(code:"${code}"){startTime endTime fights{id name startTime endTime encounterID}}}}`, {}, { ttl: 60 })).reportData.report;
  const end = rep.endTime - rep.startTime;
  const get = async (args) => {
    const out = [];
    for (let from = 0; from != null;) {
      const e = (await query(`{reportData{report(code:"${code}"){events(startTime:${from},endTime:${end},limit:10000,${args}){data nextPageTimestamp}}}}`)).reportData.report.events;
      out.push(...e.data); from = e.nextPageTimestamp;
    }
    return out;
  };
  const [info, deaths, ...changes] = await Promise.all([get(`dataType:CombatantInfo,sourceID:${sourceID}`), get(`dataType:Deaths,targetID:${sourceID}`), ...Object.keys(BUFFS).map((id) => get(`dataType:Buffs,targetID:${sourceID},abilityID:${id}`))]);
  const died = deaths.filter((d) => d.targetID === sourceID).map((d) => d.timestamp);
  const seen = [
    ...info.filter((x) => x.sourceID === sourceID && x.auras).map((x) => ({ t: x.timestamp, buff: Number(x.auras.find((y) => BUFFS[y.ability])?.ability) || null })),
    ...changes.flat().filter((x) => x.targetID === sourceID).map((x) => ({ t: x.timestamp, buff: x.type === 'removebuff' ? null : x.abilityGameID, exact: true, used: x.type !== 'removebuff' })),
  ].sort((x, y) => x.t - y.t).filter((x) => x.t <= at + 1500);
  // Each use, as the window of time it must have happened in; each loss, with the death that took it.
  const uses = [], losses = [];
  let last = null;
  for (const x of seen) {
    if (x.buff && (x.used || !last?.buff || last.buff !== x.buff)) uses.push({ buff: BUFFS[x.buff], from: x.used ? x.t : last ? last.t : x.t - HOUR, to: x.t });
    if (!x.buff && last?.buff) losses.push({ buff: BUFFS[last.buff], from: x.exact ? x.t : last.t, to: x.t, death: died.some((d) => d >= (x.exact ? x.t - 3000 : last.t) && d <= x.t + 3000) });
    last = x;
  }
  const up = last?.buff ? BUFFS[last.buff] : null, use = uses.at(-1);
  // A later use proves the cooldown was over by then, so an earlier use can't be younger than an hour before it.
  uses.forEach((u, i) => { if (uses[i + 1]) u.to = Math.max(u.from, Math.min(u.to, uses[i + 1].to - HOUR)); });
  const ready = !use || at - use.to >= HOUR ? 'yes' : at - use.from < HOUR ? 'no' : 'maybe';
  const m = (t) => Math.round(t / 6000) / 10;
  const span = (x) => ({ ...x, from: m(x.from), to: m(x.to) });
  return { up, at: m(at), ready: up ? null : ready, minutesSince: use ? [m(at - use.to), m(at - use.from)] : null, uses: uses.map(span), losses: losses.map(span) };
}
if (process.argv[1]?.endsWith('zanza.mjs')) {
  const [code, player] = process.argv.slice(2);
  const r = (await query(`{reportData{report(code:"${code}"){fights{id name startTime encounterID kill} masterData{actors(type:"Player"){id name}}}}}`)).reportData.report;
  const id = r.masterData.actors.find((x) => x.name === player).id;
  for (const f of r.fights.filter((x) => x.encounterID && x.kill)) { const z = await zanza(code, id, f.startTime); console.log(f.id, f.name, z.at, z.up ?? `none, ready ${z.ready}, ${z.minutesSince} min since`, z.up ? '' : JSON.stringify(z.losses.at(-1) ?? null)); if (f.id === 77) console.log(JSON.stringify(z.uses), JSON.stringify(z.losses)); }
}
