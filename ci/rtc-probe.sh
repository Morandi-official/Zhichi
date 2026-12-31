#!/usr/bin/env bash
# Hosted disposable device only. No production identity, media, room, or signing key.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$#" == 1 && "$1" =~ ^[0-9a-f]{40}$ ]]
test -c /dev/kvm
base="$(mktemp -d "$RUNNER_TEMP/webrtc.XXXXXXXX")"
client="$base/source"
sdk="$(bash ci/sdk.sh)"
export ANDROID_SERIAL=emulator-5554
export ANDROID_USER_HOME="$base/android-user"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME" ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
export PATH="$sdk:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
mkdir -p "$ANDROID_AVD_HOME" "$base/device"
echo 'Pinning native engine sources and SDK'
git init -q "$client"
git -C "$client" remote add origin https://github.com/Morandi-official/Zhichi.git
git -C "$client" sparse-checkout set --no-cone '/android/src/cn/twoplay/arcade/Rtc*.java' '/android/src/cn/twoplay/arcade/PlaybackLevel.java' \
    '/android/src/cn/twoplay/arcade/CarMotion.java' '/android/src/cn/twoplay/arcade/BtEncoder.java' '/android/src/cn/twoplay/arcade/MusicLane.java' '/android/src/cn/twoplay/arcade/CarStage.java' '/android/src/cn/twoplay/arcade/CarWindow.java' '/android/src/cn/twoplay/arcade/RoomLink.java'
git -C "$client" fetch -q --no-tags --depth 1 --filter=blob:none origin "$1"
test "$(git -C "$client" rev-parse FETCH_HEAD)" = "$1"
git -C "$client" checkout -q --detach "$1"
test "$(git -C "$client" rev-parse HEAD)" = "$1"
test -s "$client/android/src/cn/twoplay/arcade/RtcCamera.java"
test -z "$(find "$client/android" -type l -print -quit)"
aar="$base/rtc.aar"
curl --disable --fail --silent --show-error --proto '=https' --retry 3 \
    --connect-timeout 15 --max-time 120 --max-filesize 50000000 -o "$aar" \
    'https://repo.maven.apache.org/maven2/io/github/webrtc-sdk/android/150.7871.10/android-150.7871.10.aar'
echo "a7fce0bd117e52e7dcf5f89a8a706ff4b7c03fb54f496fb404a03f87b215e343  $aar" | sha256sum -c -
echo 'Preparing Android 15 x86_64 with simulated cameras'
image='system-images;android-35;google_apis;x86_64'
sdkmanager --install "emulator" "platform-tools" "platforms;android-35" "$image" >"$base/sdk.log" 2>&1
test -s "$ANDROID_JAR"
avd="$ANDROID_AVD_HOME/rtc.avd"
avdmanager create avd --name rtc --package "$image" --path "$avd" --device pixel_6 \
  >"$base/create.log" 2>&1 <<<no
test -s "$avd/config.ini"
sed -i -E '/^(hw[.]lcd[.](width|height|density)|hw[.]camera[.](front|back)|hw[.]audio(Input|Output)|skin[.](name|path|dynamic))[[:space:]]*=/d' "$avd/config.ini"
cat >>"$avd/config.ini" <<'CONFIG'

hw.lcd.width=540
hw.lcd.height=1200
hw.lcd.density=228
skin.dynamic=yes
hw.camera.front=emulated
hw.camera.back=emulated
hw.audioInput=yes
hw.audioOutput=yes
CONFIG
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$avd" >"$ANDROID_AVD_HOME/rtc.ini"
emulator -list-avds > "$base/list"
grep -Fxq rtc "$base/list"
sudo -n chown "$(id -un)" /dev/kvm
# The default microphone source is silence. No host camera or host audio.
emulator -avd rtc -no-window -no-boot-anim -no-snapshot -no-metrics \
    -camera-front emulated -camera-back emulated -gpu swangle \
    -accel on -cores 4 -memory 4096 -port 5554 >"$base/emulator.log" 2>&1 &
pid=$!
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
for _ in {1..75}; do
    kill -0 "$pid"
    if [[ "$(adb get-state 2>/dev/null || true)" == device ]]; then break; fi
    sleep 2
done
[[ "$(adb get-state 2>/dev/null || true)" == device ]]
for _ in {1..100}; do
    kill -0 "$pid"
    if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
    sleep 2
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
[[ "$(adb shell getprop ro.boot.qemu | tr -d '\r')" == 1 || "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
[[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == 35 ]]
[[ "$(adb shell getprop ro.product.cpu.abi | tr -d '\r')" == x86_64 ]]
adb shell settings put global stay_on_while_plugged_in 7
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
echo 'Android 15 booted'
fixture="$(realpath ci/rtc-probe/ci.sh)"
cd "$base/device"
timeout 930 bash "$fixture" "$client" "$aar"
