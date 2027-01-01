#!/usr/bin/env python3
"""Build the BiS job files from the Rogue Handbook's raid encounters.

Usage: jobs.py <sub.siml> <muti.siml> <out-dir>
Zone, areas, mob types and families come from content.json; the script stops on a label it does not know, and on a
boss whose types it has no split for. SPLITS says how a boss with several creatures or forms is weighted.
"""
import json, os, sys

# This skill lives in <rogueforever>/.claude/skills/wowsims-bis, so the handbook is three folders up.
SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HANDBOOK = os.environ.get("HANDBOOK", os.path.join(SKILL, "..", "..", "..", "src", "content", "content.json"))
REPO = os.environ.get("FOREVER_REPO") or os.environ.get("WOWSIMS_REPO") or os.path.expanduser("~/dev/forever")
ZONES = {"Barrow Deeps": 16871, "Hyjal Summit": 16597, "Onyxia's Lair": 2159}
AREAS = {
    "Forest and Grassland": "ForestGrassland", "Mountainous": "Mountainous", "Snowy": "Snowy",
    "Marsh and Swamp": "Swamp", "Wasteland": "Wasteland", "Haunted": "Haunted",
    "Cavernous or Underground": "Cavernous", "Volcanic": "Volcanic", "Stronghold and Cities": "StrongholdsCities",
}
MOBS = {"Beast", "Demon", "Dragonkin", "Elemental", "Giant", "Humanoid", "Mechanical", "Undead"}
FAMILIES = {"Furbolg": "Furbolg", "Aquatic": "Aquatic", "Earth Elemental": "EarthElemental", "Elf": "Elf",
            "Winged": "Winged", "Plant": "Plant", "Dinosaur": "Dinosaur"}

# The user's rule: on-use trinkets with a long cooldown are not usable every pull, so they stay out of every result.
# The harness drops any item with an on-use cooldown of this many minutes or more (Gnomish Battle Chicken 30,
# Arcanite Dragonling 60, Heart of the Scale 30, Six Demon Bag 30, the field transporters 240); EXCLUDE names the two
# the user called out so they stay out even if the threshold is changed.
MAX_USE_COOLDOWN_MIN = int(os.environ.get("MAX_USE_COOLDOWN_MIN", "20"))
EXCLUDE = [10725, 16022]  # Gnomish Battle Chicken, Arcanite Dragonling

# Boss -> [(label, weight, mob, family)]. Weights are Rogue damage shares (or hit shares) from Warcraft Logs; the
# handbook's label list must be covered by the types used here, apart from DROPPED.
SPLITS = {
    "Time-Lost Battalion": [("Vaelorian", 0.32, "Humanoid", "Elf"), ("Basaltus", 0.35, "Giant", "EarthElemental"),
                            ("Astraea", 0.33, "Dragonkin", "")],
    "Sylvestris Dusksong": [("Sylvestris", 0.27, "Humanoid", "Elf"), ("Stormwraith", 0.73, "Beast", "Winged")],
    "Gharalis the Abyssal": [("Crocodile", 0.67, "Undead", "Dinosaur"), ("Ghost", 0.33, "Undead", "")],
    # Elf in caster form only and Winged in Dread Raven Form only; Spider, Thunder Lizard and Wild Form have no family
    # (references/wild-king-forms.md).
    "The Wild King": [("OtherForms", 0.57, "Humanoid", ""), ("CasterForm", 0.32, "Humanoid", "Elf"),
                      ("RavenForm", 0.11, "Humanoid", "Winged")],
}
# Labels the handbook marks tentative and EV-0323 refutes (Vaelorian takes no Winged bonus).
DROPPED = {"Time-Lost Battalion": {"Winged"}}


# Searched along with the gear: the critical strike flask and the expertise flask. Their bonus works in Hyjal Summit and
# the Barrow Deeps only, so Onyxia keeps Flask of the Titans. The first is the starting one (the setup's own).
FLASKS = ["Flask of Natural Aggression", "Flask of Natural Precision"]


def scenarios(raid, boss):
    zone = ZONES[raid["name"]]
    areas = [AREAS[a.strip()] for a in boss["biome"].split(",")]
    labels = [m.replace("(Tentative)", "").strip() for m in boss["mobType"].split(",")]
    mobs = [l for l in labels if l in MOBS]
    families = [FAMILIES[l] for l in labels if l not in MOBS]
    name = boss["name"]
    split = SPLITS.get(name)
    if not split:
        if len(mobs) != 1 or len(families) > 1:
            sys.exit(f"{name}: needs a SPLITS entry for {labels}")
        split = [(name, 1.0, mobs[0], families[0] if families else "")]
    used = {m for _, _, m, _ in split} | {f for _, _, _, f in split if f}
    missing = set(mobs) | set(families)
    missing -= used | DROPPED.get(name, set())
    if missing or used - set(mobs) - set(families):
        sys.exit(f"{name}: split does not match the handbook types {labels}")
    flask = "Flask of the Titans" if raid["name"] == "Onyxia's Lair" else ""
    return [{"name": label, "weight": w, "areas": areas, "zone": zone, "mob": m, "family": f, "flask": flask}
            for label, w, m, f in split]


def signature(scs, duration, flasks):
    return json.dumps([duration, flasks] + [[s["weight"], sorted(s["areas"]), s["zone"], s["mob"], s["family"], s["flask"]] for s in scs])


def main():
    sub, muti, out = map(os.path.abspath, sys.argv[1:4])
    data = json.load(open(HANDBOOK))
    kill_file = f"{out}/killtimes.json"
    if not os.path.exists(kill_file):
        sys.exit(f"No {kill_file}: run scripts/killtimes.mjs {out} first")
    kills = json.load(open(kill_file))["kills"]
    sims = json.load(open(os.path.join(os.path.dirname(HANDBOOK), "raidSims.json")))
    jobs = {"sub": {}, "muti": {}}
    bosses = []
    # Grouped by raid so each search starts from a neighbour's winner.
    for raid in sorted(data["raids"], key=lambda r: ["Hyjal Summit", "Barrow Deeps", "Onyxia's Lair"].index(r["name"])):
        for boss in raid["encounters"]:
            spec = "muti" if boss["name"] == "Well of Sorrow" else "sub"
            # Nythus himself is Plant (confirmed by the user, Dec 2026), so there is no "without Plant" variant.
            variants = [(boss["name"], scenarios(raid, boss))]
            for name, scs in variants:
                if name not in kills:
                    sys.exit(f"{name}: no kill time in {kill_file}")
                duration = kills[name]["duration"]
                flasks = [] if raid["name"] == "Onyxia's Lair" else FLASKS
                sig = signature(scs, duration, flasks)
                group = jobs[spec].setdefault(sig, {"id": f"{spec}{len(jobs[spec]) + 1:02d}", "duration": duration,
                                                    "flasks": flasks, "handbook": [], "scenarios": scs})
                # The handbook's present set for the boss: a candidate, and kept on a tie.
                if name in sims and sims[name] not in group["handbook"]:
                    group["handbook"].append(sims[name])
                bosses.append({"raid": raid["name"], "boss": name, "spec": spec, "group": group["id"],
                               "duration": duration, "fastest": kills[name]["fastest"], "scenarios": scs})
    os.makedirs(out, exist_ok=True)
    # crafts.mjs writes which items need a profession (Bind on Pickup crafts, "Requires <Profession>"); the harness
    # allows any two professions per gear set and sims each set with the pair it uses.
    prof_file = f"{out}/professions.json"
    if not os.path.exists(prof_file):
        sys.exit(f"No {prof_file}: run scripts/crafts.mjs {out} first (after sync.sh)")
    item_profs = json.load(open(prof_file))
    for spec, base in (("sub", sub), ("muti", muti)):
        aplvars = {"Use Slice and Dice": "false" if spec == "sub" else "true",
                   "Start In Stealth": "true" if spec == "sub" else "false",
                   "Use Backstab": "false", "Use Expose Armor": "false"}
        json.dump({"base": base, "apl": f"{REPO}/ui/specs/rogue/dps/apls/default.apl.json", "aplVars": aplvars,
                   "out": f"{out}/{spec}", "maxUseCooldownMin": MAX_USE_COOLDOWN_MIN, "exclude": EXCLUDE,
                   "itemProfessions": item_profs, "groups": list(jobs[spec].values()),
                   "scale": float(os.environ.get("BIS_SCALE", "1"))},
                  open(f"{out}/{spec}.job.json", "w"), indent=1)
    json.dump(bosses, open(f"{out}/bosses.json", "w"), indent=1)
    for b in bosses:
        print(b["group"], b["boss"], "|", f"{b['duration']} s (fastest {b['fastest']:.1f})", "|", "; ".join(
            f"{s['weight']:.2f} {s['mob']}/{s['family'] or '-'}" for s in b["scenarios"]), "|", ",".join(b["scenarios"][0]["areas"]))
    print(f"{len(bosses)} bosses, {len(jobs['sub'])} sub groups, {len(jobs['muti'])} muti groups")


main()
