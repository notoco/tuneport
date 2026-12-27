#!/usr/bin/env python3
"""Finds Polish texts of the page without an English one in assets/english.js, and English ones no longer used."""
import pathlib
import re
import sys

ASSETS = pathlib.Path(__file__).resolve().parent.parent / 'assets'
TEXT = r"'((?:[^'\\]|\\.)*)'"
code = '\n'.join(path.read_text() for path in sorted(ASSETS.glob('*.js')) if path.name not in ('english.js', 'words.js'))
used = set(re.findall(r'\bt\(' + TEXT, code))
for one, two in re.findall(r'\bt\([^()\']*\? ' + TEXT + ' : ' + TEXT, code):
    used |= {one, two}
known = dict(re.findall(r'^    ' + TEXT + ': ' + TEXT + ',$', (ASSETS / 'english.js').read_text(), re.M)) if (ASSETS / 'english.js').exists() else {}
missing = sorted(used - known.keys())
spare = sorted(known.keys() - used)
places = sorted(text for text, other in known.items() if text.count('{}') != other.count('{}'))
for title, texts in (('Bez angielskiego', missing), ('Nieużywane', spare), ('Różna liczba {}', places)):
    if texts:
        print(title + ':', *texts, sep='\n    ')
sys.exit(bool(missing or spare or places))
