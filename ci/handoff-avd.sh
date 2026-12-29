#!/usr/bin/env bash
# A test build uses disposable TLS material and a reverse loopback port.
# No production signing, databases, hardware, credentials, APK uploads or account access.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
[[ "$HANDOFF_TEST" == true ]]
ci="$GITHUB_WORKSPACE/ci"
base="$RUNNER_TEMP"
case "$1" in
build)
  test ! -e "$base/device.key"
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -keyout "$base/device.key" -out "$base/device.pem" \
    -days 1 -subj /CN=127.0.0.1 -addext 'subjectAltName=IP:127.0.0.1' >/dev/null 2>&1
  # Rewrite only an ephemeral copy of the CI recipe in this scratch runner.
  python3 -IB - "$ci" <<'RECIPE'
from pathlib import Path
import sys
ci=Path(sys.argv[1])
s=(ci/'build.sh').read_text()
a=s.index('host=str(ipaddress.IPv4Address')
b=s.index('manifest=Path',a)
assert "games.example.invalid" in s[a:b] and "LocalSite.java" in s[a:b]
s=s[:a]+"""host='127.0.0.1:29443'
Path('private/host.txt').write_text(host)
site=Path('android/src/cn/twoplay/arcade/LocalSite.java')
site.write_text(site.read_text().replace('games.example.invalid',host))
cfg=Path('android/res/xml/network_security_config.xml')
cfg.write_text('<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="@raw/duo_ca"/></trust-anchors></base-config></network-security-config>')
import os,runpy
runpy.run_path(str(Path(sys.argv[4])/'hg-emulator.py'))['inject'](Path(sys.argv[4]))
if os.environ.get('MEDIA_CASE')=='car':runpy.run_path(str(Path(sys.argv[4])/'car-mini.py'))['inject'](Path(sys.argv[4]))
Path('android/res/raw/duo_ca.pem').write_bytes((Path(os.environ['RUNNER_TEMP'])/'device.pem').read_bytes())
"""+s[b:]
with (ci/'ephemeral-build.sh').open('x') as f:f.write(s)
RECIPE
  cd source
  [[ "$HD_SOURCE" == true || "$HD_SOURCE" == false ]]
  echo "Synthetic HD input: $HD_SOURCE"
  env -i CAR_VIEWPORT="$CAR_VIEWPORT" MEDIA_CASE="${MEDIA_CASE:-none}" HD_SOURCE="$HD_SOURCE" PATH="$JAVA_HOME_21_X64/bin:/usr/bin:$PATH" LANG=C.UTF-8 HOME="$HOME" RUNNER_TEMP="$base" \
     JAVA_HOME="$JAVA_HOME_21_X64" bash "$ci/ephemeral-build.sh" "$base/inputs.tar.gz" "$base/test" 166 \
     >"$base/qa-build.log" 2>&1 || {
      grep -E '^CHECK [a-zA-Z ]+$' "$base/qa-build.log"|tail -3
      for kind in 'curl:' 'java:.*error:' 'cannot find symbol' 'AssertionError' 'No space' 'OutOfMemoryError' 'not found' 'certificate' 'timed out' 'sha256sum:'; do
        if grep -qi "$kind" "$base/qa-build.log";then echo "CHECK failure category $kind";fi
      done
      exit 1
    }
  mv "$base/test/unsigned.apk" "$base/unsigned.apk"
  python3 -IB - "$base" <<'END'
import sys
from pathlib import Path
from zipfile import ZipFile
base=Path(sys.argv[1])
with ZipFile(base/'unsigned.apk') as z:
 assert z.read('res/raw/duo_ca.pem')==(base/'device.pem').read_bytes()
 assert b'wss://127.0.0.1:29443/v1/play' in z.read('assets/app.js')
 assert not any(s.endswith('.key') for s in z.namelist())
END
  ;;
test)
  python3 -IB - "$ci/reader-avd.sh" "$base/test-boot.sh" <<'BOOT'
import sys
from pathlib import Path
s=Path(sys.argv[1]).read_text()
marker='adb install --no-streaming smoke.apk >evidence/install.txt 2>&1'
assert s.count(marker)==1
s=s.split(marker,1)[0]+marker+'\n'
for flag in ('source "$base/reader-boot.sh"', 'test "$version" = 166', 'airplane-mode enable','PASS isolated API 35 AVD before install'):
 assert s.count(flag)==1
Path(sys.argv[2]).write_text(s)
BOOT
  source "$base/test-boot.sh"
  test "$PWD" = "$RUNNER_TEMP" && test "$ANDROID_SERIAL" = emulator-5554
  timeout 1500 python3 -IB "$ci/handoff-driver.py"
  ;;
*)exit 1;;
esac
