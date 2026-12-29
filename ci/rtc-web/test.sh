#!/usr/bin/env bash
set -euo pipefail
[[ "$1" =~ ^[0-9a-f]{40}$ ]]
cd ci/rtc-web
dir="$(mktemp -d)"
git init -q "$dir"
git -C "$dir" remote add origin https://github.com/Morandi-official/Zhichi.git
git -C "$dir" sparse-checkout set --no-cone '/web/*.js' '/web/calls/'
git -C "$dir" fetch -q --no-tags --depth 1 --filter=blob:none origin "$1"
git -C "$dir" checkout -q --detach "$1"
test "$(git -C "$dir" rev-parse HEAD)" = "$1"
test -z "$(find "$dir/web" -type l -print -quit)"
npm ci --ignore-scripts --no-audit --no-fund
node run.mjs "$dir"
