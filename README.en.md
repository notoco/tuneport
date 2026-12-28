# Tuneport

[Polski](README.md) · English

An app for Android (10+) and Android TV: Polish radio stations as tiles, and music from the folders of the phone. In Polish and English.

In the browser on a computer, also with stations of other countries: [notoco.github.io/tuneport](https://notoco.github.io/tuneport/)

![The LCD with the radio](docs/lcd.webp)

<img src="docs/radio.webp" alt="The list of stations" width="31%"> <img src="docs/cd.webp" alt="The LCD with a record" width="66%">

![The look of a 70s amplifier](docs/wzmacniacz.webp)

`./build.sh` builds `build/tuneport.apk`, `./build.sh install` also installs it over adb.
`./build.sh test` installs a separate test app (`pl.domowe.tuneport.test`).
`python3 test/serve.py` opens the page of the app in a browser on a computer (the radio plays, there is no music from the phone).

## Android Auto

Favourites, stations by category, records and recordings; recording and rewinding the radio from the car's screen.
The app is not from the Play Store, so this has to be unlocked once: Settings → Android Auto → tap “Version” until the developer mode turns on,
then ⋮ → Developer settings → “Unknown sources”.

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
