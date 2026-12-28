'use strict';
// The page on GitHub: favorites and the display. The display, the list of stations, the texts and the look are the app's own files;
// here is only what app.js and the Java side do in the app. A page from GitHub may play only addresses with https.

Object.assign(ENGLISH, {
    'Aplikacja na Androida': 'The Android app',
    'Dodaj stację sercem poniżej.': 'Add a station with a heart below.',
    'Kod źródłowy': 'Source code',
    'Listy stacji: {} i {}. Nazwy i loga należą do stacji.': 'Station lists: {} and {}. Names and logos belong to the stations.',
    'Głośność': 'Volume',
    'Wszystkie': 'All',
    'Jak w systemie': 'Same as the system',
    'Styl strony': 'Page style',
    'Wieża': 'Tower',
    'Wzmacniacz': 'Amplifier',
});

const [view, toastBox] = ['view', 'toast'].map((id) => document.getElementById(id));
const KEPT = 'tuneport-web'; // all pages of one GitHub account share their storage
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
const state = {favorites: [], volume: 1, style: 'tower', glow: 'turquoise', accent: 'green', options: {theme: 'tower', glow: 'turquoise', wholeAfter: 0}, ...kept()}; // the display is the tower's in every style
const player = {playing: false, waiting: false, muted: false};
const shifted = null;
const taped = null;
const TONES = 28; // as in Spectrum.java
let tones = new Array(TONES).fill(0);
const needles = [{at: 0}, {at: 0}];
let current = null;
let among = [];

const currentItem = () => current;
const soundNow = () => [];
const position = () => 0;
const volumeNow = () => ({step: player.muted ? 0 : Math.round(state.volume * 20), steps: 20});
const calendarNow = () => ({count: state.favorites.length, at: state.favorites.findIndex(({id}) => id === current?.id)});
const clock = (time) => Math.floor(time / 60000) + ':' + String(Math.floor(time / 1000) % 60).padStart(2, '0');
const underTitle = (item) => player.waiting ? t('Łączę…') : item.place || '';
const save = () => localStorage.setItem(KEPT, JSON.stringify({favorites: state.favorites, volume: state.volume, style: state.style, glow: state.glow, accent: state.accent}));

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

// The radio is live, so a pause lets go of the connection and playing makes a new one.
function stop() {
    silence();
    Object.assign(player, {playing: false, waiting: false});
    show();
}

function play(station, list = among) {
    current = {...station, kind: 'radio'};
    among = list;
    listen();
    Object.assign(player, {playing: true, waiting: true});
    show();
    tryNext(addressesFor(station));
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

function skip(step) {
    const place = among.findIndex((one) => one.id === current?.id);
    if (among.length) {
        play(among[(place + step + among.length) % among.length]);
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
    } else if (current || state.favorites.length) {
        play(current || state.favorites[0], among.length ? among : state.favorites);
    }
}

// ---- the page ----

const isFavorite = (id) => state.favorites.some((one) => one.id === id);
let stations = [];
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
const nothing = make('p', {class: 'soft'}, t('Nic nie pasuje.'));
const [back, main, ahead] = [['player-skip-back', 'Poprzedni', () => skip(-1)], ['player-play', 'Graj', toggle], ['player-skip-forward', 'Następny', () => skip(1)]]
    .map(([sign, name, does]) => make('button', {'aria-label': t(name), title: t(name), onclick: does}, icon(sign)));
main.classList.add('play');
const mute = make('button', {class: 'icon', onclick: () => hush(!player.muted)});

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
    nothing.hidden = list.length > 0 || !stations.length;
    show();
}

function show() {
    for (const node of document.querySelectorAll('.tile')) {
        node.classList.toggle('on', node.dataset.id === current?.id);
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
    document.title = player.playing ? current.name + ' · Tuneport' : 'Tuneport';
    if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = current && new MediaMetadata({title: current.name, artist: 'Tuneport'});
        navigator.mediaSession.playbackState = player.playing ? 'playing' : current ? 'paused' : 'none';
    }
}

// ---- the settings ----

const STYLES = [['tower', t('Wieża'), 'radio'], ['amp', t('Wzmacniacz'), 'gauge'], ['auto', t('Jak w systemie'), 'device-desktop'], ['light', t('Jasny'), 'sun'], ['dark', t('Ciemny'), 'moon']];
const lcd = make('div', {class: 'lcd'}, panelCanvas);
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

function applyStyle() {
    const page = document.documentElement;
    const {style} = state;
    page.dataset.theme = style === 'tower' || style === 'dark' || style === 'auto' && systemDark.matches ? 'dark' : 'light';
    page.classList.toggle('hifi', style === 'tower');
    page.classList.toggle('amp', style === 'amp');
    page.dataset.accent = state.accent;
    page.dataset.glow = lcd.dataset.glow = state.options.glow = state.glow;
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(page).getPropertyValue('--ground').trim();
}

function drawSettings() {
    const set = (name, value) => { state[name] = value; save(); applyStyle(); drawSettings(); };
    const swatches = (title, name, colors) => [make('h2', {}, title), make('div', {class: 'swatches'}, colors.map(([value, label]) => make('button', {
        class: 'swatch', ['data-' + name]: value, title: label, 'aria-label': label, 'aria-pressed': String(value === state[name]), onclick: () => set(name, value)}, make('i'))))];
    settings.replaceChildren(...[swatches(t('Kolor wyświetlacza'), 'glow', GLOWS),
        make('h2', {}, t('Styl strony')), make('div', {class: 'chips'}, STYLES.map(([value, label, sign]) =>
            make('button', {class: value === state.style ? 'chip on' : 'chip', 'aria-pressed': String(value === state.style), onclick: () => set('style', value)}, icon(sign), label))),
        ['tower', 'amp'].includes(state.style) ? [] : swatches(t('Kolor akcentu'), 'accent', Object.entries(ACCENTS))].flat());
}

function build() {
    const link = (href, text) => make('a', {href, rel: 'noopener'}, text);
    const [before, between, after] = t('Listy stacji: {} i {}. Nazwy i loga należą do stacji.', '\n', '\n').split('\n');
    panelCanvas.setAttribute('role', 'img');
    panelCanvas.setAttribute('aria-label', 'LCD');
    view.append(
        make('header', {class: 'head'}, make('h1', {}, 'Tuneport'), gear),
        lcd,
        make('div', {class: 'deck'}, back, main, ahead, make('div', {class: 'volume'}, mute,
            make('input', {type: 'range', min: 0, max: 1, step: .01, value: state.volume, 'aria-label': t('Głośność'), oninput: ({target}) => { state.volume = audio.volume = Number(target.value); hush(false); }, onchange: save}))),
        settings,
        make('h2', {}, t('Ulubione')), lovedNone, loved,
        make('div', {class: 'field'}, icon('search'), make('input', {type: 'search', placeholder: t('Szukaj stacji'), 'aria-label': t('Szukaj stacji'), oninput: ({target}) => { sought = target.value; shown = PORTION; drawStations(); }})),
        chips, others, nothing, end,
        make('footer', {class: 'small'},
            make('p', {}, link('https://github.com/notoco/tuneport/releases/latest/download/tuneport.apk', t('Aplikacja na Androida')), ' · ', link('https://github.com/notoco/tuneport', t('Kod źródłowy'))),
            make('p', {}, before, link('https://www.radio-browser.info', 'Radio Browser'), between, link('https://github.com/junguler/m3u-radio-music-playlists', 'junguler/m3u-radio-music-playlists'), after)));
}

async function begin() {
    systemDark.addEventListener('change', applyStyle);
    applyStyle();
    drawSettings();
    build();
    drawFavorites();
    document.fonts.load('10px Case').catch(() => {});
    requestAnimationFrame(drawPanel);
    if ('mediaSession' in navigator) {
        for (const [name, does] of [['play', toggle], ['pause', toggle], ['stop', stop], ['previoustrack', () => skip(-1)], ['nexttrack', () => skip(1)]]) {
            navigator.mediaSession.setActionHandler(name, does);
        }
    }
    stations = await (await fetch('stations.json')).json();
    // A favorite keeps what was known of it when it was added; the list may know better by now.
    state.favorites = state.favorites.map((one) => stations.find(({id}) => id === one.id) || one);
    drawFavorites();
    drawStations();
    const near = new IntersectionObserver(([one]) => one.isIntersecting && more?.(), {rootMargin: '900px'});
    near.observe(end);
    // The end may stay near after a portion, and then the observer says nothing.
    addEventListener('scroll', () => more && end.getBoundingClientRect().top < innerHeight + 900 && more(), {passive: true});
}
begin();
