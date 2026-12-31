#!/usr/bin/env bash
# Standalone test application. Use only a temporary test key on a fresh emulator.
set -euo pipefail
umask 077
fixture="$(realpath "$(dirname "$0")")"
src="$(realpath "$1")/android/src/cn/twoplay/arcade"
aar="$(realpath "$2")"
[[ "$#" == 2 || ( "$#" == 3 && "$3" == --compile-only ) ]]
echo "a7fce0bd117e52e7dcf5f89a8a706ff4b7c03fb54f496fb404a03f87b215e343  $aar" | sha256sum -c -
mkdir -p classes dex lib/x86_64
native='lib/x86_64/libjingle_peerconnection_so.so'
unzip -p "$aar" classes.jar >rtc.jar
unzip -p "$aar" "jni/${native#lib/}" >"$native"
echo '07448a43dc6631a29698f26f8a337af94c4fe24edc5986465624daa42b048686  rtc.jar' | sha256sum -c -
echo "ef2dc44b37e826464022965daf9c8bf1c4d25efa7d9f0b8d692c6c90fc9ea80b  $native" | sha256sum -c -
java_files=("$src"/Rtc{Camera,Engine,Meter,Pace,Window}.java "$src"/PlaybackLevel.java "$src"/Car{Stage,Window,Motion}.java "$src"/MusicLane.java "$src"/BtEncoder.java)
if [[ -f "$src/RoomLink.java" ]]; then java_files+=("$src/RoomLink.java"); fi
probe="$fixture/RtcProbe.java"
if [[ "${LATENCY_PROBE:-false}" == true ]]; then
    # Instrument only a build-directory copy and only for this test APK.
    probe="$fixture/markers/RtcProbe.java"
    mkdir -p markers
    python3 -IB - "$src/RtcCamera.java" <<'MARKER'
from pathlib import Path
import sys
code=Path(sys.argv[1]).read_text()
anchor='observer.onFrameCaptured(out);'
if code.count(anchor)!=1 or code.count('.onFrameCaptured(')!=1:
    raise SystemExit('Unexpected Camera2 handoff. Refusing to build the marker probe.')
Path('markers/RtcCamera.java').write_text(code.replace(anchor,'RtcProbe.inject(observer,out);'))
MARKER
    [[ "${java_files[0]}" == "$src/RtcCamera.java" ]]
    java_files[0]=markers/RtcCamera.java
    if [[ "${TEST_DECODER:-production}" == software* ]]; then
        echo 'Diagnostic control only. WebRTC bundled software decoder.'
        [[ "${java_files[1]}" == "$src/RtcEngine.java" ]]
        [[ $(grep -Fc 'new DefaultVideoDecoderFactory(egl)' "$src/RtcEngine.java") == 1 ]]
        sed 's/new DefaultVideoDecoderFactory(egl)/new org.webrtc.SoftwareVideoDecoderFactory()/' "$src/RtcEngine.java" >markers/RtcEngine.java
        java_files[1]=markers/RtcEngine.java
    fi
    if [[ "${TEST_DECODER:-production}" == *bounded ]]; then
        echo 'Diagnostic control only. Compare a 10 to 80 ms local playout window.'
        [[ $(grep -Fc 'nack_count_timeout:8000ms/' "${java_files[1]}") == 1 ]]
        sed 's|nack_count_timeout:8000ms/|nack_count_timeout:8000ms/WebRTC-ForcePlayoutDelay/min_ms:10,max_ms:80/|' "${java_files[1]}" >markers/candidate.tmp
        mv markers/candidate.tmp markers/RtcEngine.java
        java_files[1]=markers/RtcEngine.java
    fi
    echo 'Synthetic timing pattern only. No camera pixels enter WebRTC.'
fi
echo 'Building standalone WebRTC test on Android 15'
javac -encoding UTF-8 -source 8 -target 8 -proc:none -bootclasspath "$ANDROID_JAR:$(dirname "$(command -v d8)")/core-lambda-stubs.jar" \
    -classpath rtc.jar -d classes "${java_files[@]}" "$probe" "$fixture/CarHome.java"
mapfile -t compiled < <(find classes -name '*.class' -type f)
test "${#compiled[@]}" -gt 1
d8 --lib "$ANDROID_JAR" --release --min-api 26 --output dex rtc.jar "${compiled[@]}"
aapt2 link -I "$ANDROID_JAR" --manifest "$fixture/AndroidManifest.xml" -o base.apk
(cd dex && zip -q -X -0 ../base.apk classes*.dex)
zip -q -X -0 base.apk "$native"
zipalign -f -P 16 4 base.apk aligned.apk
zipalign -c -P 16 4 aligned.apk
if [[ "${3:-}" == --compile-only ]]; then exit 0; fi
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && "$ANDROID_SERIAL" == emulator-5554 ]]
[[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 || "$(adb shell getprop ro.boot.qemu | tr -d '\r')" == 1 ]]
keytool -genkeypair -alias scratch -dname 'CN=Disposable WebRTC test' -validity 1 \
    -keyalg RSA -keysize 2048 -storetype PKCS12 -keystore scratch.p12 -storepass temporary
apksigner sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
    --v1-signing-enabled false --v4-signing-enabled false --out fixture.apk aligned.apk
apksigner verify fixture.apk
adb install --no-streaming fixture.apk

pkg=cn.twoplay.arcade
stage_args=()
if [[ "${LATENCY_PROBE:-false}" == true && "${MARKER_MODE:-original}" == stages ]]; then
    height="${MARKER_HEIGHT:-1080}"
    [[ "$height" =~ ^(1080|720|540|360)$ ]]
    stage_args=(--ez staged true --ei markerHeight "$height")
fi
exercise() {
    local expected="$1" until=$((SECONDS + $2))
    adb logcat -c
    adb shell am start -W -n "$pkg/.RtcProbe" --ez soak "${3:-false}" "${stage_args[@]}" > launch.txt
    grep -q 'Status: ok' launch.txt
    while (( SECONDS < until )); do
        adb logcat -d -v raw -s RtcProof:I '*:S' >probe.log
        if grep -q '^FAIL ' probe.log; then break; fi
        if grep -Fq "$expected" probe.log; then
            sed -nE '/^(PASS round [12]|round=[12] phase=)[a-zA-Z0-9 .,=_-]{1,152}$/p' probe.log | tail -10
            sed -nE '/^MEASURE [a-zA-Z0-9 .,=_-]{1,152}$/p' probe.log
            echo "$expected"
            return 0
        fi
        sleep 1
    done
    echo 'Failed to confirm expected loopback result'
    sed -nE '/^MEASURE [a-zA-Z0-9 .,=_-]{1,152}$/p' probe.log
    # Do not print raw logcat, addresses, SDP, ICE or media.
    sed -nE '/^((PASS|FAIL) |round=[12] phase=)[a-zA-Z0-9 .,=_-]{1,152}$/p' probe.log | tail -10
    adb logcat -b crash -d | sed -nE 's/.*(Rtc[A-Za-z]+[.]java:[0-9]+).*/\1/p' | head -6
    return 1
}
if [[ "${LATENCY_PROBE:-false}" == true ]]; then
    for perm in CAMERA RECORD_AUDIO; do
        adb shell pm grant "$pkg" "android.permission.$perm"
    done
    exercise 'PASS native marker measurement' 115
    if ! grep -Eq '^MEASURE markers .*allUnder200=true$' probe.log; then
        echo '::warning::Synthetic Android callback to view target NOT MET. Measurement only.'
    fi
    adb shell am force-stop "$pkg"
    exit 0
fi
exercise 'PASS denied permissions' 30
adb shell am force-stop "$pkg"
for perm in CAMERA RECORD_AUDIO; do
    adb shell pm grant "$pkg" "android.permission.$perm"
done
exercise 'PASS native pair' 130
if [[ "${SHORT_PROBE:-false}" == true ]]; then
    for round in 1 2; do
        grep -Eq "^MEASURE music round=$round offered=[1-9][0-9]* received=[1-9][0-9]* live=1 .* invalid=0 " probe.log
    done
fi
adb shell am force-stop "$pkg"
if [[ "${SHORT_PROBE:-false}" == true ]]; then
    echo 'Short capability check only. Soak NOT tested.'
    exit 0
fi
if [[ "${ROTATION_AB:-false}" == true ]]; then
    stage_args=(--ez rotationAB true)
    exercise 'PASS native rotation comparison' 210 true
else
    exercise 'PASS native car soak' 684 true
fi
