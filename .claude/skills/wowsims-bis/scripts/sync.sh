#!/usr/bin/env bash
# Brings the WoWSims Forever checkout to the latest origin/master before a run, so the sim code, the item database
# (assets/database/db.json) and the rotation file are current. Prints the commit used. Stops if it cannot.
# Tracked local edits (a lock file, say) are stashed around the fast-forward and put back; the checkout is never
# switched off its branch and nothing is reset.
set -euo pipefail
REPO="${FOREVER_REPO:-${WOWSIMS_REPO:-$HOME/dev/forever}}"
git -C "$REPO" rev-parse --git-dir >/dev/null 2>&1 || { echo "No wowsims/forever checkout at $REPO (set FOREVER_REPO)" >&2; exit 1; }
git -C "$REPO" fetch origin master
branch="$(git -C "$REPO" rev-parse --abbrev-ref HEAD)"
[ "$branch" = master ] || { echo "$REPO is on '$branch', not master: the run would use that branch's code. Switch it to master first." >&2; exit 1; }
if [ "$(git -C "$REPO" rev-parse HEAD)" != "$(git -C "$REPO" rev-parse origin/master)" ]; then
  stashed=0
  if [ -n "$(git -C "$REPO" status --porcelain --untracked-files=no)" ]; then
    git -C "$REPO" stash push -m bis-sync >/dev/null && stashed=1
  fi
  git -C "$REPO" merge --ff-only origin/master || { [ "$stashed" = 1 ] && git -C "$REPO" stash pop >/dev/null; echo "Cannot fast-forward $REPO (local commits?)" >&2; exit 1; }
  if [ "$stashed" = 1 ]; then git -C "$REPO" stash pop >/dev/null || { echo "Stash pop conflicted in $REPO; resolve it (git stash list)" >&2; exit 1; }; fi
fi
dirty="$(git -C "$REPO" status --porcelain --untracked-files=no -- sim proto assets ui/specs | wc -l)"
[ "$dirty" = 0 ] || { echo "Uncommitted edits under sim/, proto/, assets/ or ui/specs in $REPO: the run would not be the published sim." >&2; exit 1; }
# The Go protobuf code is generated and not committed: rebuild it when the protos changed (make checks timestamps).
make -C "$REPO" sim/core/proto/api.pb.go >/dev/null
echo "forever $(git -C "$REPO" rev-parse --short HEAD) $(git -C "$REPO" log -1 --format=%cI) (db.json: $(git -C "$REPO" log -1 --format=%cI -- assets/database/db.json))"
