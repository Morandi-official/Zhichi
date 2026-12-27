#!/usr/bin/env bash
# Run at the source checkout root, with no signing keys or GitHub credentials.
# Usage: bash ci/build.sh INPUTS.tar.gz OUT_DIR VERSION_CODE
set -euo pipefail
umask 077
if [[ $# != 3 || ! "$3" =~ ^[1-9][0-9]{1,3}$ || "$3" -lt 47 || "$3" -gt 9999 ]]; then
    echo 'Usage: build.sh INPUTS.tar.gz OUT_DIR VERSION_CODE (47..9999)' >&2
    exit 2
fi
echo "CHECK prepare"
source_dir="$PWD"
ci_dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
if (( $3 >= 153 )); then
  export DUO_HG_APK="$(realpath -e -- "$(dirname "$0")/hongguo/hongguo.module")"
  export DUO_HG_SHA256=c6259485c6559017c7ee1e86de2a0ba521a713384a696d5b2ff64e2c83a8762b
  echo "$DUO_HG_SHA256  $DUO_HG_APK" | sha256sum -c - >/dev/null
fi
archive="$(realpath -e -- "$1")"
mkdir -p -- "$2"
dest="$(realpath -e -- "$2")"
test ! -e "$dest/unsigned.apk"
code="$3"
scratch="$(mktemp -d "${RUNNER_TEMP:-/tmp}/zhichi-ci.XXXXXXXX")"
cleanup() {
    if [[ "$scratch" == */zhichi-ci.???????? ]]; then
        rm -rf -- "$scratch"
    fi
}
trap cleanup EXIT
cd "$scratch"

# Only the checked-out build inputs are copied. Keep the checkout pristine
# and never bring its .git, CI credentials or historical outputs into scope.
python3 -IB - "$source_dir" "$archive" "$code" "$ci_dir" <<'PY'
import ipaddress
import platform
import re
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path

sys.path.insert(0,sys.argv[4])
from publish import approved, version_name
source,archive,code=Path(sys.argv[1]),Path(sys.argv[2]),int(sys.argv[3])
if sys.version_info[:2]!=(3,12) or platform.machine()!='x86_64' or sys.platform!='linux':
    raise SystemExit('Requires CPython 3.12, Linux x86_64')
for name in ['android','web','server','tools','tests','package.json']:
    src=source/name
    if src.is_symlink() or any(p.is_symlink() for p in src.rglob('*')):
        raise SystemExit('Unexpected source symlink')
    if src.is_dir():
        shutil.copytree(src,name)
    else:
        shutil.copyfile(src,name)
if Path('android/private').exists():
    raise SystemExit('Do not put signing files in the source tree')
# The caller verifies the archive digest before invoking this script.
with tarfile.open(archive,'r|gz',bufsize=1<<20) as tar:
    for m in tar:
        p=Path(m.name)
        if (not m.isfile() or p.is_absolute() or '..' in p.parts or p.exists() or
            not (m.name.startswith(('private/','lab/assets/','tools/sdk/')) or
                 m.name in {'tools/ecj.jar','android/res/raw/duo_ca.pem'})):
            raise SystemExit('Invalid input archive member')
        p.parent.mkdir(parents=True,exist_ok=True)
        with tar.extractfile(m) as src,p.open('xb') as dst:
            shutil.copyfileobj(src,dst,1<<20)
        p.chmod(0o700 if m.mode&0o100 else 0o600)
if not Path('android/res/raw/duo_ca.pem').read_bytes().startswith(b'-----BEGIN CERTIFICATE-----'):
    raise SystemExit('Missing public network trust anchor')
host=str(ipaddress.IPv4Address(Path('private/host.txt').read_text().strip()))
for path in (Path('android/src/cn/twoplay/arcade/LocalSite.java'),Path('android/res/xml/network_security_config.xml')):
    data=path.read_text().replace('games.example.invalid',host)
    if host not in data:
        raise SystemExit('Missing configured application endpoint')
    path.write_text(data)
manifest=Path('android/AndroidManifest.xml')
text,n=re.subn(r'android:versionCode="[0-9]+"',f'android:versionCode="{code}"',manifest.read_text())
pattern=r'android:versionName="([0-9]+\.[0-9]+\.[0-9]+)"'
names=re.findall(pattern,text)
if n!=1 or len(names)!=1:
    raise SystemExit('Unexpected manifest version')
sha=subprocess.check_output(['git','-C',source,'rev-parse','--verify','HEAD'],text=True).strip() if (source/'.git').exists() else ''
if approved(sha):
    if subprocess.check_output(['git','-C',source,'status','--porcelain','--ignored']):
        raise SystemExit('Refusing a modified release checkout')
    if '__DUO_VERSION__' not in Path('web/views.js').read_text():
        raise SystemExit('Settings must use the approved build version')
version=version_name(names[0],code,sha)
text=re.sub(pattern,f'android:versionName="{version}"',text)
manifest.write_text(text)
Path('build-version').write_text(version,encoding='ascii')
# Only the authorised game sprites, separate from untrusted source and signing.
if Path('android/src/cn/twoplay/arcade/SandMenu.java').is_file():
    import hashlib,zipfile
    sprites=archive.with_name('sand-ui.zip')
    if hashlib.sha256(sprites.read_bytes()).hexdigest()!='a73348e8f1dd1b7ae7b990ef0d4d2a99c1dc072a09b5f3dcb029faadc4ca49bb':
        raise SystemExit('Invalid sand UI pack digest')
    expected={'sand_set_'+n+'.png' for n in (
        'bg close music_off music_on sfx_off sfx_on vibrate_off vibrate_on exit continue line list arrow').split()}
    expected.update(f'sand_{n}{i}.webp' for i in range(1,6) for n in ('side','chapter'))
    res=Path('android/res/drawable-nodpi')
    res.mkdir(exist_ok=True)
    story=Path('private/story')
    story.mkdir()
    clips=set(['combo1.png', 'di1.png', 'di2.png', 'di3.png', 'di4.png', 'di5.png', 'dian.png', 'ding1.png', 'ding2.png', 'ding3.png', 'ding4.png', 'ding5.png', 'sand_end_bar.png', 'sand_end_bg.png', 'sand_end_box.png', 'sand_end_coins.png', 'sand_end_cross.png', 'sand_end_cry.png', 'sand_end_fill.png', 'sand_end_green.png', 'sand_end_home.png', 'sand_end_orange.png', 'sand_end_over.png', 'sand_end_padlock.png', 'sand_end_pile.png', 'sand_loading.png', 'sand_motion.bin', 'sand_ydaot.png', 'text_combo1.png', 'titou.png', 'titou2_prefab.png', 'wenbk.png', 'xin101.png'])
    expected.update(clips)
    with zipfile.ZipFile(sprites) as bundle:
        if sorted(expected)!=sorted(bundle.namelist()):
            raise SystemExit('Invalid sand UI names')
        for name in sorted(expected):
            if bundle.getinfo(name).file_size>1048576:
                raise SystemExit('Invalid sprite size')
            with ((story if name in clips else res)/name).open('xb') as dst:
                dst.write(bundle.read(name))
assets=Path('lab/assets')
# This scratch tree came from the pinned archive. Retire the old 100-level
# engine here too. levels/ contains the recovery board's 100 packs of 25.
if code>=141:
    for folder in ('assets', 'cocos-js', 'src'):
        legacy=assets/'sand'/folder
        if legacy.is_dir():
            shutil.rmtree(legacy)
    for filename in ('classic.js', 'application.js', 'lw_version.json'):
        (assets/'sand'/filename).unlink(missing_ok=True)
# Replace every editable resource from today's checkout. Preserve frozen
# game media, fonts and pre-extracted offline assets from the private set.
for item in assets.rglob('*'):
    rel=item.relative_to(assets)
    live=Path('web')/rel
    if item.is_file() and live.is_file():
        shutil.copyfile(live,item)
(assets/'index.html').write_text(Path('web/index.html').read_text().replace('type="module" ',''))
if Path('web/christmas/index.html').is_file():
    shutil.copyfile('web/mirror.css',assets/'mirror.css')
    (assets/'christmas').mkdir(exist_ok=True)
    for item in Path('web/christmas').iterdir():
        if not item.is_file() or not re.fullmatch(r'[a-z0-9_-]+[.](?:js|html|webp|jpg)',item.name):
            raise SystemExit('Unexpected scene file')
        shutil.copyfile(item,assets/'christmas'/item.name)
    # Keep the launcher component stable. Normal updates restore its usual artwork.
    from datetime import datetime,timezone,timedelta
    day=datetime.now(timezone(timedelta(hours=8))).date()
    if not '2026-12-01' <= day.isoformat() <= '2027-01-06':
        for file in Path('android/res').glob('mipmap-anydpi-v*/ic_launcher.xml'):
            file.write_text(file.read_text().replace('@drawable/holiday_controller','@drawable/controller'))
PY

mkdir -p tools/home tools/tmp
source tools/emu.env
export DUO_SAND_NATIVE=1 DUO_SAND_APK="$PWD/private/sand.apk" DUO_UNITY_LIB="$PWD/private/py"
export DUO_ZIG="$PWD/private/ziglang/zig" ZIG_LIB_DIR="$PWD/private/ziglang/lib"
export LC_ALL=C.UTF-8
export PYTHONDONTWRITEBYTECODE=1
host="$(<private/host.txt)"
version="$(<build-version)"
echo "CHECK bundle"
private/esbuild web/app.js --bundle --minify --charset=utf8 --format=iife --platform=browser \
  --legal-comments=none --target=chrome73 --define:__PLAY_HOST__="\"wss://$host/v1/play\"" \
  --define:__DUO_BUILD__="$code" --define:__DUO_VERSION__="\"$version\"" --outfile=lab/assets/app.js
private/esbuild web/style.css --minify --charset=utf8 --target=chrome73 --outfile=lab/assets/style.css
grep -qF "wss://$host/v1/play" lab/assets/app.js
if grep -qF '__DUO_VERSION__' web/views.js; then
    grep -qF "$version" lab/assets/app.js
fi
if grep -qE 'games\.example\.invalid|ws://127\.0\.0\.1|arcadeQA|PRIVATE KEY' lab/assets/app.js;then
    echo 'Unexpected test or private data in JS bundle' >&2
    exit 1
fi
for check in first-window process launch frames lifecycle; do
    echo "CHECK $check"
    python3 -IB "tests/sand-$check.py"
done
echo "CHECK native"
node tests/sand-native.mjs
# Keep the same player and saves for test upgrades too. Run this on
# the scratch checkout before a signing runner ever sees the artifact.
echo "CHECK profile upgrade"
node tests/profile-store.mjs
echo "CHECK wallet"
node tests/sand-unity-wallet.mjs
if (( code >= 141 ));then
  node tests/sand-redeem.mjs
  node tests/sand-economy.mjs lab/assets/sand
fi

# All compilers run here. The signing job runs on an entirely fresh runner.
echo "CHECK package"
bash tools/bt-shell.sh lab/assets private/bt.apk private/xt.apk private/jadx.jar
apk=lab/bt-shell.apk
echo "CHECK alignment"
zipalign -c -P 16 4 "$apk"
echo "CHECK installed data paths"
python3 -IB - "$apk" <<'PYCODE'
import sys
from zipfile import ZipFile
# Regression sentinels, not a substitute for install -r / save replay.
# When changing origins or storage formats introduce a migration first.
with ZipFile(sys.argv[1]) as apk:
    checks = {
        'classes.dex': (b'https://appassets.androidplatform.net/ui/index.html',
                        b'DuoProfile', b'lobby_profile_v1', b'setDomStorageEnabled'),
        'assets/app.js': (b'duo-profile', b'DuoProfile',
                          b'appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1')
    }
    for name,markers in checks.items():
        data=apk.read(name)
        if not all(m in data for m in markers):
            raise SystemExit('Profile or game data migration needs review: '+name)
    if apk.getinfo('assets/flash/blade.swf').file_size==0:
        raise SystemExit('Missing game at saved Flash origin')
PYCODE
echo "CHECK activity"
python3 -IB tests/sand-activity.py "$apk"
echo "CHECK world"
python3 -IB tests/sand-world.py "$apk"
echo "CHECK content"
python3 -IB tests/sand-package.py "$apk"
echo "CHECK version"
aapt2 dump badging "$apk" >lab/badging.txt
grep -qF "package: name='cn.twoplay.arcade.unity' versionCode='$code'" lab/badging.txt
grep -qF "versionName='$version'" lab/badging.txt
mv -- "$apk" "$dest/unsigned.apk"
printf 'Built and validated unsigned Unity ARM64 APK, version code %s\n' "$code"
