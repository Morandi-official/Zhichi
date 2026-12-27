#!/usr/bin/env bash
# Reuse the reviewed emulator configuration, UI probe and scratch signing policy.
# Two devices on the same hosted runner, serially. No data is wiped at handoff.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
export PROFILE_UPGRADE_ONLY=1 AVD_SCREEN=normal
base="$RUNNER_TEMP"
ci="$GITHUB_WORKSPACE/ci"
# Only the configuration and cold boot blocks are shared. No login, day-feed,
# diagnostic upload or other networked UI flow is invoked by this probe.
python3 -IB - "$ci/sand-avd.sh" "$base" <<'PY'
from pathlib import Path
import sys
src=Path(sys.argv[1]).read_text()
base=Path(sys.argv[2])
cut='\ninstall_image 35\n'
assert src.count(cut)==1 and src.count('export AVD_LOG=')==1
setup=src.split(cut)[0]
start=src[src.index('export AVD_LOG='):src.index('keytool -genkeypair')]
assert start.count('emulator -avd sand-avd ')==1
assert setup.count('install_image() {')==1
target=setup[setup.index('install_image() {'):setup.index('# Only permit this ephemeral')]
target=target.replace('install_image() {','install_target() {').replace('sand-avd','target-avd')
start=start.replace('emulator -avd sand-avd ','emulator -avd "$name" ').replace('evidence/emulator.log','evidence/$run.log')
assert '-no-snapshot' in start and '-wipe-data' not in start
# Match the standard hosted launch probe. Plus airplane-mode provisioning
# after boot, before installing any APK. No game timer or budget changes.
idle=src[src.index("python3 -IB - <<'PYCPU'"):].split("\nPYCPU\n",1)[0]+"\nPYCPU\n"
assert "occupied<.35" in idle and 'range(1,91)' in idle
(base/'cloud-idle.sh').write_text(idle)

(base/'cloud-setup.sh').write_text(setup+'\n'+target)
(base/'cloud-boot.sh').write_text(start)
PY
source "$base/cloud-setup.sh"
[[ ! -e "$ANDROID_AVD_HOME/sand-avd.avd" && ! -e "$ANDROID_AVD_HOME/target-avd.avd" ]]
test "$SAND_FIXED_COINS" = 1
install_image 35
install_target 35
platform="$ANDROID_HOME/platforms/android-35/android.jar"
if [[ ! -f "$platform" ]];then sdkmanager 'platforms;android-35' >/dev/null;fi
cd "$base"
test ! -f scratch.p12
keytool -genkeypair -keystore scratch.p12 -alias smoke -keyalg RSA -keysize 2048 -dname CN=AVD     -validity 1 -storepass temporary -keypass temporary >/dev/null 2>&1
sign(){
 "$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26     --v1-signing-enabled false --v4-signing-enabled false --out "$2" "$1"
}
sign unsigned.apk smoke.apk
sign updated-unsigned.apk updated.apk
mkdir transfer
(
 cd transfer
 mkdir classes
 cat > AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="cn.twoplay.cloudprobe">
    <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35" />
    <application android:label="Offline cloud QA" android:allowBackup="false"/>
    <instrumentation android:name=".CloudFixture" android:targetPackage="cn.twoplay.arcade.unity"/>
</manifest>
XML
 javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" -d classes "$ci/CloudFixture.java"
 "$sdk/d8" --lib "$platform" --min-api 26 --output . classes/cn/twoplay/cloudprobe/*.class
 "$sdk/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o pre.apk
 zip -q pre.apk classes.dex
 "$sdk/zipalign" -f 4 pre.apk aligned.apk
)
sign transfer/aligned.apk cloud-fixture.apk
# Enforce device isolation *before* installing or starting the application.
launch(){
 local name="$1" run="$2"
 source "$base/cloud-boot.sh"
 # Let first boot provisioning finish before disabling radios. Android setup
 # can otherwise enable Wi-Fi again while the runner waits for idle.
 source "$base/cloud-idle.sh"
 adb shell settings put global wifi_wakeup_enabled 0
 adb shell settings put global wifi_scan_always_enabled 0
 adb shell cmd connectivity airplane-mode enable
 adb shell svc wifi disable
 adb shell svc data disable
 test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
 sleep 3
 for attempt in {1..30};do
  if ! adb shell ip route show table all |grep -E '^default .*dev (wlan|rmnet|eth)' >/dev/null;then break;fi
  adb shell svc wifi disable
  adb shell svc data disable
  sleep 1
 done
 adb shell ip route show table all >"evidence/routes-$run"
 if grep -Eq '^default .*dev (wlan|rmnet|eth)' "evidence/routes-$run";then exit 1;fi
 test "$(adb emu avd name | head -n 1 |tr -d '\r')" = "$name"
 echo "Boot provisioning samples before install $(wc -l <evidence/provisioning.txt)"
 echo "PASS isolated AVD $run"
}
retire(){
 adb emu kill >/dev/null
 for _ in {1..60};do
  if ! kill -0 "$epid" 2>/dev/null;then break;fi
  sleep 1
 done
 if kill -0 "$epid" 2>/dev/null;then exit 1;fi
 wait "$epid" || true
 trap - EXIT
 sleep 3
}
launch sand-avd source
adb install --no-streaming smoke.apk >evidence/install.txt
bash "$ci/profile-fixture.sh" "$sdk" "$platform"
adb install --no-streaming cloud-fixture.apk >evidence/install-transfer.txt
timeout 630 python3 -IB "$ci/cloud-check.py" "$base/evidence" source
retire
launch target-avd target
adb install --no-streaming updated.apk >evidence/install-target.txt
adb install --no-streaming cloud-fixture.apk >evidence/install-probe-target.txt
timeout 410 python3 -IB "$ci/cloud-check.py" "$base/evidence" target
retire
launch sand-avd source-reboot
timeout 120 python3 -IB "$ci/cloud-check.py" "$base/evidence" return
retire
echo 'PASS two offline Android emulators, backup kept on source'
