#!/usr/bin/env python3
"""Rogue Raid Audit, step 2: simjob.py <audit folder> [--quick]   writes sim.json for rogue-log-analysis/scripts/sim.sh.

Baseline: the Rogue's own logged gear, talents, race, stones and consumables, on this boss's creature type and zone at the
logged fight length, with a full raid's buffs and debuffs. The variants price what the audit may find, and what most top
parses wear in each slot. sim.sh also writes
sim-out.json: hit sizes, crit rates and the spread of results of the baseline.
"""
import json, os, sys

folder = os.path.abspath(sys.argv[1])
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
sys.dont_write_bytecode = True
from talents import NODE, moves, problems, to_string
skills = os.path.dirname(os.path.dirname(here))
repo = os.path.abspath(os.path.join(skills, '../..'))
forever = os.environ.get('FOREVER_REPO', os.path.expanduser('~/dev/forever'))
a = json.load(open(f'{folder}/audit.json'))
me = a['me']
db = json.load(open(f'{forever}/assets/database/db.json'))
item = {i['id']: i for i in db['items']}
by_name = {}
for i in db['items']:
    by_name.setdefault(i['name'], i['id'])

# The combat log's slot order to the sim's: head neck shoulder back chest wrist hands waist legs feet rings trinkets weapons ranged.
ORDER = [0, 1, 2, 14, 4, 8, 9, 5, 6, 7, 10, 11, 12, 13, 15, 16, 17]
SLOTS = ['Head', 'Neck', 'Shoulder', 'Back', 'Chest', 'Wrist', 'Hands', 'Waist', 'Legs', 'Feet', 'Ring 1', 'Ring 2', 'Trinket 1', 'Trinket 2', 'Main hand', 'Off hand', 'Ranged']
items = []
for i in ORDER:
    g = me['gear'][i]
    if g['id'] and g['id'] not in item:
        print('not in the sim database, left empty:', g['id'])
    items.append({k: g.get(k) for k in ('id', 'enchant') if g.get(k)} if g['id'] in item else {})

rank = {k: v for k, v in me['talents']}

# Consumables: the auras up at the pull, matched to the sim's list by buff id.
pull = {x['id'] for x in me['pull']}
kinds = {'flask': 0, 'elixirs': [], 'extras': []}
buff = {}
for c in db['consumables']:
    for e in c.get('itemEffects', []):
        if e.get('buffId'):
            buff.setdefault(e['buffId'], c)
base_elixirs = {12460, 250329, 247755, 13452, 6373, 9206, 12820, 9187, 13454}
FLASKS = {274275, 274274, 274273, 13510, 13512, 13511}
names = {}
for b in sorted(pull):
    c = buff.get(b)
    if not c:
        continue
    names[c['id']] = c['name']
    if c['id'] in FLASKS or 'Flask' in c['name']:
        kinds['flask'] = c['id']
    elif c['id'] in base_elixirs or c['name'].startswith('Elixir'):
        kinds['elixirs'].append(c['id'])
    elif c['id'] in (8412, 12451, 21151, 8410):
        kinds['extras'].append(c['id'])
pressed = {c['name'] for c in me['casts']} | set(me['ability'])
kinds['extras'] += [10646] * ('Goblin Sapper Charge' in pressed) + [12217] * ('Dragonbreath Chili' in pressed)
STONE = {1643: 12404, 2506: 18262}
stone = [STONE.get(me['gear'][i].get('temp'), 0) for i in (15, 16)]
RACE = {'Eureka!': 'RaceGnome', 'Blood Fury': 'RaceOrc', 'Berserking': 'RaceTroll', "Elune's Light": 'RaceNightElf', 'Touch of the Grave': 'RaceUndead'}
race = next((r for n, r in RACE.items() if n in pressed), 'RaceGnome')

# This boss, as wowsims-bis splits it; the form that takes most of the damage is simmed.
src = open(f'{skills}/wowsims-bis/scripts/jobs.py').read().rsplit('\nmain()', 1)[0]
jobs = {'__file__': f'{skills}/wowsims-bis/scripts/jobs.py', '__name__': 'jobs'}
exec(compile(src, 'jobs.py', 'exec'), jobs)
book = json.load(open(f'{repo}/src/content/content.json'))
def same(x, y):  # "Bandalar" in the Handbook is "Bandalar, Summit Guardian" in the log.
    x, y = x.lower(), y.lower()
    return x == y or x.startswith(y) or y.startswith(x)
raid, enc = next(((r, e) for r in book['raids'] for e in r['encounters'] if same(e['name'], me['boss'])), (None, None))
if not enc:
    sys.exit(f"{me['boss']} is not in the Handbook, so its mob type and zone are unknown")
form = max(jobs['scenarios'](raid, enc), key=lambda s: s['weight'])
target = {'mobType': f"MobType{form['mob']}"}
if form['family']:
    target['creatureFamily'] = f"CreatureFamily{form['family']}"
slaying = next((s for s in me['spans'] if 'Slaying' in s['name'] and form['mob'] in s['name']), None)
bonus = [0.0] * 16
if slaying:  # The sim can't drink it before the pull: its 180 attack power, for the share of the fight it was up.
    bonus[14] = bonus[15] = round(180 * (slaying['to'] - slaying['from']) / me['T'], 1)

apl = f'{forever}/ui/specs/rogue/dps/apls/default.apl.json'
wants = json.load(open(apl))['priorityList']
mark = json.dumps(next(p for p in wants if p['action'].get('castSpell', {}).get('spellId', {}).get('spellId') == 1325758), sort_keys=True, separators=(',', ':'))
points = '{"cmp":{"lhs":{"currentComboPoints":{}},"op":"OpGe","rhs":{"const":{"val":"%d"}}}}'
V = []
add = lambda name, **k: V.append({'name': name, **k})
cons = lambda **k: {'player': {'consumables': k}}
buffs = lambda **k: {'raid': {'buffs': k}}
deb = lambda **k: {'raid': {'debuffs': k}}
swap = lambda i, new: {'player': {'equipment': {'items': [new if k == i else x for k, x in enumerate(items)]}}}
el, ex = kinds['elixirs'], kinds['extras']
# What the raid gives.
add('raid: no Gift of Arthas', patch=deb(giftOfArthas=False))
add('raid: no Faerie Fire or Curse of Recklessness', patch=deb(faerieFire=False, curseOfRecklessness=False, armorShatter=False))
add('raid: no Sunder Armor', patch=deb(sunderArmor=False))
add('raid: no Windfury Totem', patch=buffs(windfuryTotem=False))
add('raid: no Strength of Earth or Grace of Air', patch=buffs(strengthOfEarthTotem=0, graceOfAirTotem=0))
add('raid: no Battle Shout', patch=buffs(battleShout=0))
add('raid: no crit aura', patch=buffs(leaderOfThePack=False, moonkinAura=False))
# Consumables: what is used, taken away; what is missing, added.
for k, n in ((9206, 'Juju Power for Elixir of Greater Strength'),):
    if k in el:
        add(f'consumable: {n}', patch=cons(elixirIds=[x for x in el if x != k], extraIds=ex + [12451]))
if 12820 in el:
    add('consumable: Juju Might for Winterfall Firewater', patch=cons(elixirIds=[12460 if x == 12820 else x for x in el]))
# Ground Scorpok Assay (8412) or R.O.I.D.S. (8410): only one can be up, and the sim takes the first it is given.
without = [x for x in ex if x not in (8412, 8410)]
if 8412 in ex or 8410 in ex:
    add(f"consumable: no {'Ground Scorpok Assay' if 8412 in ex else 'R.O.I.D.S.'}", patch=cons(extraIds=without))
if 8412 not in ex:
    add(f"consumable: {'Ground Scorpok Assay for R.O.I.D.S.' if 8410 in ex else 'add Ground Scorpok Assay'}", patch=cons(extraIds=without + [8412]))
    if 8410 not in ex:
        add('consumable: add R.O.I.D.S.', patch=cons(extraIds=without + [8410]))
if kinds['flask'] != 274274:
    add('consumable: Flask of Natural Aggression', patch=cons(flaskId=274274))
for i, hand in ((0, 'main hand'), (1, 'off hand')):
    if stone[i] != 18262:
        add(f'consumable: Elemental Sharpening Stone {hand}', patch=cons(**{('mhImbueId', 'ohImbueId')[i]: 18262}))
used_dynamite = 'Dense Dynamite' in pressed
add('consumable: no Dense Dynamite' if used_dynamite else 'consumable: add Dense Dynamite', patch=cons(explosiveId=0 if used_dynamite else 18641))
if 10646 not in ex:
    add('consumable: add Goblin Sapper Charge', patch=cons(extraIds=ex + [10646]))
if 247755 not in el:
    add('consumable: add Elixir of Minor Force', patch=cons(elixirIds=el + [247755]))
add('consumable: no Thistle Tea', patch=cons(conjuredId=0))
add('consumable: no Major Frenzy Potion', patch=cons(offensivePotId=0))
if me['build'] == 'Death Mark':
    assert points % 4 in mark, 'the APL no longer uses Death Mark at 4+ points: update these variants'
    add('rotation: Death Mark only at 5 points', aplReplace=[[mark, mark.replace(points % 4, points % 5)]])
    first = '{"or":{"vals":[%s,{"and":{"vals":[%s,{"cmp":{"lhs":{"currentTime":{}},"op":"OpGt","rhs":{"const":{"val":"8s"}}}}]}}]}}' % (points % 5, points % 4)
    add('rotation: first Death Mark at 5 points, then 4+', aplReplace=[[mark, mark.replace(points % 4, first)]])
    rupture = json.dumps(next(p for p in wants if p['action'].get('castSpell', {}).get('spellId', {}).get('spellId') == 11275), sort_keys=True, separators=(',', ':'))
    add('rotation: Rupture before Death Mark', aplReplace=[[mark, '"@"'], [rupture, mark], ['"@"', rupture]])
    tea = json.dumps(next(p for p in wants if p['action'].get('castSpell', {}).get('spellId', {}).get('itemId') == 7676), sort_keys=True, separators=(',', ':'))
    pressed_at = next((c for c in me['casts'] if c['name'] == 'Thistle Tea'), None)
    if pressed_at:
        # The Rogue's own timing and energy: the tea at that second whatever the bar holds.
        late = '{"action":{"castSpell":{"spellId":{"itemId":7676}},"condition":{"cmp":{"lhs":{"currentTime":{}},"op":"OpGe","rhs":{"const":{"val":"%ds"}}}}}}' % pressed_at['t']
        add(f"rotation: Thistle Tea at {round(pressed_at['t'])} s whatever the energy", aplReplace=[[tea, late]])
    add('rotation: Slice and Dice on', aplVars={'Use Slice and Dice': 'true'})
add('rotation: every press 0.5 s late', patch={'player': {'reactionTimeMs': 500}})
# Talents: only builds the game allows. Whole builds of the top parses, then one point moved into Precision or towards what most of them take.
def differs(new):
    ids = sorted({*new, *rank}, key=lambda i: (NODE[i]['tree'], NODE[i]['row'], NODE[i]['col']))
    return ', '.join(f"{NODE[i]['name']} {rank.get(i, 0)} to {new.get(i, 0)}" for i in ids if new.get(i, 0) != rank.get(i, 0))
tried = {to_string(rank)}
def add_talents(label, new):
    text = to_string(new)
    if text not in tried and not problems(new):
        tried.add(text)
        add(f'talents: {label}{differs(new)}', patch={'player': {'talentsString': text}})
for p in a['top']:
    if p['build'] == me['build'] and len(tried) <= 6:
        add_talents(f"#{p['place']}'s build: ", {i: n for i, n in p['talents']})
common = {t['id']: t['common'] for t in a['talents']}
PRECISION = 105737
for x, y, new in moves(rank):
    passive = NODE[x]['max'] > 1 or NODE[x]['name'] == 'Blood Splatter'
    if passive and (y == PRECISION or (common.get(y, 0) > rank.get(y, 0) and common.get(x, 99) < rank[x])):
        add_talents('', new)
# Gear: in each slot, what most top parses wear, with the Rogue's own enchant.
for g in a['gear']:
    i = SLOTS.index(g['slot'])
    for name, n in g['top'][:2 if i >= 10 and i < 16 else 1]:
        new = by_name.get(name)
        if not new or name == g['me'] or n < 2 or any(x.get('id') == new for x in items):
            continue
        e = items[i].get('enchant')
        add(f"gear: {name} for {g['me']}", patch=swap(i, {'id': new, **({'enchant': e} if e else {})}))

job = {
    'base': f'{skills}/wowsims-bis/references/base/{"muti" if me["build"] == "Mutilate" else "sub"}.siml', 'apl': apl, 'iterations': 10000, 'seeds': 1 if '--quick' in sys.argv else 3,
    'baseline': {'name': 'logged setup', 'aplVars': {'Start In Stealth': 'true'}, 'patch': {
        'player': {'race': race, 'talentsString': to_string(rank), 'equipment': {'items': items}, 'bonusStats': {'stats': bonus},
                   'consumables': {'flaskId': kinds['flask'], 'elixirIds': el, 'extraIds': ex, 'mhImbueId': stone[0], 'ohImbueId': stone[1], 'explosiveId': 18641 if used_dynamite else 0}},
        'raid': {'debuffs': {'armorShatter': False}},
        'encounter': {'duration': round(me['T']), 'durationVariation': 2, 'zoneId': form['zone'], 'areaTypes': [f'AreaType{x}' for x in form['areas']], 'timeOfDay': 'AreaTypeNight'}}},
    'variants': V, 'target': target,
}
json.dump(job, open(f'{folder}/sim.json', 'w'), indent=1)
print(f"{race}, {form['name']} ({form['mob']}/{form['family'] or '-'}), {round(me['T'])} s, talents {to_string(rank)}, {[names[x] for x in names]}, stones {stone}, {len(V)} variants")
