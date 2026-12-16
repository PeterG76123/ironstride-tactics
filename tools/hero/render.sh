#!/usr/bin/env bash
# Hi-res promo stills of mechs into the given folder, two PNGs each (studio backdrop, transparent).
# Needs the dev server on :5174. usage: bash tools/hero/render.sh <outDir> <id,id,...> [px=2048] [pose=Idle]
set -e
cd "$(dirname "$0")/../.."
OUT="$TEMP/hero-dom.html"
mkdir -p "$1"
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader \
  --virtual-time-budget=900000 --user-data-dir="$TEMP/chrome-hero" --dump-dom \
  "http://localhost:5174/tools/hero/index.html?only=$2&px=${3:-2048}&pose=${4:-Idle}" 2>/dev/null > "$OUT"
python -I tools/hero/save.py "$OUT" "$1"
