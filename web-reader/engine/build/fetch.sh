#!/bin/bash
# Populate lib from immutable Maven coordinates and check all SHA256 values.
set -euo pipefail
umask 022
cd "$(dirname "$0")/.."
mkdir -p lib
cd lib
for spec in cn.wanghaomiao:JsoupXpath:2.5.5 org.antlr:antlr4-runtime:4.7.2 org.apache.commons:commons-lang3:3.12.0 com.google.code.gson:gson:2.14.0 org.jsoup:jsoup:1.16.2 org.slf4j:slf4j-api:1.7.36 org.slf4j:slf4j-nop:1.7.36;do
 IFS=: read -r g a v <<< "$spec"
 file="$a-$v.jar"
 local="$file"
 if [[ "$a" == gson ]];then local=gson.jar;fi
 want=$(awk -v n="$local" '$2==n {print $1}' ../build/jars.sha256)
 [[ "$want" =~ ^[0-9a-f]{64}$ ]]
 if ! echo "$want  $local"|sha256sum --check --status 2>/dev/null;then
   curl --fail --silent --show-error --max-time 35 --retry 1 --proto '=https' -o "$local.part" "https://repo.maven.apache.org/maven2/${g//.//}/$a/$v/$file"
   echo "$want  $local.part"|sha256sum --check --status
   mv "$local.part" "$local"
 fi
done
sha256sum -c ../build/jars.sha256 --quiet
