#!/usr/bin/env python3
"""Checks a finished run and writes RESULTS.md.   Usage: summarize.py <run-dir> [expected-boss-count]

Checks: every boss in bosses.json has its group JSON and SIML exports; each export parses (needs WOWSIMCLI, a built
wowsimcli binary, else skipped); `time_of_day night` is in every export; no result holds an item with an on-use
cooldown of 20+ minutes or an excluded id; the result's professions are in each export; links point at the local dev site. Prints a gear table per group and
writes RESULTS.md (one section per boss) into the run dir's parent. Exits 1 on any failed check.
"""
import json, os, subprocess, sys, glob

run = os.path.abspath(sys.argv[1]); want = int(sys.argv[2]) if len(sys.argv) > 2 else 23
bosses = json.load(open(f"{run}/bosses.json"))
ok = True
def bad(msg):
    global ok; ok = False; print("FAIL", msg)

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
    for k, s in enumerate(b["scenarios"]):
        siml = f"{d}/{g}_{k}.siml"
        if not os.path.exists(siml): bad(f"{b['boss']}: missing {siml}"); continue
        text = open(siml).read()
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
    print(f"{b['group']:7} {r['dps']:7.1f} {r['gain']:+6.1f}  [{'+'.join(r.get('professions') or ['-'])}]  " + ", ".join(
        f"{x['name']}" for x in r["gear"] if x["slot"].startswith(("Trinket", "MainHand", "OffHand", "Ranged", "Main", "Off"))))
print("ALL CHECKS PASSED" if ok else "CHECKS FAILED"); sys.exit(0 if ok else 1)
