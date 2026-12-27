#!/bin/sh
# Puts together the page notoco.github.io/tuneport in the given folder: sh test/web.sh build/web
set -e
cd "$(dirname "$0")/.."
mkdir -p "$1/assets"
cp web/* "$1/"
cp -r assets/fonts assets/app.css assets/english.js assets/words.js assets/icons.js assets/stations.js assets/panel.js "$1/assets/"
