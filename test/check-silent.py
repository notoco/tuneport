#!/usr/bin/env python3
"""Listens to every station of assets/stations.json and counts in test/silent.json how many times in a row each gave no sound.
It removes nothing: what stays silent three times is shown for a person to decide, see DEAD in assets/stations.js.
A refusal (401, 403, 451) is not counted, as it may be meant only for listeners abroad, where GitHub runs this."""
import collections
import concurrent.futures
import json
import os
import pathlib
import threading
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
gates = collections.defaultdict(lambda: threading.Semaphore(4))  # no more at once from one server


def listen(url, deep=False):
    """'' when it plays, else what is wrong."""
    try:
        with gates[urllib.parse.urlsplit(url).hostname]:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Tuneport/1.0"}), timeout=10) as found:
                kind, body = (found.headers.get("content-type") or "").lower(), found.read(6000)
    except urllib.error.HTTPError as error:
        return "refused" if error.code in (401, 403, 451) else f"error {error.code}"
    except Exception as error:  # an old server that greets with ICY plays as well
        return "" if "ICY" in str(error) else "no answer"
    if body.lstrip().startswith(b"#EXTM3U") and (b"#EXTINF" in body or b"STREAM-INF" in body):
        return ""
    if "text/html" in kind:
        return "a page"
    if "mpegurl" in kind or "scpls" in kind:
        links = [line.split("=", 1)[-1].strip() for line in body.decode("utf-8", "replace").splitlines() if "http" in line]
        return listen(links[0], True) if links and not deep else "empty list"
    return "" if len(body) >= 4000 else "no sound"


stations = json.loads((ROOT / "assets/stations.json").read_text())
addresses = list({url for station in stations for url in station["urls"]})
with concurrent.futures.ThreadPoolExecutor(60) as pool:
    heard = dict(zip(addresses, pool.map(listen, addresses)))
file = ROOT / "test/silent.json"
before = json.loads(file.read_text()) if file.exists() else {}
silent, refused = {}, []
for station in stations:
    wrong = [heard[url] for url in station["urls"]]
    if "" in wrong:
        continue
    if "refused" in wrong:
        refused.append(station["name"])
        if station["id"] in before:
            silent[station["id"]] = before[station["id"]]
    else:
        silent[station["id"]] = {"name": station["name"], "times": before.get(station["id"], {}).get("times", 0) + 1, "why": wrong[0], "url": station["urls"][0]}
file.write_text(json.dumps(silent, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
long = [one for one in silent.values() if one["times"] >= 3]
report = [f"{len(stations)} stations, silent now: {len(silent)}, refused: {len(refused)}", "", f"Silent three times or more: {len(long)}", ""]
report += [f"- {one['name']} ({one['times']} times, {one['why']}): `{one['url']}`" for one in long]
print("\n".join(report))
if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
    with open(summary, "a") as out:
        out.write("\n".join(report) + "\n")
