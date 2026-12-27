# Tuneport

[Polski](README.md) · English

An app for Android (10+) and Android TV: Polish radio stations as tiles, and music from the folders of the phone. In Polish and English.

In the browser, only favourite stations and the LCD: [notoco.github.io/tuneport](https://notoco.github.io/tuneport/)

- `assets/stations.js` – the list of stations: [Radio Browser](https://www.radio-browser.info) + [junguler/m3u-radio-music-playlists](https://github.com/junguler/m3u-radio-music-playlists), joining of doubles (`KNOWN`), categories (`CATEGORIES`)
- `assets/stations.json` – the list to start with, made by `test/make-list.sh`. The app downloads a new one by itself once a week
- `assets/app.js`, `app.css` – the screens; `settings.js` – the settings; `lyrics.js` – lyrics; `icons.js` – [Tabler Icons](https://tabler.io/icons) 3.36, MIT
- `assets/words.js`, `english.js`, `src/.../Words.java` – Polish and English; `python3 test/words.py` tells what is missing from the dictionary
- `src/.../PlayerService.java` – playing in the background (Media3), spare addresses of stations, song titles
- `src/.../Songs.java` – songs from the radio: the list and covers from Deezer
- `src/.../Spectrum.java` – the spectrum analyser and the VU needles
- `src/.../TimeShift.java` – rewinding the radio (option): the last 3 minutes of a station in memory, freed when the station changes or stops.
  Also gaps in coverage: when the sound stops, a second connection is made next to the old one and joined where both have the same bytes
- `src/.../CarStart.java` – playing when a chosen Bluetooth device connects (option)
- `src/.../Updates.java`, `assets/updates.js` – new versions from the releases on GitHub: checked once a day (option), the list of changes and one-tap installation
- `assets/remote.js` – Android TV: a frame moved by the arrows of the remote; the same app works on a phone and a TV
- `assets/own.js` – your own stations: the address of a stream or of an m3u or pls list
- `src/.../Guide.java`, `assets/guide.js` – the radio guide from [epg.ovh](https://epg.ovh) (option): what is on the air and what is next
- `src/.../Alarms.java`, `assets/alarms.js` – programme reminders and the radio alarm (options); the alarm lights the screen and shows the LCD, and when the radio does not play, the usual alarm sound rings; it plays at the alarm volume, getting louder over 20 seconds, and a notification shows that it is set
- `src/.../Widget.java`, `Look.java` – a home screen widget in the look of the app: what is playing, the keys, and favourite stations in a taller one
- `assets/laser.js` – the sound of the seeking laser of a CD player (option), computed, not recorded
- `src/.../Recorder.java` – recording the radio to `Music/Nagrania z radia`: the stream saved unchanged (MP3 or AAC)
- `assets/panel.js` – the full screen like the display of a 90s hi-fi tower, and how it comes by itself
- `assets/fonts` – fonts of the 90s look: Michroma and Handjet, SIL OFL licence (files next to them)
- `web/` – the page [notoco.github.io/tuneport](https://notoco.github.io/tuneport/): it uses the files of the app, `test/web.sh` puts it together and `test/make-web.py` lists the stations that play over https
- `src/.../Equalizer.java` – the equaliser, seven bands
- `src/.../Leveler.java` – evening out the volume (option)
- `src/.../Logos.java`, `LogoPlan.java` – logos of stations: kept on the phone, and the background on which they are seen
- `src/.../Pictures.java` – covers and logos for the notification, the lock screen and the car
- `src/.../Library.java`, `CarPictures.java`, `Tower.java` – Android Auto: lists, pictures and a station's cover like the display of the tower
- `src/.../MainActivity.java` – the WebView, the list of music, covers (Deezer, iTunes), the backup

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
Names and logos of stations belong to their owners; the repository holds only their addresses.
