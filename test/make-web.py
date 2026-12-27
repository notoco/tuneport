#!/usr/bin/env python3
"""Makes web/stations.json: the stations of assets/stations.json that answer over https, as a page from GitHub may play no others."""
import concurrent.futures
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent


def answer(url):
    """None when it does not play over https, else whether the page may draw its sound."""
    try:
        request = urllib.request.Request(url, headers={'Origin': 'https://example.org', 'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=5) as found:
            kind = found.headers.get('content-type', '').lower()
            if found.geturl().startswith('https:') and (kind.startswith('audio/') or 'mpegurl' in kind or 'ogg' in kind):
                return bool(found.headers.get('access-control-allow-origin'))
    except Exception:  # whatever is wrong with the address, it is left out
        pass
    return None


def playable(station):
    known = [url for url in station['urls'] if url.startswith('https:')]
    tried = list(dict.fromkeys(known + ['https:' + url[5:] for url in station['urls'] if url.startswith('http:')]))
    good = [(url, seen) for url, seen in ((url, answer(url)) for url in tried[:3]) if seen is not None]
    good.sort(key=lambda one: (not one[1], '.m3u8' in one[0]))
    return good and {**{key: station[key] for key in ('id', 'name', 'place', 'logo', 'logos', 'cats') if station.get(key)}, 'urls': [url for url, _ in good]}


stations = json.loads((ROOT / 'assets/stations.json').read_text())
with concurrent.futures.ThreadPoolExecutor(60) as pool:
    found = [one for one in pool.map(playable, stations) if one]
(ROOT / 'web/stations.json').write_text(json.dumps(found, ensure_ascii=False, separators=(',', ':')) + '\n')
print(len(found), 'z', len(stations))
