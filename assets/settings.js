'use strict';
// The settings: the layout of DESIGN.md, chapter 6, and what they change at once.

const OWN = ['tower', 'amp']; // looks with colours of their own
const knownAccent = (name) => Object.hasOwn(ACCENTS, name) ? name : 'green';

function tellOptions() {
    const {light, level, songCovers, shuffle, repeat, timeShift, stock, recording} = state.options;
    android?.options(Boolean(light), Boolean(level), Boolean(songCovers), Boolean(shuffle), [0, 1, 2].includes(repeat) ? repeat : 0, soundNow().join(), Boolean(timeShift), Boolean(stock), recording !== false);
}

// The widget is drawn in Java, also when the app is closed, so it gets the colours of both the day and the night.
let toldLook = '';
function tellLook() {
    if (!android?.look) {
        return;
    }
    const name = knownAccent(state.options.accent) === 'green' ? '[data-accent]' : `[data-accent=${state.options.accent}]`;
    const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => rule.selectorText?.replaceAll('"', '').includes(name));
    const pair = (dark) => {
        const {style} = rules.find((rule) => rule.selectorText.includes('data-theme') === dark);
        return [style.getPropertyValue('--accent').trim(), style.getPropertyValue('--on-accent').trim() || '#ffffff'];
    };
    const now = getComputedStyle(document.documentElement);
    const look = JSON.stringify({theme: state.options.theme, lit: now.getPropertyValue('--lit').trim(), song: now.getPropertyValue('--song').trim(), light: pair(false), dark: pair(true)});
    if (look !== toldLook) {
        toldLook = look;
        android.look(look);
    }
}

function applyOptions() {
    const {theme, accent, size} = state.options;
    const tower = theme === 'tower';
    const dark = tower || theme === 'dark' || (theme === 'auto' && (android ? android.nightMode() : matchMedia('(prefers-color-scheme: dark)').matches));
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.accent = knownAccent(accent);
    document.documentElement.style.setProperty('--text-scale', screenName === 'zegar' ? Math.min(1, size) : size); // the keys of the LCD fill the screen as they are
    document.documentElement.style.setProperty('--stations', tileSize(state.options.stations));
    document.documentElement.style.setProperty('--records', tileSize(state.options.records));
    const amp = theme === 'amp';
    document.documentElement.classList.toggle('hifi', tower);
    document.documentElement.classList.toggle('amp', amp);
    localStorage.setItem('look', (dark ? 'dark' : 'light') + (tower ? ' hifi' : amp ? ' amp' : ''));
    document.documentElement.dataset.glow = GLOWS.some(([name]) => name === state.options[amp ? 'ampGlow' : 'glow']) ? state.options[amp ? 'ampGlow' : 'glow'] : amp ? 'red' : 'turquoise';
    const whole = document.querySelector('.whole');
    if (whole) {
        whole.className = shellNow(); // the phone may have gone into its night colours
    }
    android?.bars(dark || /whole$|black/.test(whole?.className), whole && !/metal$|plain/.test(whole.className) ? 0 : tower ? 0x17181b : amp ? 0xc2c6c9 : dark ? 0 : 0xf2f6f0);
    tellOptions();
    tellLook();
    const {wayBackHide, wayBackLook, wayBackSong, wayBackKey, lcdOnLock} = state.options;
    android?.lcdOnLock?.(screenName === 'zegar' ? lcdOnLock : '');
    android?.wayBackHide?.(wayBackHide, wayBackLook, wayBackSong, wayBackKey);
}

function musicFolders() {
    const counts = new Map();
    for (const folder of new Set(JSON.parse(android?.tracks() || '[]').map((track) => track.folder))) {
        const parts = folder.split('/').filter(Boolean);
        parts.forEach((part, index) => {
            const path = parts.slice(0, index + 1).join('/') + '/';
            counts.set(path, (counts.get(path) || 0) + 1);
        });
    }
    return [...counts].sort(([one], [two]) => natural.compare(one, two)).map(([path, count]) => [path, path.slice(0, -1) + (count > 1 ? t(' (płyt: {})', count) : '')]);
}

// Called from Java with the text of the chosen file.
window.restoreBackup = (text) => {
    let backup = null;
    try {
        backup = JSON.parse(text);
    } catch (error) {
        console.error(error);
    }
    const stations = Array.isArray(backup?.favorites) ? backup.favorites.filter(isStation) : [];
    if (backup?.app !== 'tuneport' || stations.length !== backup.favorites?.length) {
        toast(t('To nie jest kopia z Tuneporta'));
        return;
    }
    openSheet(t('Wczytać kopię?'), make('p', {}, t('Ulubionych stacji w kopii: {}. Kopia zastąpi obecne ulubione, własne stacje i ustawienia.', stations.length)), wideButton('check', t('Wczytaj kopię'), () => closeSheet(() => {
        state.favorites = stations;
        setOwn((Array.isArray(backup.own) ? backup.own : []).filter(isStation).map((one) => ({...one, cats: [MINE]})));
        const {car, carVolume, front} = state.options; // the parts in Java know them, with Android's consents of this phone
        state.options = {...readOptions(backup.options), car, carVolume, front};
        state.options.hidden = Array.isArray(state.options.hidden) ? state.options.hidden.filter((one) => typeof one === 'string') : [];
        state.options.alarm = cleanAlarm(state.options.alarm);
        records = null;
        applyOptions();
        tuneAll(); // the qualities chosen in the backup
        route();
        toast(t('Kopia wczytana'));
    }), 'wide'));
};

const PROJECT = 'https://github.com/notoco/tuneport';
const SOURCES = [
    [t('Lista stacji'), 'Radio Browser', 'https://www.radio-browser.info'],
    [t('Lista stacji'), 'm3u-radio-music-playlists', 'https://github.com/junguler/m3u-radio-music-playlists'],
    [t('Program radiowy'), 'epg.ovh', 'https://epg.ovh'],
    [t('Okładki'), 'Deezer', 'https://developers.deezer.com'],
    [t('Okładki płyt'), 'iTunes Search API', 'https://performance-partners.apple.com/search-api'],
    [t('Teksty piosenek'), 'LRCLIB', 'https://lrclib.net'],
    [t('Odtwarzacz'), 'AndroidX Media3', 'https://github.com/androidx/media'],
    [t('Ikony (licencja MIT)'), 'Tabler Icons', 'https://tabler.io/icons'],
    [t('Czcionka klawiszy'), 'Michroma', 'https://fonts.google.com/specimen/Michroma'],
    [t('Czcionka wyświetlacza'), 'Handjet', 'https://fonts.google.com/specimen/Handjet'],
    [t('Litery napisu Tuneport'), 'Besley', 'https://fonts.google.com/specimen/Besley'],
    [t('Litery napisu Tuneport'), 'Archivo', 'https://fonts.google.com/specimen/Archivo'],
    [t('Kod źródłowy, wydania i aktualizacje'), 'GitHub', PROJECT],
];

// Since version 15 Android keeps this consent locked for an app installed from a file, and does not say how to unlock it.
function unlockSheet() {
    openSheet(t('Android blokuje tę zgodę'), make('p', {class: 'soft'}, t('Tak chroni przed aplikacjami spoza sklepu. Odblokowuje się to raz:')),
        row(t('1. Stuknij szary przełącznik'), t('Wybierz Tuneport, stuknij przełącznik i zamknij komunikat'), () => android?.askFront(), 'external-link'),
        row(t('2. Zdejmij blokadę'), t('W prawym górnym rogu ⋮, potem „Zezwól na ustawienia z ograniczonym dostępem”'), () => android?.aboutApp(), 'external-link'),
        row(t('3. Włącz zgodę'), t('Ten sam przełącznik co w punkcie 1, już nie szary'), () => android?.askFront(), 'external-link'));
}

// Back from the settings of Android, where the consent may have been given.
window.frontAsked = () => {
    if (screenName !== 'ustawienia') {
        return;
    }
    route();
    if (!android.mayFront()) {
        android.locksFront() && sheet.hidden && unlockSheet();
    } else if (!sheet.hidden) {
        closeSheet(() => toast(t('Gotowe, zgoda jest włączona')));
    }
};

const MAPS = [['', t('Bez map')], ['google', 'Google Maps'], ['mapy', 'Mapy.com']];

function drawSettings(node, part) {
    const {options} = state;
    const set = (name, value) => {
        options[name] = value;
        save();
        applyOptions();
        route();
        tellAlarms();
    };
    const setGuide = (on) => {
        set('guide', on);
        if (on) {
            guide.asked = 0;
            watchGuide().then(() => toast(t('Program ma stacji: {}', stationList.all.filter((station) => programmeOf(station).length).length)))
                .catch((error) => { console.error(error); toast(t('Nie udało się pobrać programu. Spróbuję później.')); });
        }
    };
    const setLanguage = (value) => {
        options.language = value;
        save();
        sessionStorage.setItem('scroll', window.scrollY);
        location.reload(); // all texts are drawn anew
    };
    const chooseCar = () => {
        const devices = JSON.parse(android.devices());
        window.bluetoothGiven = devices ? null : () => screenName === 'ustawienia' && chooseCar();
        if (devices) {
            choose(t('Graj po połączeniu z'), [['', t('Wyłączone')], ...devices], options.car[0], (address) => {
                android.playAfter(address);
                set('car', [address, devices.find(([one]) => one === address)?.[1] || '']);
            });
        }
    };
    const chooseFolder = () => {
        if (android && !android.musicAllowed()) {
            android.askMusic();
        } else {
            choose(t('Katalog z muzyką'), [['', t('Cały telefon')], ...musicFolders()], options.folder, (value) => { records = null; set('folder', value); });
        }
    };
    const listed = under(state.listed ? t('Pobrana {}', new Date(state.listed).toLocaleDateString(LOCALE, {day: 'numeric', month: 'long'})) : t('Dołączona do apki'));
    let busy = false;
    const home = under(countryNames.of(options.country));
    const refresh = async (country = options.country) => {
        if (busy) {
            return;
        }
        busy = true;
        listed.textContent = t('Pobieram…');
        try {
            await refreshStations(country);
            home.textContent = countryNames.of(options.country);
            listed.textContent = t('Pobrana teraz, stacji: {}', stationList.all.length);
        } catch (error) {
            console.error(error);
            listed.textContent = t('Nie udało się pobrać. Zostaje poprzednia lista.');
        }
        busy = false;
    };

    // The kinds of tiles: one of a few by chips, on or off, and what opens a sheet.
    const section = (title, ...tiles) => tiles.some(Boolean) ? [make('h2', {}, title), make('ul', {class: 'ticks'}, tiles.filter(Boolean).map((tile) => make('li', {}, tile)))] : '';
    const sign = (name, value, label, inside, kind) => make('button', {class: options[name] === value ? `chip ${kind} on` : `chip ${kind}`, 'aria-label': label, title: label, 'aria-pressed': String(options[name] === value), onclick: () => set(name, value)}, inside);
    const theme = (value, label, image) => sign('theme', value, label, icon(image), 'bare');
    const letters = (value, label) => sign('size', value, label, make('span', {}, 'A'), 'letter');
    const look = (value, label, about, image) => make('button', {class: options.theme === value ? 'choice on' : 'choice', 'aria-pressed': String(options.theme === value), onclick: () => set('theme', options.theme === value ? 'auto' : value)}, icon(image),
        make('span', {class: 'grow'}, label, under(about)), options.theme === value ? icon('check') : '');
    const swatches = (title, name, colors, current, kept = name) => [make('h2', {}, title), make('div', {class: 'swatches'}, colors.map(([value, label]) => make('button', {
        class: 'swatch', ['data-' + name]: value, title: label, 'aria-label': label, 'aria-pressed': String(value === current), onclick: () => set(kept, value)}, make('i'))))];
    const tick = (name, label, about) => tickTile(label, about, options[name], (on) => set(name, on));
    const list = (name, label, choices, about = '') => row(label, (choices.find(([value]) => value === options[name]) || choices[0])[1] + about, () => choose(label, choices, options[name], (value) => set(name, value)));
    const tiles = (name, label) => row(label, onTv ? percent(options[name]) : t('{}, także dwoma palcami', percent(options[name])), () => choose(label, SIZES.map((value) => [value, percent(value)]), options[name], (value) => set(name, value)));

    const alarms = android?.alarms && !android.tv?.();
    const alarmLabel = under(alarmText(options.alarm));
    const showAlarm = () => { alarmLabel.textContent = alarmText(state.options.alarm); };
    window.alarmChanged = showAlarm;
    const soundLabel = under(soundName());
    const coloured = !OWN.includes(options.theme);
    const pick = (name, choices, done) => make('div', {class: 'chips'}, choices.map(([value, label]) => chip(label, options[name] === value, () => { set(name, value); done?.(value); })));
    const WHEN = [['', t('Nigdy')], ['car', t('W aucie')], ['always', t('Zawsze')]];
    const whenBack = (name) => pick(name, WHEN, (value) => value && android.askFront());
    const anyBack = options.map && options.wayBack || options.wayBackHide;
    const wayBack = () => [...(options.map ? [make('h2', {}, t('Powrót z map do radia')), make('p', {class: 'soft small'}, t('Przełącznik nad mapą: dotknięty wraca na LCD, a palcem da się go przesunąć.')), whenBack('wayBack')] : []),
        make('h2', {}, t('Powrót po ukryciu apki')), make('p', {class: 'soft small'}, t('Mały przełącznik nad pulpitem i innymi aplikacjami, gdy coś gra. Dotknięty otwiera apkę.')), whenBack('wayBackHide'),
        anyBack && make('h2', {}, t('Wygląd przełącznika')), anyBack && pick('wayBackLook', [['lcd', t('Mały LCD')], ['pill', t('Napis RADIO')], ['round', t('Klawisz')]]),
        anyBack && options.wayBackLook === 'lcd' && make('ul', {class: 'ticks'}, [tick('wayBackSong', t('Piosenka'), t('Obok nazwy stacji. Pasek jest wtedy szerszy')), tick('wayBackKey', t('Pauza i granie'), t('Klawisz na końcu paska, bez otwierania apki'))].map((tile) => make('li', {}, tile))),
        anyBack && !android.mayFront() && row(t('Brakuje zgody Androida'), t('Wyświetlanie nad innymi aplikacjami'), () => android.askFront()),
        (options.map && options.wayBack === 'car' || options.wayBackHide === 'car' || options.lcdOnLock === 'car') && !options.car[0] && row(t('Które Bluetooth to auto'), t('Najpierw wybierz auto. Radio zagra wtedy po połączeniu'), chooseCar)];
    // The case, the glass and the keys of the display are a step deeper, on a screen of their own.
    const parts = {
        lcd: [t('Wyświetlacz LCD'), t('Szkiełko, klawisze, mapy, przełącznik'), () => [
        options.theme !== 'amp' && make('h2', {}, t('Obudowa LCD')), options.theme !== 'amp' && make('div', {class: 'chips'}, coloured ? [['', t('Jak motyw')], ['black', t('Czarna')]].map(([value, label]) => chip(label, (options.plainShell || '') === value, () => set('plainShell', value)))
            : [['', t('Czarna')], ['plastic', t('Plastik wieży')]].map(([value, label]) => chip(label, (options.shell || '') === value, () => set('shell', value)))),
        make('h2', {}, t('Szkiełko LCD')), make('div', {class: 'chips'}, PANES.map(([value, label]) => chip(label, (options.pane || '') === value, () => set('pane', value)))),
        make('h2', {}, t('Napis Tuneport')), make('p', {class: 'soft small'}, t('Obok wyświetlacza, jak na dawnych wieżach, a przy kamerce znak czujnika pilota.')),
        make('div', {class: 'chips'}, chip(t('Bez'), !options.badge, () => set('badge', false)), BADGES.map(([value, label]) => {
            const on = options.badge && (options.badgeLook || '') === value;
            return make('button', {class: on ? 'chip on' : 'chip', title: label, 'aria-label': label, 'aria-pressed': String(on), onclick: () => { options.badge = true; set('badgeLook', value); }}, badgeOf(value));
        })),
        section(t('Klawisze przy LCD'), tick('tapeKey', t('Magnetofon'), t('Klawisz TAPE gra nagrania z radia, a na wyświetlaczu kręci się kaseta')), !onTv && tick('phoneKey', t('Telefon'), t('Otwiera wybieranie numeru')),
            android && !onTv && tick('androidKeys', t('Klawisze Androida'), t('Widoczne obok LCD'))),
        !onTv && android?.lcdOnLock && [make('h2', {}, t('LCD na ekranie blokady')), make('p', {class: 'soft small'}, t('Ekran zgaszony na LCD, gdy coś gra, pokaże go po podświetleniu. Reszta telefonu zostaje zablokowana.')), pick('lcdOnLock', WHEN)],
        !onTv && [make('h2', {}, t('Mapy przy LCD')), make('div', {class: 'chips'}, MAPS.map(([value, label]) => chip(label, options.map === value, () => set('map', value)))), android?.wayBack && wayBack()]]],
    };
    if (Object.hasOwn(parts, part)) {
        const [title, , inside] = parts[part];
        add(node, underLine(title), inside());
        return;
    }
    const deeper = (name) => row(parts[name][0], parts[name][1], () => go('#/ustawienia/' + name));
    const programme = tickTile(t('Pokazuj program'), t('Co jest na antenie i co będzie potem, na osobnym ekranie, w odtwarzaczu i na LCD. Raz na dobę pobiera program z epg.ovh, około 0,1 MB'), options.guide, setGuide);
    add(node, underLine(t('Ustawienia')),
        make('h2', {}, t('Wygląd')), make('div', {class: 'chips'}, theme('auto', t('Jak w telefonie'), 'device-mobile'), theme('light', t('Jasny'), 'sun'), theme('dark', t('Ciemny'), 'moon')),
        look('tower', t('Wieża z lat 90.'), t('Klawisze i świecący wyświetlacz'), 'radio'), look('amp', t('Wzmacniacz z lat 70.'), t('Aluminium, drewno i wskaźniki wychyłowe'), 'gauge'),
        coloured ? '' : swatches(t('Kolor wyświetlacza'), 'glow', GLOWS, document.documentElement.dataset.glow, options.theme === 'amp' ? 'ampGlow' : 'glow'),
        coloured ? swatches(t('Kolor akcentu'), 'accent', Object.entries(ACCENTS), knownAccent(options.accent)) : '',
        make('h2', {}, t('Wielkość tekstu')), make('div', {class: 'chips'}, letters(.9, t('Mała')), letters(1, t('Zwykła')), letters(1.15, t('Duża')), letters(1.3, t('Bardzo duża'))),
        make('h2', {}, t('Język')), make('div', {class: 'chips'}, [['', t('Jak w telefonie')], ['pl', 'Polski'], ['en', 'English']].map(([value, label]) => chip(label, options.language === value, () => setLanguage(value)))),
        section(t('Stacje'), tiles('stations', t('Wielkość kafelków stacji')),
            row(t('Kraj stacji'), home, () => choose(t('Kraj stacji'), countryChoices(), options.country, refresh), 'world'),
            row(t('Odśwież listę stacji'), listed, () => refresh(), 'refresh')),
        section(t('Radio'), tick('recording', t('Nagrywanie'), t('Czerwony klawisz w odtwarzaczu, na LCD i w aucie oraz nagrywanie audycji z programu')),
            tick('timeShift', t('Cofanie radia'), t('Pamięta ostatnie 3 minuty stacji. Działa od następnego połączenia')),
            tick('songCovers', t('Okładka granej piosenki'), t('Wysyła wykonawcę i tytuł do Deezera')),
            tick('stock', t('Większy zapas na trasę'), t('Do 30 sekund dźwięku na dziury w zasięgu. Zanim się uzbiera, przez kilkanaście minut radio gra o 3% wolniej, a na LCD zapala się droga')),
            options.timeShift && tick('lag', t('Opóźnienie na LCD'), t('Pod zegarem widać, ile radio gra za anteną po cofnięciu albo pauzie')),
            tick('light', t('Oszczędzaj dane poza Wi-Fi'), t('Lżejszy strumień, jeśli stacja go ma. Działa od następnego połączenia'))),
        section(t('Program radiowy'), programme,
            options.guide && tick('guideAbout', t('Opisy audycji'), t('W programie stacji, jeśli audycja ma opis. Bez tego same nazwy')),
            options.guide && alarms && tick('remind', t('Przypomnienia i nagrywanie audycji'), t('Stuknij audycję w programie stacji: powiadomienie, samo włączenie radia albo nagranie') + (options.remind && state.reminders.length ? t('. Ustawione: {}', state.reminders.length) : ''))),
        section(t('Muzyka'), tiles('records', t('Wielkość okładek płyt')),
            row(t('Katalog z muzyką'), options.folder.slice(0, -1) || t('Cały telefon'), chooseFolder),
            options.hidden.length && row(t('Ukryte katalogi'), String(options.hidden.length), hiddenSheet),
            tick('covers', t('Szukaj brakujących okładek w sieci'), t('Wysyła wykonawcę i tytuł płyty do Deezera i iTunes'))),
        alarms && [make('h2', {}, t('Budzik')), make('button', {class: 'choice', onclick: () => alarmSheet(showAlarm)}, icon('alarm'), make('span', {class: 'grow'}, t('Budzik radiem'), alarmLabel), icon('chevron-right'))],
        section(t('Dźwięk'), row(t('Korektor dźwięku'), soundLabel, () => soundSheet(() => { soundLabel.textContent = soundName(); })),
            tick('level', t('Wyrównuj głośność'), t('Stacje i płyty grają podobnie głośno')),
            tick('laser', t('Dźwięk lasera CD'), t('Silniczek odtwarzacza przy ręcznej zmianie utworu'))),
        section(t('Odtwarzacz i LCD'), list('meter', t('Analizator'), METERS),
            list('wholeAfter', t('Włączaj pełny ekran'), WAITS, options.wholeAfter ? t(' bez dotykania, gdy coś gra') : ''),
            options.wholeAfter && list('whole', t('Co na pełnym ekranie'), WHOLES),
            deeper('lcd')),
        section(t('Autostart'), tick('resume', t('Graj od razu po otwarciu'), t('Ostatnią stację albo płytę')),
            android && row(t('Graj po połączeniu z Bluetooth'), options.car[0] ? options.car[1] : t('Wyłączone. Na przykład z autem'), chooseCar),
            android?.carVolume && options.car[0] && row(t('Głośność startowa w aucie'), options.carVolume ? t('{} głośności telefonu po połączeniu z {}', options.carVolume + '%', options.car[1]) : t('Taka jak ostatnio. Przy 100% resztę robi gałka w aucie'),
                () => choose(t('Głośność startowa w aucie'), [[0, t('Taka jak ostatnio')], ...[100, 90, 80, 70, 60, 50, 40, 30].map((value) => [value, value + '%'])], options.carVolume, (value) => { android.carVolume(value); set('carVolume', value); })),
            android?.mayFront && !options.car[0] && row(t('Otwieraj w aucie'), t('LCD na wierzchu po połączeniu Bluetooth i ładowarki. Najpierw wybierz auto'), chooseCar),
            android?.mayFront && options.car[0] && tickTile(t('Otwieraj w aucie'), t('LCD na wierzchu, gdy połączy się {} i telefon się ładuje', options.car[1]) + (options.front && !android.mayFront() ? t('. Brakuje zgody Androida: włącz jeszcze raz') : ''), options.front && android.mayFront(), (on) => { android.front(on); set('front', on); })),
        android?.chooseIcon && !onTv && [make('h2', {}, t('Ikona na pulpicie')), make('div', {class: 'chips icons'}, [[false, 'bars', t('Słupki')], [true, 'radio', t('Radyjko')]].map(([radio, name, label]) => make('button', {
            class: android.radioIcon() === radio ? 'chip on' : 'chip', 'aria-pressed': String(android.radioIcon() === radio), onclick: () => { android.chooseIcon(radio); route(); toast(t('Ikona zmieni się za chwilę. Jeśli zniknie z pulpitu, przeciągnij ją z listy aplikacji.')); }}, make('img', {src: `icon-${name}.svg`, alt: ''}), label))),
            android.canPin?.() && [make('h2', {}, t('Widget na pulpicie')), make('p', {class: 'soft small'}, t('Co gra, klawisze i pierwsze pięć ulubionych stacji')), make('div', {class: 'chips'}, chip(t('Dodaj widget'), false, () => android.pin(), 'plus'))]],
        make('h2', {}, t('Kopia zapasowa')), make('p', {class: 'soft small'}, t('Ulubione stacje i ustawienia w jednym pliku w Pobranych.')),
        make('div', {class: 'chips'}, chip(t('Zapisz'), false, () => android?.save(JSON.stringify({app: 'tuneport', favorites: state.favorites, own: state.own, options})), 'download'), chip(t('Wczytaj'), false, () => android?.pick(), 'upload')),
        make('h2', {}, t('O aplikacji')), make('p', {}, 'Tuneport ' + (android?.version() || '')),
        make('p', {class: 'soft small'}, t('Polskie radia i muzyka z telefonu, bez kont i śledzenia. Nazwy i loga stacji należą do ich właścicieli.')),
        android && make('ul', {class: 'ticks'}, make('li', {}, updateButton()), make('li', {}, tick('updates', t('Sprawdzaj nowe wersje'), t('Raz na dobę pyta GitHuba, nic o Tobie nie wysyła')))),
        make('div', {class: 'chips'}, chip(t('Strona projektu'), false, () => openPage(PROJECT), 'external-link'), chip(t('Źródła i linki'), false, sourcesSheet, 'link')),
        android?.share && !onTv && make('ul', {class: 'ticks'}, make('li', {}, row(t('Udostępnij aplikację'), t('Wysyła link do pliku APK z najnowszą wersją'), shareApp, 'share'))));
    if (part === 'program') { // asked for from the menu of a station
        history.replaceState(history.state, '', '#/ustawienia');
        setTimeout(() => {
            programme.scrollIntoView({block: 'center'});
            programme.firstChild.focus();
        }, 100);
    }
}

// Downloads the file of the newest release at once, so in each release it has to be named tuneport.apk.
const shareApp = () => android.share(t('Tuneport – polskie radia i muzyka z telefonu') + '\n' + PROJECT + '/releases/latest/download/tuneport.apk');
const openPage = (address) => android ? android.open(address) : window.open(address);
const sourcesSheet = () => openSheet(t('Źródła i linki'), SOURCES.map(([about, name, address]) => row(name, about, () => openPage(address), 'link')));
