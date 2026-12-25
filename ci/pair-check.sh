#!/usr/bin/env bash
# Run against a separately reviewed paired checkout, never the linear client.
# Keep Aliyun, cloud and GitHub credentials out of application tests.
set -euo pipefail
umask 077
if [[ $# -lt 1 || $# -gt 2 ]]; then echo "usage: pair-check.sh PAIRED_CHECKOUT [SIGNED_APK]" >&2; exit 2; fi
paired=$(realpath -e "$1")
apk=
if [[ $# == 2 ]]; then apk=$(realpath -e "$2"); fi
log=$(mktemp -d)
echo "Testing in isolation. Private logs in $log"
cd "$paired"
test -f tests/tree-room.mjs
test -f tests/holiday-pair.py
run=(env -i "PATH=$PATH" "LANG=C.UTF-8" "HOME=$log" "TMPDIR=$log")
for name in arrival tree-room rooms calls call-flow call-competition call-stats cinema-room cinema-stats cinema-sync blade-input blade-recovery flash-room lane-lifecycle spectate sand-report sand-gifts browse-pressure browse-recovery video-lane browse-call-soak; do
    "${run[@]}" timeout 180 node "tests/$name.mjs" >"$log/$name.log" 2>&1 || { echo "FAIL $name"; exit 1; }
done
echo "Passed 21 room, media, and game checks"
if [[ -z $apk ]]; then exit 0; fi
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
"${run[@]}" GPU="${GPU:-}" FULL_MOTION="${FULL_MOTION:-}" timeout 540 python3 -IB tests/holiday-pair.py "$apk" >"$log/pair.log" 2>&1 || { echo 'FAIL two clients'; exit 1; }
grep 'PASS APK' "$log/pair.log"
