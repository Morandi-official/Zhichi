#!/usr/bin/env bash
# Reuse the handoff boot/guard, substituting only this independent driver.
set -euo pipefail
umask 077
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted ]]
[[ "$GITHUB_WORKSPACE" == "$PWD" && "$HANDOFF_TEST" == true && "$MEDIA_CASE" == none ]]
ci="$GITHUB_WORKSPACE/ci"
python3 -IB - "$ci/handoff-avd.sh" "$RUNNER_TEMP/day-boot.sh" <<'PY'
import sys
from pathlib import Path
s=Path(sys.argv[1]).read_text()
a='timeout 1500 python3 -IB "$ci/handoff-driver.py"'
assert s.count(a)==1 and 'source "$base/test-boot.sh"' in s
with Path(sys.argv[2]).open('x') as f:f.write(s.replace(a,':'))
PY
source "$RUNNER_TEMP/day-boot.sh" test
[[ "$PWD" == "$RUNNER_TEMP" && "$ANDROID_SERIAL" == emulator-5554 ]]
python3 -IB - "$ci" <<'PY'
import runpy,sys
runpy.run_path(sys.argv[1]+'/reader-check.py')['guard']()
PY
(
 mkdir -p day-overlay/classes
 cd day-overlay
 cat >AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="cn.twoplay.dayprobe">
 <uses-sdk android:minSdkVersion="29" android:targetSdkVersion="35"/>
 <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/>
 <uses-permission android:name="android.permission.RECORD_AUDIO"/>
 <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>
 <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
 <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE"/>
 <application android:allowBackup="false" android:label="Day Probe">
  <service android:name=".DayBubble$Call" android:exported="false" android:foregroundServiceType="microphone"/>
  <activity android:name=".DayBubble" android:launchMode="singleTask" android:exported="true"/>
 </application>
</manifest>
XML
 jar="$ANDROID_HOME/platforms/android-35/android.jar"
 javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar" -d classes "$ci/DayBubble.java"
 "$sdk/d8" --lib "$jar" --min-api 29 --output . classes/cn/twoplay/dayprobe/*.class
 "$sdk/aapt2" link -I "$jar" --manifest AndroidManifest.xml -o pre.apk
 zip -q pre.apk classes.dex
 "$sdk/zipalign" -f 4 pre.apk aligned.apk
 "$sdk/apksigner" sign --ks ../scratch.p12 --ks-pass pass:temporary --min-sdk-version 29 \
    --v1-signing-enabled false --v4-signing-enabled false --out day.apk aligned.apk
 adb install --no-streaming day.apk >../evidence/day-overlay-install.txt
)
timeout 780 python3 -IB "$ci/day-media.py"
