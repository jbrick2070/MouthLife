#!/bin/bash
# An independent, read-only code review by Claude Sonnet of one task (or one sprint) from
# docs/vr-sprint-plan.md. The coding agent runs it after each commit and fixes what it finds.
#
#   scripts/quest/sonnetQa.sh <task or sprint> <base commit> [report file]
#   scripts/quest/sonnetQa.sh A1 HEAD~1
#
# Exit 0: the review ended in "VERDICT: PASS". Exit 1: it ended in "VERDICT: FAIL". Exit 2: no verdict
# (the review did not run or did not finish): that is never a pass. Reports go to reports/vr-qa/, which
# Git ignores.
set -u
cd "$(dirname "$0")/../.." || exit 2
[ $# -ge 2 ] || { echo "usage: $0 <task or sprint> <base commit> [report file]" >&2; exit 2; }
TASK="$1"
BASE="$(git rev-parse --verify --quiet "$2^{commit}")" || { echo "no such commit: $2" >&2; exit 2; }
HEAD_SHA="$(git rev-parse HEAD)"
[ "$BASE" != "$HEAD_SHA" ] || { echo "nothing to review: $2 is HEAD" >&2; exit 2; }
REPORT="${3:-reports/vr-qa/${TASK}-$(git rev-parse --short HEAD).md}"
mkdir -p "$(dirname "$REPORT")"

read -r -d '' PROMPT <<EOF
You are the QA reviewer for task or sprint ${TASK} of docs/vr-sprint-plan.md. Another agent wrote the code. Review only; never edit a file.

1. Read AGENTS.md, sections 1 to 3 of docs/vr-sprint-plan.md, and the plan's text for ${TASK}.
2. If the task is named sprint-X, review all tasks of that sprint together and look hardest at how they fit. Read the change: git diff ${BASE}..${HEAD_SHA}, and the files around it as far as you need.
3. Look for: behaviour that differs from the task; bugs a player would meet; each edge case the task lists, with or without a test; rules of section 1 broken (the flat apps changed, gaps crossed without floss, the view rolled, hand or head positions stored or sent, anything sent to another site beyond what the plan allows, garbage made every frame); tests that were weakened, skipped, or cannot fail; shared files edited beyond what the task allows; text not sent through translation after task B5; numbers that need a headset kept outside src/quest/tuning.ts.
4. Run "npx tsc --noEmit", and "npx vitest run <file>" for the test files that cover the change. Do not run the browser checks, start servers or build.

Report only what you can show. For each finding: severity (BLOCKER, MAJOR or MINOR), file:line, what goes wrong and when, and the fix. If something is not proven, say UNSURE. No praise and no style remarks. List the checks you ran with their results, and what you did not check.

The last line must be exactly "VERDICT: PASS" (no BLOCKER and no MAJOR) or "VERDICT: FAIL".
EOF

# A stock Mac has no timeout command; perl's alarm does the same.
LIMIT=(perl -e 'alarm shift; exec @ARGV' 1500)
command -v timeout >/dev/null && LIMIT=(timeout 1500)
"${LIMIT[@]}" claude -p --model sonnet --permission-mode dontAsk --strict-mcp-config --no-chrome --no-session-persistence \
  --allowedTools "Read,Grep,Glob,Bash(git diff *),Bash(git log *),Bash(git show *),Bash(git status),Bash(git status *),Bash(npx tsc --noEmit),Bash(npx vitest run),Bash(npx vitest run *)" \
  --disallowedTools "Edit,Write,NotebookEdit,WebFetch,WebSearch" \
  <<<"$PROMPT" >"$REPORT" || { echo "the review did not run, or took over 25 minutes; see $REPORT" >&2; exit 2; }

if [ "$(git rev-parse HEAD)" != "$HEAD_SHA" ]; then echo "HEAD moved during the review; run it again" >&2; exit 2; fi
cat "$REPORT"
VERDICT="$(grep -v '^[[:space:]]*$' "$REPORT" | tail -1)"
case "$VERDICT" in
  *"VERDICT: PASS"*) exit 0 ;;
  *"VERDICT: FAIL"*) exit 1 ;;
  *) echo "no verdict in $REPORT" >&2; exit 2 ;;
esac
