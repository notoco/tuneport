#!/bin/sh
# Builds build/tuneport.apk. Usage: ./build.sh [install|test]
# test installs a separate, debuggable app (pl.domowe.tuneport.test), so tests never touch the real favorites.
set -eu
cd "$(dirname "$0")"
export JAVA_HOME="${JDK:-$HOME/tools/jdk-21.0.12.1+1}" ANDROID_HOME="${SDK:-$HOME/Android/Sdk}"
# Keep this key: an update signed with another one means uninstalling, which loses the favorites.
[ -f debug.keystore ] || "$JAVA_HOME/bin/keytool" -genkeypair -keystore debug.keystore -storepass android -keypass android \
    -alias tuneport -keyalg RSA -keysize 2048 -validity 10000 -dname CN=Tuneport
KIND=release NAME=tuneport
[ "${1:-}" != test ] || { KIND=debug; NAME=tuneport-test; }
./gradlew -q "assemble$KIND"
cp "build/outputs/apk/$KIND/tuneport-$KIND.apk" "build/$NAME.apk"
echo "OK: $PWD/build/$NAME.apk"
case "${1:-}" in install|test) adb install -r "build/$NAME.apk" ;; esac
