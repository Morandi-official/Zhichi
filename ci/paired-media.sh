#!/usr/bin/env bash
# Reuse the packaged client test in a fresh hosted environment with no signing key.
set -euo pipefail
umask 077
cd "$1"
apk=$(realpath -e "$2")
tmp=$(mktemp -d "$RUNNER_TEMP/paired.XXXXXXXX")
python3 -IB - "$apk" <<'PYTHON'
from zipfile import ZipFile
import hashlib,sys
h=hashlib.sha256()
with ZipFile(sys.argv[1]) as z:
 for name in sorted(z.namelist()):
  if name.startswith('assets/') and not name.endswith('/'):
   h.update(name.encode()+b'\0'+hashlib.sha256(z.read(name)).digest())
assert h.hexdigest()=='cd28daa9bb1cc227e41abdbe75e496c455546832903ceb1600ae38d0305ac26d'
PYTHON
echo 'PASS matched all packaged assets'
chrome=$(command -v google-chrome)
chrome=$(realpath "$chrome")
"$chrome" --version
python3 -m venv "$tmp/venv"
"$tmp/venv/bin/pip" install -q --disable-pip-version-check --only-binary=:all: playwright==1.56.0 websockets==15.0.1
mkdir -p node_modules/ws
curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' https://registry.npmjs.org/ws/-/ws-8.23.4.tgz -o "$tmp/ws.tgz"
test "$(openssl dgst -sha512 -binary "$tmp/ws.tgz"|openssl base64 -A)" = "fCvBW950sCPQdxt9hnxMvBNfEuoVX+yoX47AfFV1lrNkH2UVa51ek9M44MbNYqJ8yL6akB3JNdzSYGjeDv3DMw=="
tar -xzf "$tmp/ws.tgz" --strip-components=1 -C node_modules/ws
node -e "require('node:sqlite');require('ws')"
log="$tmp"
run=(env -i "PATH=$tmp/venv/bin:$PATH" "LANG=C.UTF-8" "HOME=$tmp" "TMPDIR=$tmp")
"${run[@]}" node --input-type=module - >"$log/relay.log" 2>&1 <<'JS' &
import net from 'node:net'
import {listen} from './server/network.mjs'
import {catalog} from './web/catalog.js'
const bind = net.Server.prototype.listen
net.Server.prototype.listen = function(port,addr,...rest) { return bind.call(this,port,'127.0.0.1',...rest) }
listen(catalog,{port:4316,ready:()=>console.log('ready')})
JS
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for _ in {1..50};do
    kill -0 "$pid"
    if grep -qx ready "$log/relay.log"; then break; fi
    sleep .15
done
grep -qx ready "$log/relay.log"
"${run[@]}" CHROMIUM="$chrome" timeout 540 python3 -IB tests/holiday-pair.py "$apk" >"$log/pair.log" 2>&1 || { grep -E '^[0-9:]{8} (stage|FAIL) ' "$log/pair.log" |tail -6; echo 'FAIL two clients'; exit 1; }
grep 'PASS APK' "$log/pair.log"

"${run[@]}" CHROMIUM="$chrome" timeout 300 python3 -IB tests/winter-post.py "$apk" >"$log/winter.log" 2>&1 || { echo 'FAIL winter post'; exit 1; }
grep '^PASS winter post:' "$log/winter.log"
