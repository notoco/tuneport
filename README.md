# Tuneport

Polski · [English](README.en.md)

Radio i muzyka z telefonu w stylu wieży z lat 90. Na Androida 10 i nowsze oraz Android TV. Bez reklam, kont i śledzenia.

**[Pobierz tuneport.apk](https://github.com/notoco/tuneport/releases/latest/download/tuneport.apk)** (2 MB) · [Co nowego](https://github.com/notoco/tuneport/releases) · [Posłuchaj w przeglądarce](https://notoco.github.io/tuneport/)

<table>
  <tr>
    <td colspan="4" align="center"><img src="docs/lcd.webp" alt="LCD na pełnym ekranie: stacja, piosenka, analizator widma i numery ulubionych"><br><sub><b>LCD na pełnym ekranie</b>: stacja, piosenka, analizator widma i numery ulubionych</sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/odtwarzacz-wieza.webp" alt="Odtwarzacz: wieża z lat 90."><br><sub><b>Odtwarzacz</b>: wieża z lat 90.</sub></td>
    <td align="center" width="25%"><img src="docs/odtwarzacz-wzmacniacz.webp" alt="Odtwarzacz: wzmacniacz z lat 70."><br><sub><b>Odtwarzacz</b>: wzmacniacz z lat 70.</sub></td>
    <td align="center" width="25%"><img src="docs/odtwarzacz-jasny.webp" alt="Odtwarzacz: jasny"><br><sub><b>Odtwarzacz</b>: jasny</sub></td>
    <td align="center" width="25%"><img src="docs/odtwarzacz-ciemny.webp" alt="Odtwarzacz: ciemny"><br><sub><b>Odtwarzacz</b>: ciemny</sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/radio.webp" alt="Radio: wieża"><br><sub><b>Radio</b>: wieża</sub></td>
    <td align="center" width="25%"><img src="docs/radio-wzmacniacz.webp" alt="Radio: wzmacniacz"><br><sub><b>Radio</b>: wzmacniacz</sub></td>
    <td align="center" width="25%"><img src="docs/radio-jasny.webp" alt="Radio: jasny"><br><sub><b>Radio</b>: jasny</sub></td>
    <td align="center" width="25%"><img src="docs/lcd-pion.webp" alt="LCD: telefon w pionie"><br><sub><b>LCD</b>: telefon w pionie</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/cd.webp" alt="LCD z płytą: muzyka z telefonu, katalog to płyta"><br><sub><b>LCD z płytą</b>: muzyka z telefonu, katalog to płyta</sub></td>
    <td colspan="2" align="center"><img src="docs/kaseta.webp" alt="LCD z kasetą: nagrania z radia"><br><sub><b>LCD z kasetą</b>: nagrania z radia</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/wzmacniacz.webp" alt="LCD wzmacniacza: wskaźniki VU"><br><sub><b>LCD wzmacniacza</b>: wskaźniki VU</sub></td>
    <td colspan="2" align="center"><img src="docs/czarny.webp" alt="LCD na czarno: dla ekranów OLED, bez szkiełka"><br><sub><b>LCD na czarno</b>: dla ekranów OLED, bez szkiełka</sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/mapy-stacja.webp" alt="Powrót z map: stacja i pauza"><br><sub><b>Powrót z map</b>: stacja i pauza</sub></td>
    <td align="center" width="25%"><img src="docs/mapy-piosenka.webp" alt="Powrót z map: także piosenka"><br><sub><b>Powrót z map</b>: także piosenka</sub></td>
    <td align="center" width="25%"><img src="docs/mapy-radio.webp" alt="Powrót z map: napis RADIO"><br><sub><b>Powrót z map</b>: napis RADIO</sub></td>
    <td align="center" width="25%"><img src="docs/mapy-klawisz.webp" alt="Powrót z map: sam klawisz"><br><sub><b>Powrót z map</b>: sam klawisz</sub></td>
  </tr>
</table>

## Co potrafi

- **Radio:** ponad 1000 polskich stacji, a także stacje z 97 innych krajów i własne adresy; jakość do wyboru, jeśli stacja ma kilka
- **Program radiowy:** co jest na antenie i co będzie potem, z przypomnieniami
- **Nagrywanie** radia, także całych audycji z programu, i cofanie do 3 minut
- **Muzyka** z katalogów telefonu, z okładkami i tekstami piosenek
- **Budzik radiem**, widget, korektor dźwięku
- **LCD na pełnym ekranie:** tuner, płyty i kaseta; analizator, obudowa i szkiełko do wyboru
- **W aucie:** Android Auto, Bluetooth i powrót z map do radia jednym dotykiem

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
- Czcionki: [Michroma](https://fonts.google.com/specimen/Michroma), [Handjet](https://fonts.google.com/specimen/Handjet), [Besley](https://fonts.google.com/specimen/Besley) i [Archivo](https://fonts.google.com/specimen/Archivo)
- Kod źródłowy, wydania i aktualizacje: [GitHub](https://github.com/notoco/tuneport)

## Licencja

Kod: MIT (`LICENSE`). Czcionki: SIL OFL, ikony: Tabler Icons, MIT, odtwarzacz: AndroidX Media3, Apache 2.0.
Nazwy i loga stacji należą do ich właścicieli; w repozytorium są tylko ich adresy i to, co widać na zrzutach ekranu.
