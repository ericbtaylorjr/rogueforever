#!/usr/bin/env bash
# Usage: bis.sh <job.json>   Compiles harness/bis_test.go into the wowsimcli cmd package with `go test -overlay`:
# the repository is not written.
set -euo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="${FOREVER_REPO:-${WOWSIMS_REPO:-$HOME/dev/forever}}"
HANDBOOK_REPO="$(cd "$SKILL/../../.." && pwd)"
export FOREVER_REPO="$REPO"
JOB="$(realpath "$1")"
OUT="$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["out"])' "$JOB")"
mkdir -p "$OUT"
# Latest master first, so sim code and item data are current (BIS_NO_SYNC=1 skips it, for a rerun on the same commit).
[ "${BIS_NO_SYNC:-0}" = 1 ] || "$SKILL/scripts/sync.sh"
echo "{\"Replace\":{\"$REPO/cmd/wowsimcli/cmd/zz_bis_test.go\":\"$SKILL/harness/bis_test.go\"}}" > "$OUT/overlay.json"
{ echo "repo $(git -C "$REPO" rev-parse --short HEAD) $(git -C "$REPO" status --porcelain | wc -l) dirty files; rogueforever $(git -C "$HANDBOOK_REPO" rev-parse --short HEAD) $(git -C "$HANDBOOK_REPO" status --porcelain -- src/content | wc -l) dirty handbook files"; date -Is; } > "$OUT/run.meta"
cd "$REPO"
BIS_DB="$REPO/assets/database/db.json" BIS_JOB="$JOB" go test --tags=with_db -overlay "$OUT/overlay.json" ./cmd/wowsimcli/cmd -run '^TestBis$' -count=1 -timeout 0 -v >"$OUT/run.out" 2>&1 || { tail -c 3000 "$OUT/run.out"; exit 1; }
grep RESULT "$OUT/search.log"
