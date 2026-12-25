#!/usr/bin/env node
/**
 * How long a multi-form boss spends in each form, and what share of Rogue damage lands in each: the weights for
 * SPLITS in jobs.py. Forms are read from the buffs the boss gives itself. Needs the Warcraft Logs client at
 * ~/dev/wcl (WCL_DIR overrides it). About 150 API points for 70 parses, under two minutes.
 *
 *   form-shares.mjs <encounterID> <boss NPC id> <buffId=Label,buffId=Label,...> [parses=70]
 *   form-shares.mjs 3349 250079 1268774=Raven,1268815=Spider,1268826=ThunderLizard,1269150=WildForm
 *
 * Time with none of the buffs is "Base". Shares are the mean over parses, so a long kill doesn't count more.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
const { query } = await import(join(process.env.WCL_DIR ?? join(homedir(), 'dev/wcl'), 'wcl.mjs'));

const [enc, npc, formArg, want = '70'] = process.argv.slice(2);
if (!formArg) {
  console.error('Usage: form-shares.mjs <encounterID> <boss NPC id> <buffId=Label,...> [parses]');
  process.exit(1);
}
const FORMS = Object.fromEntries(formArg.split(',').map((x) => x.split('=')));
const ids = Object.keys(FORMS).join(',');

const lists = await Promise.all(['Subtlety', 'Combat', 'Assassination'].map((s) =>
  query('query($e:Int!,$s:String){worldData{encounter(id:$e){characterRankings(className:"Rogue",specName:$s,metric:dps)}}}', { e: +enc, s })
    .then((d) => d.worldData.encounter.characterRankings.rankings ?? [])));
// Round robin over the specs, so one doesn't crowd out the others.
const parses = [];
for (let i = 0; parses.length < +want && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) parses.push(l[i]);

const time = {};
const dmg = {};
let used = 0;
let next = 0;
async function one({ name, report: { code, fightID } }) {
  const f = [fightID];
  const r = (await query(`query($c:String!,$f:[Int]){reportData{report(code:$c){fights(fightIDs:$f){startTime endTime}
    masterData{actors{id gameID name subType}}
    b:events(fightIDs:$f,dataType:Buffs,hostilityType:Enemies,filterExpression:"ability.id in (${ids})",limit:1000){data}}}}`, { c: code, f })).reportData.report;
  const [{ startTime, endTime }] = r.fights;
  const boss = r.masterData.actors.find((a) => a.gameID === +npc)?.id;
  const me = r.masterData.actors.find((a) => a.name === name && a.subType === 'Rogue')?.id;
  if (!boss || !me) return;
  const on = {};
  const spans = [];
  for (const e of r.b.data) {
    if (e.targetID !== boss) continue;
    if (e.type === 'applybuff') on[e.abilityGameID] = e.timestamp;
    if (e.type === 'removebuff') {
      spans.push([on[e.abilityGameID] ?? startTime, e.timestamp, FORMS[e.abilityGameID]]);
      delete on[e.abilityGameID];
    }
  }
  for (const id in on) spans.push([on[id], endTime, FORMS[id]]);
  const d = {};
  // endTime has to be sent with startTime, or the API returns no events.
  for (let s = startTime; s; ) {
    const q = (await query(`query($c:String!,$f:[Int],$s:Float,$e:Float,$me:Int,$b:Int){reportData{report(code:$c){
      e:events(fightIDs:$f,dataType:DamageDone,sourceID:$me,targetID:$b,startTime:$s,endTime:$e,limit:10000){data nextPageTimestamp}}}}`,
      { c: code, f, s, e: endTime, me, b: boss })).reportData.report.e;
    for (const e of q.data) {
      const k = spans.find((x) => e.timestamp >= x[0] && e.timestamp <= x[1])?.[2] ?? 'Base';
      d[k] = (d[k] ?? 0) + (e.amount ?? 0) + (e.absorbed ?? 0);
    }
    s = q.nextPageTimestamp;
  }
  const total = Object.values(d).reduce((a, b) => a + b, 0);
  if (!total) return;
  for (const k in d) dmg[k] = (dmg[k] ?? 0) + d[k] / total;
  let formTime = 0;
  for (const [a, b, k] of spans) {
    time[k] = (time[k] ?? 0) + (b - a) / (endTime - startTime);
    formTime += b - a;
  }
  time.Base = (time.Base ?? 0) + 1 - formTime / (endTime - startTime);
  used++;
}
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < parses.length) await one(parses[next++]).catch((e) => console.warn(`! ${e.message.slice(0, 160)}`));
}));
console.log(`${used} of ${parses.length} parses`);
for (const k of ['Base', ...Object.values(FORMS)]) {
  console.log(`  ${k.padEnd(16)} damage ${((100 * (dmg[k] ?? 0)) / used).toFixed(1)}%   time ${((100 * (time[k] ?? 0)) / used).toFixed(1)}%`);
}
