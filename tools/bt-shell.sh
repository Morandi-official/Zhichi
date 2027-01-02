#!/usr/bin/env bash
# Build and align a private APK from the prepared UI and local BT and XT releases.
set -euo pipefail
umask 077
if [[ $# -ne 4 ]]; then
    printf 'usage: %s ASSET_ROOT BT_0.9.45_UNIVERSAL_APK XT_0.2.16_APK JADX_1.5.7_ALL_JAR\n' "$0" >&2
    exit 2
fi
sdk_signer="${ANDROID_HOME:-/nonexistent}/build-tools/35.0.0/apksigner"
source "$(cd "$(dirname "$0")" && pwd)/emu.env"
assets="$(cd -- "$1" && pwd -P)"
tv="$(realpath -e -- "$2")"
xt="$(realpath -e -- "$3")"
jadx="$(realpath -e -- "$4")"
cd "$DUO"
platform="$ANDROID_SDK_ROOT/android-35/android.jar"
if [[ ! -f "$assets/index.html" || "$assets" == "$DUO/android" || "$assets" == "$DUO/android/private"* ]]; then
    echo 'Provide only the prepared web root.' >&2
    exit 1
fi
if [[ -n "$(find "$assets" \( -type l -o -iname '*.pem' -o -iname '*.jks' -o -iname '*.key' -o -iname '*.keystore' -o -iname '*.p12' -o -iname '*.apk' \) -print -quit)" ]]; then
    echo 'Unexpected private material, APK or link in the web root.' >&2
    exit 1
fi
mkdir -p "$DUO/lab/btpack"
scratch="$(mktemp -d "$DUO/lab/btpack/build.XXXXXXXX")"
cleanup() {
   if [[ "$scratch" == "$DUO"/lab/btpack/build.???????? ]]; then
       rm -rf -- "$scratch"
   fi
}
trap cleanup EXIT
trap 'echo "CHECK Android package step $LINENO" >&2' ERR
mkdir "$scratch"/{gen,classes,dex}
# io.github.webrtc-sdk:android (unshaded org.webrtc). Stay on the same
# 64-bit ABI as the bundled game. A second ABI would disable translation
# of Unity on some devices. Never accept an unverified local or remote AAR.
rtc_version=150.7871.10
rtc_file="android-$rtc_version.aar"
rtc_aar="${DUO_RTC_AAR:-$scratch/$rtc_file}"
if [[ -z "${DUO_RTC_AAR:-}" ]]; then
    curl --disable --fail --silent --show-error --proto '=https' --retry 3 \
        --connect-timeout 15 --max-time 120 --max-filesize 50000000 \
        -o "$rtc_aar" "https://repo.maven.apache.org/maven2/io/github/webrtc-sdk/android/$rtc_version/$rtc_file"
fi
rtc_jar="$scratch/webrtc.jar"
rtc_so='lib/arm64-v8a/libjingle_peerconnection_so.so'
mkdir -p "$scratch/lib/arm64-v8a"
[[ "$(sha256sum <"$rtc_aar")" == 'a7fce0bd117e52e7dcf5f89a8a706ff4b7c03fb54f496fb404a03f87b215e343  -' ]]
unzip -p "$rtc_aar" classes.jar >"$rtc_jar"
unzip -p "$rtc_aar" "jni/${rtc_so#lib/}" >"$scratch/$rtc_so"
[[ "$(sha256sum <"$rtc_jar")" == '07448a43dc6631a29698f26f8a337af94c4fe24edc5986465624daa42b048686  -' ]]
[[ "$(sha256sum <"$scratch/$rtc_so")" == '46f77ec9d0e624d38f88e9a7ff49e68aed9b5ebceb700876cc28944620e6efc5  -' ]]
# Keep the catalog inert. It is parsed as data on demand, never evaluated or
# bundled into the lobby script. Include upstream license notices in the package.
python3 -I - "$assets" <<'PACK'
import json,sys
from pathlib import Path
root=Path(sys.argv[1])/'reader'
root.mkdir(exist_ok=True)
if root.is_symlink(): raise SystemExit('Unexpected reading path')
for name in ('catalog','notices'):
    raw=Path('web/reader-'+name+'.js').read_text()
    if not raw.startswith('export default '): raise SystemExit('Invalid source pack')
    data=json.loads(raw[15:])
    if not data: raise SystemExit('Empty source pack')
    (root/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
PACK
aapt2 compile --dir android/res -o "$scratch/res.zip"
aapt2 link -I "$platform" --manifest android/AndroidManifest.xml --emit-ids "$scratch/original.ids" \
    -o "$scratch/original.apk" "$scratch/res.zip"
python3 -I tools/xt/package.py prepare "$scratch" "$tv" "$xt" "$jadx"
namespace=()
appid=cn.twoplay.arcade.watch
if [[ "${DUO_SAND_NATIVE:-0}" == 1 ]];then
  appid=cn.twoplay.arcade.unity
  namespace=(--rename-resources-package "$appid")
  # Pin the original signed reader inside the APK, outside the assets exposed
  # to LocalSite. A cached release is allowed only with the very same digest.
  reader_apk="${DUO_READER_APK:-$scratch/legado.apk}"
  if [[ -z "${DUO_READER_APK:-}" ]]; then
    curl --disable --fail --silent --show-error --location --max-redirs 5 \
        --proto '=https' --proto-redir '=https' --retry 3 --max-filesize 80000000 \
        --connect-timeout 15 --max-time 180 -o "$reader_apk" \
        'https://github.com/HapeLee/legado-with-MD3/releases/download/3.26.34/legado-3.26.34-comic-arm64-v8a.apk'
  fi
  python3 -I tools/native-sand/pack.py metadata "$scratch"
  python3 -I tools/native-sand/player.py "$DUO_SAND_APK" "$scratch/player" "$jadx"
fi
aapt2 link -I "$platform" -I "$tv" --rename-manifest-package "$appid" "${namespace[@]}" --manifest "$scratch/AndroidManifest.xml" --stable-ids "$scratch/stable.ids" \
    -0 ogg -0 webp -0 wasm -0 swf -0 webm -A "$assets" --java "$scratch/gen" -o "$scratch/app.apk" "$scratch/res.zip"
mapfile -d '' sources < <(find android/src/cn/twoplay/arcade "$scratch/gen" -type f -name '*.java' ! -name 'Lab*.java' ! -name 'MediaLab*.java' -print0)
# Instrumentation-only build. Match the explicit, private lab manifest.
if grep -Fq 'cn.twoplay.arcade.MediaLabDriver' "$scratch/AndroidManifest.xml"; then
  for testclass in LabBrowse LabCall LabDrive LabFactories LabHighSpeed LabLink LabPanel LabRail LabSocket LabState LabStats MediaLabActivity MediaLabDriver; do
    sources+=("android/src/cn/twoplay/arcade/$testclass.java")
  done
fi
classpath="$rtc_jar"
d8opt=("$rtc_jar")
if [[ "${DUO_SAND_NATIVE:-0}" == 1 ]];then
  sources+=(tools/native-sand/LocalPlayer.java tools/native-sand/optional/*.java)

  car="$scratch/car62.apk"
  curl --disable --fail --silent --show-error --location --max-redirs 4 \
    --proto '=https' --proto-redir '=https' --retry 2 --max-filesize 74347825 \
    --connect-timeout 15 --max-time 160 -o "$car" \
    'https://d3.music.126.net/f4ceaa5f-ca58-4384-be40-9087f2c02c65.apk'
  echo "c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121  $car" | sha256sum -c - --status
  if [[ ! -x "$sdk_signer" ]]; then
    for candidate in /usr/local/lib/android/sdk/build-tools/{35,36,37}.[0-9].[0-9]/apksigner; do
      if [[ -x "$candidate" ]];then sdk_signer="$candidate";break;fi
    done
  fi
  if [[ ! -x "$sdk_signer" ]];then sdk_signer="$(command -v apksigner)";fi
  "$sdk_signer" verify --print-certs "$car" > "$scratch/car.cert"
  grep -Fxq 'Signer #1 certificate SHA-256 digest: 54254d2be09daef48dedc2b4a4f497d153e14ed9d70814fc9c360ee9240827f7' "$scratch/car.cert"
  # Build-time symbols only. Actual classes come from the vendor's read-only APK.
  echo 'package com.netease.cloudmusic; public class CloudMusicApplication extends android.app.Application {}' >"$scratch/CloudMusicApplication.java"
  echo 'package com.netease.cloudmusic.activity; public class CloudMusicRNActivity extends android.app.Activity {}' >"$scratch/CloudMusicRNActivity.java"
  java -Xmx128M -jar tools/ecj.jar -source 8 -target 8 -bootclasspath "$platform" -proc:none -encoding UTF-8 -g:none -d "$scratch/car-api" "$scratch/CloudMusicApplication.java" "$scratch/CloudMusicRNActivity.java"
  classpath+=":$scratch/car-api"
  jar cf "$scratch/car-api.jar" -C "$scratch/car-api" .
  d8opt+=(--classpath "$scratch/car-api.jar")
  classpath+=":$scratch/player/stubs.jar"
  d8opt+=(--classpath "$scratch/player/stubs.jar")
fi
java -Xmx384M -Djava.io.tmpdir="$scratch" -jar tools/ecj.jar -source 8 -target 8 -bootclasspath "$platform:$ANDROID_SDK_ROOT/android-15/core-lambda-stubs.jar" \
    -classpath "$classpath" -proc:none -encoding UTF-8 -g:none -d "$scratch/classes" tools/xt/XtRuntime.java tools/bt/CinemaApplication.java tools/bt/CoverImages.java tools/bt/AuthorPages.java tools/bt/WebLogin.java "${sources[@]}"
mapfile -d '' classes < <(find "$scratch/classes" -type f -name '*.class' -print0)
d8 -JXmx512M --release --min-api 26 --lib "$platform" --output "$scratch/dex" "${d8opt[@]}" "${classes[@]}"
python3 -I tools/xt/package.py assemble "$scratch" "$tv" "$xt" "$jadx"
if [[ "${DUO_SAND_NATIVE:-0}" == 1 ]];then
  python3 -I tools/native-sand/pack.py append "$scratch"
  python3 -IB tools/bt/package.py append-reader "$scratch" "$reader_apk"
  if [[ -n "${DUO_HG_APK:-}" ]]; then
    python3 -IB tools/bt/package.py append-hg "$scratch" "$DUO_HG_APK"
  fi
  python3 -I tests/sand-activity.py "$scratch/combined.apk"
fi
(cd "$scratch" && zip -q -X -0 combined.apk "$rtc_so")
zipalign -f -P 16 4 "$scratch/combined.apk" "$scratch/aligned.apk"
zipalign -c -P 16 4 "$scratch/aligned.apk"
python3 -IB tests/rtc-package.py "$scratch/aligned.apk"
python3 -I tools/xt/package.py verify "$scratch" "$tv" "$xt" "$jadx"
mv -f -- "$scratch/aligned.apk" "$DUO/lab/bt-shell.apk"
printf '%s\n' "$DUO/lab/bt-shell.apk"
