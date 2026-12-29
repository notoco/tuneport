#!/usr/bin/env python3
"""Writes assets/logos.json: a working logo for each station of assets/stations.json, best effort.
Looks in Radio Browser, in AirwaveDB (GitHub, CC0), on the station's own page and, for channels of a network, at the network's logo.
Needs test/serve.py running, Chrome and Pillow. Run test/make-list.sh before it and again after it."""
import concurrent.futures
import html
import io
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
NETWORKS = [("rmf maxx", "rmf maxx"), ("rmf classic", "rmf classic"), ("rmf24", "rmf24"), ("rmf", "rmf fm"), ("eska rock", "eska rock"), ("eska2", "eska2"), ("eska 2", "eska2"), ("eska", "radio eska"),
            ("antyradio", "antyradio"), ("chilli", "chillizet"), ("zet", "radio zet"), ("melo", "meloradio"), ("vox", "vox fm"), ("zlote przeboje", "zlote przeboje"), ("pogoda", "radio pogoda"),
            ("plus", "radio plus"), ("radioparty", "radioparty"), ("discoparty", "discoparty"), ("mirage", "mirage"), ("tok fm", "tok fm"), ("24dubstep", "24dubstep")]
SHARED = re.compile(r"facebook|instagram|twitter|youtube|tunein|onlineradiobox|zeno\.fm|radio-?browser|google|wikipedia|streema|mytuner|laut\.fm|slotex|github|radioi\.pl|panelradiowy")
# As in stations.js: icons of catalogues, hosting and shops.
FOREIGN = re.compile(r"(//radioi\.pl/|//([\w-]+\.)*facebook\.com/|asurahosting\.com/static/|panelradiowy\.pl/+(apple-touch-icon|images/(playfacebook|appleicon))|faviconV2|impreska-volume|kujawy\.info/.*favicon)")
MINIMUM = 56


def load(address, limit=3_000_000):
    address = urllib.parse.quote(address, safe=":/?&=%#+,;@~!$'()*")
    request = urllib.request.Request(address, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Tuneport/1.0"})
    end = time.monotonic() + 8 if limit < 20_000_000 else float("inf")
    with urllib.request.urlopen(request, timeout=5) as reply:
        body = b""
        # Some servers send a few bytes a second, and a wrong address may be an endless broadcast.
        while len(body) < limit and (part := reply.read1(65536)):
            body += part
            if time.monotonic() > end:
                raise TimeoutError
        return body, reply.geturl()


def size(address):
    """The shorter side in pixels; 0 when it is no picture."""
    try:
        body, _ = load(address)
        if b"<svg" in body[:600]:
            return 400
        picture = Image.open(io.BytesIO(body))
        width, height = picture.size
        if picture.convert("RGBA").getcolors(1):
            return 0  # one colour all over
        return min(width, height) if max(width, height) < 4 * min(width, height) else 0
    except Exception:  # any trouble with a stranger's page means no logo
        return 0


def page_icons(home):
    try:
        body, address = load(home, 600_000)
    except Exception:
        return []
    found = []
    for tag in re.findall(r"<(?:link|meta)\b[^>]*>", body.decode("utf-8", "replace"), re.I):
        values = {name.lower(): html.unescape(value) for name, _, value in re.findall(r"([\w:-]+)\s*=\s*([\"'])(.*?)\2", tag)}
        rel = values.get("rel", "").lower()
        if "apple-touch-icon" in rel and values.get("href"):
            found.append((0, values["href"]))
        elif "icon" in rel.split() and values.get("href"):
            found.append((1, values["href"]))
        elif values.get("property", "").lower() == "og:image" and values.get("content"):
            found.append((2, values["content"]))
    found.append((3, "/apple-touch-icon.png"))
    return [urllib.parse.urljoin(address, link) for _, link in sorted(found, key=lambda one: one[0])][:7]


def keys(names):
    (ROOT / "build").mkdir(exist_ok=True)
    (ROOT / "build/names.json").write_text(json.dumps(names))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        page = subprocess.run(["google-chrome", "--headless", "--disable-gpu", "--user-data-dir=" + profile, "--virtual-time-budget=20000", "--dump-dom", "http://localhost:8766/keys.html"],
                              capture_output=True, text=True, check=True).stdout
    return json.loads(html.unescape(re.search(r'<pre id="out">(.*?)</pre>', page, re.S)[1]))


stations = json.loads((ROOT / "assets/stations.json").read_text())
browser = json.loads(load("https://de1.api.radio-browser.info/json/stations/bycountrycodeexact/PL?order=clickcount&reverse=true", 20_000_000)[0])
airwave = json.loads(load("https://raw.githubusercontent.com/AirwaveDB/database/HEAD/data/stations/PL.json", 20_000_000)[0])
others = browser + airwave
logos = {station["id"]: [link for link in [station["logo"], *station["logos"]] if link] for station in stations}
# Pages missing from the databases or wrong there.
homes = {"zlote przeboje": "https://zloteprzeboje.pl/", "eska2": "https://www.eska2.pl/", "freee": "https://radiofreee.pl/", "zak": "https://radiozak.pl/", "karolinka": "https://radiokarolinka.pl/",
         "silesia": "https://radiosilesia.pl/", "disco": "https://discoradio.pl/", "nuta": "https://radionuta.com/"}
# Channels of one broadcaster, known by the beginning of the key.
FAMILIES = [(r"party\b|radioparty", "https://radioparty.pl/"), (r"open\b", "https://open.fm/"), (r"ftb\b", "https://radioftb.net/"), (r"pasja\b", "https://radiopasja.pl/"),
            (r"anime ?24", "https://radioanime24.pl/"), (r"discoparty", "https://discoparty.pl/")]
for key in logos:
    for start, home in FAMILIES:
        if re.match(start, key):
            homes[key] = home
for key, entry in zip(keys([entry["name"] for entry in others]), others):
    if key in logos:
        if (entry.get("favicon") or "").startswith("http") and not FOREIGN.search(entry["favicon"]):
            logos[key].append(entry["favicon"])
        home = entry.get("homepage") or ""
        if home.startswith("http") and not SHARED.search(home):
            homes.setdefault(key, home)

with concurrent.futures.ThreadPoolExecutor(80) as pool:
    def measure(links):
        links = list(dict.fromkeys(links))
        return dict(zip(links, pool.map(size, links)))
    sizes = measure(link for links in logos.values() for link in links)
    poor = [key for key in logos if not any(sizes[link] >= MINIMUM for link in logos[key]) and key in homes]
    pages = sorted({homes[key] for key in poor})
    icons = dict(zip(pages, pool.map(page_icons, pages)))
    for key in poor:
        logos[key] += icons[homes[key]]
    sizes |= measure(link for key in poor for link in icons[homes[key]] if link not in sizes)

good = {key: [link for link in dict.fromkeys(links) if sizes[link] >= MINIMUM][:2] for key, links in logos.items()}
print("own logo:", sum(map(bool, good.values())), "of", len(good))
if "--new" in sys.argv:  # only what was missing: from abroad, where GitHub runs this, some good logos do not open
    before = json.loads((ROOT / "assets/logos.json").read_text())
    good |= {key: before[key] for key in good if before.get(key)}
for key in good:
    if not good[key]:
        network = next((main for start, main in NETWORKS if re.search(r"\b" + start, key)), None)
        good[key] = good.get(network, [])[:1]
# The best of what is small is still better than letters.
for key, links in logos.items():
    if not good[key]:
        good[key] = sorted((link for link in dict.fromkeys(links) if sizes[link] >= 32), key=sizes.get)[-1:]
print("with networks:", sum(map(bool, good.values())))
order = list(good.values())
print("first 50, 150, 400:", *(sum(map(bool, order[:count])) for count in (50, 150, 400)))
print("without:", ", ".join(station["name"] for station in stations[:300] if not good[station["id"]]))
# Chosen by eye: the names lead elsewhere, or only the icon of some catalogue was found. "toksyna" stands for all its channels.
MYTUNER = "https://static2.mytuner.mobi/media/tvos_radios/"
CHECKED = {
    "polskie radio jedynka": "258/polskie-radio-program-i-pr1-jedynka.44d36729.png",
    "polskie radio dwojka": "259/polskie-radio-program-ii-pr2-dwojka.f001dc78.png",
    "polskie radio trojka": "260/polskie-radio-program-iii-pr3-trojka.00c2edf5.png",
    "polskie radio czworka": "261/polskie-radio-czworka.a7062b22.png",
    "polskie radio 24": "776/polskie-radio-24.1499c208.png",
    "polskie radio chopin": "781/polskie-radio-rytm.dd537fff.png",
    "toksyna": "008/toksyna-fm.e44eacf6.png"
}
for key in good:
    known = CHECKED.get(key) or ("toksyna" in key and CHECKED["toksyna"])
    if known:
        good[key] = [MYTUNER + known]
for key in good:
    if "kujawy" in key:
        good[key] = []  # only a red square and a picture of the page are there
good["eska impreska"] = good["radio eska"][:1]
good["eska2"] = ["https://dwa.eska.pl/apple-touch-icon.png"]
(ROOT / "assets/logos.json").write_text(json.dumps({key: links for key, links in good.items() if links}, ensure_ascii=False, separators=(",", ":")))
