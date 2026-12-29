#!/bin/sh
# Puts together the page notoco.github.io/tuneport in the given folder: sh test/web.sh build/web
set -e
cd "$(dirname "$0")/.."
mkdir -p "$1/assets"
cp web/* "$1/"
cp -r assets/fonts assets/badge.svg assets/app.css assets/english.js assets/words.js assets/icons.js assets/stations.js assets/panel.js assets/colors.js assets/guide.js "$1/assets/"
# Browsers keep files from GitHub for ten minutes, so each publishing gives them new addresses and old ones never mix with new.
stamp=$(date +%s)
sed -i -E "s/(href|src)=\"([^\":]+\.(css|js))\"/\1=\"\2?v=$stamp\"/" "$1/index.html"
sed -i "s/fetch('stations.json')/fetch('stations.json?v=$stamp')/" "$1/web.js"
# The version of the page is the day of its last change; the app's comes from its build file.
app=$(sed -n 's/.*versionName = "\(.*\)".*/\1/p' build.gradle.kts)
sed -i "s/VERSIONS = {app: '', page: ''}/VERSIONS = {app: '$app', page: '$(git log -1 --format=%cs)'}/" "$1/web.js"
