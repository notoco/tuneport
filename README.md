# Tuneport

Apka na Androida (11+): polskie radia z kafelków i muzyka z katalogów telefonu.

- `assets/stations.js` – lista stacji: [Radio Browser](https://www.radio-browser.info) + [junguler/m3u-radio-music-playlists](https://github.com/junguler/m3u-radio-music-playlists), łączenie powtórzeń (`KNOWN`), kategorie (`CATEGORIES`)
- `assets/stations.json` – lista na start; robi ją `test/make-list.sh`. Apka pobiera nową sama raz w tygodniu
- `assets/app.js`, `app.css` – ekrany; `icons.js` – [Tabler Icons](https://tabler.io/icons) 3.36, MIT
- `src/.../PlayerService.java` – odtwarzanie w tle (Media3), zapasowe adresy stacji, tytuły piosenek
- `src/.../Songs.java` – piosenki z radia: lista i okładki z Deezera
- `src/.../Spectrum.java` – analizator widma i wskazówki VU
- `src/.../TimeShift.java` – cofanie radia (opcja): ostatnie 3 minuty stacji w pamięci, zwalniane przy zmianie stacji i wyłączeniu
- `src/.../Recorder.java` – nagrywanie radia do `Music/Nagrania z radia`: strumień zapisany bez zmian (MP3 lub AAC)
- `assets/panel.js` – pełny ekran jak wyświetlacz wieży z lat 90. i jego samoczynne włączanie
- `assets/fonts` – czcionki motywu „Wieża z lat 90.”: Michroma i Handjet, licencja SIL OFL (pliki obok)
- `src/.../Equalizer.java` – korektor, siedem pasm
- `src/.../Leveler.java` – wyrównywanie głośności (opcja)
- `src/.../Logos.java`, `LogoPlan.java` – logo stacji: pamięć na telefonie i tło, na którym je widać
- `src/.../Pictures.java` – okładki i logo dla powiadomienia, ekranu blokady i auta
- `src/.../MainActivity.java` – WebView, spis muzyki, okładki (Deezer, iTunes), kopia zapasowa

`./build.sh` buduje `build/tuneport.apk`, `./build.sh install` od razu instaluje przez adb.
`./build.sh test` instaluje osobną apkę testową (`pl.domowe.tuneport.test`).
`python3 test/serve.py` uruchamia stronę apki w przeglądarce na komputerze (radio gra, muzyki z telefonu nie ma).

Nie zgub `debug.keystore` – aktualizacja podpisana innym kluczem wymaga odinstalowania (przepadają ulubione).

Wygląd trzyma się `DESIGN.md`, wspólnego dla wszystkich moich aplikacji.

## Licencja

Kod: MIT (`LICENSE`). Czcionki: SIL OFL, ikony: Tabler Icons, MIT, odtwarzacz: AndroidX Media3, Apache 2.0.
Nazwy i loga stacji należą do ich właścicieli; w repozytorium są tylko ich adresy.
