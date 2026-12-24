#!/usr/bin/env bash
set -euo pipefail
cd "${ANDROID_HOME:?Missing Android SDK}/build-tools"
while read -r version; do
    [[ "$version" =~ ^([0-9]{2})[.][0-9]+[.][0-9]+$ ]] || continue
    [[ "${BASH_REMATCH[1]}" -ge 35 ]] || continue
    if [[ -x "$version/apksigner" && -x "$version/aapt2" && -x "$version/zipalign" ]]; then
        echo "$PWD/$version"
        exit 0
    fi
done < <(printf '%s\n' * | sort -Vr)
echo 'Android build tools 35+ missing' >&2
exit 1
