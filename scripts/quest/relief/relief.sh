#!/bin/bash
# A picture of a surface becomes a 512 x 512 relief tile (red and green the tilt, blue the height, laid out as
# plaque_film.webp is), with Comfy Tatami on iDream. Free, about a minute (docs/vr-sprint-plan.md, 16.7).
#
#   scripts/quest/relief/relief.sh <picture.png|jpg> <name>      e.g. enamel_reference.jpg enamel_relief
#
# Writes assets-src/vr/street/<name>.png and src/quest/assets/street/<name>.webp here. On iDream it only adds files,
# under C:\tmp\mouthlife-3d\in and \out\tatami, named <name>-<time>.
set -euo pipefail
cd "$(dirname "$0")/../../.."
PICTURE="${1:-}"; NAME="${2:-}"
[ -f "$PICTURE" ] && [[ "$NAME" =~ ^[a-z][a-z0-9_]*$ ]] || { echo "usage: $0 <picture> <name in small letters>" >&2; exit 2; }
command -v cwebp >/dev/null || { echo "cwebp is missing" >&2; exit 2; }
PC="${IDREAM:-jeffr@10.55.0.1}"
DIR='C:\tmp\mouthlife-3d'
PY='C:\Users\jeffr\Documents\ComfyUI\.venv\Scripts\python.exe'
TAG="$NAME-$(date +%m%d%H%M%S)"
EXT="${PICTURE##*.}"

if ! ssh "$PC" "curl -s -m 5 http://127.0.0.1:8199/queue" | grep -q queue_running; then
  echo "Tatami does not answer on iDream. Start it there with $DIR\\start_tatami.cmd, then run this again." >&2
  exit 1
fi
scp -q "$PICTURE" "$PC:C:/tmp/mouthlife-3d/in/$TAG.$EXT"
scp -q scripts/quest/relief/pack_relief.py "$PC:C:/tmp/mouthlife-3d/in/$TAG-pack.py"
ssh "$PC" "cmd /c $DIR\\run_tat.cmd $TAG.$EXT $TAG" </dev/null | grep -E "^$TAG (success|error)|rror" | head -5
ssh "$PC" "$PY $DIR\\in\\$TAG-pack.py $DIR\\out\\tatami\\${TAG}_normal_00001.png $DIR\\out\\tatami\\${TAG}_height_00001.png $DIR\\out\\tatami\\$TAG-tile.png" </dev/null
mkdir -p assets-src/vr/street src/quest/assets/street
scp -q "$PC:C:/tmp/mouthlife-3d/out/tatami/$TAG-tile.png" "assets-src/vr/street/$NAME.png"
for Q in 92 85 78 70 60; do
  cwebp -quiet -q $Q -sharp_yuv "assets-src/vr/street/$NAME.png" -o "src/quest/assets/street/$NAME.webp"
  SIZE=$(wc -c < "src/quest/assets/street/$NAME.webp" | tr -d ' ')
  [ "$SIZE" -le 60000 ] && break
done
echo "src/quest/assets/street/$NAME.webp: $SIZE bytes at quality $Q; $(shasum -a 256 "src/quest/assets/street/$NAME.webp" | cut -d' ' -f1)"
[ "$SIZE" -le 60000 ] || { echo "over 60 KB: use a calmer picture" >&2; exit 1; }
