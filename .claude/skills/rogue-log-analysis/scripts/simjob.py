#!/usr/bin/env python3
"""Usage: simjob.py <analysis.json> [boss name]   Writes sim.json beside it for sim.sh.

Baseline: the player's own logged gear, enchants, talents, race and consumables on that boss (default: the kill with the
median DPS ratio to the top parses), with the raid buffs of the base SIML (Battle Shout, totems and crit aura up: the logs can't show them missing). Variants: what top parses do
differently, and what the player may lack. Add or drop variants for the log at hand.
"""
import json, os, sys

path = os.path.abspath(sys.argv[1])
skill = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
repo = os.path.abspath(os.path.join(skill, '../../..'))
forever = os.environ.get('FOREVER_REPO', os.path.expanduser('~/dev/forever'))
kills = [b for b in json.load(open(path))['bosses'] if b['top'] and not b['me'].get('error')]
median = lambda xs: sorted(xs)[len(xs) // 2]
ratio = lambda b: b['me']['dps'] / median([p['dps'] for p in b['top']])
boss = next(b for b in kills if b['boss'] == sys.argv[2]) if len(sys.argv) > 2 else sorted(kills, key=ratio)[len(kills) // 2]
me = boss['me']

# Combat log slot order to the sim's: head neck shoulder back chest wrist hands waist legs feet rings trinkets weapons ranged.
ORDER = [0, 1, 2, 14, 4, 8, 9, 5, 6, 7, 10, 11, 12, 13, 15, 16, 17]
db = {i['id']: i for i in json.load(open(f'{forever}/assets/database/db.json'))['items']}
items = []
for i in ORDER:
    g = me['gear'][i]
    if g['id'] and g['id'] not in db:
        print('not in the sim database, left empty:', g['id'])
    items.append({k: v for k, v in (('id', g['id']), ('enchant', g.get('enchant'))) if v} if g['id'] in db else {})

rank = {int(k): int(v) for k, v in (t.split(':') for t in me['talents'])}
trees = json.load(open(f'{repo}/src/content/talent-trees.json'))['trees']
def talent_string(ranks):
    parts = []
    for tree in trees:
        cells = sorted(tree['talents'], key=lambda t: (t['row'], t['col']))
        parts.append(''.join(str(ranks.get(t['id'], 0)) for t in cells).rstrip('0'))
    return '-'.join(parts)
unknown = set(rank) - {t['id'] for tree in trees for t in tree['talents']}
if unknown:
    print('talents not in talent-trees.json:', unknown)

RACE = {'Eureka!': 'RaceGnome', 'Blood Fury': 'RaceOrc', 'Berserking': 'RaceTroll', "Elune's Light": 'RaceNightElf', 'Will of the Forsaken': 'RaceUndead', 'Touch of the Grave': 'RaceUndead'}
seen = [n for b in kills for n in [*b['me']['casts'], *b['me']['damage']]]
race = next((r for n, r in RACE.items() if n in seen), 'RaceHuman')
ELIXIR = {'Winterfall Firewater': 12820, 'Juju Might': 12460, 'Greater Strength': 9206, 'Elixir of the Mongoose': 13452, 'Elixir of the Phalanx': 250329, 'Greater Arcane Elixir': 13454, 'Fire Power': 6373, 'Elixir of Minor Force': 247755}
EXTRA = {'Strike of the Scorpok': 8412, 'Juju Power': 12451, 'Rumsey Rum Black Label': 21151}
FLASK = {'Flask of Natural Precision': 274275, 'Flask of Natural Aggression': 274274, 'Flask of Natural Accuracy': 274273, 'Flask of the Titans': 13510}
pull = me['pull']
elixirs = [i for n, i in ELIXIR.items() if n in pull]
extras = [i for n, i in EXTRA.items() if n in pull] + ([10646] if 'Goblin Sapper Charge' in seen else []) + ([12217] if 'Dragonbreath Chili' in seen else [])
flask = next((i for n, i in FLASK.items() if n in pull), 0)

apl = f'{forever}/ui/specs/rogue/dps/apls/default.apl.json'
mark = next(p for p in json.load(open(apl))['priorityList'] if p['action'].get('castSpell', {}).get('spellId', {}).get('spellId') == 1325758)
mark = json.dumps(mark, sort_keys=True, separators=(',', ':'))
swap = lambda new: [[mark, new]]
points = '{"cmp":{"lhs":{"currentComboPoints":{}},"op":"OpGe","rhs":{"const":{"val":"%d"}}}}'
opener = '{"or":{"vals":[%s,{"and":{"vals":[%s,{"cmp":{"lhs":{"currentTime":{}},"op":"OpGt","rhs":{"const":{"val":"8s"}}}}]}}]}}' % (points % 5, points % 4)
assert points % 4 in mark, 'the APL no longer uses Death Mark at 4+ points: update the Death Mark variants'

cons = lambda **k: {'player': {'consumables': k}}
buffs = lambda **k: {'raid': {'buffs': k}}
V = []
add = lambda name, **k: V.append({'name': name, **k})
add('Death Mark only at 5 points', aplReplace=swap(mark.replace(points % 4, points % 5)))
add('first Death Mark at 5 points, then 4+', aplReplace=swap(mark.replace(points % 4, opener)))
add('Slice and Dice on', aplVars={'Use Slice and Dice': 'true'})
hit = {**rank, 105737: 3, 105716: 1}
snd = {**hit, 105717: 0, 105739: 2, 105756: 3, 105761: 0}
if hit != rank and sum(hit.values()) == sum(rank.values()):
    add('talents: Precision 3, Lethality 1', patch={'player': {'talentsString': talent_string(hit)}})
if sum(snd.values()) == sum(rank.values()):
    add('talents: Precision 3, Improved Slice and Dice 2, with Slice and Dice', patch={'player': {'talentsString': talent_string(snd)}}, aplVars={'Use Slice and Dice': 'true'})
for n, i in FLASK.items():
    if i != flask:
        add(n, patch=cons(flaskId=i))
for n, i in ELIXIR.items():
    if i not in elixirs and n not in ('Juju Might', 'Winterfall Firewater', 'Greater Strength'):
        add(f'add {n}', patch=cons(elixirIds=elixirs + [i]))
if 12451 not in extras:
    add('Juju Power for Greater Strength', patch=cons(elixirIds=[i for i in elixirs if i != 9206], extraIds=extras + [12451]))
add('no Ground Scorpok Assay' if 8412 in extras else 'add Ground Scorpok Assay', patch=cons(extraIds=[i for i in extras if i != 8412] if 8412 in extras else extras + [8412]))
add('add Oil of Immolation (logs show less: see learnings)', patch=cons(extraIds=extras + [8956]))
add('no Thistle Tea', patch=cons(conjuredId=0))
add('no Battle Shout', patch=buffs(battleShout=0))
add('no Strength of Earth or Grace of Air', patch=buffs(strengthOfEarthTotem=0, graceOfAirTotem=0))
for n, k in (('Faerie Fire', 'faerieFire'), ('Sunder Armor', 'sunderArmor'), ('Curse of the Elements', 'curseOfElements'), ('Gift of Arthas', 'giftOfArthas'),
             ("Hunter's Mark", 'huntersMark'), ('Judgement of Wisdom', 'judgementOfWisdom')):
    add(f'no {n}', patch={'raid': {'debuffs': {k: False}}})
add('no Judgement of the Crusader', patch={'raid': {'debuffs': {'judgementOfTheCrusader': 'TristateEffectMissing'}}})
add('no Windfury Totem', patch=buffs(windfuryTotem=False))
add('no crit aura (neither Leader of the Pack nor Moonkin Aura)', patch=buffs(leaderOfThePack=False, moonkinAura=False))
add('every press 1 s late', patch={'player': {'reactionTimeMs': 1000}})

job = {
    'base': f'{skill}/../wowsims-bis/references/base/sub.siml', 'apl': apl, 'iterations': 10000, 'seeds': 4,
    'baseline': {'name': 'logged setup', 'aplVars': {'Start In Stealth': 'true'}, 'patch': {
        'player': {'race': race, 'talentsString': talent_string(rank), 'equipment': {'items': items}, 'consumables': {'flaskId': flask, 'elixirIds': elixirs, 'extraIds': extras}},
        'raid': {'debuffs': {'curseOfRecklessness': False, 'armorShatter': False}},
        'encounter': {'duration': round(median([b['me']['T'] for b in kills]))}}},
    'variants': V,
}
out = os.path.join(os.path.dirname(path), 'sim.json')
json.dump(job, open(out, 'w'), indent=1)
print(f"{boss['boss']}: {race}, talents {talent_string(rank)}, flask {flask or 'none'}, elixirs {elixirs}, extras {extras}, {len(V)} variants -> {out}")
