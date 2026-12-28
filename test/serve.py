#!/usr/bin/env python3
"""Runs the app's page in a desktop browser: python3 test/serve.py, then http://localhost:8766/index.html
http://localhost:8766/build.html makes the list of stations shipped with the app (see README)."""
import datetime
import gzip
import http.server
import json
import pathlib
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree

ASSETS = pathlib.Path(__file__).resolve().parent.parent / "assets"
HOSTS = ("raw.githubusercontent.com", "api.github.com", "api.deezer.com", "itunes.apple.com", "lrclib.net")
# What make-logos.py needs from the page: the key of each name in the other databases, counted in one place.
KEYS = b"""<!doctype html><meta charset=utf-8><pre id=out></pre><script src=english.js></script><script src=words.js></script><script src=stations.js></script>
<script>fetch('/names').then((r) => r.json()).then((all) => { out.textContent = JSON.stringify(all.map((name) => {
    const key = keyOf(tidyName(name)), known = KNOWN.find(([words]) => words.test(key)); return known ? plain(known[1]) : key; })); })</script>"""
BUILD = b"""<!doctype html><meta charset=utf-8><pre id=out></pre><script src=english.js></script><script src=words.js></script><script src=stations.js></script>
<script>downloadStations().then((all) => { out.textContent = JSON.stringify(all); document.title = 'done'; })</script>"""


def guide():
    """As Guide.java does it, in short; the file is kept in build/."""
    kept = ASSETS.parent / "build/radio.gz"
    if not kept.exists() or datetime.datetime.now().timestamp() - kept.stat().st_mtime > 86400:
        request = urllib.request.Request("https://epg.ovh/pl/radio.gz", headers={"User-Agent": "Tuneport/1.0"})
        kept.write_bytes(urllib.request.urlopen(request, timeout=20).read())
    start = datetime.datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp() // 60
    minutes = lambda text: int(datetime.datetime.strptime(text, "%Y%m%d%H%M%S %z").timestamp()) // 60
    stations = {}
    for one in xml.etree.ElementTree.fromstring(gzip.decompress(kept.read_bytes())).iter("programme"):
        begin, end, title, about = minutes(one.get("start")), minutes(one.get("stop")), *(" ".join((one.findtext(tag) or "").split()) for tag in ("title", "desc"))
        if not title or end <= begin or end <= start or begin >= start + 2880:
            continue
        found = stations.setdefault(one.get("channel"), [])
        if found and found[-1][2] == title and abs(begin - found[-1][1]) <= 1:
            found[-1][1] = end
            found[-1][3] = found[-1][3] or about
        else:
            found.append([begin, end, title, about])
    return json.dumps({"at": datetime.datetime.now().timestamp() * 1000, "stations": stations}).encode()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ASSETS), **kwargs)

    def answer(self, status, kind, body):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = urllib.parse.urlsplit(self.path)
        if parts.path == "/build.html":
            return self.answer(200, "text/html", BUILD)
        if parts.path == "/keys.html":
            return self.answer(200, "text/html", KEYS)
        if parts.path == "/names":
            return self.answer(200, "application/json", (ASSETS.parent / "build/names.json").read_bytes())
        if parts.path == "/guide":
            return self.answer(200, "application/json", guide())
        if parts.path == "/art":
            return self.answer(404, "text/plain", b"")
        if parts.path not in ("/fetch", "/logo"):
            return super().do_GET()
        address = urllib.parse.parse_qs(parts.query)["url"][0]
        host = urllib.parse.urlsplit(address).hostname or ""
        if parts.path == "/fetch" and not (host in HOSTS or host.endswith(".api.radio-browser.info")):
            return self.answer(502, "text/plain", b"adres spoza listy")
        try:
            request = urllib.request.Request(address, headers={"User-Agent": "Tuneport/1.0"})
            with urllib.request.urlopen(request, timeout=20) as reply:
                self.answer(200, reply.headers.get("Content-Type", "text/plain"), reply.read())
        except (OSError, ValueError) as error:
            self.answer(502, "text/plain", str(error).encode())

    def log_message(self, *args):
        pass


http.server.ThreadingHTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
