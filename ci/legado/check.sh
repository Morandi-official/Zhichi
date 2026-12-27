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
sdk="$(bash ci/sdk.sh)"
src="$ci/legado"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
if [[ ! -f "$platform" ]];then sdkmanager 'platforms;android-35' >/dev/null;fi
(
 cd "$base"
 mkdir classes reader assets
 # Public, immutable client input. Decode only JSON data. Never evaluate JS or visit source hosts.
 curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' --max-filesize 400000 --max-time 90 \
    -o catalog.js https://raw.githubusercontent.com/Morandi-official/Zhichi/647a731ff2b4bbd17c301e391373502423adcb7e/web/reader-catalog.js
 echo '0e8732e2574c17bc19ac2de9d563c570966b74521517194697873526916c7309  catalog.js'|sha256sum -c
 python3 -IB - <<'SOURCES'
import json,hashlib
from pathlib import Path
source=Path('catalog.js').read_text('utf-8')
assert source.startswith('export default ')
rows=json.loads(source[15:])
assert isinstance(rows,list) and len(rows)==286
assert len({r['bookSourceUrl'] for r in rows})==286
assert all(r['bookSourceUrl'].startswith('https://') and 'sourceUrls' not in r for r in rows)
data=(json.dumps(rows,separators=(',',':'),ensure_ascii=False)+'\n').encode('utf-8')
assert hashlib.sha256(data).hexdigest()=='32056fabafdbc75eab1c09132ae2d5fe1537e9c5d82dc9e7941451bb7e45632e'
Path('assets/qa-sources.json').write_bytes(data)
print('PASS pinned client JSON, 286 distinct source rules')
SOURCES
 curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' -o reader/legado.apk https://github.com/HapeLee/legado-with-MD3/releases/download/3.26.34/legado-3.26.34-comic-arm64-v8a.apk
 echo '2e20ddb6f384967dc84a7da3c9e43bb9afc35b972207d550c9afd0d065afe119  reader/legado.apk'|sha256sum -c
 javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" -d classes "$src"/*.java
 "$sdk/d8" --min-api 26 --lib "$platform" --output . classes/cn/twoplay/arcade/*.class
 "$sdk/aapt2" compile --dir "$src/res" -o res.zip
 "$sdk/aapt2" link -I "$platform" --manifest "$src/AndroidManifest.xml" -o base.apk res.zip
 zip -q -X -0 base.apk classes.dex reader/legado.apk assets/qa-sources.json
 "$sdk/zipalign" -P 16 4 base.apk unsigned.apk
)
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
app=cn.twoplay.arcade.unity
adb logcat -c
adb shell am start -W -n "$app/cn.twoplay.arcade.Launcher" >/dev/null
trap 'adb logcat -d -s AndroidRuntime:E |grep -E "(Exception|Error|Caused by:|\.arcade\.|\.legado\.)"|head -24|cut -c1-230 || :; adb emu kill >/dev/null 2>&1 || :' EXIT
timeout 440 python3 -IB "$src/check.py"
