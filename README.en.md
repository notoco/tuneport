# Tuneport

[Polski](README.md) · English

Radio and the music on your phone, in the style of a 90s hi-fi tower. For Android 10 and newer, and Android TV. No ads, accounts or tracking.

**[Download tuneport.apk](https://github.com/notoco/tuneport/releases/latest/download/tuneport.apk)** (2 MB) · [What is new](https://github.com/notoco/tuneport/releases) · [Listen in the browser](https://notoco.github.io/tuneport/)

<table>
  <tr>
    <td colspan="2"><img src="docs/lcd.webp" alt="The display with a station playing"><br><sub><b>LCD</b>: the station, the song, a spectrum analyser and the numbers of favourites</sub></td>
  </tr>
  <tr>
    <td width="32%"><img src="docs/radio.webp" alt="Tiles of stations"><br><sub><b>Radio</b>: stations as tiles, by category</sub></td>
    <td><img src="docs/cd.webp" alt="The display with a record playing"><br><sub><b>CD</b>: music from the phone, a folder is a record</sub><br><br><img src="docs/wzmacniacz.webp" alt="VU needles"><br><sub><b>A 70s amplifier</b>: the other look, with VU meters</sub></td>
  </tr>
</table>

## What it does

- **Radio:** over 1000 Polish stations, stations of 97 other countries, and your own addresses
- **Radio guide** for Polish stations: what is on the air and what is next, with reminders
- **Recording** of the radio, and turning it back by up to 3 minutes
- **Music** from the folders of the phone, with covers and lyrics
- **Radio alarm clock**, a widget, an equaliser
- **In a car:** Android Auto, Bluetooth and a big display

Most extras are options, switched on in the settings. The app speaks Polish and English.

## Android Auto

Favourites, stations by category, records and recordings; recording and rewinding the radio from the car's screen.
The app is not from the Play Store, so this has to be unlocked once: Settings → Android Auto → tap “Version” until the developer mode turns on,
then ⋮ → Developer settings → “Unknown sources”.

## Building

`./build.sh` builds `build/tuneport.apk`, `./build.sh install` also installs it over adb.
`./build.sh test` installs a separate test app (`pl.domowe.tuneport.test`).
`python3 test/serve.py` opens the page of the app in a browser on a computer (the radio plays, there is no music from the phone).

## Sources and links

- Stations: [Radio Browser](https://www.radio-browser.info) and [junguler/m3u-radio-music-playlists](https://github.com/junguler/m3u-radio-music-playlists)
- Radio guide: [epg.ovh](https://epg.ovh)
- Covers: [Deezer](https://developers.deezer.com) and [iTunes Search API](https://performance-partners.apple.com/search-api)
- Lyrics: [LRCLIB](https://lrclib.net)
- Player: [AndroidX Media3](https://github.com/androidx/media)
- Icons (MIT licence): [Tabler Icons](https://tabler.io/icons)
- Fonts: [Michroma](https://fonts.google.com/specimen/Michroma) and [Handjet](https://fonts.google.com/specimen/Handjet)
- Source code, releases and updates: [GitHub](https://github.com/notoco/tuneport)

## Licence

Code: MIT (`LICENSE`). Fonts: SIL OFL, icons: Tabler Icons, MIT, player: AndroidX Media3, Apache 2.0.
Names and logos of stations belong to their owners; the repository holds only their addresses and what the screenshots show.
