# Tuneport

Polski · [English](README.en.md)

Radio i muzyka z telefonu w stylu wieży z lat 90. Na Androida 10 i nowsze oraz Android TV. Bez reklam, kont i śledzenia.

**[Pobierz tuneport.apk](https://github.com/notoco/tuneport/releases/latest/download/tuneport.apk)** (2 MB) · [Co nowego](https://github.com/notoco/tuneport/releases) · [Posłuchaj w przeglądarce](https://notoco.github.io/tuneport/)

<table>
  <tr>
    <td colspan="2"><img src="docs/lcd.webp" alt="Wyświetlacz z grającą stacją"><br><sub><b>LCD</b>: stacja, piosenka, analizator widma i numery ulubionych</sub></td>
  </tr>
  <tr>
    <td width="32%"><img src="docs/radio.webp" alt="Kafelki stacji"><br><sub><b>Radio</b>: stacje w kafelkach i kategoriach</sub></td>
    <td><img src="docs/cd.webp" alt="Wyświetlacz z grającą płytą"><br><sub><b>CD</b>: muzyka z telefonu, katalog to płyta</sub><br><br><img src="docs/wzmacniacz.webp" alt="Wskaźniki wychyłowe"><br><sub><b>Wzmacniacz z lat 70.</b>: drugi motyw, ze wskaźnikami VU</sub></td>
  </tr>
</table>

## Co potrafi

- **Radio:** ponad 1000 polskich stacji, a także stacje z 97 innych krajów i własne adresy
- **Program radiowy:** co jest na antenie i co będzie potem, z przypomnieniami
- **Nagrywanie** radia i cofanie do 3 minut
- **Muzyka** z katalogów telefonu, z okładkami i tekstami piosenek
- **Budzik radiem**, widget, korektor dźwięku
- **W aucie:** Android Auto, Bluetooth i duży wyświetlacz

Większość dodatków to opcje, które włącza się w ustawieniach.

## Android Auto

Ulubione, stacje według kategorii, płyty i nagrania; nagrywanie i cofanie radia z ekranu auta.
Apka nie jest ze Sklepu Play, więc trzeba to raz odblokować: Ustawienia → Android Auto → stukać w „Wersja”, aż włączy się tryb programisty,
potem ⋮ → Ustawienia programisty → „Nieznane źródła”.

## Budowanie

`./build.sh` buduje `build/tuneport.apk`, `./build.sh install` od razu instaluje przez adb.
`./build.sh test` instaluje osobną apkę testową (`pl.domowe.tuneport.test`).
`python3 test/serve.py` uruchamia stronę apki w przeglądarce na komputerze (radio gra, muzyki z telefonu nie ma).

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
