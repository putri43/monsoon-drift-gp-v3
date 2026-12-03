#!/bin/bash
# Take the 4 staged screenshots of MONSOON DRIFT GP v3 (1280x720, JPEG q88).
set -u
DIR=~/workspace/makefun/best-racing-game-20261202-2000-v3
CHROME=~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell
PORT=8124
cd "$DIR"
python3 -m http.server $PORT --bind 127.0.0.1 >/tmp/http-v3.log 2>&1 &
SRV=$!
sleep 1
for spec in "1-cover.jpg:cover" "2-start.jpg:start" "3-boost.jpg:boost" "4-finish.jpg:end"; do
  name="${spec%%:*}"
  shot="${spec##*:}"
  base="${name%.jpg}"
  "$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
    --window-size=1280,720 --virtual-time-budget=30000 \
    --screenshot="$DIR/screenshots/$base.png" \
    "http://127.0.0.1:$PORT/game/index.html?shot=$shot&seed=7" >/tmp/chrome-v3-$shot.log 2>&1
  echo "shot $shot -> $base.png"
done
kill $SRV 2>/dev/null
for f in "$DIR"/screenshots/*.png; do
  j="${f%.png}.jpg"
  python3 -c "
from PIL import Image
im = Image.open('$f').convert('RGB')
im.save('$j', 'JPEG', quality=88)
"
  rm -f "$f"
done
ls -la "$DIR/screenshots/"
