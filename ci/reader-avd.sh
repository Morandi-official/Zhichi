#!/usr/bin/env bash
# Only a disposable GitHub-hosted emulator and a throwaway local signature.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
base="$RUNNER_TEMP"
ci="$GITHUB_WORKSPACE/ci"
export PROFILE_UPGRADE_ONLY=1 AVD_SCREEN=normal
# Keep main's reviewed cold boot, scratch signing and idle checks. Stop at
# the first provisioning step so neither APK can start with radios enabled.
python3 -IB - "$ci/sand-avd.sh" "$base" <<'PY'
from pathlib import Path
import sys
src=Path(sys.argv[1]).read_text()
target=Path(sys.argv[2])/'reader-boot.sh'
cut='\nPYCPU\n'
assert src.count(cut)==1
boot=src.split(cut)[0]+cut
for flag in ('install_image 35\n', 'emulator -avd sand-avd ', '-no-snapshot',
             'keytool -genkeypair', '--out smoke.apk unsigned.apk', 'occupied<.35'):
    assert boot.count(flag)==1
assert 'adb install' not in boot and '-wipe-data' not in boot
with target.open('x') as f:f.write(boot)
PY
test ! -e "$base/scratch.p12"
test ! -e "$base/android-user/avd/sand-avd.avd"
source "$base/reader-boot.sh"
test "$PWD" = "$RUNNER_TEMP"
test "$ANDROID_SERIAL" = emulator-5554
test "$version" = 148
test "$(adb emu avd name | head -1 | tr -d '\r')" = sand-avd
platform="$ANDROID_HOME/platforms/android-35/android.jar"
if [[ ! -f "$platform" ]];then sdkmanager 'platforms;android-35' >/dev/null;fi
adb shell settings put global wifi_wakeup_enabled 0
adb shell settings put global wifi_scan_always_enabled 0
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
sleep 3
# Check both address families before installing the app and synthetic profile.
for attempt in {1..30};do
  adb shell ip -4 route show table all >evidence/routes
  adb shell ip -6 route show table all >>evidence/routes
  if ! grep -Eq '^default .*dev (wlan|rmnet|eth)' evidence/routes;then break;fi
  adb shell svc wifi disable
  adb shell svc data disable
  sleep 1
done
if grep -Eq '^default .*dev (wlan|rmnet|eth)' evidence/routes;then exit 1;fi
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
echo 'PASS isolated API 35 AVD before install'
adb install --no-streaming smoke.apk >evidence/install.txt 2>&1
bash "$ci/profile-fixture.sh" "$sdk" "$platform"
timeout 480 python3 -IB "$ci/reader-check.py"
