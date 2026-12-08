#!/usr/bin/env bash
# Build a zach-3d-films reel end to end, with software that is already installed (ffmpeg, Node + Playwright, python3 + numpy);
# nothing is downloaded. Run from anywhere:
#   bash make.sh <project> [voiceover.(wav|mp3|m4a|mpeg) | keep | none] [word-timings.json]
#   keep (default): uses <project>/audio/vo.wav if it is there; none: no voice (steady-pace word times)
#   PREVIEW=1  fast check without depth of field / motion blur        PARTS=3  parallel render processes
#   SKIP_WORDS=1  keep src/words.js as it is (you edited the times by hand)
set -euo pipefail
P="$(cd "${1:?usage: make.sh <project> [voiceover|keep|none] [timings.json]}" && pwd)"; cd "$P"; mkdir -p audio
VOICE="${2:-keep}"; WJ="${3:-}"
[ -n "$WJ" ] && WJ="$(cd "$(dirname "$WJ")" && pwd)/$(basename "$WJ")"
NAME="$(basename "$P")"
case "$VOICE" in
  keep) ;;
  none) rm -f audio/vo.wav ;;
  *) ffmpeg -v error -y -i "$VOICE" -ac 1 -ar 48000 audio/vo.wav
     # trim leading silence so the hook lands on frame 1 (not with given word times: they count from the file's start)
     if [ -z "$WJ" ]; then ffmpeg -v error -y -i audio/vo.wav -af "silenceremove=start_periods=1:start_threshold=-45dB" audio/vo_t.wav && mv audio/vo_t.wav audio/vo.wav; fi ;;
esac
if [ "${SKIP_WORDS:-0}" != 1 ]; then
  echo "== word times"
  ARGS=(); [ -f audio/vo.wav ] && ARGS+=(audio/vo.wav); [ -n "$WJ" ] && ARGS+=(--words "$WJ")
  python3 tools/words.py "${ARGS[@]}"
fi
echo "== camera check"
node render.mjs camlog cam.json | grep -v '^\[page\]' || true
python3 tools/camcheck.py cam.json | tail -n 4 || echo "   (camera check reported issues: see python3 tools/camcheck.py cam.json)"
echo "== sound"
node render.mjs cues audio/cues.json | grep -v '^\[page\]' || true
python3 tools/sound.py
DUR=$(python3 -c "import json;print(json.load(open('audio/cues.json'))['duration'])")
CORES=$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 2)
PARTS="${PARTS:-$(( CORES > 4 ? 4 : (CORES > 1 ? CORES - 1 : 1) ))}"
echo "== rendering ${DUR}s in $PARTS parts ${PREVIEW:+(preview)}"
rm -rf parts; mkdir -p parts; pids=()
for ((k = 0; k < PARTS; k++)); do
  A=$(python3 -c "print(round($DUR*$k/$PARTS*30)/30)"); B=$(python3 -c "print(round($DUR*($k+1)/$PARTS*30)/30)")
  node render.mjs video "parts/p$k.mp4" 30 "$A" "$B" > "parts/log$k.txt" 2>&1 & pids+=($!)
done
fail=0; for p in "${pids[@]}"; do wait "$p" || fail=1; done
if [ "$fail" != 0 ]; then echo "a part failed to render:"; for f in parts/log*.txt; do grep -m3 -iE "error|exception" "$f" || true; done; exit 1; fi
for ((k = 0; k < PARTS; k++)); do [ -s "parts/p$k.mp4" ] || { echo "part $k failed: see $P/parts/log$k.txt"; exit 1; }; echo "file '$P/parts/p$k.mp4'"; done > parts/list.txt
ffmpeg -v error -y -f concat -safe 0 -i parts/list.txt -c copy silent.mp4
echo "== final"
ffmpeg -v error -y -i silent.mp4 -i audio/mix.wav -map 0:v -map 1:a -vf scale=1080:1920:flags=lanczos -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p \
  -af "alimiter=limit=0.85,loudnorm=I=-14:TP=-1.5:LRA=9" -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$NAME.part.mp4"
mv "$NAME.part.mp4" "$NAME.mp4"
echo "done: $P/$NAME.mp4"
