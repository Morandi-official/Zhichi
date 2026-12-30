#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Build a separate instrumentation APK. Run the release build first and use the same local signing identity.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME}"
: "${KEYSTORE:?Set KEYSTORE to an absolute path}"
: "${KEY_ALIAS:?Set KEY_ALIAS}"
export PATH="$ANDROID_HOME/build-tools/35.0.0:$ANDROID_HOME/platform-tools:$PATH"
platform="$ANDROID_HOME/platforms/android-36/android.jar"
output=$(mktemp -d)
mkdir -p "$output"/{mapped,classes,dex}
python3 map.py ../build/outputs/mapping/release/mapping.txt "$output/mapped/MobileAcceptance.java"
javac --release 11 -encoding UTF-8 -cp "$platform" -d "$output/classes" "$output/mapped/MobileAcceptance.java"
d8 --min-api 23 --lib "$platform" --output "$output/dex" "$output"/classes/com/hongguotv/mobileqa/*.class
aapt2 link -I "$platform" --manifest AndroidManifest.xml -o "$output/min.apk"
(cd "$output/dex" && zip -q ../min.apk classes.dex)
zipalign -f 4 "$output/min.apk" "$output/aligned.apk"
apksigner sign --v4-signing-enabled false --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" --out "$output/check.apk" "$output/aligned.apk"
printf 'QA APK  %s\n' "$output/check.apk"
