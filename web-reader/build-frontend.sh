#!/bin/sh
# Stage the upstream web client in a fresh directory. No overwriting a live tree.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
target=${1:-"$here/public"}
case "$target" in /*) ;; *) target="$PWD/$target";; esac
test ! -e "$target" && test ! -L "$target" || { echo "Choose a new output directory" >&2; exit 1; }
cd "$here/../legado-web"
npm ci --ignore-scripts --no-audit --no-fund
npm run build
test -s dist/index.html && test -s dist/sw.js && test -s dist/manifest.webmanifest
test -z "$(find dist -type l -print)"
mkdir "$target"
cp -R dist/. "$target/"
