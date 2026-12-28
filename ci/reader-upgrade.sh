#!/usr/bin/env bash
# No production signing, user device, account, playback, camera or microphone.
set -euo pipefail
umask 077
[[ "$CONFIRM_OFFLINE_UPGRADE" == true && "$UPGRADE_VERSION" =~ ^(160|164)$ ]]
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
base="$RUNNER_TEMP"
ci="$GITHUB_WORKSPACE/ci"
# The runner is disposable. Never upload APKs, screen trees, logcat or probe data.
exec 3>&1
exec >"$base/upgrade-internal.log" 2>&1
echo 'CHECK disposable Android 15 runner and temporary signer' >&3
# Stop the normal reader harness before its first installation. This retains
# the reviewed boot, temporary signature and IPv4/IPv6 airplane-mode gates.
python3 -IB - "$ci/reader-avd.sh" "$base/upgrade-boot.sh" "$UPGRADE_VERSION" <<'BOOT'
from pathlib import Path
import sys
src=Path(sys.argv[1]).read_text()
cut='\nadb install --no-streaming smoke.apk '
assert src.count(cut)==1
start=src.split(cut,1)[0]+'\n'
for item in ('PROFILE_UPGRADE_ONLY=1 AVD_SCREEN=normal', 'source "$base/reader-boot.sh"',
             'airplane-mode enable', 'PASS isolated API 35 AVD before install'):
    assert start.count(item)==1
assert '\nadb install' not in start
# Require the reviewed runtime gate to match the pinned upgrade build.
assert sys.argv[3].isdecimal()
assert start.splitlines().count('test "$version" = '+sys.argv[3])==1
with Path(sys.argv[2]).open('x') as f:f.write(start)
BOOT
source "$base/upgrade-boot.sh"
test "$PWD" = "$RUNNER_TEMP"
test "$ANDROID_SERIAL" = emulator-5554
test "$version" = "$UPGRADE_VERSION"
test -z "$(adb shell pm list packages cn.twoplay.arcade.unity | tr -d '\r')"
echo 'CHECK compare packaged source identifiers and build two disposable probes' >&3
"$sdk/apksigner" sign --ks scratch.p12 --ks-pass pass:temporary --min-sdk-version 26 \
  --v1-signing-enabled false --v4-signing-enabled false --out previous.apk unsigned161.apk
mkdir upgrade-seed shelf-smoke
cp "$ci/profile-fixture.sh" upgrade-seed/
python3 -IB - "$ci" <<'PREPARE'
import json,sys,os
from pathlib import Path
from zipfile import ZipFile

def sources(name,n):
    with ZipFile(name) as apk:
        path='reader/sources.json'
        assert apk.namelist().count(path)==1 and 2<=apk.getinfo(path).file_size<=1024*1024
        data=json.loads(apk.read(path))
    assert len(data)==n and all(row['enabled'] is True for row in data)
    keys=[row['bookSourceUrl'] for row in data]
    assert all(k.startswith('https://') and len(k)<512 for k in keys)
    assert len({k.lower().rstrip('/') for k in keys})==n
    return keys

old=sources('previous.apk',48)
cur=sources('smoke.apk',48)
extra=[url for url in cur if url not in old]
assert not extra and old==cur
with ZipFile('previous.apk') as previous, ZipFile('smoke.apk') as current:
    assert previous.read('reader/sources.json')==current.read('reader/sources.json')
shelf=Path('shelf-smoke')
(shelf/'assets').mkdir()
(shelf/'assets'/'expected.json').write_text(json.dumps({'old':old,'extra':extra,'code':int(os.environ['UPGRADE_VERSION'])}))
ci=Path(sys.argv[1])
# Reuse the reviewed synthetic identity, local WebView and package guards.
# Keep just the seed action. No game saves, other tests or media operations.
profile=(ci/'ProfileFixture.java').read_text()
def between(src,a,b):
    assert src.count(a)==src.count(b)==1 and src.index(a)<src.index(b)
    return src[src.index(a):src.index(b)]

p=profile[:profile.index('/** Disposable hosted')]
p+=between(profile,'public final class ProfileFixture','        boolean seed=')
p+='        if(!"seed".equals(phase))return;\n'
p+=between(profile,'        SharedPreferences prefs=c.getSharedPreferences("lobby_profile_v1",0);','        if(seed) {')
p+='        {\n'
p+=between(profile,'            if(!prefs.getAll().isEmpty()', '            String life=')
p+=r'''            if(!access.edit().putString("owner",who).commit() ||
              !qa.edit().putString("owner",id).commit() ||
              !prefs.edit().putString("self",who).commit())return;
        }
        String js="(()=>{if(location.origin!=='https://appassets.androidplatform.net'||localStorage.length)return false;"
              +"localStorage.setItem('duo_prefs',JSON.stringify({music:false,sfx:false,haptic:false,quality:'auto',perf:false}));"
              +"return true;})()";
'''
p+=between(profile,'        runOnMainSync(new Runnable(){ @Override public void run(){evaluate(c,js);}', '                if(cached&&"ok".equals(answer)){')
p+=between(profile,'                view.destroy();','    // Model the one spend')
p+=between(profile,'    @Override public void onStart() {','            try {if("day-alarm".equals(phase))')
p+='            try {check(c);} catch(Exception e){answer="error";}\n'+profile[profile.rindex('        }\n        Bundle result=new Bundle();'):]
assert 'day(' not in p and 'passDisplay' not in p and 'game' not in p
Path('upgrade-seed/ProfileFixture.java').write_text(p)
# Reuse stock cache layouts and the exact paragraph offset tolerance of the
# reader regression suite. Drop the media service and clean-install checks.
src=(ci/'reader-avd.sh').read_text()
xml=between(src,"cat >AndroidManifest.xml <<'XML'\n",'\nXML\n').split('\n',1)[1]
assert 'android:targetPackage="cn.twoplay.arcade.unity"' in xml and 'uses-permission' not in xml
(shelf/'AndroidManifest.xml').write_text(xml+'\n')
java=between(src,"cat >ShelfFixture.java <<'JAVA'\n",'\nJAVA\n').split('\n',1)[1]
j=java[:java.index('    // Compare the packaged source identifiers')]
j+=between(java,'    private static String content(', '    // Offline emulator only.')
for item in ('String url(', 'void seed(', 'void verify('):
    key='private static '+item
    assert j.count(key)==1
    j=j.replace(key,'static '+item)
j+=r'''    @Override public void onStart(){
        boolean ok=false;
        try {UpgradeGate.run(this,phase);ok=true;} catch(Throwable ignored) {}
        Bundle out=new Bundle();
        out.putString("shelfcheck",ok?"ok":UpgradeGate.stage);
        finish(ok?Activity.RESULT_OK:Activity.RESULT_CANCELED,out);
    }
}
'''
(shelf/'ShelfFixture.java').write_text(j)
PREPARE
adb install --no-streaming previous.apk >evidence/install161.txt
bash upgrade-seed/profile-fixture.sh "$sdk" "$platform"
(
  cd shelf-smoke
  mkdir classes
  javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" -d classes ShelfFixture.java "$ci/UpgradeGate.java"
  "$sdk/d8" --lib "$platform" --min-api 26 --output . classes/cn/twoplay/shelfprobe/*.class
  "$sdk/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o pre.apk
  zip -q pre.apk classes.dex assets/expected.json
  "$sdk/zipalign" -f 4 pre.apk aligned.apk
  "$sdk/apksigner" sign --ks "$base/scratch.p12" --ks-pass pass:temporary --min-sdk-version 26 \
      --v1-signing-enabled false --v4-signing-enabled false --out fixture.apk aligned.apk
  adb install --no-streaming fixture.apk >"$base/evidence/shelf-install.txt"
)
echo 'PASS same 48 source identifiers in previous and candidate' >&3
timeout 860 python3 -IB "$ci/reader-upgrade.py" >&3
