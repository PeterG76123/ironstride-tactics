#!/usr/bin/env bash
# Publish a built APK as a GitHub release so the stable link always serves the newest build:
#   https://github.com/PeterG76123/ironstride-tactics/releases/latest/download/IronstrideTactics.apk
# Usage: bash android/publish-apk.sh <build-number>
set -euo pipefail
N="$1"
SRC="release/IronstrideTactics-build$N.apk"
[ -f "$SRC" ] || { echo "missing $SRC (run android/build-apk.sh $N first)"; exit 1; }
TMP="$(mktemp -d)"; cp "$SRC" "$TMP/IronstrideTactics.apk"
gh release create "build-$N" "$TMP/IronstrideTactics.apk" --title "Build #$N" --notes "Android APK for build #$N. Install on Android: open the file and allow installing from this source." --latest
rm -rf "$TMP"
echo "https://github.com/PeterG76123/ironstride-tactics/releases/latest/download/IronstrideTactics.apk"
