#!/bin/bash
# An independent, read-only code review by Claude Sonnet 5.6 of one task (or one sprint) from
# docs/vr-sprint-plan.md. The coding agent runs it after each commit and fixes what it finds.
#
#   scripts/quest/sonnetQa.sh <task or sprint> <base commit>[..<last commit>] [report file]
#   scripts/quest/sonnetQa.sh A1 HEAD~1
#   scripts/quest/sonnetQa.sh batch-1 1a2b3c4..5d6e7f8      not what was committed after it
#
# The review reads a copy of HEAD (or of the last commit) in a folder of its own, with its own node_modules and the dist-quest/ there
# is when it starts, so the coder goes on working here meanwhile. The copy is removed at the end.
#
# Exit 0: the last line is exactly "VERDICT: PASS" and the checks line says "tsc ok" and "0 failed".
# Exit 1: exactly "VERDICT: FAIL". Exit 2: no verdict, the reviewer ran no type check or no tests, or it
# said PASS over a failed check: that is never a pass. Reports go to reports/vr-qa/, which Git ignores.
# All of it is read before it starts: this file may change while a review runs.
main() {
set -u
cd "$(dirname "$0")/../.." || exit 2
[ $# -ge 2 ] || { echo "usage: $0 <task or sprint> <base commit>[..<last commit>] [report file]" >&2; exit 2; }
TASK="$1"
FROM="${2%%..*}"; LAST=HEAD
case "$2" in *..*) LAST="${2##*..}" ;; esac
BASE="$(git rev-parse --verify --quiet "$FROM^{commit}")" || { echo "no such commit: $FROM" >&2; exit 2; }
HEAD_SHA="$(git rev-parse --verify --quiet "$LAST^{commit}")" || { echo "no such commit: $LAST" >&2; exit 2; }
[ "$BASE" != "$HEAD_SHA" ] || { echo "nothing to review: $2" >&2; exit 2; }
REPORT="${3:-reports/vr-qa/${TASK}-$(git rev-parse --short "$HEAD_SHA").md}"
mkdir -p "$(dirname "$REPORT")"
REPORT="$(cd "$(dirname "$REPORT")" && pwd)/$(basename "$REPORT")"

COPY="$(mktemp -d "${TMPDIR:-/tmp}/mouthlife-qa-XXXXXX")" || exit 2
trap 'git worktree remove --force "$COPY/repo" 2>/dev/null; rm -rf "$COPY"; git worktree prune' EXIT
trap 'exit 2' INT TERM
git worktree add --quiet --detach "$COPY/repo" "$HEAD_SHA" || { echo "could not make the copy to review" >&2; exit 2; }
# A copy that shares its blocks with this one costs a Mac no space; elsewhere it is a plain copy.
for d in node_modules dist-quest; do
  [ -d "$d" ] && { cp -Rc "$d" "$COPY/repo/$d" 2>/dev/null || cp -R "$d" "$COPY/repo/$d"; }
done

read -r -d '' PROMPT <<EOF
You are the QA reviewer for task or batch ${TASK} of docs/vr-sprint-plan.md. Another agent wrote the code. Review only; never edit a file.

1. Read AGENTS.md, sections 1 to 3 and 16 of docs/vr-sprint-plan.md (16, if it is there, is the newest and wins), and the plan's text for ${TASK}.
2. If it is named sprint-X or batch-N, review all its tasks together and look hardest at how they fit. Read the change: git diff ${BASE}..${HEAD_SHA}, and the files around it as far as you need.
3. Look for: behaviour that differs from the task; bugs a player would meet; each edge case the task lists, with or without a test; rules of section 1 broken (the flat apps changed, gaps crossed without floss, the view rolled, hand or head positions stored or sent, anything sent to another site beyond what the plan allows, garbage made every frame); tests that were weakened, skipped, or cannot fail; shared files edited beyond what the task allows; text not sent through translation after task B5; numbers that need a headset kept outside src/quest/tuning.ts.
4. Run "npx tsc --noEmit", and "npx vitest run <file>" for the test files that cover the change. Do not run the browser checks, start servers or build. Each Bash call is one plain command in this folder: anything with cd, &&, ;, |, > or \$( ) is refused. Use Read, Grep and Glob to look at files.

Report only what you can show. For each finding: severity (BLOCKER, MAJOR or MINOR), file:line, what goes wrong and when, and the fix. If something is not proven, say UNSURE. No praise and no style remarks. List the checks you ran with their results, and what you did not check.

The line before the last must be "CHECKS RAN: tsc <ok or failed>; vitest <files> files, <passed> passed, <failed> failed", from what you ran and nothing else.
The last line must be exactly "VERDICT: PASS" (no BLOCKER and no MAJOR) or "VERDICT: FAIL", with nothing else on it.
EOF

# A stock Mac has no timeout command; perl's alarm does the same.
LIMIT=(perl -e 'alarm shift; exec @ARGV' 1500)
command -v timeout >/dev/null && LIMIT=(timeout 1500)
(cd "$COPY/repo" && "${LIMIT[@]}" claude -p --model claude-sonnet-5-6 --permission-mode dontAsk --strict-mcp-config --no-chrome --no-session-persistence \
  --allowedTools "Read,Grep,Glob,Bash(git diff *),Bash(git log *),Bash(git show *),Bash(git status),Bash(git status *),Bash(npx tsc --noEmit),Bash(npx vitest run),Bash(npx vitest run *)" \
  --disallowedTools "Edit,Write,NotebookEdit,WebFetch,WebSearch" \
  <<<"$PROMPT") >"$REPORT" || { echo "the review did not run, or took over 25 minutes; see $REPORT" >&2; exit 2; }

cat "$REPORT"
# The last two lines. Bold or code marks round them are let through; any other word is not.
LAST_TWO="$(grep -v '^[[:space:]]*$' "$REPORT" | tail -2 | sed -E 's/^[*`[:space:]]+//; s/[*`[:space:]]+$//')"
CHECKS="$(head -1 <<<"$LAST_TWO")"
VERDICT="$(tail -1 <<<"$LAST_TWO")"
grep -Eq '^CHECKS RAN: tsc (ok|failed); vitest [1-9][0-9]* files?, ' <<<"$CHECKS" || { echo "no line of checks that ran before the verdict in $REPORT: not a review" >&2; exit 2; }
case "$VERDICT" in
  "VERDICT: PASS")
    # "10 failed" must not read as "0 failed", nor may a failed suite follow it.
    grep -Eq '^CHECKS RAN: tsc ok; vitest [1-9][0-9]* files?, [1-9][0-9,]* passed, 0 failed\.?$' <<<"$CHECKS" ||
      { echo "PASS over checks that did not all pass in $REPORT: not a pass" >&2; exit 2; }
    exit 0 ;;
  "VERDICT: FAIL") exit 1 ;;
  *) echo "no verdict in $REPORT" >&2; exit 2 ;;
esac
}
main "$@"; exit
