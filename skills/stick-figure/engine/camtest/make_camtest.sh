#!/usr/bin/env bash
# Camera test reel: renders engine/camtest to camtest.mp4 and checks the camera of every frame.
#   bash make_camtest.sh [out_dir]          PREVIEW=0.5 (default) for a fast 540x960 preview, PREVIEW=1 for full size
# Needs only ffmpeg, Node and Playwright (kit/node_modules or a global install); no voice models.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ENGINE="$(cd "$HERE/.." && pwd)"
KIT="$(cd "$ENGINE/../../../kit" && pwd)"
export NODE_PATH="$KIT/node_modules${NODE_PATH:+:$NODE_PATH}"
OUT="$(mkdir -p "${1:-$HERE/out}" && cd "${1:-$HERE/out}" && pwd)"
export PREVIEW="${PREVIEW:-0.5}"
cd "$HERE"
echo "== camera log + check"
node "$ENGINE/tools/render.js" camlog "$OUT/cam.json" | grep -v '^\[page\]' || true
python3 "$ENGINE/tools/camcheck.py" "$OUT/cam.json" | tee "$OUT/camcheck.txt" || true
echo "== rendering (PREVIEW=$PREVIEW)"
node "$ENGINE/tools/render.js" video "$OUT/camtest.mp4" | grep -v '^\[page\]' | tail -2
echo "done: $OUT/camtest.mp4"
