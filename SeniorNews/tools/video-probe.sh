#!/usr/bin/env bash
# First run ./gradlew :app:testReleaseUnitTest so both libraries are in Gradle's cache.
# For example: bash tools/video-probe.sh 4
set -euo pipefail
cd "$(dirname "$0")/.."
cache="${GRADLE_USER_HOME:-$HOME/.gradle}/caches/modules-2/files-2.1"
jsoup=("$cache"/org.jsoup/jsoup/1.23.2/*/jsoup-1.23.2.jar)
json=("$cache"/org.json/json/20240303/*/json-20240303.jar)
if [[ ! -r "$jsoup" || ! -r "$json" ]]; then
    echo '请先运行 ./gradlew :app:testReleaseUnitTest 下载所需的两个依赖。' >&2
    exit 1
fi
build=app/build/video-check
mkdir -p "$build"
classpath="$build:$jsoup:$json:$ANDROID_HOME/platforms/android-36/android.jar"
javac --release 17 -encoding UTF-8 -classpath "$classpath" -d "$build" \
    app/src/main/java/cn/elder/news/{Feeds,Story,Toutiao,Screening,Quality,Paper,Interests,Recent,SeenItems,FeedPages,Article,Headlines,LongRead,Community,Clips,PublicFeed,OpenVideos,VideoFeed}.java tools/VideoProbe.java
java -cp "$classpath" cn.elder.news.VideoProbe "$@"
