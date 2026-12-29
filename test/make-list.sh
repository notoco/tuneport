#!/bin/sh
# Writes assets/stations.json, the list the app has before its first download. Needs test/serve.py running and Chrome.
set -eu
cd "$(dirname "$0")/.."
profile=$(mktemp -d)
google-chrome --headless --disable-gpu --user-data-dir="$profile" --virtual-time-budget=60000 --timeout=60000 --dump-dom http://localhost:8766/build.html 2>/dev/null \
    | python3 -c 'import html, json, re, sys
found = json.loads(html.unescape(re.search(r"<pre id=\"out\">(.*?)</pre>", sys.stdin.read(), re.S)[1]))
before = json.load(open("assets/stations.json"))
assert len(found) > max(300, .9 * len(before)), f"{len(found)} instead of {len(before)}: something is wrong with the databases"
json.dump(found, open("assets/stations.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(found), "stations")'
rm -rf "$profile"
