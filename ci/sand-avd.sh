#!/usr/bin/env bash
# Isolated runner only. The disposable signing key never leaves this machine.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
export ANDROID_SERIAL=emulator-5554
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sdk="$(bash ci/sdk.sh)"
base="$RUNNER_TEMP"
export ANDROID_USER_HOME="$base/android-user"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
unset ANDROID_SDK_HOME
mkdir -p "$ANDROID_AVD_HOME" "$base/evidence"
# Reviewed in the disposable device job only. Capture is silent. Refuse
# to skip frame-by-frame evidence just because the base image changed.
if [[ "${SAND_PROBE_SECONDS:-545}" == 1350 ]] && ! command -v ffmpeg >/dev/null; then
    sudo -n apt-get -o Acquire::Retries=2 -qq update
    sudo -n apt-get -o Acquire::Retries=2 -y -qq --no-install-recommends install ffmpeg
    command -v ffmpeg >/dev/null
fi
if unzip -p "$base/unsigned.apk" assets/app.js | grep -F 'sandShortcut/' >/dev/null; then
    export SAND_FULLSCREEN=1
fi
# Extra post-session checks for the themed Unity modals. Detect this
# feature without relying on a version number or altering older probes.
check_art=0
if unzip -p "$base/unsigned.apk" classes.dex | LC_ALL=C grep -aF 'cn/twoplay/arcade/SandPrize;' >/dev/null; then
    export SAND_CARDS=1
    # Bind expected rewards to the reviewed package version, never to the
    # result of the OCR check itself.
    version=$("$sdk/aapt2" dump badging "$base/unsigned.apk" | sed -n "s/^package: .*versionCode='\([0-9]*\)'.*/\1/p")
    [[ "$version" =~ ^[0-9]+$ ]]
    if ((version>=115)); then export SAND_FIXED_COINS=1; fi
    if ((version>=116)); then export SAND_SIGN_EDGES=1; fi
    if ((version>=118)); then export SAND_WIN_CARD=1; fi
    if ((version>=123)); then export SAND_WOOD_BADGE=1; fi
    if ((version>=124)); then export SAND_MENU_ART=1; fi
    # Only the full Unity lesson has all three board samples, the paused
    # board, a moving bucket and a real victory. No secrets or signing
    # access here. Use the reviewed checks from main, never app sources.
    if ((version>=122)) && [[ "${SAND_PROBE_SECONDS:-545}" == 1350 && "${HOLIDAY_PROBE:-}" != 1 && "${PROFILE_UPGRADE_ONLY:-}" != 1 ]]; then
        check_art=1
        if ! /usr/bin/python3 -IB -c 'from PIL import Image' 2>/dev/null; then
            sudo -n apt-get -o Acquire::Retries=2 -qq update
            sudo -n apt-get -o Acquire::Retries=2 -qq install -y --no-install-recommends python3-pil
        fi
    fi
fi
install_image() {
    image="system-images;android-$1;google_apis;x86_64"
    echo "Preparing Android $1"
    sdkmanager --install "emulator" "platform-tools" "$image" >"$base/image.log" 2>&1
    local dst="$ANDROID_AVD_HOME/sand-avd.avd"
    avdmanager create avd --force --name sand-avd --package "$image" --path "$dst" --device pixel_6 \
      > "$base/evidence/avd.log" 2>&1 <<<no
    test -s "$dst/config.ini"
    # A wm size override leaves the compositor and virtual GPU at 1080x2400.
    # Change the virtual panel itself, including the 2120:3000 portrait tablet ratio.
    case "${AVD_SCREEN:-}" in
      normal) panel_w=540; panel_h=1200; panel_dpi=228 ;;
      compact)
        if [[ "${SAND_FULLSCREEN:-}" == 1 || "${HOLIDAY_PROBE:-}" == 1 ]]; then
          panel_w=530; panel_h=750; panel_dpi=160
        else
          panel_w=380; panel_h=844; panel_dpi=160
        fi ;;
      *) exit 1 ;;
    esac
    sed -i -E '/^(hw[.]lcd[.](width|height|density)|skin[.](name|path|dynamic))[[:space:]]*=/d' "$dst/config.ini"
    printf '\nhw.lcd.width=%s\nhw.lcd.height=%s\nhw.lcd.density=%s\nskin.dynamic=yes\n' \
      "$panel_w" "$panel_h" "$panel_dpi" >> "$dst/config.ini"
    # Some sdkmanager revisions prefer the XDG home. Pin metadata and
    # actual AVD files to the same ephemeral directory in both tools.
    printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-%s\n' "$dst" "$1" > "$ANDROID_AVD_HOME/sand-avd.ini"
    emulator -list-avds > "$base/evidence/list.txt"
    grep -Fxq sand-avd "$base/evidence/list.txt"
}
# Only permit this ephemeral hosted runner user to access hardware acceleration.
test -c /dev/kvm
sudo chown "$(id -un)" /dev/kvm
install_image 35
cd "$base"

export AVD_LOG="$base/evidence/emulator.log"
# This backend reached interactive scene assets at both screen sizes.
renderer=swangle
emulator -avd sand-avd -no-window -no-boot-anim -no-audio -no-snapshot -no-metrics \
    -gpu "$renderer" -accel on -cores 4 -memory 4096 -port 5554 > "$AVD_LOG" 2>&1 &
epid=$!
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
for _ in {1..60}; do
    kill -0 "$epid"
    if [[ "$(adb get-state 2>/dev/null || true)" == device ]]; then break; fi
    sleep 2
done
[[ "$(adb get-state 2>/dev/null || true)" == device ]]
for _ in {1..100}; do
    if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
    kill -0 "$epid"
    sleep 2
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
[[ "$(adb shell getprop ro.boot.qemu | tr -d '\r')" == 1 || "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
if ! adb shell getprop ro.product.cpu.abilist | grep -q 'arm64-v8a'; then
    echo "AVD lacks ARM64 translation. No Unity test possible on this image."
    exit 1
fi
echo "Android booted with ARM64 translation"
adb shell wm size >evidence/panel.txt
adb shell wm density >>evidence/panel.txt
grep -Fqx "Physical size: ${panel_w}x${panel_h}" <(tr -d '\r' <evidence/panel.txt)
adb shell getprop ro.product.cpu.abilist >evidence/abi.txt
adb shell settings put global stay_on_while_plugged_in 7
adb shell settings put secure show_ime_with_hard_keyboard 0
keytool -genkeypair -keystore scratch.p12 -alias smoke -keyalg RSA -keysize 2048 -dname CN=AVD \
    -validity 1 -storepass temporary -keypass temporary >/dev/null 2>&1
"$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
    --v1-signing-enabled false --v4-signing-enabled false --out smoke.apk unsigned.apk
# A fresh Google APIs emulator is still provisioning at sys.boot_completed.
# Measure the *runner* scheduler, without polling inside the Android game.
# Wait for post-boot idle before the APK is installed. Do not pre-launch,
# precompile or read any app files to warm Unity. A busy host still runs.
python3 -IB - <<'PYCPU' >evidence/provisioning.txt
import time
def totals():
    with open('/proc/stat') as f:
        cpu = list(map(int, f.readline().split()[1:9]))
    return sum(cpu),sum(cpu[3:5])
a,b = totals()
stable = 0
for second in range(1,91):
    time.sleep(1)
    c,d = totals()
    occupied = 1 - (d-b) / max(1,c-a)
    print(second, round(occupied,3))
    stable = stable+1 if occupied<.35 else 0
    if stable==4: break
    a,b = c,d
PYCPU
# A scratch profile must never try to enroll with the private production pair.
if (( ${version:-0} >= 143 )); then
  adb shell cmd connectivity airplane-mode enable
  adb shell svc wifi disable
  adb shell svc data disable
  test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
fi
adb install --no-streaming smoke.apk >evidence/install.txt 2>&1
echo "Installed disposable copy"
if [[ "${SAND_THEME_PROBE:-}" == 1 ]]; then
    # This runner has no update certificate. Test the unmodified app via
    # an Android instrumentation fixture signed with the same one-off key.
    platform="$ANDROID_HOME/platforms/android-35/android.jar"
    if [[ ! -f "$platform" ]]; then sdkmanager "platforms;android-35" >/dev/null; fi
    bash "$GITHUB_WORKSPACE/ci/sand-fixture.sh" "$sdk" "$platform"
    timeout 600 python3 -IB "$GITHUB_WORKSPACE/ci/sand-scenes.py" "$base/evidence"
    exit 0
fi
if [[ "${PROFILE_UPGRADE_ONLY:-}" == 1 ]]; then
    "$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
        --v1-signing-enabled false --v4-signing-enabled false --out updated.apk updated-unsigned.apk
    timeout 300 python3 -IB "$GITHUB_WORKSPACE/ci/profile-avd.py"
    exit 0
fi
# A new installation waits for the owner. Only an ephemeral emulator,
# using its own one-off signing key, may start these offline launch checks.
# Do not seed its user identity, game, WebView or Unity data.
if (( ${version:-0} >= 142 )); then
    platform="$ANDROID_HOME/platforms/android-35/android.jar"
    if [[ ! -f "$platform" ]]; then sdkmanager "platforms;android-35" >/dev/null; fi
    bash "$GITHUB_WORKSPACE/ci/sand-fixture.sh" "$sdk" "$platform" launch
fi
adb logcat -c
rc=0
# This sets only the emulator QA observation budget for the full first
# level. It never changes native game launch, recovery or control deadlines.
case "${SAND_PROBE_SECONDS:-545}" in
    545) budget=570 ;;
    1350) budget=1375 ;;
    *) exit 1 ;;
esac
# Budget only the additional disposable UI session; app deadlines unchanged.
if [[ "${SAND_CARDS:-}" == 1 ]]; then budget=$((budget+205)); fi
(
    for ((i=0;i<budget;i++)); do
        read -r cpu </proc/stat
        printf '%s %s\n' "$i" "$cpu"
        sleep 1
    done
) >evidence/host-cpu.txt &
sampler=$!
timeout "$budget" python3 -IB "$GITHUB_WORKSPACE/ci/sand-probe.py" "$base/evidence" || rc=$?
kill "$sampler" 2>/dev/null || true
wait "$sampler" 2>/dev/null || true
adb logcat -d -b crash -t 300 >evidence/avd-crash.log 2>/dev/null || true
if [[ "$rc" == 0 && "${check_art:-0}" == 1 ]]; then
    /usr/bin/python3 -IB "$GITHUB_WORKSPACE/ci/sand-rim.py" evidence >evidence/frame-audit.txt
    /usr/bin/python3 -IB "$GITHUB_WORKSPACE/ci/sand-animal.py" "$base/unsigned.apk" evidence >>evidence/frame-audit.txt
    echo "Verified native Sand frame, belt, pause, restore and victory"
fi
exit "$rc"
