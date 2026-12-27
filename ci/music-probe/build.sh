#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
[[ "$#" == 2 && "$1" == "$RUNNER_TEMP/car62.apk" && "$2" == "$RUNNER_TEMP/music-test" ]]
[[ -f "$1" && ! -L "$1" && ! -e "$2" ]]
src=$(cd "$(dirname "$0")" && pwd -P)
sdk="$ANDROID_HOME/build-tools/35.0.0"
jar="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -m 700 "$2"
cd "$2"
echo "c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121  $1" | sha256sum -c - --status
"$sdk/apksigner" verify --print-certs "$1" > original.cert
grep -Fxq 'Signer #1 certificate SHA-256 digest: 54254d2be09daef48dedc2b4a4f497d153e14ed9d70814fc9c360ee9240827f7' original.cert
echo 'PASS original package and signer'
mkdir classes dex stubs
# Only a compile-time type declaration. The actual parent is resolved by
# the dedicated component loader from the unmodified original package.
echo 'package com.netease.cloudmusic; public class CloudMusicApplication extends android.app.Application {}' >CloudMusicApplication.java
echo 'package com.netease.cloudmusic.activity; public class CloudMusicRNActivity extends android.app.Activity {}' >CloudMusicRNActivity.java
javac -source 8 -target 8 -bootclasspath "$jar" -d stubs CloudMusicApplication.java CloudMusicRNActivity.java
javac -proc:none -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar" -cp stubs -d classes "$src/MusicProbe.java" "$src/CarEntry.java" "$src/CarHome.java"
"$sdk/d8" --min-api 30 --lib "$jar" --output dex classes/cn/twoplay/arcade/*.class
"$sdk/aapt2" link -I "$jar" --manifest "$src/AndroidManifest.xml" -o shell.apk
python3 -IB - "$1" <<'PY'
import re, sys, zipfile
from pathlib import Path
source = Path(sys.argv[1])
with zipfile.ZipFile(source) as original, zipfile.ZipFile('shell.apk','a') as out:
    # Entire official package is embedded unchanged. Also let PackageManager
    # provide real ARM64 library extraction and ABI selection on the test AVD.
    out.write(source, 'music/car62.apk', zipfile.ZIP_STORED)
    out.write('dex/classes.dex', 'classes.dex', zipfile.ZIP_STORED)
    libs = [s for s in original.namelist() if re.fullmatch(r'lib/arm64-v8a/lib[A-Za-z0-9_.+-]+\.so',s)]
    if len(set(libs)) != 107 or len(libs) != 107:
        raise SystemExit('unexpected ARM64 layout')
    for path in libs:
        name = path.rsplit('/', 1)[-1]
        if name.startswith(('libpatcher.', 'libkoom-', 'libxcrash', 'libkwai-', 'libxhook_lib.')):
            continue
        data = original.read(path)
        if data[:6] != b'\x7fELF\x02\x01' or int.from_bytes(data[18:20], 'little') != 183:
            raise SystemExit('not ARM64')
        out.writestr(path, data, zipfile.ZIP_DEFLATED)
PY
"$sdk/zipalign" -P 16 4 shell.apk aligned.apk
keytool -genkeypair -alias probe -keyalg RSA -keysize 2048 -keystore probe.p12 -storetype PKCS12 \
  -storepass temporary -keypass temporary -dname 'CN=Disposable Android Test' -validity 1
"$sdk/apksigner" sign --ks probe.p12 --ks-pass pass:temporary --out probe.apk aligned.apk
"$sdk/apksigner" verify probe.apk
"$sdk/aapt2" dump permissions probe.apk > permissions.txt
if grep -Eq 'READ_CONTACTS|READ_PHONE_STATE|RECORD_AUDIO|WRITE_EXTERNAL_STORAGE' permissions.txt; then exit 1; fi
python3 -IB - <<'PY'
import hashlib,zipfile
with zipfile.ZipFile('probe.apk') as z:
    payload=z.read('music/car62.apk')
    if hashlib.sha256(payload).hexdigest() != 'c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121':
        raise SystemExit('nested package mismatch')
PY
echo 'PASS signed disposable probe with exact embedded APK for an offline AVD'
