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
install_image() {
    image="system-images;android-$1;google_apis;x86_64"
    echo "Preparing Android $1"
    sdkmanager --install "emulator" "platform-tools" "$image" >"$base/image.log" 2>&1
    local dst="$ANDROID_AVD_HOME/sand-avd.avd"
    avdmanager create avd --force --name sand-avd --package "$image" --path "$dst" --device pixel_6 \
      > "$base/evidence/avd.log" 2>&1 <<<no
    test -s "$dst/config.ini"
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
renderer=swiftshader
if [[ "$AVD_SCREEN" == compact ]]; then renderer=swangle; fi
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
case "${AVD_SCREEN:-}" in
  normal) adb shell wm size 900x2000; adb shell wm density 380 ;;
  compact) adb shell wm size 540x1200; adb shell wm density 228 ;;
  *) exit 1 ;;
esac
adb shell getprop ro.product.cpu.abilist >evidence/abi.txt
adb shell settings put global stay_on_while_plugged_in 7
adb shell settings put secure show_ime_with_hard_keyboard 0
keytool -genkeypair -keystore scratch.p12 -alias smoke -keyalg RSA -keysize 2048 -dname CN=AVD \
    -validity 1 -storepass temporary -keypass temporary >/dev/null 2>&1
"$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
    --v1-signing-enabled false --v4-signing-enabled false --out smoke.apk unsigned.apk
adb install --no-streaming smoke.apk >evidence/install.txt 2>&1
echo "Installed disposable copy"
adb logcat -c
rc=0
timeout 570 python3 -IB "$GITHUB_WORKSPACE/ci/sand-probe.py" "$base/evidence" || rc=$?
adb logcat -d -b crash -t 300 >evidence/avd-crash.log 2>/dev/null || true
exit "$rc"
