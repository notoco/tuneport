#!/usr/bin/env python3
"""What is on the air, for the page and the app: python3 test/make-guide.py build/web [radio.gz]

A browser may not read epg.ovh from another page, so GitHub makes two small files once a day, of today and tomorrow:
guide.json for the page, only titles, and guide-app.json with descriptions, which Guide.java takes before it asks epg.ovh itself.
Their shape: {"at": ms, "stations": {name: [[start, end, title, about], ...]}}, times in minutes since 1970.
"""
import datetime, gzip, io, json, pathlib, sys, time, urllib.request
import xml.etree.ElementTree as tree

ADDRESS = 'https://epg.ovh/pl/radio.gz'
PACKED, UNPACKED = 4_000_000, 40_000_000

def minutes(text):
    return int(datetime.datetime.strptime(text, '%Y%m%d%H%M%S %z').timestamp() // 60)

def cut(text, most):
    clean = ' '.join((text or '').split())
    return clean if len(clean) <= most else clean[:most - 1].strip() + '…'

if len(sys.argv) > 2:
    packed = pathlib.Path(sys.argv[2]).read_bytes()
else:
    with urllib.request.urlopen(urllib.request.Request(ADDRESS, headers={'User-Agent': 'Tuneport'}), timeout=60) as reply:
        packed = reply.read(PACKED + 1)
text = gzip.GzipFile(fileobj=io.BytesIO(packed)).read(UNPACKED + 1)
if len(packed) > PACKED or len(text) > UNPACKED:
    sys.exit('za duże')
start = int(time.time() // 60) - 6 * 60
end = start + 54 * 60
stations = {}
for programme in tree.fromstring(text).iter('programme'):
    try:
        begins, ends = minutes(programme.get('start')), minutes(programme.get('stop'))
    except (TypeError, ValueError):
        continue
    title = cut(programme.findtext('title'), 120)
    about = cut(programme.findtext('desc'), 400)
    if not title or ends <= begins or ends <= start or begins >= end:
        continue
    shows = stations.setdefault(programme.get('channel'), [])
    # One programme is often given in pieces, the last of them a minute long.
    if shows and shows[-1][2] == title and abs(begins - shows[-1][1]) <= 1:
        shows[-1][1] = ends
        shows[-1][3] = shows[-1][3] or about
    else:
        shows.append([begins, ends, title, about])
if not stations:
    sys.exit('pusty')
short = {name: [show[:3] + [''] for show in shows] for name, shows in stations.items()}
for name, content in ('guide.json', short), ('guide-app.json', stations):
    made = json.dumps({'at': int(time.time() * 1000), 'stations': content}, ensure_ascii=False, separators=(',', ':'))
    (pathlib.Path(sys.argv[1]) / name).write_text(made, 'utf-8')
print(len(stations), 'stacji z programem')
