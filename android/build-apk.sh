#!/usr/bin/env bash
# Builds an installable Android APK of the current game, using only the local
# Android SDK (no Gradle, no downloads): vite build -> assets, aapt2, javac, d8,
# zipalign, apksigner (debug key). Output: release/IronstrideTactics-build<N>.apk
# usage: bash android/build-apk.sh [buildNumber]
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="$(cygpath -u "${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}")"
BT="$SDK/build-tools/35.0.0"
PLAT="$SDK/platforms/android-35/android.jar"
JBIN="$(cygpath -u "${JAVA_HOME:-C:/Program Files/Android/Android Studio/jbr}")/bin"
N="${1:-$(git rev-list --count HEAD)}"
OUT=android/build
APK="release/IronstrideTactics-build$N.apk"

echo "== web build #$N"
GITHUB_RUN_NUMBER="$N" npx vite build >/dev/null
rm -rf "$OUT"; mkdir -p "$OUT/res" "$OUT/gen" "$OUT/obj" "$OUT/dex" "$OUT/assets" release
cp -r dist "$OUT/assets/www"
rm -f "$OUT/assets/www/sw.js" # assets are already on the device; no service worker needed

echo "== music (64 kbps copies for the APK; web keeps the originals)"
MC=android/build-cache/music
for f in public/assets/music/*.m4a; do
  b="$(basename "$f")"
  if [ ! -f "$MC/$b" ] || [ "$f" -nt "$MC/$b" ]; then
    powershell -NoProfile -ExecutionPolicy Bypass -File android/tools/shrink-music.ps1 public/assets/music "$MC" 64; break
  fi
done
cp "$MC"/*.m4a "$OUT/assets/www/assets/music/"

echo "== icons"
"$JBIN/java" android/tools/IconGen.java "$OUT/res"

echo "== resources + manifest"
"$BT/aapt2.exe" compile --dir "$OUT/res" -o "$OUT/res.zip"
"$BT/aapt2.exe" link -o "$OUT/base.apk" -I "$PLAT" --manifest android/AndroidManifest.xml \
  -A "$OUT/assets" --java "$OUT/gen" --min-sdk-version 24 --target-sdk-version 35 \
  --version-code "$N" --version-name "0.3.$N" "$OUT/res.zip"

echo "== compile"
"$JBIN/javac" -source 8 -target 8 -Xlint:-options -bootclasspath "$PLAT" -d "$OUT/obj" \
  "$OUT/gen/com/ironstride/tactics/R.java" android/src/com/ironstride/tactics/MainActivity.java
"$BT/d8.bat" --release --lib "$PLAT" --min-api 24 --output "$OUT/dex" $(find "$OUT/obj" -name '*.class')
python -I android/tools/addDex.py "$OUT/base.apk" "$OUT/dex/classes.dex" "$OUT/unaligned.apk"

echo "== align + sign"
"$BT/zipalign.exe" -p -f 4 "$OUT/unaligned.apk" "$OUT/aligned.apk"
"$BT/apksigner.bat" sign --ks "$(cygpath -u "$USERPROFILE")/.android/debug.keystore" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias androiddebugkey --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner.bat" verify "$APK"
ls -la "$APK"
echo "== done: $APK"
