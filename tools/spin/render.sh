#!/usr/bin/env bash
# Pre-renders the market turntable sheets into src/assets/spin/<id>.webp (the build hashes the names).
# Needs the dev server on :5174 (npm run dev). usage: bash tools/spin/render.sh [id,id,...]
set -e
cd "$(dirname "$0")/../.."
OUT="$TEMP/spin-dom.html"
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader \
  --virtual-time-budget=600000 --user-data-dir="$TEMP/chrome-spin" --dump-dom \
  "http://localhost:5174/tools/spin/index.html${1:+?only=$1}" 2>/dev/null > "$OUT"
python tools/spin/save.py "$OUT" src/assets/spin
