# Tuneport

Polski · [English](README.en.md)

Apka na Androida (10+) i Android TV: polskie radia z kafelków i muzyka z katalogów telefonu.

W przeglądarce, tylko ulubione stacje i LCD: [notoco.github.io/tuneport](https://notoco.github.io/tuneport/)

- `assets/stations.js` – lista stacji: [Radio Browser](https://www.radio-browser.info) + [junguler/m3u-radio-music-playlists](https://github.com/junguler/m3u-radio-music-playlists), łączenie powtórzeń (`KNOWN`), kategorie (`CATEGORIES`)
- `assets/stations.json` – lista na start; robi ją `test/make-list.sh`. Apka pobiera nową sama raz w tygodniu
- `assets/app.js`, `app.css` – ekrany; `settings.js` – ustawienia; `lyrics.js` – teksty piosenek; `icons.js` – [Tabler Icons](https://tabler.io/icons) 3.36, MIT
- `src/.../PlayerService.java` – odtwarzanie w tle (Media3), zapasowe adresy stacji, tytuły piosenek
- `src/.../Songs.java` – piosenki z radia: lista i okładki z Deezera
- `src/.../Spectrum.java` – analizator widma i wskazówki VU
- `src/.../TimeShift.java` – cofanie radia (opcja): ostatnie 3 minuty stacji w pamięci, zwalniane przy zmianie stacji i wyłączeniu.
  Także dziury w zasięgu: gdy dźwięk ucichnie, obok starego połączenia powstaje drugie, zszywane z pamięcią w miejscu, gdzie oba mają te same bajty
- `src/.../CarStart.java` – granie po połączeniu z wybranym urządzeniem Bluetooth (opcja)
- `src/.../Car.java` – LCD na wierzchu, gdy połączy się auto i telefon się ładuje (opcja; Android wymaga do tego zgody na wyświetlanie nad innymi aplikacjami)
- `src/.../Updates.java`, `assets/updates.js` – nowe wersje z wydań na GitHubie: sprawdzanie raz na dobę (opcja), lista zmian i instalacja jednym stuknięciem
- `assets/remote.js` – Android TV: ramka przesuwana strzałkami pilota; ta sama aplikacja działa na telefonie i telewizorze
- `assets/words.js`, `english.js`, `src/.../Words.java` – język polski i angielski; `python3 test/words.py` sprawdza, czego brakuje w słowniku
- `assets/own.js` – własne stacje: adres strumienia albo listy m3u lub pls
- `src/.../Guide.java`, `assets/guide.js` – program radiowy z [epg.ovh](https://epg.ovh) (opcja): co jest na antenie i co będzie potem
- `src/.../Alarms.java`, `assets/alarms.js` – przypomnienia o audycjach i budzik radiem (opcje); budzik zapala ekran i pokazuje LCD, a gdy radio nie zagra, dzwoni zwykłym alarmem; gra głośnością alarmu, coraz głośniej przez 20 sekund, a gdy jest ustawiony, widać to w powiadomieniu
- `src/.../Widget.java`, `Look.java` – widget na ekran główny w motywie aplikacji: co gra, klawisze, a w wyższym ulubione stacje
- `assets/laser.js` – dźwięk szukającego lasera odtwarzacza CD (opcja), liczony, nie nagrany
- `src/.../Recorder.java` – nagrywanie radia do `Music/Nagrania z radia`: strumień zapisany bez zmian (MP3 lub AAC)
- `assets/panel.js` – pełny ekran jak wyświetlacz wieży z lat 90. i jego samoczynne włączanie
- `assets/fonts` – czcionki motywu „Wieża z lat 90.”: Michroma i Handjet, licencja SIL OFL (pliki obok)
- `web/` – strona [notoco.github.io/tuneport](https://notoco.github.io/tuneport/): korzysta z plików apki, składa ją `test/web.sh`, a listę stacji grających po https robi `test/make-web.py`
- `src/.../Equalizer.java` – korektor, siedem pasm
- `src/.../Leveler.java` – wyrównywanie głośności (opcja)
- `src/.../Logos.java`, `LogoPlan.java` – logo stacji: pamięć na telefonie i tło, na którym je widać
- `src/.../Pictures.java` – okładki i logo dla powiadomienia, ekranu blokady i auta
- `src/.../Library.java`, `CarPictures.java`, `Tower.java` – Android Auto: listy, obrazki i okładka stacji jak wyświetlacz wieży
- `src/.../MainActivity.java` – WebView, spis muzyki, okładki (Deezer, iTunes), kopia zapasowa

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
Nazwy i loga stacji należą do ich właścicieli; w repozytorium są tylko ich adresy.
