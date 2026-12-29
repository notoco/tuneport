'use strict';
// The page on GitHub: favorites and the display. The display, the list of stations, the texts and the look are the app's own files;
// here is only what app.js and the Java side do in the app. A page from GitHub may play only addresses with https.

Object.assign(ENGLISH, {
    'Aplikacja na Androida': 'The Android app',
    'Dodaj stację sercem poniżej.': 'Add a station with a heart below.',
    'Kod źródłowy': 'Source code',
    'Wersja strony: {}': 'Version of the page: {}',
    'Listy stacji: {} i {}. Nazwy i loga należą do stacji.': 'Station lists: {} and {}. Names and logos belong to the stations.',
    'Głośność': 'Volume',
    'Wszystkie': 'All',
    'Jak w przeglądarce': 'Same as the browser',
    'Kraj': 'Country',
    'Pobieram stacje…': 'Loading stations…',
    'Nie udało się pobrać stacji z tego kraju': 'The stations of this country could not be loaded',
    'Nie ma takiej stacji': 'No such station',
    'Zainstaluj na komputerze': 'Install on the computer',
    'Własne okno i ikona, bez pasków przeglądarki.': 'A window and an icon of its own, without the bars of the browser.',
    'Zwiń szukanie': 'Close the search',
    'Klawisze': 'Keys',
    'Spacja: graj i pauza. Strzałki w bok: stacja albo utwór, w górę i w dół: głośność. M: wycisz. 1–9: numer z kwadratu.': 'Space: play and pause. Arrows left and right: station or song, up and down: volume. M: mute. 1–9: a number of the square.',
    'W tym katalogu nie ma muzyki': 'There is no music in this folder',
    'Nie udało się otworzyć katalogu': 'The folder could not be opened',
    'Nie mogę odtworzyć: {}': 'Cannot play: {}',
    'Otwórz katalog {}': 'Open the folder {}',
    'Inny katalog': 'Another folder',
    'Wybierz katalog z muzyką': 'Choose a folder with music',
    'Zapomnij katalog': 'Forget the folder',
    'Możesz też przeciągnąć katalog na stronę. Pliki zostają na tym komputerze.': 'You can also drag a folder onto the page. The files stay on this computer.',
    'Miejsce w utworze': 'Place in the song',
    'Jak w systemie': 'Same as the system',
    'Styl strony': 'Page style',
    'Wieża': 'Tower',
    'Wzmacniacz': 'Amplifier',
});

const [view, toastBox] = ['view', 'toast'].map((id) => document.getElementById(id));
const KEPT = 'tuneport-web'; // all pages of one GitHub account share their storage
const VERSIONS = {app: '', page: ''}; // filled in by test/web.sh
const POPULAR = 24;
const PORTION = 60;

function kept() {
    try {
        return JSON.parse(localStorage.getItem(KEPT)) || {};
    } catch (error) {
        console.error(error);
        return {};
    }
}

// ---- what panel.js asks the app about ----

const android = undefined;
const screenName = 'zegar';
const state = {favorites: [], volume: 1, language: '', country: '', style: 'tower', glow: 'turquoise', ampGlow: 'red', pane: '', shell: '', meter: '', accent: 'green', options: {theme: 'tower', guide: true, glow: 'turquoise', wholeAfter: 0}, ...kept()}; // the display is the tower's in every style
const player = {playing: false, waiting: false, muted: false, duration: 0};
const sources = {radio: null, track: null}; // what each played before the other one took over: {item, among, position}
const shifted = null;
const taped = null;
const TONES = 28; // as in Spectrum.java
let tones = new Array(TONES).fill(0);
const needles = [{at: 0}, {at: 0}];
let current = null;
let among = [];

const currentItem = () => current;
const soundNow = () => [];
const position = () => current?.kind === 'track' ? seen.currentTime * 1000 : 0;
const volumeNow = () => ({step: player.muted ? 0 : Math.round(state.volume * 20), steps: 20});
// The square has the numbers of the favorites, or of the songs of the record.
const numbered = () => current?.kind === 'track' ? among : state.favorites;
const calendarNow = () => ({count: numbered().length, at: numbered().findIndex(({id}) => id === current?.id)});
const clock = (time) => Math.floor(time / 60000) + ':' + String(Math.floor(time / 1000) % 60).padStart(2, '0');
const underTitle = (item) => player.waiting ? t('Łączę…') : item.kind === 'radio' && onAir(item)?.title || item.place || '';
const save = () => localStorage.setItem(KEPT, JSON.stringify({favorites: state.favorites, volume: state.volume, style: state.style, glow: state.glow, ampGlow: state.ampGlow, pane: state.pane, shell: state.shell, meter: state.meter, accent: state.accent, language: state.language, country: state.country}));

// ---- building the page ----

function make(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (name.startsWith('on')) {
            node.addEventListener(name.slice(2), value);
        } else if (name === 'class') {
            node.className = value;
        } else if (name in node) {
            node[name] = value;
        } else {
            node.setAttribute(name, value);
        }
    }
    node.append(...children.flat().filter(Boolean));
    return node;
}

function icon(name) {
    const space = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(space, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(space, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
}

let toastTimer = 0;
function toast(text) {
    toastBox.textContent = text;
    toastBox.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastBox.hidden = true; }, 4000);
}

// ---- the sound ----

// Only a station that allows it shows its sound to the page; the others play through a player of their own, without the bars.
const seen = new Audio();
seen.crossOrigin = 'anonymous';
const unseen = new Audio();
let audio = seen;
let turn = 0; // each try to play has its number, so a late answer of an old one changes nothing
let listening = null;

function listen() {
    if (!listening) {
        const context = new AudioContext();
        const source = context.createMediaElementSource(seen);
        const analyser = () => Object.assign(context.createAnalyser(), {fftSize: 2048, smoothingTimeConstant: 0});
        const all = analyser();
        const sides = [analyser(), analyser()];
        const splitter = context.createChannelSplitter(2);
        source.connect(context.destination);
        source.connect(all);
        source.connect(splitter);
        sides.forEach((side, index) => splitter.connect(side, index));
        listening = {context, all, sides, lines: new Float32Array(all.frequencyBinCount), waves: new Float32Array(2048), loudest: -30, peak: .05};
    }
    listening.context.resume();
}

// The bars and needles as Spectrum.java counts them, in the signs panel.js reads.
function measure(passed) {
    const {context, all, sides, lines, waves} = listening;
    const sign = (part) => String.fromCharCode(32 + Math.round(Math.max(0, Math.min(1, part)) * 90));
    all.getFloatFrequencyData(lines);
    const ratio = (15000 / 50) ** (1 / TONES);
    const levels = Array.from({length: TONES}, (_, band) => {
        const from = 50 * ratio ** band * all.fftSize / context.sampleRate;
        const to = from * ratio;
        let power = 0;
        for (let line = Math.round(from); line <= Math.round(to) && line < lines.length; line++) {
            power += Math.max(0, Math.min(to, line + .5) - Math.max(from, line - .5)) * 10 ** ((lines[line] + 13.5) / 10);
        }
        return 10 * Math.log10(power + 1e-12) + 1.5 * Math.log2(50 * ratio ** (band + .5) / 1000);
    });
    listening.loudest = Math.max(-55, ...levels, listening.loudest - 6 * passed);
    const loud = sides.map((side) => {
        side.getFloatTimeDomainData(waves);
        return Math.sqrt(waves.reduce((sum, one) => sum + one * one, 0) / waves.length);
    });
    if (!loud[1]) {
        loud[1] = loud[0]; // one channel
    }
    listening.peak = Math.max(.002, ...loud, listening.peak * 10 ** (-passed / 20));
    return levels.map((level) => sign((level - listening.loudest + 42) / 42)).join('')
        + loud.map((one) => sign((20 * Math.log10(one / listening.peak + 1e-6) + 32) / 33)).join('');
}

function hear(passed) {
    const told = player.playing && !player.waiting && audio === seen ? measure(passed) : '';
    tones = tones.map((tone, index) => {
        const heard = told ? (told.charCodeAt(index) - 32) / 90 : 0;
        return heard > tone ? tone + (heard - tone) * .75 : Math.max(heard, tone - passed * 1.6);
    });
    needles.forEach((needle, side) => {
        const target = told ? 10 ** (((told.charCodeAt(TONES + side) - 32) / 90 * 33 - 33) / 20) : 0;
        needle.at += (target - needle.at) * Math.min(1, passed * 8);
    });
    return told;
}

const secure = (url) => url.replace(/^http:/, 'https:');
const isList = (url) => /\.m3u8(\?|$)/.test(url);
const playsLists = Boolean(seen.canPlayType('application/vnd.apple.mpegurl'));

function addressesFor(station) {
    const urls = [...new Set([...station.urls.filter((url) => url.startsWith('https:')), ...station.urls.map(secure)])].filter((url) => playsLists || !isList(url));
    return [seen, unseen].flatMap((through) => urls.map((url) => [through, url]));
}

function silence() {
    turn++;
    for (const one of [seen, unseen]) {
        one.pause();
        one.removeAttribute('src');
        one.load();
    }
}

// The radio is live, so a pause lets go of the connection and playing makes a new one. A song waits where it was.
function stop() {
    if (current?.kind === 'track') {
        seen.pause();
    } else {
        silence();
    }
    Object.assign(player, {playing: false, waiting: false});
    show();
}

function play(station, list = among) {
    leaveSource('radio');
    current = {...station, kind: 'radio'};
    among = list;
    history.replaceState(null, '', linkTo(station)); // the address of the page may be sent to a friend
    listen();
    Object.assign(player, {playing: true, waiting: true});
    show();
    tryNext(addressesFor(station));
}

function leaveSource(next) {
    if (current && current.kind !== next) {
        sources[current.kind] = {item: current, among, position: position()};
    }
}

let trackFile = '';
async function playTrack(track, list = among, from = 0) {
    leaveSource('track');
    current = track;
    among = list;
    player.duration = 0;
    history.replaceState(null, '', location.pathname + location.search);
    listen();
    Object.assign(player, {playing: true, waiting: false});
    silence();
    const mine = turn;
    show();
    URL.revokeObjectURL(trackFile);
    try {
        trackFile = URL.createObjectURL(await track.file());
    } catch (error) {
        console.error(error);
        trackFile = '';
    }
    if (mine !== turn) {
        return;
    }
    const failed = () => {
        if (mine === turn) {
            toast(t('Nie mogę odtworzyć: {}', track.name));
            stop();
        }
    };
    if (!trackFile) {
        failed();
        return;
    }
    audio = seen;
    seen.volume = state.volume;
    seen.onerror = failed;
    seen.onwaiting = seen.onplaying = null;
    seen.onended = () => mine === turn && (among.at(-1) === track ? stop() : skip(1));
    seen.ondurationchange = () => { player.duration = mine === turn && Number.isFinite(seen.duration) ? seen.duration * 1000 : 0; };
    seen.src = trackFile;
    seen.currentTime = from / 1000;
    if (player.playing) { // it may have been stopped while the file was opened
        seen.play().catch((error) => error.name === 'NotAllowedError' && mine === turn ? stop() : null);
    }
}

async function playRecord(record) {
    await readTracks(record);
    await playTrack(record.tracks[0], record.tracks);
}

function start(item, list, from) {
    if (item.kind === 'track') {
        playTrack(item, list, from);
    } else {
        play(item, list);
    }
}

// The TUNER and CD keys go back to what each of them played last, as in the app.
function switchSource(kind) {
    if (current?.kind === kind) {
        if (!player.playing) {
            toggle();
        }
        return;
    }
    const left = sources[kind];
    if (left) {
        start(left.item, left.among, left.position);
    } else if (kind === 'track') {
        playRecord(records[0]);
    } else if (state.favorites.length || stations.length) {
        play(state.favorites[0] || stations[0], state.favorites.length ? state.favorites : stations);
    }
}

function skipDisc(step) {
    const at = records.findIndex(({id}) => id === (current?.record || sources.track?.item.record));
    playRecord(records[at < 0 ? 0 : (at + step + records.length) % records.length]);
}

function tryNext(left) {
    silence();
    const mine = turn;
    if (!left.length) {
        toast(t('Stacja nie odpowiada'));
        stop();
        return;
    }
    const [[through, url], ...others] = left;
    let since = 0;
    audio = through;
    audio.volume = state.volume;
    const failed = () => {
        if (mine === turn) {
            clearTimeout(patience);
            player.waiting = true;
            // What has played for a while only lost its connection.
            tryNext(since && Date.now() - since > 10000 ? addressesFor(current) : others);
        }
    };
    const patience = setTimeout(failed, 9000);
    audio.onerror = audio.onended = failed;
    audio.onwaiting = () => { player.waiting = mine === turn; };
    audio.onplaying = () => {
        if (mine === turn) {
            clearTimeout(patience);
            since ||= Date.now();
            player.waiting = false;
        }
    };
    audio.src = url;
    audio.play().catch((error) => error.name === 'NotAllowedError' && mine === turn ? stop() : null);
}

// …/tuneport/#radio-357 opens the page with a station ready to play.
const linkName = (id) => id.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const linkTo = (station) => '#' + linkName(station.id);

async function followLink() {
    let name = location.hash.slice(1);
    try {
        name = decodeURIComponent(name);
    } catch (error) {
        console.error(error); // a broken link is looked up as it is
    }
    const find = () => [...stations, ...polish].find(({id}) => linkName(id) === name.toLowerCase());
    const code = name.slice(0, 2).toUpperCase();
    if (name && !find() && name[2] === '-' && COUNTRIES.includes(code) && code !== country) {
        await openCountry(code);
    }
    const station = name && find();
    if (station && station.id !== current?.id) {
        if (player.playing || current?.kind === 'track') {
            play(station, stations);
        } else {
            current = {...station, kind: 'radio'};
            among = stations;
            show();
        }
    } else if (name && !station) {
        toast(t('Nie ma takiej stacji'));
    }
}

function skip(step) {
    const place = among.findIndex((one) => one.id === current?.id);
    if (among.length) {
        start(among[(place + step + among.length) % among.length], among);
    }
}

// Muted, the radio plays on, so the sound comes back at once.
function hush(on) {
    player.muted = seen.muted = unseen.muted = on;
    show();
}

function toggle() {
    if (player.playing) {
        stop();
    } else if (current?.kind === 'track' && seen.src) {
        listen();
        player.playing = true;
        seen.play().catch(console.error);
        show();
    } else if (current || state.favorites.length) {
        play(current || state.favorites[0], among.length ? among : state.favorites);
    }
}

// ---- the page ----

const isFavorite = (id) => state.favorites.some((one) => one.id === id);
let stations = [];
let polish = []; // from the page itself; those of other countries come straight from Radio Browser when asked for
let shown = PORTION;
let sought = '';
let category = 'popular';

function picture(station) {
    const initials = station.name.replace(/^(radio|polskie radio)\s+/i, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase();
    const box = make('span', {class: station.pale ? 'cover logo pale' : 'cover logo'}, make('b', {}, initials));
    const logos = [...new Set([station.logo, ...station.logos || []].filter(Boolean).map(secure))];
    if (logos.length) {
        const image = make('img', {alt: '', draggable: false, loading: 'lazy', src: logos.shift()});
        image.addEventListener('error', () => logos.length ? image.src = logos.shift() : image.remove());
        box.append(image);
    }
    return box;
}

function tile(station, list) {
    const loved = isFavorite(station.id);
    const name = loved ? t('Usuń z ulubionych') : t('Dodaj do ulubionych');
    return make('div', {class: 'tile', 'data-id': station.id},
        make('button', {onclick: () => play(station, list)}, picture(station), make('span', {class: 'name'}, station.name)),
        make('button', {class: loved ? 'icon loved' : 'icon', title: name, 'aria-label': name, onclick: () => {
            state.favorites = loved ? state.favorites.filter((one) => one.id !== station.id) : [...state.favorites, station];
            save();
            drawFavorites();
            drawStations();
        }}, icon('heart')));
}

const loved = make('div', {class: 'tiles'});
const lovedNone = make('p', {class: 'soft'}, t('Dodaj stację sercem poniżej.'));
const others = make('div', {class: 'tiles'});
const chips = make('div', {class: 'chips'});
const end = make('div'); // more tiles come when it is near
let more = null;
// All the stations are folded away under one key, so the favorites have the page; without any favorites they are open.
const finder = make('section', {id: 'finder'});
const shelf = make('section', {id: 'shelf', hidden: true});
const shelfKey = make('button', {class: 'choice', 'aria-controls': 'shelf', onclick: () => { openPart(shelf, shelfKey, shelf.hidden, 'disc', t('Płyty')); }});
function openPart(part, key, open, sign, name) {
    part.hidden = !open;
    key.setAttribute('aria-expanded', String(open));
    key.replaceChildren(icon(sign), make('span', {class: 'grow'}, name), icon('chevron-down'));
}
const finderKey = make('button', {class: 'choice', 'aria-controls': 'finder', onclick: () => {
    openFinder(finder.hidden);
    if (!finder.hidden) {
        finder.querySelector('input').focus();
    }
}});
function openFinder(open) {
    openPart(finder, finderKey, open, 'search', open ? t('Zwiń szukanie') : t('Szukaj stacji'));
}
const nothing = make('p', {class: 'soft'}, t('Nic nie pasuje.'));
const [back, main, ahead] = [['player-skip-back', 'Poprzedni', () => skip(-1)], ['player-play', 'Graj', toggle], ['player-skip-forward', 'Następny', () => skip(1)]]
    .map(([sign, name, does]) => make('button', {'aria-label': t(name), title: t(name), onclick: does}, icon(sign)));
main.classList.add('play');
const mute = make('button', {class: 'icon', onclick: () => hush(!player.muted)});

const slider = make('input', {type: 'range', min: 0, max: 1, step: .01, 'aria-label': t('Głośność'), oninput: ({target}) => setVolume(Number(target.value)), onchange: save});
const loud = make('div', {class: 'volume'}, mute, slider);

// Only when there are records.
const towerKeys = make('div', {class: 'deck sources-row', hidden: true},
    make('button', {class: 'tuner', onclick: () => switchSource('radio')}, make('b', {class: 'led'}), 'TUNER'),
    make('button', {title: t('Poprzednia płyta'), 'aria-label': t('Poprzednia płyta'), onclick: () => skipDisc(-1)}, icon('player-track-prev')),
    make('button', {class: 'cd', onclick: () => switchSource('track')}, make('b', {class: 'led'}), 'CD'),
    make('button', {title: t('Następna płyta'), 'aria-label': t('Następna płyta'), onclick: () => skipDisc(1)}, icon('player-track-next')));

const [passedTime, wholeTime] = [make('span'), make('span')];
const place = make('input', {type: 'range', min: 0, max: 1, step: 'any', value: 0, 'aria-label': t('Miejsce w utworze'), oninput: ({target}) => { seen.currentTime = Number(target.value); }});
const seek = make('div', {class: 'seek', hidden: true}, place, passedTime, wholeTime);

function showTime() {
    if (current?.kind === 'track') {
        place.max = player.duration / 1000 || 1;
        place.value = seen.currentTime;
        passedTime.textContent = clock(position());
        wholeTime.textContent = player.duration ? clock(player.duration) : '';
    }
}
setInterval(showTime, 500);

// GitHub makes the file once a day; a page left open takes the new one too.
async function readAir() {
    if (Date.now() - guide.asked > 6 * 3600000 && !document.hidden) {
        guide.asked = Date.now();
        await askGuide('guide.json');
    }
}

function drawFavorites() {
    loved.replaceChildren(...state.favorites.map((station) => tile(station, state.favorites)));
    lovedNone.hidden = state.favorites.length > 0;
    show();
}

// A favorite is moved by dragging it with the mouse; the others make room at once.
let held = null;
loved.addEventListener('pointerdown', (event) => {
    const node = event.target.closest('.tile');
    held = node && event.pointerType === 'mouse' && event.button === 0 ? {node, x: event.clientX, y: event.clientY, moved: false} : null;
});
document.addEventListener('pointermove', (event) => {
    if (!held || !held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 8) {
        return;
    }
    held.moved = true;
    held.node.classList.add('held');
    document.body.classList.add('moving');
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('.tile');
    if (over && over !== held.node && over.parentNode === loved) {
        const tiles = [...loved.children];
        over[tiles.indexOf(over) > tiles.indexOf(held.node) ? 'after' : 'before'](held.node);
    }
});
for (const name of ['pointerup', 'pointercancel']) {
    document.addEventListener(name, () => {
        const moved = held?.moved;
        held = null;
        if (!moved) {
            return;
        }
        document.body.classList.remove('moving');
        const order = [...loved.children].map((node) => state.favorites.find((one) => one.id === node.dataset.id));
        among = among === state.favorites ? order : among; // next and previous follow the new order
        state.favorites = order;
        save();
        // Letting go is not a press of the tile.
        const quiet = (event) => event.stopPropagation();
        document.addEventListener('click', quiet, {capture: true});
        setTimeout(() => {
            document.removeEventListener('click', quiet, {capture: true});
            drawFavorites();
        });
    });
}

// ---- other countries ----

const direct = async (address) => {
    const reply = await fetch(address, {signal: AbortSignal.timeout(12000)});
    if (!reply.ok) {
        throw new Error('HTTP ' + reply.status);
    }
    return reply.text();
};
// Many in Poland have a browser in English, so the clock is asked too.
const homeCountry = () => {
    const [, region] = navigator.language.match(/-([A-Z]{2})$/) || [];
    return !english || Intl.DateTimeFormat().resolvedOptions().timeZone === 'Europe/Warsaw' || !COUNTRIES.includes(region) ? 'PL' : region;
};
let country = 'PL';
const countryList = make('select', {class: 'chip country', title: t('Kraj'), 'aria-label': t('Kraj'), onchange: ({target}) => {
    state.country = target.value;
    save();
    target.blur(); // so the arrows go back to the radio
    openCountry(target.value);
}}, countryChoices().map(([code, name]) => make('option', {value: code}, name)));

async function openCountry(code) {
    countryList.value = country = code;
    category = 'popular';
    shown = PORTION;
    stations = code === 'PL' ? polish : [];
    nothing.textContent = code === 'PL' ? t('Nic nie pasuje.') : t('Pobieram stacje…');
    drawStations();
    if (code === 'PL') {
        return;
    }
    let found = [];
    try {
        found = (await countryStations(code, direct)).filter((station) => addressesFor(station).length);
    } catch (error) {
        console.error(error);
    }
    if (country === code) { // another may have been chosen since
        stations = found;
        nothing.textContent = found.length ? t('Nic nie pasuje.') : t('Nie udało się pobrać stacji z tego kraju');
        drawStations();
    }
}

function drawStations() {
    const words = plain(sought).split(/\s+/).filter(Boolean);
    const list = words.length ? stations.filter(({name, place}) => words.every((word) => plain(name + ' ' + (place || '')).includes(word)))
        : category === 'popular' ? stations.slice(0, POPULAR) : category ? stations.filter(({cats}) => cats.includes(category)) : stations;
    chips.hidden = words.length > 0; // the search looks among all
    chips.replaceChildren(...[['popular', t('Popularne'), 'trending-up'], ['', t('Wszystkie'), 'radio'], ...CATEGORIES.filter(([id]) => stations.some(({cats}) => cats.includes(id)))].map(([id, name, sign]) =>
        make('button', {class: id === category ? 'chip on' : 'chip', 'aria-pressed': String(id === category), onclick: () => { category = id; shown = PORTION; drawStations(); }}, icon(sign), name)));
    others.replaceChildren(...list.slice(0, shown).map((station) => tile(station, list)));
    more = shown < list.length ? () => {
        others.append(...list.slice(shown, shown += PORTION).map((station) => tile(station, list)));
        more = shown < list.length ? more : null;
        show();
    } : null;
    nothing.hidden = list.length > 0;
    show();
}

function show() {
    for (const node of document.querySelectorAll('.tile')) {
        node.classList.toggle('on', Boolean(current) && [current.id, current.record].includes(node.dataset.id));
    }
    const name = player.playing ? t('Pauza') : t('Graj');
    main.replaceChildren(icon(player.playing ? 'player-pause' : 'player-play'));
    main.title = name;
    main.setAttribute('aria-label', name);
    main.disabled = !current && !state.favorites.length;
    mute.replaceChildren(icon(player.muted ? 'volume-off' : 'volume'));
    mute.title = player.muted ? t('Włącz dźwięk') : t('Wycisz');
    mute.setAttribute('aria-label', mute.title);
    mute.classList.toggle('loved', player.muted);
    back.disabled = ahead.disabled = among.length < 2;
    towerKeys.hidden = !records.length;
    towerKeys.dataset.source = current?.kind || '';
    seek.hidden = current?.kind !== 'track';
    showTime();
    document.title = player.playing ? current.name + ' · Tuneport' : 'Tuneport';
    if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = current && new MediaMetadata({title: current.name, artist: current.kind === 'track' ? current.place : 'Tuneport'});
        navigator.mediaSession.playbackState = player.playing ? 'playing' : current ? 'paused' : 'none';
    }
}

// ---- the settings ----

const STYLES = [['tower', t('Wieża'), 'radio'], ['amp', t('Wzmacniacz'), 'gauge'], ['auto', t('Jak w systemie'), 'device-desktop'], ['light', t('Jasny'), 'sun'], ['dark', t('Ciemny'), 'moon']];
const lcd = make('div', {class: 'lcd'}, panelCanvas);
// The front of the tower: the display and, set into the same case, its keys.
const front = make('div', {class: 'front'}, lcd, towerKeys, make('div', {class: 'deck'}, back, main, ahead, loud));
const settings = make('section', {class: 'settings', hidden: true});
const gear = make('button', {class: 'icon', title: t('Ustawienia'), 'aria-label': t('Ustawienia'), 'aria-expanded': 'false', onclick: () => {
    settings.hidden = !settings.hidden;
    gear.setAttribute('aria-expanded', String(!settings.hidden));
    gear.classList.toggle('loved', !settings.hidden);
    if (!settings.hidden) {
        scrollTo({top: 0}); // they are under the display, which shows the colour at once
    }
}}, icon('settings'));
const systemDark = matchMedia('(prefers-color-scheme: dark)');

// The amplifier has a colour of its own: red, as the digits in its time.
const glowKept = () => state.style === 'amp' ? 'ampGlow' : 'glow';

function applyStyle() {
    const page = document.documentElement;
    const {style} = state;
    page.dataset.theme = style === 'tower' || style === 'dark' || style === 'auto' && systemDark.matches ? 'dark' : 'light';
    page.classList.toggle('hifi', style === 'tower');
    page.classList.toggle('amp', style === 'amp');
    page.dataset.accent = state.accent;
    page.dataset.glow = front.dataset.glow = state.options.glow = state[glowKept()];
    state.options.pieces = style === 'amp';
    setPane(lcd, state.pane);
    state.options.meter = METERS.some(([name]) => name === state.meter) && state.meter || meterOf(style);
    front.classList.toggle('plastic', style === 'tower' && state.shell === 'plastic'); // the others have a case of their own
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(page).getPropertyValue('--ground').trim();
}

function drawSettings() {
    const set = (name, value) => { state[name] = value; save(); applyStyle(); drawSettings(); };
    const swatches = (title, name, colors, kept = name) => [make('h2', {}, title), make('div', {class: 'swatches'}, colors.map(([value, label]) => make('button', {
        class: 'swatch', ['data-' + name]: value, title: label, 'aria-label': label, 'aria-pressed': String(value === state[kept]), onclick: () => set(kept, value)}, make('i'))))];
    settings.replaceChildren(...[make('h2', {}, t('Styl strony')), make('div', {class: 'chips'}, STYLES.map(([value, label, sign]) =>
            make('button', {class: value === state.style ? 'chip on' : 'chip', 'aria-pressed': String(value === state.style), onclick: () => set('style', value)}, icon(sign), label))),
        state.style !== 'tower' ? [] : [make('h2', {}, t('Obudowa LCD')), make('div', {class: 'chips'}, [['', t('Czarna')], ['plastic', t('Plastik wieży')]].map(([value, label]) =>
            make('button', {class: value === state.shell ? 'chip on' : 'chip', 'aria-pressed': String(value === state.shell), onclick: () => set('shell', value)}, label)))],
        make('h2', {}, t('Szkiełko LCD')), make('div', {class: 'chips'}, PANES.map(([value, label]) =>
            make('button', {class: value === state.pane ? 'chip on' : 'chip', 'aria-pressed': String(value === state.pane), onclick: () => set('pane', value)}, label))),
        swatches(t('Kolor wyświetlacza'), 'glow', GLOWS, glowKept()),
        ['tower', 'amp'].includes(state.style) ? [] : swatches(t('Kolor akcentu'), 'accent', Object.entries(ACCENTS)),
        make('h2', {}, t('Analizator')), make('div', {class: 'chips'}, METERS.filter(([value]) => value !== 'off').map(([value, label]) =>
            make('button', {class: value === state.meter ? 'chip on' : 'chip', 'aria-pressed': String(value === state.meter), onclick: () => set('meter', value)}, label))),
        make('h2', {}, t('Język')), make('div', {class: 'chips'}, [['', t('Jak w przeglądarce')], ['pl', 'Polski'], ['en', 'English']].map(([value, label]) =>
            make('button', {class: value === state.language ? 'chip on' : 'chip', 'aria-pressed': String(value === state.language), onclick: () => { state.language = value; save(); location.reload(); }}, label))),
        make('h2', {}, t('Klawisze')), make('p', {class: 'soft small'}, t('Spacja: graj i pauza. Strzałki w bok: stacja albo utwór, w górę i w dół: głośność. M: wycisz. 1–9: numer z kwadratu.')),
        installing ? [make('div', {class: 'chips'}, make('button', {class: 'chip', onclick: () => installing.prompt()}, icon('download'), t('Zainstaluj na komputerze'))), make('p', {class: 'soft small'}, t('Własne okno i ikona, bez pasków przeglądarki.'))] : []].flat());
}

// Offered by Chrome and Edge when the page can become an app and is not one yet.
let installing = null;
addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installing = event;
    drawSettings();
});
addEventListener('appinstalled', () => {
    installing = null;
    drawSettings();
});

function setVolume(volume) {
    state.volume = audio.volume = Math.max(0, Math.min(1, volume));
    slider.value = state.volume;
    hush(false);
}

const KEYS = {
    ' ': toggle, m: () => hush(!player.muted), ArrowLeft: () => skip(-1), ArrowRight: () => skip(1),
    ArrowUp: () => { setVolume(state.volume + .05); save(); }, ArrowDown: () => { setVolume(state.volume - .05); save(); },
};

// The wheel turns the volume as a knob: a notch is one press of an arrow, a touchpad goes in smaller steps.
loud.addEventListener('wheel', (event) => {
    if (!event.deltaY || event.ctrlKey) {
        return;
    }
    event.preventDefault();
    const notches = event.deltaMode ? Math.sign(event.deltaY) : Math.max(-1, Math.min(1, event.deltaY / 100));
    setVolume(state.volume - notches * .05);
    save();
}, {passive: false});

function onKey(event) {
    const {key, target} = event;
    const typed = target.matches?.('input[type=search], select');
    const own = target.matches?.('button, a') ? key === ' ' : target === slider && key.startsWith('Arrow'); // what the browser does with them itself
    if (typed || own || event.ctrlKey || event.altKey || event.metaKey || event.repeat && !/^Arrow(Up|Down)$/.test(key)) {
        return;
    }
    const one = /^[1-9]$/.test(key) && numbered()[key - 1];
    const does = one ? () => start(one, numbered()) : KEYS[key.length === 1 ? key.toLowerCase() : key];
    if (does) {
        event.preventDefault();
        does();
    }
}

panelCanvas.addEventListener('click', (event) => {
    const one = numbered()[numberAt(event)];
    if (one) {
        start(one, numbered());
    }
});
panelCanvas.addEventListener('mousemove', (event) => {
    const one = numbered()[numberAt(event)];
    panelCanvas.style.cursor = one ? 'pointer' : '';
    panelCanvas.title = one ? one.name : '';
});

function build() {
    const link = (href, text) => make('a', {href, rel: 'noopener'}, text);
    const [before, between, after] = t('Listy stacji: {} i {}. Nazwy i loga należą do stacji.', '\n', '\n').split('\n');
    panelCanvas.setAttribute('role', 'img');
    panelCanvas.setAttribute('aria-label', 'LCD');
    finder.append(
        make('div', {class: 'field'}, icon('search'), make('input', {type: 'search', placeholder: t('Szukaj stacji'), 'aria-label': t('Szukaj stacji'), oninput: ({target}) => { sought = target.value; shown = PORTION; drawStations(); }}), countryList),
        chips, others, nothing, end);
    shelf.append(discKeys, make('p', {class: 'soft small'}, t('Możesz też przeciągnąć katalog na stronę. Pliki zostają na tym komputerze.')), discs);
    openPart(shelf, shelfKey, false, 'disc', t('Płyty'));
    openFinder(!state.favorites.length);
    view.append(
        make('header', {class: 'head'}, make('h1', {class: 'badge', 'aria-label': 'Tuneport'}, make('b')), gear),
        front, seek, settings,
        make('h2', {}, t('Ulubione')), lovedNone, loved,
        shelfKey, shelf, finderKey, finder,
        make('footer', {class: 'small'},
            make('p', {}, link('https://github.com/notoco/tuneport/releases/latest/download/tuneport.apk', t('Aplikacja na Androida') + ' ' + VERSIONS.app), ' · ', link('https://github.com/notoco/tuneport', t('Kod źródłowy')),
                VERSIONS.page && [' · ', link('https://github.com/notoco/tuneport/commits/main/web', t('Wersja strony: {}', new Date(VERSIONS.page).toLocaleDateString(LOCALE, {day: 'numeric', month: 'long', year: 'numeric'})))]),
            make('p', {}, before, link('https://www.radio-browser.info', 'Radio Browser'), between, link('https://github.com/junguler/m3u-radio-music-playlists', 'junguler/m3u-radio-music-playlists'), after, ' ', t('Program radiowy'), ': ', link('https://epg.ovh', 'epg.ovh'), '.')));
}

async function begin() {
    drawRecords();
    watchDrops();
    rememberFolder().catch(console.error);
    systemDark.addEventListener('change', applyStyle);
    applyStyle();
    drawSettings();
    slider.value = state.volume;
    build();
    drawFavorites();
    document.addEventListener('keydown', onKey);
    // A key pressed with the mouse does not keep the space bar for itself.
    document.addEventListener('click', ({detail, target}) => detail && target.closest?.('button')?.blur());
    document.fonts.load('10px Case').catch(() => {});
    requestAnimationFrame(drawPanel);
    if ('mediaSession' in navigator) {
        for (const [name, does] of [['play', toggle], ['pause', toggle], ['stop', stop], ['previoustrack', () => skip(-1)], ['nexttrack', () => skip(1)]]) {
            navigator.mediaSession.setActionHandler(name, does);
        }
    }
    stations = polish = await (await fetch('stations.json')).json();
    // A favorite keeps what was known of it when it was added; the list may know better by now.
    state.favorites = state.favorites.map((one) => stations.find(({id}) => id === one.id) || one);
    drawFavorites();
    const home = state.country || homeCountry();
    if (home === 'PL') {
        drawStations();
    } else {
        openCountry(home).catch(console.error);
    }
    followLink().catch(console.error);
    readAir().catch(console.error); // without it the display shows the date
    setInterval(() => readAir().catch(console.error), 60000);
    addEventListener('hashchange', () => followLink().catch(console.error));
    const near = new IntersectionObserver(([one]) => one.isIntersecting && more?.(), {rootMargin: '900px'});
    near.observe(end);
    // The end may stay near after a portion, and then the observer says nothing.
    addEventListener('scroll', () => more && !finder.hidden && end.getBoundingClientRect().top < innerHeight + 900 && more(), {passive: true});
}
begin();
