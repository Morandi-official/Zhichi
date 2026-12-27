#!/usr/bin/env bash
# Own test target only. No private input, no account or network access.
set -euo pipefail
umask 077
sdk="${1:?}"
jar="${2:?}"
src="$(realpath "$(dirname "$0")")"
mkdir classes
cat > AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="cn.twoplay.sceneprobe">
    <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35" />
    <application android:label="Sand QA" android:allowBackup="false" />
    <instrumentation android:name=".SandFixture" android:targetPackage="cn.twoplay.arcade.unity" />
</manifest>
XML
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar" -d classes "$src/SandFixture.java"
"$sdk/d8" --lib "$jar" --min-api 26 --output . classes/cn/twoplay/sceneprobe/SandFixture.class
"$sdk/aapt2" link -I "$jar" --manifest AndroidManifest.xml -o pre.apk
zip -q pre.apk classes.dex
"$sdk/zipalign" -f 4 pre.apk aligned.apk
if [[ "${3:-}" == compile-only ]]; then exit 0; fi
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && "$ANDROID_SERIAL" == emulator-5554 ]]
"$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
    --v1-signing-enabled false --v4-signing-enabled false --out fixture.apk aligned.apk
adb install --no-streaming fixture.apk >evidence/fixture-install.txt
mode="${3:-scene}"
case "$mode" in
    launch) expect=empty-profile ;;
    scene) expect=created ;;
    *) exit 1 ;;
esac
adb shell am instrument -w -e phase "$mode" cn.twoplay.sceneprobe/.SandFixture >evidence/fixture-result.txt
grep -q "scene_fixture=$expect" evidence/fixture-result.txt
grep -q 'INSTRUMENTATION_CODE: -1' evidence/fixture-result.txt
adb shell am force-stop cn.twoplay.arcade.unity
echo "PASS offline scratch fixture ($expect)"
