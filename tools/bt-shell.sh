#!/usr/bin/env bash
# Build and align a private APK from the prepared UI and local BT and XT releases.
set -euo pipefail
umask 077
if [[ $# -ne 4 ]]; then
    printf 'usage: %s ASSET_ROOT BT_0.9.45_UNIVERSAL_APK XT_0.2.16_APK JADX_1.5.7_ALL_JAR\n' "$0" >&2
    exit 2
fi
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
mkdir "$scratch"/{gen,classes,dex}
aapt2 compile --dir android/res -o "$scratch/res.zip"
aapt2 link -I "$platform" --manifest android/AndroidManifest.xml --emit-ids "$scratch/original.ids" \
    -o "$scratch/original.apk" "$scratch/res.zip"
python3 -I tools/xt/package.py prepare "$scratch" "$tv" "$xt" "$jadx"
namespace=()
appid=cn.twoplay.arcade.watch
if [[ "${DUO_SAND_NATIVE:-0}" == 1 ]];then
  appid=cn.twoplay.arcade.unity
  namespace=(--rename-resources-package "$appid")
  python3 -I tools/native-sand/pack.py metadata "$scratch"
  python3 -I tools/native-sand/player.py "$DUO_SAND_APK" "$scratch/player" "$jadx"
fi
aapt2 link -I "$platform" -I "$tv" --rename-manifest-package "$appid" "${namespace[@]}" --manifest "$scratch/AndroidManifest.xml" --stable-ids "$scratch/stable.ids" \
    -0 ogg -0 webp -0 wasm -0 swf -0 webm -A "$assets" --java "$scratch/gen" -o "$scratch/app.apk" "$scratch/res.zip"
mapfile -d '' sources < <(find android/src/cn/twoplay/arcade "$scratch/gen" -type f -name '*.java' -print0)
opt=()
d8opt=()
if [[ "${DUO_SAND_NATIVE:-0}" == 1 ]];then
  sources+=(tools/native-sand/LocalPlayer.java tools/native-sand/optional/*.java)
  opt+=(-classpath "$scratch/player/stubs.jar")
  d8opt+=(--classpath "$scratch/player/stubs.jar")
fi
java -Xmx384M -Djava.io.tmpdir="$scratch" -jar tools/ecj.jar -source 8 -target 8 -bootclasspath "$platform:$ANDROID_SDK_ROOT/android-15/core-lambda-stubs.jar" \
    "${opt[@]}" -proc:none -encoding UTF-8 -g:none -d "$scratch/classes" tools/xt/XtRuntime.java tools/bt/CinemaApplication.java tools/bt/CoverImages.java tools/bt/AuthorPages.java tools/bt/WebLogin.java "${sources[@]}"
mapfile -d '' classes < <(find "$scratch/classes" -type f -name '*.class' -print0)
d8 -JXmx384M "${d8opt[@]}" --release --min-api 26 --lib "$platform" --output "$scratch/dex" "${classes[@]}"
python3 -I tools/xt/package.py assemble "$scratch" "$tv" "$xt" "$jadx"
if [[ "${DUO_SAND_NATIVE:-0}" == 1 ]];then
  python3 -I tools/native-sand/pack.py append "$scratch"
  python3 -I tests/sand-activity.py "$scratch/combined.apk"
fi
zipalign -f -P 16 4 "$scratch/combined.apk" "$scratch/aligned.apk"
zipalign -c -P 16 4 "$scratch/aligned.apk"
python3 -I tools/xt/package.py verify "$scratch" "$tv" "$xt" "$jadx"
mv -f -- "$scratch/aligned.apk" "$DUO/lab/bt-shell.apk"
printf '%s\n' "$DUO/lab/bt-shell.apk"
