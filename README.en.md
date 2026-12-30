# Tuneport

[Polski](README.md) · English

Radio and the music on your phone, in the style of a 90s hi-fi tower. For Android 10 and newer, and Android TV. No ads, accounts or tracking.

**[Download tuneport.apk](https://github.com/notoco/tuneport/releases/latest/download/tuneport.apk)** (2 MB) · [What is new](https://github.com/notoco/tuneport/releases) · [Listen in the browser](https://notoco.github.io/tuneport/)

<table>
  <tr>
    <td colspan="4" align="center"><img src="docs/lcd.webp" alt="LCD on the full screen: the station, the song, a spectrum analyser and the numbers of favourites"><br><sub><b>LCD on the full screen</b>: the station, the song, a spectrum analyser and the numbers of favourites</sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/odtwarzacz-wieza.webp" alt="Player: 90s tower"><br><sub><b>Player</b>: 90s tower</sub></td>
    <td align="center" width="25%"><img src="docs/odtwarzacz-wzmacniacz.webp" alt="Player: 70s amplifier"><br><sub><b>Player</b>: 70s amplifier</sub></td>
    <td align="center" width="25%"><img src="docs/odtwarzacz-jasny.webp" alt="Player: light"><br><sub><b>Player</b>: light</sub></td>
    <td align="center" width="25%"><img src="docs/odtwarzacz-ciemny.webp" alt="Player: dark"><br><sub><b>Player</b>: dark</sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/radio.webp" alt="Radio: tower"><br><sub><b>Radio</b>: tower</sub></td>
    <td align="center" width="25%"><img src="docs/radio-wzmacniacz.webp" alt="Radio: amplifier"><br><sub><b>Radio</b>: amplifier</sub></td>
    <td align="center" width="25%"><img src="docs/radio-jasny.webp" alt="Radio: light"><br><sub><b>Radio</b>: light</sub></td>
    <td align="center" width="25%"><img src="docs/lcd-pion.webp" alt="LCD: upright phone"><br><sub><b>LCD</b>: upright phone</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/cd.webp" alt="LCD with a record: music from the phone, a folder is a record"><br><sub><b>LCD with a record</b>: music from the phone, a folder is a record</sub></td>
    <td colspan="2" align="center"><img src="docs/kaseta.webp" alt="LCD with a cassette: recordings of the radio"><br><sub><b>LCD with a cassette</b>: recordings of the radio</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/wzmacniacz.webp" alt="LCD of the amplifier: VU meters"><br><sub><b>LCD of the amplifier</b>: VU meters</sub></td>
    <td colspan="2" align="center"><img src="docs/czarny.webp" alt="LCD in black: for OLED screens, without the glass"><br><sub><b>LCD in black</b>: for OLED screens, without the glass</sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/mapy-stacja.webp" alt="Back from the maps: station and pause"><br><sub><b>Back from the maps</b>: station and pause</sub></td>
    <td align="center" width="25%"><img src="docs/mapy-piosenka.webp" alt="Back from the maps: also the song"><br><sub><b>Back from the maps</b>: also the song</sub></td>
    <td align="center" width="25%"><img src="docs/mapy-radio.webp" alt="Back from the maps: the word RADIO"><br><sub><b>Back from the maps</b>: the word RADIO</sub></td>
    <td align="center" width="25%"><img src="docs/mapy-klawisz.webp" alt="Back from the maps: only a key"><br><sub><b>Back from the maps</b>: only a key</sub></td>
  </tr>
</table>

## What it does

- **Radio:** over 1000 Polish stations, stations of 97 other countries, and your own addresses; a choice of quality where a station has several
- **Radio guide** for Polish stations: what is on the air and what is next, with reminders
- **Recording** of the radio, also of whole programmes from the guide, and turning it back by up to 3 minutes
- **Music** from the folders of the phone, with covers and lyrics
- **Radio alarm clock**, a widget, an equaliser
- **LCD on the full screen:** tuner, records and a cassette, with a choice of analyser, case and glass
- **In a car:** Android Auto, Bluetooth, and one touch from the maps back to the radio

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
- Fonts: [Michroma](https://fonts.google.com/specimen/Michroma), [Handjet](https://fonts.google.com/specimen/Handjet), [Besley](https://fonts.google.com/specimen/Besley) and [Archivo](https://fonts.google.com/specimen/Archivo)
- Source code, releases and updates: [GitHub](https://github.com/notoco/tuneport)

## Licence

Code: MIT (`LICENSE`). Fonts: SIL OFL, icons: Tabler Icons, MIT, player: AndroidX Media3, Apache 2.0.
Names and logos of stations belong to their owners; the repository holds only their addresses and what the screenshots show.
