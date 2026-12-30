#!/usr/bin/env python3
"""Which talent builds the game allows, from the Handbook's tree data.

talents.py <audit folder>   lists the legal one-point moves of the logged build
talents.py <sim.json>       fails if the logged setup or any variant has a build the game wouldn't allow
"""
import json, os, sys

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../..'))
TREES = json.load(open(f'{REPO}/src/content/talent-trees.json'))['trees']
NODE = {t['id']: {**t, 'tree': k} for k, tree in enumerate(TREES) for t in tree['talents']}
ORDER = [sorted(tree['talents'], key=lambda t: (t['row'], t['col'])) for tree in TREES]
POINTS = 51


def to_string(ranks):
    return '-'.join(''.join(str(ranks.get(t['id'], 0)) for t in tree).rstrip('0') for tree in ORDER)


def from_string(text):
    parts = (text.split('-') + ['', '', ''])[:3]
    return {t['id']: int(n) for tree, part in zip(ORDER, parts) for t, n in zip(tree, part) if n != '0'}


def problems(ranks):
    """Why the game wouldn't allow these ranks; empty when it would."""
    out = []
    if sum(ranks.values()) > POINTS:
        out.append(f'{sum(ranks.values())} points, {POINTS} at most')
    for i, n in ranks.items():
        t = NODE[i]
        if not 0 <= n <= t['max']:
            out.append(f"{t['name']} at {n} of {t['max']}")
        if n > 0:
            # A row opens with enough points in the rows above it: points in the same row or below don't count.
            above = sum(m for j, m in ranks.items() if NODE[j]['tree'] == t['tree'] and NODE[j]['row'] < t['row'])
            if above < t['tierPoints']:
                out.append(f"{t['name']} needs {t['tierPoints']} points above it, has {above}")
            for r in t['requires']:
                if ranks.get(r['id'], 0) < r['ranks']:
                    out.append(f"{t['name']} needs {NODE[r['id']]['name']} at {r['ranks']}")
    return out


def moves(ranks):
    """Every legal build one point away: (from, to, ranks)."""
    out = []
    for a in [i for i, n in ranks.items() if n > 0]:
        for b in NODE:
            if a != b and ranks.get(b, 0) < NODE[b]['max']:
                new = {**ranks, a: ranks[a] - 1, b: ranks.get(b, 0) + 1}
                if not problems(new):
                    out.append((a, b, new))
    return out


if __name__ == '__main__':
    path = sys.argv[1]
    if path.endswith('.json'):
        job, bad = json.load(open(path)), 0
        for v in [job['baseline'], *job['variants']]:
            text = v.get('patch', {}).get('player', {}).get('talentsString')
            why = problems(from_string(text)) if text else []
            if why:
                bad = 1
                print(f"impossible talents in \"{v['name']}\": {'; '.join(why)}")
        sys.exit(bad)
    a = json.load(open(f'{path}/audit.json'))
    me = dict(map(tuple, a['me']['talents']))
    print('yours', to_string(me), problems(me) or 'legal')
    for p in a['top']:
        r = dict(map(tuple, p['talents']))
        print(p['player'], to_string(r), problems(r) or 'legal')
    for x, y, _ in moves(me):
        print(f"{NODE[x]['name']} -> {NODE[y]['name']}")
