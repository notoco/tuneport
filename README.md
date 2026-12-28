# Tuneport

Polski · [English](README.en.md)

Apka na Androida (10+) i Android TV: polskie radia z kafelków i muzyka z katalogów telefonu.

W przeglądarce na komputerze, także ze stacjami z innych krajów: [notoco.github.io/tuneport](https://notoco.github.io/tuneport/)

![LCD z radiem](docs/lcd.webp)

<img src="docs/radio.webp" alt="Lista stacji" width="31%"> <img src="docs/cd.webp" alt="LCD z płytą" width="66%">

![Motyw wzmacniacza z lat 70.](docs/wzmacniacz.webp)

`./build.sh` buduje `build/tuneport.apk`, `./build.sh install` od razu instaluje przez adb.
`./build.sh test` instaluje osobną apkę testową (`pl.domowe.tuneport.test`).
`python3 test/serve.py` uruchamia stronę apki w przeglądarce na komputerze (radio gra, muzyki z telefonu nie ma).

## Android Auto

Ulubione, stacje według kategorii, płyty i nagrania; nagrywanie i cofanie radia z ekranu auta.
Apka nie jest ze Sklepu Play, więc trzeba to raz odblokować: Ustawienia → Android Auto → stukać w „Wersja”, aż włączy się tryb programisty,
potem ⋮ → Ustawienia programisty → „Nieznane źródła”.

## Źródła i linki

- Stacje: [Radio Browser](https://www.radio-browser.info) i [junguler/m3u-radio-music-playlists](https://github.com/junguler/m3u-radio-music-playlists)
- Program radiowy: [epg.ovh](https://epg.ovh)
- Okładki: [Deezer](https://developers.deezer.com) i [iTunes Search API](https://performance-partners.apple.com/search-api)
- Teksty piosenek: [LRCLIB](https://lrclib.net)
- Odtwarzacz: [AndroidX Media3](https://github.com/androidx/media)
- Ikony (licencja MIT): [Tabler Icons](https://tabler.io/icons)
- Czcionki: [Michroma](https://fonts.google.com/specimen/Michroma) i [Handjet](https://fonts.google.com/specimen/Handjet)
- Kod źródłowy, wydania i aktualizacje: [GitHub](https://github.com/notoco/tuneport)

## Licencja

Kod: MIT (`LICENSE`). Czcionki: SIL OFL, ikony: Tabler Icons, MIT, odtwarzacz: AndroidX Media3, Apache 2.0.
Nazwy i loga stacji należą do ich właścicieli; w repozytorium są tylko ich adresy i to, co widać na zrzutach ekranu.
