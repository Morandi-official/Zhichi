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
 mkdir reader assets
 # Read the exact standard JSON to be embedded. The fixture gets a reduced
 # expectation list, with neither script evaluation nor source-host requests.
 python3 -IB - "$src/sources.json" <<'SOURCES'
import json,hashlib,sys
from pathlib import Path
data=Path(sys.argv[1]).read_bytes()
rows=json.loads(data)
assert len(data)<1048576 and isinstance(rows,list) and 3<=len(rows)<=20000
assert len({r['bookSourceUrl'] for r in rows})==len(rows)
assert all(isinstance(r['bookSourceUrl'],str) and r['bookSourceUrl']
           and isinstance(r['bookSourceName'],str) and r['bookSourceName'] for r in rows)
reduced=[]
for r in rows:
    one={'u':r['bookSourceUrl'],'n':r['bookSourceName']}
    if isinstance(r.get('enabled'),bool): one['e']=r['enabled']
    reduced.append(one)
Path('assets/qa-expected.json').write_text(json.dumps(reduced,ensure_ascii=False,separators=(',',':')),'utf-8')
Path('reader/sources.json').write_bytes(data)
print('PASS seed input count',len(rows),'sha256',hashlib.sha256(data).hexdigest())
SOURCES
 curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' -o reader/legado.apk https://github.com/HapeLee/legado-with-MD3/releases/download/3.26.34/legado-3.26.34-comic-arm64-v8a.apk
 echo '2e20ddb6f384967dc84a7da3c9e43bb9afc35b972207d550c9afd0d065afe119  reader/legado.apk'|sha256sum -c
 "$sdk/aapt2" compile --dir "$src/res" -o res.zip
 for code in 150 152;do
    mkdir "c$code" "d$code" "m$code"
    if [[ "$code" == 150 ]];then
       files=("$src/old/ReaderFactory.java" "$src/old/ReaderBootstrap.java")
       embed=()
    else
       files=("$src/ReaderFactory.java" "$src/ReaderBootstrap.java" "$src/ReaderSeeds.java")
       embed=(reader/sources.json)
    fi
    javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" -d "c$code"         "$src/Launcher.java" "$src/SeedProbe.java" "${files[@]}"
    "$sdk/d8" --min-api 26 --lib "$platform" --output "d$code" "c$code"/cn/twoplay/arcade/*.class
    sed "s/versionCode=\"150\"/versionCode=\"$code\"/" "$src/AndroidManifest.xml" > "m$code/AndroidManifest.xml"
    "$sdk/aapt2" link -I "$platform" --manifest "m$code/AndroidManifest.xml" -o "base$code.apk" res.zip
    zip -q -X -0 "base$code.apk" reader/legado.apk assets/qa-expected.json "${embed[@]}"
    zip -q -X -j -0 "base$code.apk" "d$code/classes.dex"
    "$sdk/zipalign" -P 16 4 "base$code.apk" "unsigned$code.apk"
 done
 # Same-version update with only one trailing LF in the seed asset.
 # This changes the batch fingerprint without changing the catalogue.
 printf '\n' >>reader/sources.json
 zip -q -X -0 base152.apk reader/sources.json
 "$sdk/zipalign" -P 16 4 base152.apk delta-unsigned.apk
 python3 -IB - <<'DELTA'
import zipfile
def seeds(name):
    with zipfile.ZipFile(name) as z:
        return z.read("reader/sources.json")
assert seeds("unsigned152.apk")+b'\n'==seeds("delta-unsigned.apk")
DELTA
 mv unsigned150.apk unsigned.apk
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
# Same ephemeral signing key on both versions, no release secrets.
"$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26    --v1-signing-enabled false --v4-signing-enabled false --out update.apk unsigned152.apk
"$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 --v1-signing-enabled false --v4-signing-enabled false --out delta.apk delta-unsigned.apk
for item in smoke update delta;do
   "$sdk/apksigner" verify --print-certs "$item.apk" > "evidence/$item.sign"
   grep -F 'certificate SHA-256 digest:' "evidence/$item.sign" >"evidence/$item.cert"
done
cmp evidence/smoke.cert evidence/update.cert
cmp evidence/smoke.cert evidence/delta.cert
echo 'PASS both minimal hosts use the same ephemeral signing certificate'
adb install --no-streaming smoke.apk >evidence/install.txt 2>&1
app=cn.twoplay.arcade.unity
adb logcat -c
adb shell am start -W -n "$app/cn.twoplay.arcade.Launcher" >/dev/null
trap 'adb emu kill >/dev/null 2>&1 || :' EXIT
timeout 480 python3 -IB "$src/check.py"
