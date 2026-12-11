#!/bin/zsh
cd /private/tmp/mouthlife-quest
S=/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad
Q=$S/g1f2qa
export PLAYWRIGHT_DIR=/private/tmp/pw
echo "head $(git rev-parse --short HEAD), status: $(git status --short | wc -l) dirty"
npx tsc --noEmit > $Q/tsc.log 2>&1; echo "tsc exit $?"
npx vitest run > $Q/vitest.log 2>&1; echo "vitest exit $?"; grep -E 'Test Files|Tests ' $Q/vitest.log
npm run build > $Q/build.log 2>&1; echo "build exit $?"
(cd dist && find . -type f | sort) > $Q/dist-names.txt
awk '{print $2}' $S/vr-r3/web-dist-baseline.txt | sort > $Q/base-names.txt
echo "dist name diff:"; diff $Q/base-names.txt $Q/dist-names.txt
npm run build:quest > $Q/bq.log 2>&1; echo "build:quest exit $? warnings $(grep -ic warn $Q/bq.log)"
NAMES="iwer __MOUTHLIFE_QUEST__ $(grep -m1 "const testOnly = /" scripts/quest/smoke.mjs | sed -E "s@.*= /(.*)/;@\1@" | tr "|" " ")"; echo "names: $(echo $NAMES | wc -w)"; for n in ${=NAMES}; do
  c=$(grep -rl "$n" dist-quest 2>/dev/null | wc -l | tr -d ' '); [ "$c" != 0 ] && echo "  LEAK $n: $c"; done; echo "leak scan done"
npm run build:quest:test > $Q/bqt.log 2>&1; echo "build:quest:test exit $? warnings $(grep -ic warn $Q/bqt.log)"
run() { mode=$1; i=$2; flag=""; [ $mode != dev ] && flag="--$mode"; start=$(date +%s)
  node scripts/quest/smoke.mjs $flag > $Q/run-$mode-$i.log 2>&1; code=$?
  echo "$mode run $i exit $code $(grep -E 'checks passed' $Q/run-$mode-$i.log) ($(( $(date +%s) - start )) s)"; grep -E '^FAIL ' $Q/run-$mode-$i.log | cut -c1-400; }
for i in 1 2 3; do run dist-test $i; done
for i in 1 2 3; do run dev $i; done
for i in 1 2 3; do run dist $i; done
for i in 1 2 3; do node scripts/quest/webParity.mjs > $Q/parity-$i.log 2>&1; echo "parity $i exit $? $(tail -1 $Q/parity-$i.log)"; done
echo ALLDONE
