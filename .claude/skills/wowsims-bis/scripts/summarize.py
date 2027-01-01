#!/usr/bin/env python3
"""Checks a finished run and writes RESULTS.md.   Usage: summarize.py <run-dir> [expected-boss-count]

Checks: every boss in bosses.json has its group JSON and SIML exports; each export parses (needs WOWSIMCLI, a built
wowsimcli binary, else skipped); `time_of_day night` is in every export; no result holds an item with an on-use
cooldown of 20+ minutes or an excluded id; the result's professions, fight length and flask are in each export; links point at the local dev site. Prints a gear table per group and
writes RESULTS.md (one section per boss) into the run dir's parent, and <run-dir>/checked.json, which sheet.mjs needs.
Exits 1 on any failed check.
"""
import json, os, re, subprocess, sys

run = os.path.abspath(sys.argv[1]); want = int(sys.argv[2]) if len(sys.argv) > 2 else 23
bosses = json.load(open(f"{run}/bosses.json"))
ok = True
def bad(msg):
    global ok; ok = False; print("FAIL", msg)

def table(head, rows):
    return ["", "| " + " | ".join(head) + " |", "|" + " --- |" * len(head)] + ["| " + " | ".join(map(str, x)) + " |" for x in rows] + [""]

def diff(r): return f"{r['diff']:+.1f} (se {r['se']:.1f})"

if len(bosses) != want: bad(f"{len(bosses)} bosses in bosses.json, expected {want}")
jobs = {}
for spec in ("sub", "muti"):
    f = f"{run}/{spec}.job.json"
    if os.path.exists(f): jobs[spec] = json.load(open(f))
exclude = set(jobs.get("sub", {}).get("exclude", [])) | {10725, 16022}
cli = os.environ.get("WOWSIMCLI")
out = ["# Best-in-slot per boss", ""]
for b in bosses:
    g = b["group"]; d = f"{run}/{b['spec']}"
    try: r = json.load(open(f"{d}/{g}.json"))
    except Exception as e: bad(f"{b['boss']}: no {g}.json ({e})"); continue
    for it in r["gear"]:
        if it["id"] in exclude: bad(f"{b['boss']}: holds excluded item {it['name']}")
    out.append(f"## {b['raid']} - {b['boss']} ({'Mutilate' if b['spec']=='muti' else 'Subtlety'}) {r['dps']:.1f} DPS, "
               f"{r['gain']:+.1f} vs setup gear [{g}], professions: {', '.join(r.get('professions') or ['none'])}")
    out.append(f"Fight length {r['duration']:.0f} s (fastest kill {b['fastest']:.1f} s), {r['flask']}. " + ("The Handbook's set stays: nothing beat it by more than noise."
               if r["handbookKept"] else f"{r['handbookGain']:+.1f} DPS (se {r['handbookSe']:.1f}) over the Handbook's set."))
    if r["duration"] != b["duration"]: bad(f"{b['boss']}: simmed at {r['duration']} s, kill time says {b['duration']} s")
    if (b["raid"] == "Onyxia's Lair") != (r["flask"] == "Flask of the Titans"): bad(f"{b['boss']}: wrong flask {r['flask']}")
    out += table(["Flask", "Best set with it", "Same gear, flask swapped", "Gear that changes"],
                 [[f["flask"], diff(f), f"{f['swapDiff']:+.1f} (se {f['swapSe']:.1f})", ", ".join(f["changes"] or []) or "-"]
                  for f in r["flasks"] or []]) if r.get("flasks") else []
    out += table(["Trinkets (each one's best pair)", "Flask", "DPS"], [[t["trinkets"], t["flask"], diff(t)] for t in r["trinkets"] or []])
    out += table(["If the kill takes", "Best trinkets", "Flask", "Over this set"],
                 [[f"{d} s", t["trinkets"], t["flask"], diff(t)] for d, ts in sorted(r["otherLengths"].items(), key=lambda x: float(x[0])) for t in ts])
    if r.get("trinketTiming"):
        out += table(["On-use trinket", "Pressed", "Over the rotation's own timing"],
                     [[t["trinket"], t["when"], diff(t)] for t in r["trinketTiming"]])
    for k, s in enumerate(b["scenarios"]):
        siml = f"{d}/{g}_{k}.siml"
        if not os.path.exists(siml): bad(f"{b['boss']}: missing {siml}"); continue
        text = open(siml).read()
        if not re.search(rf"^\s*duration {b['duration']}$", text, re.M): bad(f"{siml}: fight length is not {b['duration']} s")
        if re.sub(r"\W+", "_", r["flask"]).lower() not in text: bad(f"{siml}: flask is not {r['flask']}")
        if "time_of_day night" not in text: bad(f"{siml}: no time_of_day night")
        for p in r.get("professions") or []:
            if p.lower() not in text.lower(): bad(f"{siml}: profession {p} not in the export")
        if cli and subprocess.run([cli, "siml", "parse", siml], capture_output=True).returncode: bad(f"{siml}: does not parse")
        link = r["links"].get(s["name"]) or list(r["links"].values())[k]
        if not link.startswith("http://127.0.0.1:8081/"): bad(f"{siml}: link host is not the local dev site")
        out.append(f"- {s['name']} (weight {s['weight']}, {s['mob']}/{s['family'] or '-'}, areas {','.join(s['areas'])}, "
                   f"zone {s['zone']}): {link}")
        out.append(f"  SIML: {siml}")
    out.append("")
open(os.path.join(os.path.dirname(run), "RESULTS.md"), "w").write("\n".join(out))
seen = set()
for b in bosses:
    if b["group"] in seen: continue
    seen.add(b["group"]); r = json.load(open(f"{run}/{b['spec']}/{b['group']}.json"))
    print(f"{b['group']:7} {r['dps']:7.1f} {r['gain']:+6.1f}  {r['duration']:.0f}s {r['flask'].split()[-1]:10} [{'+'.join(r.get('professions') or ['-'])}]  " + ", ".join(
        f"{x['name']}" for x in r["gear"] if x["slot"].startswith(("Trinket", "MainHand", "OffHand", "Ranged", "Main", "Off"))))
json.dump({"ok": ok, "scale": min(j["scale"] for j in jobs.values())}, open(f"{run}/checked.json", "w"))
print("ALL CHECKS PASSED" if ok else "CHECKS FAILED"); sys.exit(0 if ok else 1)
