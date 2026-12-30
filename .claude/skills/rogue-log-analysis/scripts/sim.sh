#!/usr/bin/env bash
# Usage: sim.sh <job.json>   Sims a logged setup and its variants (harness/logsim_test.go) on the WoWSims checkout.
set -euo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="${FOREVER_REPO:-$HOME/dev/forever}"
JOB="$(realpath "$1")"
OV="$(mktemp)"; LOG="${JOB%.json}.log"; trap 'rm -f "$OV"' EXIT
echo "{\"Replace\":{\"$REPO/cmd/wowsimcli/cmd/zz_logsim_test.go\":\"$SKILL/harness/logsim_test.go\"}}" > "$OV"
cd "$REPO"
echo "WoWSims $(git log -1 --format='%h %cs')"
LOGSIM_JOB="$JOB" LOGSIM_OUT="${JOB%.json}-out.json" go test --tags=with_db -overlay "$OV" ./cmd/wowsimcli/cmd -run '^TestLogSim$' -count=1 -v >"$LOG" 2>&1 || { grep -vE "iterations took" "$LOG" | tail -30; exit 1; }
grep -E "^(ACTION|SIM)" "$LOG"
