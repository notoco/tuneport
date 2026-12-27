#!/usr/bin/env python3
"""Makes web/stations.json: the stations of assets/stations.json that answer over https, as a page from GitHub may play no others."""
import concurrent.futures
import io
import json
import pathlib
import urllib.request

from PIL import Image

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


def pale(station):
    """Whether the logo has a clear ground and so light a drawing that it needs a dark tile. The page itself may not look into the pictures of others."""
    for url in dict.fromkeys([station.get('logo'), *station.get('logos', [])]):
        try:
            request = urllib.request.Request(url.replace('http:', 'https:', 1), headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(request, timeout=5) as found:
                picture = Image.open(io.BytesIO(found.read(3_000_000))).convert('RGBA')
        except Exception:  # the page goes on to the next logo as well
            continue
        picture.thumbnail((64, 64))
        dots = list(picture.getdata())
        seen = [.3 * red + .59 * green + .11 * blue for red, green, blue, cover in dots if cover > 128]
        return bool(seen) and len(seen) < .9 * len(dots) and sum(light > 185 for light in seen) > .6 * len(seen)
    return False


def marked(station):
    return {**station, 'pale': True} if pale(station) else station


stations = json.loads((ROOT / 'assets/stations.json').read_text())
with concurrent.futures.ThreadPoolExecutor(60) as pool:
    found = list(pool.map(marked, [one for one in pool.map(playable, stations) if one]))
(ROOT / 'web/stations.json').write_text(json.dumps(found, ensure_ascii=False, separators=(',', ':')) + '\n')
print(len(found), 'z', len(stations))
