#!/bin/sh
# Requires an installed Java 17+ JDK with ct.sym. Run from the clean checkout.
set -eu
cd "$(dirname "$0")/.."
python3 -IB build/dependencies.py
(cd lib && sha256sum -c ../build/jars.sha256)
java -m jdk.compiler/com.sun.tools.javac.Main --release 17 -encoding UTF-8 -cp "$(printf '%s:' lib/*.jar)" -d lib build/LegadoProbe.java
