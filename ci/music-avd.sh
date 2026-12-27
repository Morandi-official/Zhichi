#!/usr/bin/env bash
# Only a disposable GitHub-hosted emulator and a throwaway local signature.
set -Eeuo pipefail
trap 'echo "Emulator check failed near line $LINENO"' ERR
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
base="$RUNNER_TEMP"
AVD_SCREEN=normal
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
install_image() {
    image="system-images;android-$1;google_apis;x86_64"
    echo "Preparing Android $1"
    for attempt in 1 2 3;do
      if sdkmanager --install "emulator" "platform-tools" "$image" >"$base/image.log" 2>&1;then break;fi
      grep -iE "error|warning" "$base/image.log" |tail -4|cut -c1-130 || true
      if ((attempt==3));then exit 1;fi
      sleep 3
    done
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
echo "Starting isolated emulator"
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
    echo "AVD lacks ARM64 translation. No native test possible on this image."
    exit 1
fi
echo "Android booted with ARM64 translation"
adb shell wm size >evidence/panel.txt
adb shell wm density >>evidence/panel.txt
grep -Fqx "Physical size: ${panel_w}x${panel_h}" <(tr -d '\r' <evidence/panel.txt)
adb shell getprop ro.product.cpu.abilist >evidence/abi.txt
adb shell settings put global stay_on_while_plugged_in 7
adb shell settings put secure show_ime_with_hard_keyboard 0
# Boot-time Android services may restore connectivity after initial provisioning.
# Wait until the initial SIM and Wi-Fi policy have both settled.
sleep 32
adb shell settings put global wifi_wakeup_enabled 0
adb shell settings put global wifi_scan_always_enabled 0
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
sleep 3
# Check both address families before installing the app and synthetic profile.
stable=0
for attempt in {1..55};do
  adb shell ip -4 route show table all >evidence/routes
  adb shell ip -6 route show table all >>evidence/routes
  if ! grep -Eq '^default .*dev (wlan|rmnet|eth)' evidence/routes;then
    stable=$((stable+1))
    if (( stable>=8 ));then break;fi
    sleep 1
    continue
  fi
  stable=0
  adb shell cmd connectivity airplane-mode enable
  adb shell svc wifi disable
  adb shell svc data disable
  sleep 1
done
if grep -Eq '^default .*dev (wlan|rmnet|eth)' evidence/routes;then exit 1;fi
test "$stable" -ge 8
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
echo 'PASS isolated API 35 AVD before install'
timeout 170 python3 -IB "$GITHUB_WORKSPACE/ci/music-probe/probe.py" "$RUNNER_TEMP/music-test/probe.apk"
