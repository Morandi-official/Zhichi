#!/usr/bin/env bash
# No production signing, user device, account, playback, camera or microphone.
set -euo pipefail
umask 077
[[ "$CONFIRM_OFFLINE_CAR" == true && "$COMPARE_159" =~ ^(true|false)$ ]]
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
base="$RUNNER_TEMP"
ci="$GITHUB_WORKSPACE/ci"
# Stop the normal reader harness before its first installation. This retains
# the reviewed boot, temporary signature and IPv4/IPv6 airplane-mode gates.
python3 -IB - "$ci/reader-avd.sh" "$base/pip-boot.sh" <<'BOOT'
from pathlib import Path
import sys
src=Path(sys.argv[1]).read_text()
cut='\nadb install --no-streaming smoke.apk '
assert src.count(cut)==1
start=src.split(cut,1)[0]+'\n'
for item in ('PROFILE_UPGRADE_ONLY=1 AVD_SCREEN=normal', 'source "$base/reader-boot.sh"',
             'test "$version" = 161', 'airplane-mode enable', 'PASS isolated API 35 AVD before install'):
    assert start.count(item)==1
assert '\nadb install' not in start
with Path(sys.argv[2]).open('x') as f:f.write(start)
BOOT
source "$base/pip-boot.sh"
test "$PWD" = "$RUNNER_TEMP"
test "$ANDROID_SERIAL" = emulator-5554
adb shell pm list features | tr -d '\r' | grep -x 'feature:android.software.picture_in_picture' >/dev/null
test -z "$(adb shell pm list packages cn.twoplay.arcade.unity | tr -d '\r')"
# The default PiP and the blank calibration app request no permission.
# The opt-in, visible corner badge belongs to a separate test-only UID.
[[ "$CORNER_BADGE" =~ ^(true|false)$ ]]
test "$(adb shell getprop ro.boot.qemu | tr -d '\r')" = 1 || test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
(
 mkdir -p pip-helpers/classes
 cd pip-helpers
 javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" -d classes "$ci/PipFixture.java" "$ci/CornerBadge.java"
 "$sdk/d8" --lib "$platform" --min-api 31 --output . classes/cn/twoplay/pipmock/*.class
 for role in pad float; do
   permission=
   component=PipFixture
   if [[ $role == float && $CORNER_BADGE == true ]];then
     component=CornerBadge
     permission='<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />'
   fi
   cat > AndroidManifest.xml <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="cn.twoplay.pip$role">
  <uses-sdk android:minSdkVersion="31" android:targetSdkVersion="35" />
  $permission
  <application android:label="Offline PiP $role" android:allowBackup="false" android:resizeableActivity="true"
       android:theme="@android:style/Theme.Material.NoActionBar.Fullscreen">
    <activity android:name="cn.twoplay.pipmock.$component" android:exported="true"
        android:supportsPictureInPicture="true" android:configChanges="screenLayout|smallestScreenSize|screenSize|orientation|uiMode"
        android:taskAffinity="cn.twoplay.pip$role" />
  </application>
</manifest>
XML
   "$sdk/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o "$role-pre.apk"
   zip -q "$role-pre.apk" classes.dex
   "$sdk/zipalign" -f 4 "$role-pre.apk" "$role-aligned.apk"
   "$sdk/apksigner" sign --ks "$base/scratch.p12" --ks-pass pass:temporary --min-sdk-version 31 \
     --v1-signing-enabled false --v4-signing-enabled false --out "$role.apk" "$role-aligned.apk"
   if "$sdk/aapt2" dump permissions "$role.apk" | grep -i 'uses-permission' | grep -v "android.permission.SYSTEM_ALERT_WINDOW" >/dev/null; then exit 1; fi
   if [[ "$component" == PipFixture ]]; then
     if "$sdk/aapt2" dump permissions "$role.apk" | grep -i 'uses-permission' >/dev/null; then exit 1; fi
   fi
   adb install --no-streaming "$role.apk" >"$base/evidence/pip-$role-install.txt"
 done
)
if [[ "$COMPARE_159" == true ]]; then
 "$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
   --v1-signing-enabled false --v4-signing-enabled false --out previous.apk unsigned159.apk
 adb install --no-streaming previous.apk >evidence/install159.txt
else
 adb install --no-streaming smoke.apk >evidence/install161.txt
fi
mkdir pip-seed
cp "$ci/profile-fixture.sh" "$ci/ProfileFixture.java" pip-seed/
sed -i '/String who=/a\            if(!access.edit().putString("owner",who).commit())return;' pip-seed/ProfileFixture.java
bash pip-seed/profile-fixture.sh "$sdk" "$platform"
if [[ "$CORNER_BADGE" == true ]];then
  # Only our own throwaway fixture on the newly created offline emulator.
  # Do not change the app under test or any other installed package.
  adb -s emulator-5554 shell appops set cn.twoplay.pipfloat SYSTEM_ALERT_WINDOW allow
  result=0
  timeout 1050 python3 -IB "$ci/car-pip.py" || result=$?
  adb -s emulator-5554 shell am force-stop cn.twoplay.pipfloat
  adb -s emulator-5554 shell appops set cn.twoplay.pipfloat SYSTEM_ALERT_WINDOW default
  exit "$result"
fi
timeout 1050 python3 -IB "$ci/car-pip.py"
