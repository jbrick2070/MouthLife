#!/bin/bash
# The whole check at the end of a batch (docs/vr-sprint-plan.md, section 16), in a copy of HEAD with its own
# builds, so the coder can go on writing code here meanwhile (no builds, unit tests or browsers: they would
# slow the sweep until its rounds fail).
#
#   scripts/quest/gate.sh gate                 every part below; the dev server runs its ending and uikit rounds only
#   scripts/quest/gate.sh final                the same, with the whole dev-server sweep
#   scripts/quest/gate.sh reference            one browser, nothing split, all in software
#   scripts/quest/gate.sh long                 J3's hour, on the GPU
#   scripts/quest/gate.sh rounds gum,street    only those rounds of the built sweep, while you go on coding
#   scripts/quest/gate.sh gate sweep parity    only those parts (builds always run): after a fix, never the gate
#
# Parts: units node20 dist dev sweep pages parity. PLAYWRIGHT_DIR names the folder with Playwright in it.
# Exit 0: every part passed. 1: some part failed. 2: the gate could not start. Logs: reports/vr-gate/.
# All of it is read before it starts: this file may change while the gate runs.
main() {
set -u
unset LONG_LAPS # the one-lap trial of J3: never in a gate
cd "$(dirname "$0")/../.." || exit 2
KIND="${1:-}"; shift
case "$KIND" in
  gate|final) PARTS=(units node20 dist dev sweep pages parity) ;;
  reference) PARTS=(reference) ;;
  long) PARTS=(long) ;;
  rounds) PARTS=(rounds); LIST="${1:-}"; shift; [ -n "$LIST" ] || { echo "which rounds? e.g. $0 rounds gum,street" >&2; exit 2; } ;;
  *) echo "usage: $0 gate|final|reference|long [part ...] | rounds <round,round>" >&2; exit 2 ;;
esac
WHOLE=1
[ "$KIND" = rounds ] && WHOLE=0
if [ $# -gt 0 ]; then
  WHOLE=0
  for p in "$@"; do case " ${PARTS[*]} " in *" $p "*) ;; *) echo "no part \"$p\" in $KIND: ${PARTS[*]}" >&2; exit 2 ;; esac; done
  PARTS=("$@")
fi
[ -d "${PLAYWRIGHT_DIR:-}" ] || { echo "set PLAYWRIGHT_DIR to the folder with Playwright in it" >&2; exit 2; }
[ -z "$(git status --porcelain)" ] || echo "note: uncommitted changes here are not in the gate; it checks HEAD" >&2

SHA="$(git rev-parse --short HEAD)"
OUT="$PWD/reports/vr-gate/$(date +%m%d-%H%M)-$KIND-$SHA"
mkdir -p "$OUT"
HOME_DIR="$PWD"
COPY="$(mktemp -d "${TMPDIR:-/tmp}/mouthlife-gate-XXXXXX")" || exit 2
trap 'cd "$HOME_DIR"; git worktree remove --force "$COPY/repo" 2>/dev/null; rm -rf "$COPY"; git worktree prune' EXIT
trap 'kill $(jobs -p) 2>/dev/null; exit 2' INT TERM
git worktree add --quiet --detach "$COPY/repo" HEAD || exit 2
cp -Rc node_modules "$COPY/repo/node_modules" 2>/dev/null || cp -R node_modules "$COPY/repo/node_modules" || exit 2
cd "$COPY/repo" || exit 2
echo "Gate \"$KIND\" on $SHA: $(git log -1 --format=%s). Logs in ${OUT#"$HOME_DIR/"}"

FAILED=()
# part <name> <command>: its output goes to a log, its verdict and time here.
part() {
  local name="$1" t0=$SECONDS; shift
  if "$@" >"$OUT/$name.log" 2>&1; then
    echo "PASS  $name, $((SECONDS - t0)) s: $(grep -Ev '^[[:space:]]*$' "$OUT/$name.log" | tail -1 | cut -c1-160)"
  else
    FAILED+=("$name")
    echo "FAIL  $name, $((SECONDS - t0)) s (${OUT#"$HOME_DIR/"}/$name.log)"
    grep -E '^FAIL|FAIL  tests/| FAIL |Error:' "$OUT/$name.log" | cut -c1-400 | head -12
  fi
}
builds() {
  npm run -s build:quest & local a=$!
  npm run -s build:quest:test & local b=$!
  wait $a; local ra=$?
  wait $b && [ $ra = 0 ]
}
pages() { npm run -s build:pages && node scripts/quest/pagesCheck.mjs; }
parity() { npm run -s build:quest && node scripts/quest/webParity.mjs; }
smoke() { node scripts/quest/smoke.mjs "$@"; }

part builds builds
[ ${#FAILED[@]} = 0 ] || { echo "GATE FAIL: $KIND $SHA: no build to check"; exit 1; }
for p in "${PARTS[@]}"; do
  case "$p" in
    units) part units npx vitest run ;;
    node20) part node20 npx -y node@20 node_modules/vitest/vitest.mjs run ;;
    dist) part dist smoke --dist --write-checks ;;
    dev) if [ "$KIND" = final ]; then part dev smoke --jobs 2 --write-checks; else part dev smoke --only ending,uikit --jobs 2; fi ;;
    sweep) part sweep smoke --dist-test --jobs 2 --write-checks ;;
    reference) part reference smoke --dist-test ;;
    rounds) part rounds smoke --dist-test --only "$LIST" --jobs 2 ;;
    long) part long smoke --dist-test --only long --jobs 1 ;;
    pages) part pages pages ;;
    parity) part parity parity ;;
  esac
done

# New check names, for the coder to commit with the log.
if [ ${#FAILED[@]} = 0 ] && ! git diff --quiet -- scripts/quest/smokeChecks.json; then
  if git -C "$HOME_DIR" diff --quiet HEAD -- scripts/quest/smokeChecks.json; then
    cp scripts/quest/smokeChecks.json "$HOME_DIR/scripts/quest/smokeChecks.json"
    echo "smokeChecks.json has new check names: commit it with the log"
  fi
fi
grep -h "passed only alone in software" "$OUT"/*.log | tail -3
if [ ${#FAILED[@]} -gt 0 ]; then echo "GATE FAIL: $KIND $SHA: ${FAILED[*]}"; exit 1; fi
[ $WHOLE = 1 ] && echo "GATE PASS: $KIND $SHA, $((SECONDS / 60)) min" || echo "PARTIAL: $KIND $SHA: ${PARTS[*]} passed (only the whole gate counts)"
}
main "$@"; exit
