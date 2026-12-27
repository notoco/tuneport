'use strict';

const [view, tabs, now, sheet, shade, toastBox] = ['view', 'tabs', 'now', 'sheet', 'shade', 'toast'].map((id) => document.getElementById(id));
const android = window.App;

// ---- building the page ----

function make(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (name.startsWith('on')) {
            node.addEventListener(name.slice(2), value);
        } else if (name === 'class') {
            node.className = value;
        } else if (name in node && name !== 'list') {
            node[name] = value;
        } else {
            node.setAttribute(name, value);
        }
    }
    return add(node, ...children);
}

function add(node, ...children) {
    node.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false && child !== ''));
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

const iconButton = (name, label, onclick, extra = '') => make('button', {class: 'icon ' + extra, 'aria-label': label, title: label, onclick}, icon(name));
const wideButton = (picture, label, onclick, kind = '') => make('button', {class: 'button ' + kind, onclick}, icon(picture), label);
const pictureButton = (picture, label, onclick, kind = '') => make('button', {class: 'button ' + kind, title: label, 'aria-label': label, onclick}, icon(picture));
const chip = (label, on, onclick, picture) => make('button', {class: on ? 'chip on' : 'chip', 'aria-pressed': String(Boolean(on)), onclick}, picture ? icon(picture) : '', label);
const choice = (picture, label, onclick) => make('button', {class: 'choice', onclick}, icon(picture), make('span', {class: 'grow'}, label));
const spinner = () => make('div', {class: 'spinner', role: 'status', 'aria-label': 'Wczytuję'});
const status = (picture, text, ...more) => make('div', {class: 'status'}, icon(picture), text, more.length ? make('div', {}, more) : '');
const go = (address) => { location.hash = address; };

let toastTimer;
function toast(text, label, action) {
    clearTimeout(toastTimer);
    toastBox.replaceChildren(make('span', {}, text), action ? make('button', {onclick: () => { toastBox.hidden = true; action(); }}, label) : '');
    toastBox.hidden = false;
    toastTimer = setTimeout(() => { toastBox.hidden = true; }, action ? 6000 : 3500);
}

// ---- what is remembered ----

const DAY = 24 * 3600 * 1000;
const DEFAULTS = {
    liked: [], // songs from the radio: {song, station, time}
    favorites: [], // whole stations, in the user's order
    reminders: [], // {station, from, title, how: 'tell' | 'play'}
    own: [], // the user's stations, as in stations.json
    category: '',
    last: null, // {items, index}: what played last, also after the app was closed
    edition: 0, // of the list of stations shipped with the app
    version: '', // of the app at its last opening
    update: null, // {at, list}: what GitHub told about versions
    listed: 0, // when the list of stations was downloaded
    covers: {}, // folder -> {at, found, query}: covers looked for in the net
    options: {theme: 'tower', accent: 'green', size: 1, stations: 1, records: 1, folder: '', hidden: [], covers: true, light: false, level: false, songCovers: true, shuffle: false, repeat: 0, sound: [0, 0, 0, 0, 0, 0, 0], spectrum: 'tower', glow: 'turquoise', timeLeft: false, timeShift: false, stock: false, resume: false, laser: false, guide: false, guideAbout: true, remind: false, alarm: {on: false, time: '07:00', days: [], once: 0, station: null, screen: true, level: 60, note: true}, updates: true, car: ['', ''], wholeAfter: 30, whole: 'zegar'},
};

function readState(text) {
    let saved = {};
    try {
        saved = JSON.parse(text) || {};
    } catch (error) {
        console.error(error);
    }
    // Up to 2.0 'auto' was what everybody had without choosing it; since 2.1 (it brought wholeAfter) the tower is.
    if (saved.options?.theme === 'auto' && !('wholeAfter' in saved.options)) {
        saved.options.theme = 'tower';
    }
    return {...DEFAULTS, ...saved, covers: {...saved.covers}, options: {...DEFAULTS.options, ...saved.options}};
}

let state = readState(localStorage.getItem('state') || '{}');
// The car may have played something else since; Java always knows the last one.
const lastPlayed = android ? JSON.parse(android.last()) : {items: []};
if (lastPlayed.items[lastPlayed.index]) {
    state.last = lastPlayed;
}
for (const item of state.last?.items ?? []) {
    if (item.kind === 'track') {
        item.name = tidy(item.name);
    }
}
const save = () => { localStorage.setItem('state', JSON.stringify(state)); tellCar(); };

// The lists for the car, given to Java a moment after the last change.
const toldCar = {};
let carTimer;
function tellCar(wait = 3000) {
    clearTimeout(carTimer);
    carTimer = android && setTimeout(async () => {
        await stationList.ready;
        if (!records && android.musicAllowed()) {
            readMusic();
        }
        const lists = {
            stations: {stations: stationList.all, cats: [...state.own.length ? [[MINE, 'Własne']] : [], ...CATEGORIES.map(([id, name]) => [id, name])]},
            own: {favorites: state.favorites, records: [...records?.values() ?? []]},
        };
        if (!state.options.guide || guide.at) { // not before the guide is read
            const playing = currentItem()?.kind === 'radio' ? [currentItem()] : [];
            lists.air = Object.fromEntries([...state.favorites, ...playing].filter(hasGuide).map((station) => [station.id, programmeOf(station).map(({from, to, title}) => [from, to, title])]));
        }
        for (const [name, list] of Object.entries(lists)) {
            const json = JSON.stringify(list);
            if (json !== toldCar[name]) {
                toldCar[name] = json;
                android.library(name, json);
            }
        }
    }, wait);
}

// ---- sheet ----

let afterSheet = null;

function openSheet(title, ...content) {
    const already = !sheet.hidden;
    toastBox.hidden = true;
    sheet.replaceChildren(make('div', {class: 'top'}, make('h2', {}, title), iconButton('x', 'Zamknij', () => closeSheet())));
    add(sheet, content);
    sheet.hidden = shade.hidden = false;
    sheet.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    if (!already) {
        history.pushState({sheet: true}, '');
    }
}

function closeSheet(then) {
    if (sheet.hidden) {
        then?.();
        return;
    }
    afterSheet = then || null;
    history.back();
}

shade.addEventListener('click', () => closeSheet());
window.addEventListener('popstate', () => {
    if (!sheet.hidden) {
        sheet.hidden = shade.hidden = true;
        document.body.style.overflow = '';
        const then = afterSheet;
        afterSheet = null;
        then?.();
    }
});

function choose(title, choices, current, onchoose) {
    openSheet(title, choices.map(([value, label]) => make('button', {
        class: value === current ? 'choice on' : 'choice', onclick: () => closeSheet(() => onchoose(value)),
    }, make('span', {class: 'grow'}, label), value === current ? icon('check') : '')));
}

// ---- player: in Android the service plays, on a computer (test/serve.py) the browser does ----

let player = {id: null, playing: false, muted: false, waiting: false, error: false, song: '', art: '', position: 0, duration: 0, at: 0};

const desk = android ? null : new Audio();
if (desk) {
    const tell = () => window.playerState({id: state.last?.items[state.last.index].id, playing: !desk.paused, muted: desk.muted, waiting: !desk.paused && desk.readyState < 3, error: Boolean(desk.error),
        song: '', position: desk.currentTime * 1000, duration: Number.isFinite(desk.duration) ? desk.duration * 1000 : 0});
    ['play', 'playing', 'pause', 'waiting', 'error', 'durationchange', 'seeked'].forEach((name) => desk.addEventListener(name, tell));
}

const currentItem = () => state.last?.items[state.last.index] || null;

function start(items, index, position = 0, reach = 100) {
    // Long lists are cut: next and previous need only the neighbours.
    const from = Math.max(0, index - reach);
    const before = currentItem();
    state.last = {items: items.slice(from, index + reach), index: index - from};
    save();
    if (items[index].kind === 'track') {
        const old = items.findIndex((item) => item.id === before?.id);
        withLaser(old < 0 ? .8 : Math.abs(index - old) / Math.max(8, items.length), () => resume(position));
        showPlayer();
    } else {
        resume(position);
    }
}

// Where the record was stopped: {id, position}, or null.
function placeIn(folder) {
    try {
        return JSON.parse(android?.place(folder) || 'null');
    } catch (error) {
        return null;
    }
}

function resume(position) {
    const {items, index} = state.last;
    const place = position === undefined && items[index].kind === 'track' ? placeIn(items[index].folder) : null;
    const from = position ?? (place?.id === items[index].id ? place.position : 0);
    if (desk) {
        desk.muted = false;
    }
    player = {...player, id: items[index].id, playing: true, muted: false, waiting: true, error: false, song: '', art: '', next: undefined, previous: undefined, position: from, duration: 0, at: Date.now()};
    if (android) {
        android.play(JSON.stringify(items), index, from);
    } else {
        desk.src = items[index].urls[0];
        desk.play().catch(() => {});
    }
    showPlayer();
}

function toggle() {
    if (!player.id || player.error) {
        resume();
    } else if (android) {
        android.toggle();
    } else if (desk.paused) {
        desk.play();
    } else {
        desk.pause();
    }
}

// Stations go round, a record has an end.
function neighbour(step) {
    const {items = [], index = 0} = state.last || {};
    const next = items[0]?.kind === 'radio' && items.length > 1 ? (index + step + items.length) % items.length : index + step;
    return items[next] ? next : -1;
}
// Android knows better: the order may be mixed.
const hasNeighbour = (step) => (player.id && (step > 0 ? player.next : player.previous)) ?? neighbour(step) >= 0;

function skip(step, swiped) {
    if (!hasNeighbour(step)) {
        return;
    }
    if (android && player.id && !player.error) {
        const action = () => step > 0 ? android.next() : swiped ? android.before() : android.previous();
        if (currentItem()?.kind === 'track') {
            withLaser(.1, action);
        } else {
            action();
        }
    } else {
        const next = neighbour(step);
        if (next >= 0) {
            state.last.index = next;
            save();
            resume(0);
        }
    }
}

// Called from Java at each change.
let opened = false;
window.playerState = (told) => {
    if (laserBusy()) {
        return; // the player still tells about the song before
    }
    player = {art: '', ...told, at: Date.now()};
    // The first word from the player itself: only now it is known that nothing plays yet.
    if (told.ready && !opened) {
        opened = true;
        if (state.options.resume && !told.playing && currentItem()) {
            resume();
            return;
        }
    }
    let index = state.last?.items.findIndex((item) => item.id === told.id) ?? -1;
    if (index < 0 && told.id && android) {
        const chosen = JSON.parse(android.last()); // in the car
        if (chosen.items.some((item) => item.id === told.id)) {
            state.last = chosen;
            index = chosen.items.findIndex((item) => item.id === told.id);
            save();
        }
    }
    if (index >= 0 && index !== state.last.index) {
        state.last.index = index;
        save();
    }
    showPlayer();
};

const position = () => Math.min(player.duration || Infinity, player.position + (player.playing && !player.waiting ? Date.now() - player.at : 0));
const clock = (time) => Math.floor(time / 60000) + ':' + String(Math.floor(time / 1000) % 60).padStart(2, '0');

const playButton = () => make('button', {class: player.waiting && player.playing ? 'play waiting' : 'play', 'aria-label': player.playing ? 'Pauza' : 'Graj', onclick: toggle}, icon(player.playing ? 'player-pause' : 'player-play'));

function muteButton() {
    const label = player.muted ? 'Włącz dźwięk' : 'Wycisz';
    return iconButton(player.muted ? 'volume-off' : 'volume', label, () => {
        const muted = !player.muted;
        if (android) {
            android.mute(muted);
        } else {
            desk.muted = muted;
        }
        player = {...player, position: position(), at: Date.now(), muted};
        showPlayer();
    }, player.muted ? 'mute muted' : 'mute');
}

// ---- recording of a station ----

const TAPES = 'Music/Nagrania z radia/'; // as in Recorder.java
let taped = null; // {can, time: ms or -1, ended: how many}

function readTape() {
    const [can, time, ended, kept] = JSON.parse(android?.recorded() || '[false,-1,0,false]');
    const before = taped;
    taped = {can, time, ended};
    if (before && ended > before.ended) {
        records = null;
        if (kept) {
            toast('Nagranie zapisane', 'Pokaż', () => go('#/plyta/' + encodeURIComponent(TAPES)));
        } else {
            toast('Nagranie się nie udało');
        }
    }
    if (before && (before.can !== can || before.time < 0 !== time < 0)) {
        showPlayer();
    }
    document.querySelectorAll('.tape .time').forEach((node) => { node.textContent = time < 0 ? '' : clock(time); });
}
setInterval(() => !document.hidden && readTape(), 500);

function tapeButton() {
    const on = taped?.time >= 0;
    if (currentItem()?.kind !== 'radio' || !(on || taped?.can)) {
        return '';
    }
    const node = iconButton(on ? 'player-stop' : 'player-record', on ? 'Zakończ nagrywanie' : 'Nagrywaj', () => { android?.record(!on); setTimeout(readTape, 150); }, on ? 'tape on' : 'tape');
    add(node, make('span', {class: 'time'}, on ? clock(taped.time) : ''));
    return node;
}

function skipButton(step) {
    const node = iconButton(step > 0 ? 'player-skip-forward' : 'player-skip-back', step > 0 ? 'Następny' : 'Poprzedni', () => skip(step), step > 0 ? 'after' : 'before');
    node.disabled = !hasNeighbour(step);
    return node;
}

// The second line: the song a station gives, or the artist.
function underTitle(item) {
    if (player.id === item.id && player.error) {
        return item.kind === 'radio' ? 'Stacja nie odpowiada' : 'Nie udało się odtworzyć pliku';
    }
    if (player.id === item.id && player.playing && player.waiting) {
        return 'Łączę…';
    }
    if (item.kind !== 'radio') {
        return item.artist;
    }
    // A song goes first, then the programme; what is left is mostly the station's motto.
    return songNow() ? player.song : onAir(item)?.title || player.song;
}

function showPlayer() {
    const item = currentItem();
    const full = screenName === 'gra' || screenName === 'zegar';
    const told = Boolean(item) && screenName !== 'ustawienia'; // the settings have the whole screen
    const bar = told && !full;
    document.body.classList.toggle('playing', told);
    document.body.classList.toggle('full', full);
    document.body.classList.toggle('spectral', Boolean(spectrumStyle()));
    fitStatusBar();
    now.hidden = !bar;
    if (bar) {
        now.replaceChildren(spectrumNode(),
            make('button', {class: 'what', 'aria-label': 'Pokaż odtwarzacz: ' + item.name, onclick: () => go('#/gra')}, playingPicture(item),
                make('span', {class: 'grow words'}, make('span', {class: 'cut rolls'}, item.name), make('span', {class: 'cut soft small rolls'}, underTitle(item) || (item.kind === 'radio' ? 'Radio' : item.album)))),
            skipButton(-1), playButton(), skipButton(1), muteButton());
        if (now.dataset.of !== item.id) {
            slideIn(now.querySelector('.what'));
        }
        now.dataset.of = item.id;
        roll(now);
    }
    if (item && full) {
        drawPlayer();
    }
    drawKeys();

    document.querySelectorAll('[data-id]').forEach((node) => node.classList.toggle('on', node.dataset.id === item?.id));
}

// The cover of the song on the radio, when it is known; else the logo, which is under it also when the cover fails.
function playingPicture(item) {
    const box = picture(item);
    if (item.kind === 'radio' && player.id === item.id && player.art) {
        const image = make('img', {alt: '', class: 'song-cover', src: '/logo?url=' + encodeURIComponent(player.art)});
        image.addEventListener('error', () => image.remove());
        // The logo it covers comes back small, in the corner.
        image.addEventListener('load', () => {
            if (item.logo) {
                const corner = picture(item);
                corner.classList.add('station');
                box.append(corner);
            }
        });
        box.append(image);
    }
    return box;
}

// Mixed order; and the round of: no repeating, the whole record, one song.
const MIXED = 1000; // songs in one queue

function startAll(items, mixed) {
    state.options.shuffle = mixed;
    save();
    tellOptions();
    const chosen = [...items];
    while (chosen.length > MIXED) {
        chosen.splice(Math.floor(Math.random() * chosen.length), 1);
    }
    start(chosen, mixed ? Math.floor(Math.random() * chosen.length) : 0, 0, MIXED);
}

function modeButton(name) {
    const {options} = state;
    const [image, label] = name === 'shuffle' ? ['arrows-shuffle', options.shuffle ? 'Losowo' : 'Po kolei']
        : [['repeat', 'Bez powtarzania'], ['repeat-once', 'Powtarzaj utwór'], ['repeat', 'Powtarzaj wszystko']][options.repeat];
    return iconButton(image, label, () => {
        options[name] = name === 'shuffle' ? !options.shuffle : {0: 2, 2: 1, 1: 0}[options.repeat];
        save();
        tellOptions();
        drawPlayer();
        toast(view.querySelector('.' + name).title);
    }, 'mode ' + name + (options[name] ? ' loved' : ''));
}

let seeking = false;

const lying = matchMedia('(orientation: landscape) and (min-width: 34rem)');
let barShown = true;

function fitStatusBar() {
    const shown = screenName !== 'zegar' && !(lying.matches && document.body.classList.contains('full'));
    if (shown !== barShown) {
        barShown = shown;
        android?.statusBar(shown);
    }
}

lying.addEventListener('change', fitStatusBar);

function seekTo(place) {
    player = {...player, position: place, at: Date.now()};
    if (android) {
        android.seek(place);
    } else {
        desk.currentTime = place / 1000;
    }
}

// ---- a station turned back: up to a few minutes, when switched on in the settings ----

const JUMP = 30000;
let shifted = null; // [ms behind the live sound, ms it can go back]

function readShift() {
    shifted = android && player.id && currentItem()?.kind === 'radio' ? JSON.parse(android.shifted() || 'null') : null;
}

function shiftTo(behind) {
    android.shift(behind);
    shifted = [behind, Math.max(behind, shifted[1])];
    drawPlayer();
}

function shiftBar() {
    readShift();
    if (!shifted) {
        return '';
    }
    const [behind, back] = shifted;
    return make('div', {class: 'seek shift'}, make('input', {type: 'range', min: -Math.max(back, 1000), max: 0, value: -behind, 'aria-label': 'Cofnięcie radia',
        oninput: (event) => { seeking = true; paintShift(-event.target.value); },
        onchange: (event) => { seeking = false; shiftTo(-event.target.value); }}),
    make('span', {}, behind ? '−' + clock(behind) : ''), make('button', {class: behind ? 'live' : 'live on', onclick: () => shifted?.[0] && shiftTo(0)}, behind ? 'Wróć na żywo' : 'Na żywo'));
}

function paintShift(behind) {
    const bar = view.querySelector('.shift');
    bar.children[1].textContent = behind >= 1000 ? '−' + clock(behind) : '';
    bar.children[2].textContent = behind >= 1000 ? 'Wróć na żywo' : 'Na żywo';
    bar.children[2].classList.toggle('on', behind < 1000);
}

function jumpButton(back) {
    const node = iconButton(back ? 'rewind-backward-30' : 'rewind-forward-30', back ? 'Cofnij o 30 sekund' : 'Do przodu o 30 sekund',
        () => { readShift(); if (shifted) { shiftTo(Math.max(0, Math.min(shifted[1], shifted[0] + (back ? JUMP : -JUMP)))); } }, back ? 'mode back' : 'mode ahead');
    node.disabled = back ? shifted[1] < 5000 : !shifted[0];
    return node;
}

setInterval(() => {
    if (!['gra', 'zegar'].includes(screenName) || seeking || document.hidden) {
        return;
    }
    const before = Boolean(shifted);
    readShift();
    if (screenName === 'zegar') {
        if (keysLook() !== panelKeys.dataset.look) {
            drawKeys();
        }
        return;
    }
    if (Boolean(shifted) !== before) {
        drawPlayer();
    } else if (shifted && view.querySelector('.shift')) {
        const [behind, back] = shifted;
        const range = view.querySelector('.shift input');
        range.min = -Math.max(back, 1000);
        range.value = -behind;
        paintShift(behind);
        view.querySelector('.back').disabled = back < 5000;
        view.querySelector('.ahead').disabled = !behind;
    }
}, 500);

function drawPlayer() {
    const item = currentItem();
    const node = view.querySelector('.player');
    if (!node || seeking) {
        return;
    }
    const radio = item.kind === 'radio';
    const bar = !radio && player.duration ? make('div', {class: 'seek'},
        make('input', {type: 'range', min: 0, max: Math.round(player.duration), value: position(), 'aria-label': 'Miejsce w utworze',
            oninput: (event) => { seeking = true; event.target.nextSibling.textContent = clock(event.target.value); },
            onchange: (event) => {
                seeking = false;
                seekTo(Number(event.target.value));
            }}), make('span', {}, clock(position())), make('span', {}, clock(player.duration))) : radio ? shiftBar() : '';
    document.getElementById('quiet').replaceChildren(muteButton());
    const {level, shuffle, repeat} = state.options;
    // Seen only in the look of a hi-fi tower.
    const lamps = [['Tuner', radio], ['Music', !radio], ['EQ', soundNow().some(Boolean)], ['Level', level], ['Shuf', !radio && shuffle], ['Rep', !radio && repeat], ['Mute', player.muted]];
    // The whole display is the key to the clock: easy to hit in a car.
    const side = make('div', {class: 'side'}, make('div', {class: 'screen', onclick: (event) => event.target.closest('button') || go('#/zegar')},
        make('div', {class: 'lamps', 'aria-hidden': 'true'}, lamps.map(([name, lit]) => make('span', {class: lit ? 'lit' : ''}, name))),
        spectrumNode(), make('h1', {class: 'rolls'}, item.name), make('div', {class: 'songline'}, make('p', {class: player.id === item.id && player.error ? 'song wrong rolls' : 'song soft rolls'}, underTitle(item)), radio && songNow() ? likeButton(player.song, item.name) : '', tapeButton()), radio ? airButton(item) : ''),
        bar, make('div', {class: 'controls'}, radio ? shifted ? jumpButton(true) : '' : modeButton('shuffle'), skipButton(-1), playButton(), skipButton(1), radio ? shifted ? jumpButton(false) : '' : modeButton('repeat')));
    // The picture stays in place, so it does not blink at each change.
    const drawn = node.querySelector('.cover');
    if (drawn?.dataset.of === item.id + player.art) {
        node.querySelector('.side').replaceWith(side);
    } else {
        const art = playingPicture(item);
        art.dataset.of = item.id + player.art;
        node.replaceChildren(art, side);
        slideIn(art);
        const like = document.getElementById('like');
        like.replaceChildren(radio ? heart(item) : '');
    }
    fitCover(node);
    roll(node);
    showLyrics(node.querySelector('.cover'), item);
}

// On an upright phone the cover takes what is left over by the display and the keys, so these are never cut.
function fitCover(node) {
    const {paddingTop, paddingBottom, rowGap} = getComputedStyle(node);
    node.style.setProperty('--left', Math.max(96, innerHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) - parseFloat(rowGap) - node.querySelector('.side').offsetHeight) + 'px');
}
window.addEventListener('resize', () => {
    const node = view.querySelector('.player');
    if (node?.querySelector('.side')) {
        fitCover(node);
    }
});

setInterval(() => {
    const range = view.querySelector('.seek:not(.shift) input');
    if (range && !seeking && player.playing && !document.hidden) {
        range.value = position();
        range.nextSibling.textContent = clock(position());
    }
}, 500);

// ---- the spectrum: how loud each part of the sound is, from bass to treble ----

const SPECTRA = [['tower', 'Wieża z lat 90.'], ['dots', 'Kropki'], ['bars', 'Paski'], ['vu', 'Wskaźniki wychyłowe'], ['', 'Wyłączony']];
const spectrumStyle = () => SPECTRA.some(([name]) => name && name === state.options.spectrum) ? state.options.theme === 'amp' ? 'vu' : state.options.spectrum : '';
const TONES = 28; // as in Spectrum.java
const ROWS = 7;
const SMALL = 34; // px: over the bar of what is playing
const spectrumCanvas = make('canvas', {class: 'spectrum', role: 'img', 'aria-label': 'Analizator widma', onclick: () => screenName !== 'gra' && go('#/gra')});
let tones = new Array(TONES).fill(0);
const peaks = Array.from({length: TONES / 2}, () => ({level: 0, since: 0}));
let spectrumRuns = false;
let spectrumAt = 0;

// One canvas goes from drawing to drawing of the player, so it does not blink.
function spectrumNode() {
    if (!spectrumStyle()) {
        return '';
    }
    if (!spectrumRuns) {
        spectrumRuns = true;
        requestAnimationFrame(drawSpectrum);
    }
    spectrumCanvas.className = 'spectrum ' + spectrumStyle();
    return spectrumCanvas;
}

// As on the hi-fi towers of the nineties: glowing segments, red at the top, and the highest one hangs for a moment before it falls.
function drawTower(pen, width, height, time, passed, color) {
    const [glowing, dark, hot, cold] = ['--lit', '--unlit', '--hot', '--cold'].map(color);
    const tall = spectrumCanvas.clientHeight;
    const rows = tall < SMALL ? 5 : tall < 56 ? 9 : 14;
    const red = Math.ceil(rows / 5);
    const across = width / peaks.length;
    const down = height / rows;
    peaks.forEach((peak, index) => {
        const level = Math.max(tones[index * 2], tones[index * 2 + 1]);
        if (level >= peak.level) {
            peak.level = level;
            peak.since = time;
        } else if (time - peak.since > 600) {
            peak.level = Math.max(level, peak.level - passed * .7);
        }
        const lit = Math.round(level * rows);
        const top = Math.round(peak.level * rows) - 1;
        for (let row = 0; row < rows; row++) {
            const on = row < lit || row === top;
            pen.fillStyle = row >= rows - red ? (on ? hot : cold) : (on ? glowing : dark);
            pen.fillRect(across * (index + .09), height - down * (row + .82), across * .82, down * .64);
        }
    });
}

// Needles as in the amplifiers of the seventies: they swing after the sound with a weight of their own.
const needles = [{at: 0, speed: 0}, {at: 0, speed: 0}];
const VU = [[-20, '20'], [-10, '10'], [-7, '7'], [-5, '5'], [-3, '3'], [-1, ''], [0, '0'], [1, ''], [2, ''], [3, '3']];
const swing = (level) => 10 ** ((level - 3) / 20); // the scale is even in volts, not in decibels

function moveNeedles(told, passed) {
    needles.forEach((needle, side) => {
        const level = told.length > TONES + side ? (told.charCodeAt(TONES + side) - 32) / 90 * 33 - 30 : -30;
        const target = level <= -30 ? 0 : swing(level);
        for (let step = 0; step < 5; step++) {
            needle.speed += ((target - needle.at) * 190 - needle.speed * 20) * passed / 5;
            needle.at = Math.max(0, Math.min(1.04, needle.at + needle.speed * passed / 5));
        }
    });
}

function drawNeedles(pen, width, whole, sharp, color, stacked) {
    const small = whole < SMALL * sharp;
    const height = stacked ? (whole - 10 * sharp) / 2 : whole;
    needles.forEach(({at}, side) => {
        if (small) {
            const tall = height * .3;
            const top = height * (side ? .58 : .12);
            pen.fillStyle = color('--unlit');
            pen.fillRect(0, top, width, tall);
            pen.fillStyle = color('--lit');
            pen.fillRect(0, top, width * Math.min(at, swing(0)), tall);
            pen.fillStyle = color('--hot');
            pen.fillRect(width * swing(0), top, width * Math.max(0, Math.min(1, at) - swing(0)), tall);
            return;
        }
        const gap = 10 * sharp;
        const wide = Math.min(stacked ? width : (width - gap) / 2, height * 2.1);
        const left = stacked ? (width - wide) / 2 : width / 2 + (side ? gap / 2 : -gap / 2 - wide);
        pen.save();
        pen.translate(0, stacked && side ? height + gap : 0);
        pen.beginPath();
        pen.roundRect(left, 0, wide, height, 5 * sharp);
        pen.clip();
        const light = pen.createRadialGradient(left + wide / 2, height, height * .1, left + wide / 2, height, wide * .75);
        light.addColorStop(0, '#fff3cf');
        light.addColorStop(.55, '#f7d48a');
        light.addColorStop(1, '#c98d3f');
        pen.fillStyle = light;
        pen.fillRect(left, 0, wide, height);
        // The needle turns around a point under the glass.
        const x = left + wide / 2;
        const y = height * 1.35;
        const reach = height * 1.05;
        const half = Math.min(.85, Math.asin(Math.min(1, wide * .37 / reach)));
        const angle = (part) => -Math.PI / 2 - half + 2 * half * part;
        const point = (part, far) => [x + Math.cos(angle(part)) * far, y + Math.sin(angle(part)) * far];
        pen.lineWidth = 1.3 * sharp;
        pen.strokeStyle = '#33261a';
        pen.beginPath();
        pen.arc(x, y, reach, angle(0), angle(swing(0)));
        pen.stroke();
        pen.strokeStyle = '#b3261e';
        pen.lineWidth = 3.2 * sharp;
        pen.beginPath();
        pen.arc(x, y, reach, angle(swing(0)), angle(1));
        pen.stroke();
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.font = `600 ${Math.max(7 * sharp, height * .095)}px system-ui, sans-serif`;
        for (const [level, label] of VU) {
            const red = level >= 0;
            pen.strokeStyle = pen.fillStyle = red ? '#b3261e' : '#33261a';
            pen.lineWidth = 1.3 * sharp;
            pen.beginPath();
            pen.moveTo(...point(swing(level), reach));
            pen.lineTo(...point(swing(level), reach + height * (label ? .07 : .045)));
            pen.stroke();
            pen.fillText(label, ...point(swing(level), reach + height * .145));
        }
        pen.fillStyle = '#33261a';
        pen.font = `700 ${height * .17}px system-ui, sans-serif`;
        pen.fillText('VU', x, height * .64);
        pen.font = `600 ${height * .1}px system-ui, sans-serif`;
        pen.fillText(side ? 'RIGHT' : 'LEFT', x, height * .82);
        pen.strokeStyle = '#1b120b';
        pen.lineWidth = 1.8 * sharp;
        pen.shadowColor = '#0006';
        pen.shadowBlur = 3 * sharp;
        pen.shadowOffsetY = 2 * sharp;
        pen.beginPath();
        pen.moveTo(...point(at, height * .3));
        pen.lineTo(...point(at, reach + height * .05));
        pen.stroke();
        pen.restore();
    });
}

const spectrumLook = () => [state.options.spectrum, screenName, spectrumCanvas.clientWidth, document.documentElement.className, ...Object.values(document.documentElement.dataset)].join();

function hear(passed) {
    const told = player.playing ? android?.spectrum() || '' : '';
    tones = tones.map((tone, index) => {
        const heard = told ? (told.charCodeAt(index) - 32) / 90 : 0;
        return heard > tone ? tone + (heard - tone) * .75 : Math.max(heard, tone - passed * 1.6);
    });
    moveNeedles(told, passed);
    return told;
}

function drawSpectrum(time) {
    // When nothing plays the bars fall, and then there is nothing to draw until the next start.
    if (!spectrumCanvas.clientWidth || (!player.playing && !tones.some((tone) => tone > .01) && !peaks.some((peak) => peak.level > .01) && !needles.some(({at}) => at > .01) && spectrumCanvas.dataset.drawn === spectrumLook())) {
        spectrumRuns = false;
        return;
    }
    requestAnimationFrame(drawSpectrum);
    if (time - spectrumAt < 28) {
        return;
    }
    const passed = Math.min(.1, (time - spectrumAt) / 1000);
    spectrumAt = time;
    hear(passed);
    const style = spectrumStyle();
    const {clientWidth, clientHeight} = spectrumCanvas;
    const sharp = window.devicePixelRatio || 1;
    const width = Math.round(clientWidth * sharp);
    const height = Math.round(clientHeight * sharp);
    if (spectrumCanvas.width !== width || spectrumCanvas.height !== height) {
        spectrumCanvas.width = width;
        spectrumCanvas.height = height;
    }
    const colors = getComputedStyle(document.documentElement);
    const color = (name) => colors.getPropertyValue(name);
    const accent = colors.getPropertyValue('--accent');
    const pale = colors.getPropertyValue('--line');
    const pen = spectrumCanvas.getContext('2d');
    pen.clearRect(0, 0, width, height);
    if (style === 'vu') {
        drawNeedles(pen, width, height, sharp, color);
    }
    if (style === 'tower') {
        const edge = Math.round((clientHeight < 56 ? 4 : 8) * sharp);
        pen.save();
        pen.translate(edge, edge);
        drawTower(pen, width - 2 * edge, height - 2 * edge, time, passed, color);
        pen.restore();
    }
    const across = width / TONES;
    const rows = clientHeight < SMALL ? 4 : ROWS;
    const down = height / rows;
    (style === 'dots' || style === 'bars' ? tones : []).forEach((tone, index) => {
        const middle = across * (index + .5);
        if (style === 'dots') {
            const lit = Math.round(tone * rows);
            const size = Math.min(across, down) * .33;
            for (let row = 0; row < rows; row++) {
                pen.fillStyle = row < lit ? accent : pale;
                pen.beginPath();
                pen.arc(middle, height - down * (row + .5), size, 0, 2 * Math.PI);
                pen.fill();
            }
        } else {
            const thick = across * .55;
            const tall = Math.max(thick, tone * height);
            pen.fillStyle = tone > .02 ? accent : pale;
            pen.beginPath();
            pen.roundRect(middle - thick / 2, height - tall, thick, tall, thick / 2);
            pen.fill();
        }
    });
    spectrumCanvas.dataset.drawn = spectrumLook();
}

// ---- equalizer ----

const LOUDEST = 10; // dB
const BANDS = ['60', '150', '400', '1k', '2,4k', '6k', '15k']; // Hz, as in Equalizer.java
const FLAT = [0, 0, 0, 0, 0, 0, 0];
const SOUNDS = [['Bez zmian', FLAT], ['Więcej basu', [6, 5, 2, 0, 0, 0, 0]], ['Więcej góry', [0, 0, 0, 0, 2, 4, 6]], ['Bas i góra', [6, 4, 0, -2, 0, 3, 5]],
    ['Rock', [5, 3, -1, -2, 1, 3, 4]], ['Mowa', [-8, -4, 0, 3, 4, 2, 0]], ['Łagodnie', [0, 0, 0, 0, -1, -4, -6]]];

// A copy made by hand could hold anything.
function soundNow() {
    const {sound} = state.options;
    return Array.isArray(sound) && sound.length === BANDS.length && sound.every((value) => Number.isInteger(value) && Math.abs(value) <= LOUDEST) ? sound : FLAT;
}

const soundName = () => SOUNDS.find(([, sound]) => sound.join() === soundNow().join())?.[0] ?? 'Własny';

function soundSheet(changed) {
    const signed = (value) => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value);
    const chips = make('div', {class: 'chips sounds'});
    const bands = make('div', {class: 'bands'});
    const change = (next) => {
        state.options.sound = next;
        save();
        tellOptions();
        paint();
        changed?.();
    };
    const columns = BANDS.map((hertz, band) => {
        const told = make('output', {});
        const range = make('input', {type: 'range', min: -LOUDEST, max: LOUDEST, step: 1, 'aria-label': hertz.replace('k', ' tys.') + ' Hz',
            oninput: () => change(soundNow().map((value, place) => place === band ? Number(range.value) : value))});
        bands.append(make('label', {}, told, range, make('span', {class: 'soft'}, hertz)));
        return {told, range};
    });
    // The sliders stay the same nodes: one of them may be under the finger.
    const paint = () => {
        const sound = soundNow();
        chips.replaceChildren(...SOUNDS.map(([name, its]) => chip(name, its.join() === sound.join(), () => change(its))));
        columns.forEach(({told, range}, band) => {
            told.textContent = signed(sound[band]);
            range.value = sound[band];
        });
    };
    paint();
    openSheet('Korektor dźwięku', chips, bands, make('p', {class: 'soft small'}, 'Z lewej bas, z prawej góra. Wartości w dB.'));
}

function drawNow(node) {
    if (!currentItem()) {
        go('#/radio');
        return;
    }
    add(node, make('header', {class: 'head'}, iconButton('chevron-down', 'Wstecz', goBack), make('span', {class: 'grow'}), make('span', {class: 'corner'}, make('span', {id: 'like'}), make('span', {id: 'quiet'}), iconButton('microphone-2', 'Tekst piosenki', () => { lyricsShown = !lyricsShown; drawPlayer(); }, 'words-on'), iconButton('maximize', 'LCD na pełnym ekranie', () => go('#/zegar')), iconButton('adjustments-horizontal', 'Korektor dźwięku', () => soundSheet()), iconButton('settings', 'Ustawienia', () => go('#/ustawienia')))), make('div', {class: 'player'}));
}

// ---- pictures ----

const coverStamp = new Map(); // folder -> number added to the address after its cover was changed

// Initials or a note lie under the picture, seen when there is none.
function picture(item) {
    const radio = item.kind !== 'track';
    const initials = item.name.replace(/^(radio|polskie radio)\s+/i, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase();
    const box = make('span', {class: radio ? 'cover logo' : 'cover'}, radio ? make('b', {}, initials) : icon('disc'));
    const logo = (url) => '/logo?on=' + document.documentElement.dataset.theme + '&url=' + encodeURIComponent(url);
    const address = radio ? item.logo && logo(item.logo)
        : '/art?folder=' + encodeURIComponent(item.folder) + '&id=' + item.track + '&v=' + (coverStamp.get(item.folder) || 0);
    if (address) {
        const image = make('img', {alt: '', loading: 'lazy', src: address});
        const spares = [...(radio && item.logos) || []];
        image.addEventListener('error', () => {
            if (spares.length) {
                image.src = logo(spares.shift());
                return;
            }
            if (!radio && !image.src.includes('&any=1')) {
                wantCover(item.folder);
                image.src = address + '&any=1';
                return;
            }
            image.remove();
        });
        box.append(image);
    }
    return box;
}

// ---- stations ----

const EDITION = 4;
const stationList = {all: [], ready: null};

async function loadStations() {
    try {
        stationList.all = JSON.parse(localStorage.getItem('stations')) || [];
    } catch (error) {
        console.error(error);
    }
    // A new edition of the app may bring a better list than the one downloaded before.
    if (!stationList.all.length || state.edition !== EDITION) {
        stationList.all = await (await fetch('stations.json')).json();
        localStorage.removeItem('stations');
        updateFavorites();
        state.edition = EDITION;
        save();
    }
    stationList.all = withOwn(stationList.all);
}

// Their addresses change; the user's order stays.
function updateFavorites() {
    stationList.all = withOwn(stationList.all);
    const byId = new Map(stationList.all.map((station) => [station.id, station]));
    state.favorites = state.favorites.map((station) => byId.has(station.id) ? {...byId.get(station.id), kind: 'radio'} : station);
}
stationList.ready = loadStations();
tellCar(5000);

async function refreshStations() {
    const fresh = await downloadStations();
    if (fresh.length < 300) {
        throw new Error('za krótka lista');
    }
    stationList.all = fresh;
    localStorage.setItem('stations', JSON.stringify(fresh));
    updateFavorites();
    state.listed = Date.now();
    save();
}

const isFavorite = (id) => state.favorites.some((station) => station.id === id);

function toggleFavorite(station) {
    if (isFavorite(station.id)) {
        const before = state.favorites;
        state.favorites = before.filter((other) => other.id !== station.id);
        toast('Usunięto z ulubionych', 'Cofnij', () => { state.favorites = before; save(); route(); });
    } else {
        state.favorites = [...state.favorites, {...station, kind: 'radio'}];
        toast('Dodano do ulubionych');
    }
    save();
}

function heart(station) {
    const node = iconButton('heart', '', () => { toggleFavorite(station); paint(); if (screenName === 'ulubione') { route(); } });
    const paint = () => {
        node.classList.toggle('loved', isFavorite(station.id));
        node.title = isFavorite(station.id) ? 'Usuń z ulubionych' : 'Dodaj do ulubionych';
        node.setAttribute('aria-label', node.title);
    };
    paint();
    return node;
}

// A favorite plays among favorites, so "next" on the headphones goes through them.
function playStation(station, among) {
    const list = isFavorite(station.id) ? state.favorites : among;
    start(list.map((one) => ({...one, kind: 'radio'})), list.findIndex((one) => one.id === station.id));
}

function stationTile(station, among, withHeart) {
    const node = make('div', {class: station.id === currentItem()?.id ? 'tile on' : 'tile', 'data-id': station.id},
        make('button', {onclick: () => { if (!arranging) { playStation(station, among); } }}, picture(station), make('span', {class: 'name'}, station.name, station.place ? make('span', {class: 'soft block'}, station.place) : ''), airLine(station)),
        guideCorner(station), withHeart ? heart(station) : '', screenName === 'ulubione' ? arrangeMarks(station) : '');
    node.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        if (screenName === 'ulubione') {
            arrange(true);
        } else if (pinch) {
            return;
        } else if (onTv || station.cats?.includes(MINE)) {
            stationSheet(station);
        } else if (view.classList.contains('tight')) {
            toggleFavorite(station); // these tiles are too small for a heart
        }
    });
    return node;
}

// Only for what a tile has no key for: changing an own station, and on a TV, where nothing can be dragged, the order of favorites.
function stationSheet(station) {
    const place = state.favorites.findIndex((one) => one.id === station.id);
    const move = (step) => () => {
        const list = [...state.favorites];
        list.splice(place + step, 0, ...list.splice(place, 1));
        state.favorites = list;
        save();
        route();
        stationSheet(station);
    };
    openSheet(station.name,
        onTv && choice('heart', place >= 0 ? 'Usuń z ulubionych' : 'Dodaj do ulubionych', () => closeSheet(() => { toggleFavorite(station); route(); })),
        onTv && place > 0 ? choice('arrow-up', 'Przesuń wcześniej', move(-1)) : '',
        onTv && place >= 0 && place < state.favorites.length - 1 ? choice('arrow-down', 'Przesuń dalej', move(1)) : '',
        station.cats?.includes(MINE) ? [choice('pencil', 'Zmień nazwę lub adres', () => ownSheet(station)), choice('trash', 'Usuń stację', () => closeSheet(() => dropOwn(station)))] : '');
}

// What was searched for is mostly to be kept, so each found station has its heart, whatever the size of the tiles.
const stationRow = (station, among) => make('li', {class: station.id === currentItem()?.id ? 'on' : '', 'data-id': station.id},
    make('button', {class: 'track', onclick: () => playStation(station, among)}, picture(station), make('span', {class: 'grow'}, station.name, station.place ? make('span', {class: 'soft small block'}, station.place) : '', airLine(station))), guideCorner(station), heart(station));

// Tiles come in portions as the list is scrolled.
function tileGrid(list, withHeart = true, rows = false) {
    const grid = rows ? make('ul', {class: 'list stations'}) : make('div', {class: 'tiles'});
    const end = make('div');
    let shown = 0;
    const more = () => {
        add(grid, list.slice(shown, shown + 90).map((station) => rows ? stationRow(station, list) : stationTile(station, list, withHeart)));
        shown += 90;
    };
    more();
    const watcher = new IntersectionObserver((seen) => {
        if (seen[0].isIntersecting) {
            more();
            if (shown >= list.length) {
                watcher.disconnect();
            }
        }
    }, {rootMargin: '900px'});
    if (shown < list.length) {
        watcher.observe(end);
    }
    return [grid, end];
}

const gear = () => iconButton('settings', 'Ustawienia', () => go('#/ustawienia'));
const topLine = (title, ...buttons) => make('header', {class: 'head'}, make('h1', {}, title), buttons, gear());
const underLine = (title, ...buttons) => make('header', {class: 'head'}, iconButton('arrow-left', 'Wstecz', goBack), make('h1', {class: 'cut'}, title), buttons);
const searchButton = () => iconButton('search', 'Szukaj stacji', () => go('#/szukaj'));

function drawFavorites(node) {
    add(node, topLine('Ulubione', wideButton('check', 'Gotowe', () => arrange(false), 'done'), searchButton()), state.favorites.length ? tileGrid(state.favorites, false)
        : status('heart', 'Serduszko na kafelku stacji doda ją tutaj.', wideButton('radio', 'Wybierz stacje', () => go('#/radio'))));
}

async function drawRadio(node) {
    const body = make('div', {}, spinner());
    const chips = make('div', {class: 'chips line'});
    add(node, topLine('Radio', iconButton('history', 'Co leciało', () => go('#/piosenki')), iconButton('plus', 'Dodaj własną stację', () => ownSheet()), searchButton()), chips, body);
    await stationList.ready;
    if (state.category === MINE && !state.own.length) {
        state.category = '';
    }
    const paint = () => {
        const scrolled = chips.scrollLeft;
        chips.replaceChildren(...[['', 'Popularne', 'trending-up'], ...state.own.length ? [[MINE, 'Własne', 'link']] : [], ...CATEGORIES].map(([id, label, image]) => chip(label, state.category === id, () => {
            state.category = id;
            save();
            paint();
            window.scrollTo(0, 0);
        }, image)));
        chips.scrollLeft = scrolled;
        body.replaceChildren(...tileGrid(state.category ? stationList.all.filter((station) => station.cats.includes(state.category)) : stationList.all));
    };
    paint();
    chips.querySelector('.on')?.scrollIntoView({block: 'nearest', inline: 'center'});
}

let searched = '';

async function drawSearch(node) {
    const found = make('div');
    const input = make('input', {type: 'search', placeholder: 'Nazwa stacji lub adres strumienia', 'aria-label': 'Szukaj stacji', value: searched, enterkeyhint: 'search'});
    add(node, underLine('Szukaj stacji'), make('form', {class: 'field', onsubmit: (event) => { event.preventDefault(); input.blur(); }}, icon('search'), input), found);
    await stationList.ready;
    const world = async (text, button) => {
        const place = make('div', {}, spinner());
        button.replaceWith(place);
        try {
            const list = await searchWorld(text);
            place.replaceChildren(make('h2', {}, 'Cały świat'), ...list.length ? tileGrid(list, true, true) : [make('p', {class: 'soft'}, 'Nie ma takiej stacji.')]);
        } catch (error) {
            const again = wideButton('refresh', 'Spróbuj ponownie', () => world(text, place), 'quiet');
            place.replaceChildren(make('div', {class: 'status'}, 'Nie udało się przeszukać bazy stacji.', make('div', {}, again)));
        }
    };
    const paint = () => {
        searched = input.value.trim();
        found.replaceChildren();
        if (isUrl(searched)) {
            const own = {id: 'url:' + searched, name: new URL(searched).hostname, logo: '', cats: [], urls: [searched]};
            add(found, make('h2', {}, 'Własny adres'), tileGrid([own], true, true), wideButton('plus', 'Dodaj do własnych stacji', () => ownSheet(null, searched), 'quiet wide'));
        } else if (searched.length > 1) {
            const words = plain(searched).split(/\s+/);
            const list = stationList.all.filter((station) => words.every((word) => plain(station.name).includes(word)));
            const button = wideButton('world', 'Szukaj na całym świecie', () => world(searched, button), 'quiet wide');
            add(found, list.length ? tileGrid(list, true, true) : make('p', {class: 'status'}, 'Nie ma takiej polskiej stacji.'), button);
        }
    };
    input.addEventListener('input', paint);
    paint();
    if (!searched) {
        input.focus();
    }
}

// ---- words of songs, from LRCLIB ----

const LYRICS_KEPT = 60;
let lyricsShown = false;
let lyricsLines = []; // of the song on the screen: [{at, node}], when the time of each is known
let lyricsTouched = 0;
const lyricsMissing = new Set();

const halves = (song) => song.split(/\s+[-–—]\s+(.*)/s).slice(0, 2);
const words = (text) => plain(text.replace(/\(.*?\)|\[.*?\]/g, ' ')).split(/[^\p{L}\p{N}]+/u).filter((word) => word && !/^(the|a|an|feat|ft|and|i|x|remaster(ed)?|live|version|remix|edit)$/.test(word));

function alike(one, two) {
    const [first, second] = [words(one), words(two)];
    const shared = second.filter((word) => first.includes(word)).length;
    return shared > 0 && shared >= .6 * Math.min(first.length, second.length) && shared >= .4 * Math.max(first.length, second.length);
}

async function findLyrics({artist, title, duration}) {
    const key = words(artist).join(' ') + '|' + words(title).join(' ');
    const kept = JSON.parse(localStorage.getItem('lyrics') || '[]');
    const old = kept.find((one) => one.key === key);
    if (old) {
        return old;
    }
    if (lyricsMissing.has(key)) {
        return null;
    }
    // Some stations tell the title first.
    for (const [who, what] of [[artist, title], [title, artist]]) {
        const bare = (text) => text.replace(/\(.*?\)|\[.*?\]|\b(feat|ft)\b.*/gi, ' ').trim() || text;
        const reply = await fetch('/fetch?url=' + encodeURIComponent('https://lrclib.net/api/search?' + new URLSearchParams({artist_name: bare(who), track_name: bare(what)})));
        if (!reply.ok) {
            throw new Error('LRCLIB ' + reply.status);
        }
        const near = (one) => duration ? Math.abs(one.duration * 1000 - duration) : 0;
        const [best] = (await reply.json()).filter((one) => (one.plainLyrics || one.syncedLyrics) && alike(one.artistName, who) && alike(one.trackName, what))
            .sort((one, two) => (near(one) > 4000) - (near(two) > 4000) || !one.syncedLyrics - !two.syncedLyrics || near(one) - near(two));
        if (best) {
            // The times fit only the same recording.
            const found = {key, plain: best.plainLyrics || best.syncedLyrics.replace(/^\[.*?\] ?/gm, ''), timed: duration && near(best) <= 4000 ? best.syncedLyrics || '' : ''};
            localStorage.setItem('lyrics', JSON.stringify([found, ...kept].slice(0, LYRICS_KEPT)));
            return found;
        }
    }
    lyricsMissing.add(key);
    return null;
}

const timed = (text) => text.split('\n').flatMap((line) => {
    const found = /^\[(\d+):(\d+(?:\.\d+)?)\] ?(.*)$/.exec(line);
    return found ? [{at: (found[1] * 60 + Number(found[2])) * 1000, text: found[3]}] : [];
});

async function fillLyrics(place, song, follow) {
    let found = null;
    try {
        found = await findLyrics(song);
    } catch (error) {
        console.error(error);
        place.replaceChildren(make('div', {class: 'status'}, 'Nie udało się pobrać tekstu.', make('div', {}, wideButton('refresh', 'Spróbuj ponownie', () => { place.replaceChildren(spinner()); fillLyrics(place, song, follow); }, 'quiet'))));
        return;
    }
    if (!place.isConnected) {
        return;
    }
    if (!found) {
        place.replaceChildren(status('microphone-2', 'Nie ma tekstu tej piosenki.'));
        return;
    }
    const lines = follow ? timed(found.timed) : [];
    const nodes = lines.length ? lines.map(({at, text}) => make('p', {onclick: () => { lyricsTouched = 0; seekTo(at); }}, text || '♪')) : found.plain.split('\n').map((line) => make('p', {}, line || '\u00a0'));
    place.replaceChildren(...nodes, make('p', {class: 'soft small'}, 'Tekst: lrclib.net'));
    if (follow) {
        lyricsLines = lines.map(({at}, index) => ({at, node: nodes[index]}));
        place.scrollTop = 0;
    }
}

// Over the cover, as long as the button is on.
function showLyrics(box, item) {
    view.closest('body').querySelector('.words-on')?.classList.toggle('loved', lyricsShown);
    const drawn = box?.querySelector('.lyrics');
    if (!box || !lyricsShown) {
        drawn?.remove();
        lyricsLines = [];
        return;
    }
    const radio = item.kind === 'radio';
    const of = radio ? player.song || '' : item.id;
    if (drawn?.dataset.of === of) {
        return;
    }
    drawn?.remove();
    lyricsLines = [];
    lyricsTouched = 0;
    const place = make('div', {class: 'lyrics', ontouchmove: () => { lyricsTouched = Date.now(); }}, spinner());
    place.dataset.of = of;
    box.append(place);
    if (radio && !songNow()) {
        place.replaceChildren(status('microphone-2', 'Stacja nie podaje teraz tytułu piosenki.'));
        return;
    }
    const [artist, title] = radio ? halves(player.song) : [item.artist || '', item.name];
    fillLyrics(place, {artist, title, duration: radio ? 0 : player.duration || item.duration}, !radio);
}

setInterval(() => {
    if (!lyricsLines.length || document.hidden) {
        return;
    }
    const place = position() + 200;
    const line = lyricsLines.findLast(({at}) => at <= place);
    if (line?.node.classList.contains('now')) {
        return;
    }
    const box = lyricsLines[0].node.parentNode;
    box?.querySelector('.now')?.classList.remove('now');
    if (line && box) {
        line.node.classList.add('now');
        if (Date.now() - lyricsTouched > 4000) {
            box.scrollTo({top: line.node.offsetTop - box.clientHeight / 2 + line.node.offsetHeight / 2, behavior: calm.matches ? 'auto' : 'smooth'});
        }
    }
}, 250);

// ---- long titles roll over the display ----

function roll(place) {
    if (!OWN.includes(state.options.theme) || calm.matches) {
        return;
    }
    for (const node of place.querySelectorAll('.rolls')) {
        if (!node.querySelector('.run') && node.scrollWidth > node.clientWidth + 2) {
            const text = node.textContent;
            const first = make('span', {}, text);
            const run = make('span', {class: 'run'}, first, make('span', {'aria-hidden': 'true'}, text));
            node.replaceChildren(run);
            const way = first.getBoundingClientRect().width;
            const time = way / 45;
            run.style.setProperty('--way', -way + 'px');
            run.style.animationDuration = time + 's';
            // It is drawn anew at each change of the player and has to go on from the same place.
            run.style.animationDelay = -(Date.now() / 1000 % time) + 's';
        }
    }
}

// ---- songs heard on the radio ----

const isLiked = (song) => state.liked.some((one) => one.song === song);
// "Eska ROCK - Pobierz apkę" is a motto, not a song.
const songNow = () => player.song && / [-–—] /.test(player.song) && !player.error && guideKey(player.song.split(/ [-–—] /)[0]) !== guideKey(currentItem()?.name || '');

function toggleLiked(song, station) {
    const before = state.liked;
    if (isLiked(song)) {
        state.liked = before.filter((one) => one.song !== song);
        toast('Usunięto z polubionych', 'Cofnij', () => { state.liked = before; save(); route(); });
    } else {
        state.liked = [{song, station, time: Date.now()}, ...before];
        toast('Dodano do polubionych piosenek');
    }
    save();
}

function likeButton(song, station) {
    const node = iconButton('music-heart', '', () => { toggleLiked(song, station); paint(); });
    const paint = () => {
        node.classList.toggle('loved', isLiked(song));
        node.title = isLiked(song) ? 'Usuń z polubionych piosenek' : 'Polub piosenkę';
        node.setAttribute('aria-label', node.title);
    };
    paint();
    return node;
}

function songSheet(one) {
    const query = encodeURIComponent(one.song);
    const [artist, title] = halves(one.song);
    openSheet(one.song, make('p', {class: 'soft small'}, one.station),
        choice('microphone-2', 'Tekst piosenki', () => {
            const place = make('div', {class: 'lyrics-sheet'}, spinner());
            openSheet(one.song, place);
            fillLyrics(place, {artist, title});
        }),
        choice('brand-youtube', 'Znajdź w YouTube', () => closeSheet(() => android?.open('https://www.youtube.com/results?search_query=' + query))),
        choice('copy', 'Kopiuj tytuł', () => closeSheet(() => { android?.copy(one.song); toast('Skopiowano'); })));
}

let likedOnly = false;

function drawSongs(node) {
    const songs = likedOnly ? state.liked : JSON.parse(android?.songs() || '[]');
    const clear = () => openSheet('Wyczyścić listę piosenek?', wideButton('trash', 'Wyczyść', () => closeSheet(() => { android?.clearSongs(); route(); }), 'wide'));
    add(node, underLine('Piosenki z radia', songs.length && !likedOnly ? iconButton('trash', 'Wyczyść listę', clear) : ''),
        make('div', {class: 'chips'}, chip('Co leciało', !likedOnly, () => { likedOnly = false; route(); }, 'history'), chip('Polubione', likedOnly, () => { likedOnly = true; route(); }, 'music-heart')));
    if (!songs.length) {
        add(node, likedOnly ? status('music-heart', 'Nutka z serduszkiem przy granej piosence zapisze ją tutaj.') : status('history', 'Tu zobaczysz piosenki, które grały stacje. Nie każda stacja podaje tytuły.'));
        return;
    }
    let day = '';
    for (const one of songs) {
        const time = new Date(one.time);
        const its = time.toDateString();
        if (its !== day) {
            day = its;
            const ago = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(time).setHours(12, 0, 0, 0)) / DAY);
            add(node, make('h2', {}, ago === 0 ? 'Dzisiaj' : ago === 1 ? 'Wczoraj' : time.toLocaleDateString('pl-PL', {weekday: 'long', day: 'numeric', month: 'long'})), make('ul', {class: 'list'}));
        }
        add(node.lastChild, make('li', {}, make('button', {class: 'track', onclick: () => songSheet(one)}, make('span', {class: 'grow'}, one.song, make('span', {class: 'soft small block'}, one.station)),
            make('span', {class: 'soft'}, time.toLocaleTimeString('pl-PL', {hour: '2-digit', minute: '2-digit'}))), likeButton(one.song, one.station)));
    }
}


// ---- music: each folder with sound files is one record ----

// Hidden folders are kept in options.hidden; one ending with * is hidden with all that is in it, also what comes later.
const isHidden = (folder) => state.options.hidden.some((one) => one.endsWith('*') ? folder.startsWith(one.slice(0, -1)) : one === folder);

function hideFolder(entry) {
    const before = state.options.hidden;
    const set = (hidden) => {
        state.options.hidden = hidden;
        records = null;
        save();
        route();
    };
    set([...before.filter((one) => one !== entry), entry]);
    toast('Ukryto. Przywrócisz w ustawieniach', 'Cofnij', () => set(before));
}

function recordSheet(record) {
    const inside = record.folder && [...records.keys()].some((folder) => folder !== record.folder && folder.startsWith(record.folder));
    const hide = (entry) => () => closeSheet(() => {
        if (screenName === 'plyta') {
            // Back to the list, which is drawn without the folder.
            window.addEventListener('hashchange', () => hideFolder(entry), {once: true});
            goBack();
        } else {
            hideFolder(entry);
        }
    });
    openSheet(record.name, make('p', {class: 'soft small'}, record.folder.slice(0, -1) || 'Pamięć telefonu'),
        choice('eye-off', 'Ukryj ten katalog', hide(record.folder)),
        inside ? choice('eye-off', 'Ukryj razem z podkatalogami', hide(record.folder + '*')) : '');
}

function hiddenSheet() {
    openSheet('Ukryte katalogi', make('p', {class: 'soft small'}, 'Stuknij katalog, żeby znów był na liście.'), state.options.hidden.map((entry) => make('button', {class: 'choice', onclick: () => {
        state.options.hidden = state.options.hidden.filter((one) => one !== entry);
        records = null;
        save();
        closeSheet(() => { route(); toast('Katalog wrócił na listę'); });
    }}, make('span', {class: 'grow'}, entry.replace(/\/?\*?$/, '') || 'Pamięć telefonu', entry.endsWith('*') ? make('span', {class: 'soft small block'}, 'z podkatalogami') : ''), icon('eye'))));
}

let records = null; // Map: folder -> {folder, name, artist, album, items}

const mostCommon = (values) => {
    const counts = new Map();
    values.filter(Boolean).forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
    const [top, count] = [...counts].sort((one, two) => two[1] - one[1])[0] || ['', 0];
    return count * 2 > values.length ? top : '';
};
const natural = new Intl.Collator('pl', {numeric: true, sensitivity: 'base'});

// Tags are often careless: "hooked On A Feeling"; without them the title is the file's name: "some_song".
function tidy(title) {
    const text = /\s/.test(title) ? title : title.replace(/_+/g, ' ').trim() || title;
    return /^\p{Ll}\p{Lu}/u.test(text) ? text : text.replace(/^([^\p{L}\p{N}]*)(\p{Ll})/u, (all, before, letter) => before + letter.toLocaleUpperCase('pl'));
}

// Android does not read the names inside of AAC files: "2026-12-26 12.29 ESKA ROCK - Maanam - Krakowski spleen.aac".
function nameTape(track) {
    const [, month, day, hour, minute, rest] = /^\d{4}-(\d\d)-(\d\d) (\d\d)\.(\d\d) (.+?)(?: \(\d+\))?\.aac$/.exec(track.file) || [];
    if (rest) {
        const [station, artist, ...title] = rest.split(' - ');
        track.artist = title.length ? artist : station;
        track.title = title.join(' - ') || `${station}, ${Number(day)}.${month} ${Number(hour)}:${minute}`;
    }
}

function readMusic() {
    records = new Map();
    for (const track of JSON.parse(android?.tracks() || '[]')) {
        if ((state.options.folder && !track.folder.startsWith(state.options.folder)) || isHidden(track.folder)) {
            continue;
        }
        if (!records.has(track.folder)) {
            records.set(track.folder, {folder: track.folder, tracks: []});
        }
        records.get(track.folder).tracks.push(track);
    }
    records.get(TAPES)?.tracks.forEach(nameTape);
    for (const record of records.values()) {
        const parts = record.folder.split('/').filter(Boolean);
        const leaf = parts.at(-1) || 'Pamięć telefonu';
        record.name = /^(cd|dis[ck]|płyta) ?\d+$/i.test(leaf) && parts.length > 1 ? parts.at(-2) + ' – ' + leaf : leaf;
        record.artist = mostCommon(record.tracks.map((track) => track.artist));
        record.album = mostCommon(record.tracks.map((track) => track.album));
        record.tracks.sort((one, two) => one.number - two.number || natural.compare(one.file, two.file));
        record.items = record.tracks.map((track) => ({kind: 'track', id: 'track:' + track.id, track: track.id, name: tidy(track.title.replace(/^\d{1,2}[.\s_-]+(?=\p{L})/u, track.file.startsWith(track.title) ? '' : '$&')), artist: track.artist || record.name, album: record.album || record.name,
            folder: record.folder, duration: track.duration, urls: [track.url]}));
        delete record.tracks;
    }
    records = new Map([...records].sort(([, one], [, two]) => natural.compare(one.name, two.name)));
}

const askForMusic = () => status('folder', 'Tuneport potrzebuje zgody na odczyt muzyki z telefonu.', wideButton('check', 'Zezwól', () => android?.askMusic()));

// Called from Java after the user's answer, and on each return to the app.
window.musicChanged = () => {
    records = null;
    tellCar();
    if (screenName === 'muzyka' || screenName === 'plyta') {
        route();
    }
};

const recordTile = (record) => make('div', {class: 'tile', oncontextmenu: (event) => { event.preventDefault(); if (!pinch) { recordSheet(record); } }},
    make('button', {onclick: () => go('#/plyta/' + encodeURIComponent(record.folder))}, picture(record.items[0]), make('span', {class: 'name'}, record.name), record.artist ? make('span', {class: 'cut soft small'}, record.artist) : ''));

let musicSearched = '';

function drawMusicSearch(node) {
    const found = make('div');
    const input = make('input', {type: 'search', placeholder: 'Tytuł, wykonawca lub płyta', 'aria-label': 'Szukaj muzyki', value: musicSearched, enterkeyhint: 'search'});
    add(node, underLine('Szukaj muzyki'), make('form', {class: 'field', onsubmit: (event) => { event.preventDefault(); input.blur(); }}, icon('search'), input), found);
    if (!records) {
        readMusic();
    }
    const songs = [...records.values()].flatMap((record) => record.items.map((item) => ({item, text: plain([item.name, item.artist, item.album].join(' '))})));
    const paint = () => {
        musicSearched = input.value.trim();
        found.replaceChildren();
        if (musicSearched.length < 2) {
            return;
        }
        const words = plain(musicSearched).split(/\s+/);
        const fits = (text) => words.every((word) => text.includes(word));
        const albums = [...records.values()].filter((record) => fits(plain([record.name, record.artist, record.album].join(' '))));
        const items = songs.filter(({text}) => fits(text)).slice(0, 100).map(({item}) => item);
        add(found, albums.length ? [make('h2', {}, 'Płyty'), make('div', {class: 'tiles records'}, albums.map(recordTile))] : '',
            items.length ? [make('h2', {}, 'Utwory'), make('ul', {class: 'list'}, items.map((item, index) => make('li', {'data-id': item.id}, make('button', {class: 'track', onclick: () => start(items, index)},
                make('span', {class: 'grow'}, item.name, make('span', {class: 'soft small block'}, [...new Set([item.artist, item.album])].filter(Boolean).join(' · '))), make('span', {class: 'soft'}, clock(item.duration))))))] : '',
            albums.length || items.length ? '' : make('p', {class: 'status'}, 'Nic nie pasuje.'));
        showPlayer();
    };
    input.addEventListener('input', paint);
    paint();
    if (!musicSearched) {
        input.focus();
    }
}

function drawMusic(node) {
    const allowed = !android || android.musicAllowed();
    const mixAll = () => {
        const items = [...records?.values() ?? []].flatMap((record) => record.items);
        if (items.length) {
            startAll(items, true);
        }
    };
    add(node, topLine('Muzyka', ...(allowed ? [iconButton('arrows-shuffle', 'Cała muzyka losowo', mixAll), iconButton('search', 'Szukaj muzyki', () => go('#/znajdz'))] : [])));
    if (!allowed) {
        add(node, askForMusic());
        return;
    }
    if (!records) {
        readMusic();
    }
    add(node, records.size ? make('div', {class: 'tiles records'}, [...records.values()].map(recordTile))
        : status('music', state.options.hidden.length ? 'Nie ma nic do pokazania. Ukryte katalogi przywrócisz w ustawieniach.' : state.options.folder ? 'W wybranym katalogu nie ma muzyki. Zmienisz go w ustawieniach.' : 'Nie ma muzyki w telefonie. Wgraj ją np. do katalogu Music, każdą płytę w osobnym katalogu.'));
}

function drawRecord(node, folder) {
    if (!records && (!android || android.musicAllowed())) {
        readMusic();
    }
    const record = records?.get(folder);
    if (!record) {
        go('#/muzyka');
        return;
    }
    // A few seconds into the first song is not worth coming back to.
    const place = placeIn(folder);
    const stopped = record.items.findIndex((item) => item.id === place?.id);
    const again = stopped > 0 || (stopped === 0 && place.position > 15000);
    const length = record.items.reduce((sum, item) => sum + item.duration, 0);
    add(node, underLine('Płyta', iconButton('eye-off', 'Ukryj katalog', () => recordSheet(record)), iconButton('photo-search', 'Zmień okładkę', () => coverSheet(record))),
        make('div', {class: 'record'}, picture(record.items[0]), make('div', {}, make('h2', {}, record.name), make('div', {class: 'soft small'}, [record.artist, 'utwory: ' + record.items.length, Math.max(1, Math.round(length / 60000)) + ' min'].filter(Boolean).join(' · ')),
            make('div', {class: 'row'}, pictureButton('player-play', 'Graj', () => startAll(record.items, false)), pictureButton('arrows-shuffle', 'Losowo', () => startAll(record.items, true), 'quiet')))),
        again ? make('button', {class: 'choice', onclick: () => start(record.items, stopped, place.position)}, icon('history'),
            make('span', {class: 'grow'}, 'Wznów', make('span', {class: 'soft small block'}, record.items[stopped].name + ', ' + clock(place.position)))) : '',
        make('ul', {class: 'list'}, record.items.map((item, index) => make('li', {'data-id': item.id}, make('button', {class: 'track', onclick: () => start(record.items, index)},
            make('span', {class: 'soft'}, String(index + 1)), make('span', {class: 'grow'}, item.name, item.artist !== record.artist && item.artist !== record.name ? make('span', {class: 'soft small block'}, item.artist) : ''),
            make('span', {class: 'soft'}, clock(item.duration))), folder === TAPES ? iconButton('trash', 'Usuń nagranie', () => dropTape(item)) : ''))));
}

function dropTape(item) {
    openSheet('Usunąć nagranie?', make('p', {}, item.name), wideButton('trash', 'Usuń', () => closeSheet(() => {
        const gone = android?.removeRecording(item.track);
        records = null;
        route();
        toast(gone ? 'Nagranie usunięte' : 'Nie mogę go usunąć. Zrób to w aplikacji Pliki.');
    }), 'wide'));
}

// ---- two fingers make tiles bigger or smaller, stations and records apart ----

const SIZES = [0.6, 0.8, 1, 1.25, 1.6, 2, 2.6];
const tileSize = (value) => Math.min(2.6, Math.max(0.6, Number(value) || 1));
const percent = (value) => Math.round(tileSize(value) * 100) + '%';
const TIGHT = 0.8;

function resizeTiles(name, value) {
    state.options[name] = value;
    document.documentElement.style.setProperty('--' + name, value);
    view.classList.toggle('tight', value < TIGHT);
}

let pinch = null;
const between = ({touches: [one, two]}) => ({
    apart: Math.hypot(one.clientX - two.clientX, one.clientY - two.clientY),
    across: (one.clientX + two.clientX) / 2, down: (one.clientY + two.clientY) / 2,
});
const pinched = {ulubione: 'stations', radio: 'stations', muzyka: 'records', znajdz: 'records'};
view.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 2 || arranging || !pinched[screenName] || !view.querySelector('.tiles')) {
        return;
    }
    event.preventDefault();
    const {apart, across, down} = between(event);
    const name = pinched[screenName];
    const target = document.elementFromPoint(across, down)?.closest('.tile') || view.querySelector('.tiles');
    const box = target.getBoundingClientRect();
    pinch = {name, apart: Math.max(apart, 1), before: tileSize(state.options[name]), target, place: (down - box.top) / Math.max(box.height, 1)};
}, {passive: false});
view.addEventListener('touchmove', (event) => {
    if (!pinch || event.touches.length !== 2) {
        return;
    }
    event.preventDefault();
    const {apart, down} = between(event);
    resizeTiles(pinch.name, Math.round(tileSize(pinch.before * apart / pinch.apart) * 100) / 100);
    // The tile between the fingers stays between them.
    const box = pinch.target.getBoundingClientRect();
    window.scrollBy(0, box.top + pinch.place * box.height - down);
}, {passive: false});
for (const name of ['touchend', 'touchcancel']) {
    view.addEventListener(name, (event) => {
        if (pinch && event.touches.length < 2) {
            pinch = null;
            save();
        }
    });
}

// ---- swiping what is playing: one finger the next or previous one, two fingers a record ----

const FAR = 60; // px that count as a swipe, or FLICK when done in a moment
const FLICK = 28;
let swipe = null;
let arriving = 0; // the side from which the next cover comes: 1 right, -1 left

function skipRecord(step) {
    const item = currentItem();
    if (item.kind === 'radio') {
        skip(step, true);
        return;
    }
    if (!records) {
        readMusic();
    }
    const all = [...records.values()];
    const now = all.findIndex((record) => record.folder === item.folder);
    if (!all.length || (all.length === 1 && now === 0)) {
        return;
    }
    const next = all[now < 0 ? (step > 0 ? 0 : all.length - 1) : (now + step + all.length) % all.length];
    start(next.items, state.options.shuffle ? Math.floor(Math.random() * next.items.length) : 0);
    toast(next.name);
}

const middle = ({touches}) => ({x: [...touches].reduce((sum, one) => sum + one.clientX, 0) / touches.length, y: [...touches].reduce((sum, one) => sum + one.clientY, 0) / touches.length});
const swiped = () => screenName === 'gra' ? view.querySelector('.player .cover') : now.querySelector('.what');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function slideIn(node) {
    if (arriving && node && !calm.matches) {
        node.animate([{transform: `translateX(${arriving * 90}px)`, opacity: 0}, {transform: 'none', opacity: 1}], {duration: 180, easing: 'ease-out'});
    }
    arriving = 0;
}

function swipeStart(event) {
    if (event.target.closest('input') || !currentItem() || (screenName === 'gra' && !event.target.closest('.player .cover'))) {
        return;
    }
    if (event.touches.length > 2) {
        swipe = null;
        return;
    }
    if (event.touches.length === 2 && !swipe) {
        return;
    }
    swipe = {fingers: event.touches.length, from: middle(event), at: Date.now(), across: 0, sure: false};
    // On the touched node itself: the bar is drawn again while it plays, and a node taken out tells nothing to its parents.
    event.target.addEventListener('touchmove', swipeMove, {passive: false});
    event.target.addEventListener('touchend', swipeEnd);
    event.target.addEventListener('touchcancel', swipeEnd);
}

function swipeMove(event) {
    if (!swipe || event.touches.length !== swipe.fingers) {
        return;
    }
    const {x, y} = middle(event);
    const across = x - swipe.from.x;
    if (!swipe.sure) {
        if (Math.max(Math.abs(across), Math.abs(y - swipe.from.y)) < 10) {
            return;
        }
        if (Math.abs(across) < Math.abs(y - swipe.from.y)) {
            swipe = null; // the page is being scrolled
            return;
        }
        swipe.sure = true;
    }
    if (event.cancelable) {
        event.preventDefault();
    }
    swipe.across = across;
    const possible = swipe.fingers === 2 || hasNeighbour(across < 0 ? 1 : -1);
    const node = swiped();
    if (node) {
        node.style.transform = `translateX(${across * (possible ? .8 : .2)}px)`;
    }
}

function swipeEnd(event) {
    for (const name of ['touchend', 'touchcancel']) {
        event.target.removeEventListener(name, swipeEnd);
    }
    event.target.removeEventListener('touchmove', swipeMove);
    if (!swipe) {
        return;
    }
    const {fingers, across, at, sure} = swipe;
    swipe = null;
    const node = swiped();
    if (node) {
        const {transform} = node.style;
        node.style.transform = '';
        if (transform && !calm.matches) {
            node.animate([{transform}, {transform: 'none'}], {duration: 180, easing: 'ease-out'});
        }
    }
    const enough = Math.abs(across) > FAR || (Math.abs(across) > FLICK && Date.now() - at < 250);
    if (!sure || !enough || event.type === 'touchcancel') {
        return;
    }
    const step = across < 0 ? 1 : -1;
    if (fingers === 2 || hasNeighbour(step)) {
        arriving = step;
        if (fingers === 2) {
            skipRecord(step);
        } else {
            skip(step, true);
        }
    }
}

view.addEventListener('touchstart', (event) => { if (screenName === 'gra' || screenName === 'zegar') { swipeStart(event); } });
now.addEventListener('touchstart', swipeStart);

// ---- arranging the favorites: a held tile shows a cross on all of them, and can be moved at once; then each is moved by any part of it ----

const HOLD = 420; // ms
let arranging = false;
let holding = 0;
let held = null; // {x, y} of the finger waiting for the hold
let drag = null;

function arrange(on) {
    clearTimeout(holding);
    if (drag) {
        dropTile();
    }
    arranging = on;
    view.classList.toggle('arranging', on);
}

function arrangeMarks(station) {
    const remove = iconButton('x', 'Usuń z ulubionych: ' + station.name, () => {
        const before = state.favorites;
        state.favorites = before.filter((one) => one.id !== station.id);
        save();
        remove.closest('.tile').remove();
        if (!state.favorites.length) {
            route();
        }
        toast('Usunięto: ' + station.name, 'Cofnij', () => {
            state.favorites = before;
            save();
            if (screenName === 'ulubione') {
                const still = arranging;
                route();
                arrange(still);
            }
        });
    }, 'remove');
    return remove;
}

const tilesNow = () => [...view.querySelectorAll('.tiles > .tile')];

function takeTile(tile, x, y) {
    android?.tick();
    // Places come from the layout, not from where a tile is seen while it moves.
    drag = {tile, x, y, left: x - (tile.offsetLeft - window.scrollX), top: y - (tile.offsetTop - window.scrollY)};
    tile.classList.add('dragged');
    const follow = () => {
        if (!drag) {
            return;
        }
        const edge = drag.y < 100 ? -1 : drag.y > window.innerHeight - 170 ? 1 : 0;
        if (edge) {
            window.scrollBy(0, edge * 9);
        }
        moveTile();
        drag.frame = requestAnimationFrame(follow);
    };
    follow();
}

function moveTile() {
    const {tile} = drag;
    const x = drag.x + window.scrollX;
    const y = drag.y + window.scrollY;
    const tiles = tilesNow();
    const over = tiles.find((one) => one !== tile && x >= one.offsetLeft && x < one.offsetLeft + one.offsetWidth && y >= one.offsetTop && y < one.offsetTop + one.offsetHeight);
    if (over) {
        const before = new Map(tiles.map((one) => [one, [one.offsetLeft, one.offsetTop]]));
        over.parentNode.insertBefore(tile, tiles.indexOf(over) < tiles.indexOf(tile) ? over : over.nextSibling);
        for (const [one, [left, top]] of before) {
            const across = left - one.offsetLeft;
            const down = top - one.offsetTop;
            if (one !== tile && (across || down) && !calm.matches) {
                one.animate([{transform: `translate(${across}px, ${down}px)`}, {transform: 'none'}], {duration: 160, easing: 'ease-out'});
            }
        }
    }
    tile.style.transform = `translate(${x - drag.left - tile.offsetLeft}px, ${y - drag.top - tile.offsetTop}px) scale(1.07)`;
}

function dropTile() {
    const {tile, frame} = drag;
    drag = null;
    cancelAnimationFrame(frame);
    const {transform} = tile.style;
    tile.style.transform = '';
    tile.classList.remove('dragged');
    if (!calm.matches) {
        tile.animate([{transform}, {transform: 'none'}], {duration: 160, easing: 'ease-out'});
    }
    // Those not drawn yet, far down a long list, stay behind.
    const byId = new Map(state.favorites.map((station) => [station.id, station]));
    const shown = tilesNow().map((one) => one.dataset.id).filter((id) => byId.has(id));
    state.favorites = [...new Set([...shown, ...byId.keys()])].map((id) => byId.get(id));
    save();
}

view.addEventListener('touchstart', (event) => {
    clearTimeout(holding);
    const tile = event.target.closest('.tile');
    if (screenName !== 'ulubione' || !tile || event.target.closest('.remove')) {
        return;
    }
    if (event.touches.length > 1) {
        if (drag) {
            dropTile();
        }
        return;
    }
    const [{clientX: x, clientY: y}] = event.touches;
    if (arranging) {
        event.preventDefault();
        takeTile(tile, x, y);
        return;
    }
    held = {x, y};
    holding = setTimeout(() => {
        if (pinch || !tile.isConnected) {
            return;
        }
        arrange(true);
        takeTile(tile, held.x, held.y);
    }, HOLD);
}, {passive: false});
view.addEventListener('touchmove', (event) => {
    const [{clientX: x, clientY: y}] = event.touches;
    if (drag) {
        event.preventDefault();
        drag.x = x;
        drag.y = y;
    } else if (held && Math.hypot(x - held.x, y - held.y) > 10) {
        clearTimeout(holding);
    }
}, {passive: false});
for (const name of ['touchend', 'touchcancel']) {
    view.addEventListener(name, () => {
        clearTimeout(holding);
        if (drag) {
            dropTile();
        }
    });
}
// A picture under a held finger would start being dragged by the system.
view.addEventListener('dragstart', (event) => event.preventDefault());
view.addEventListener('click', (event) => {
    if (arranging && !event.target.closest('.tile, .head')) {
        arrange(false);
    }
});

// ---- covers from the net ----

const wordsOf = (text) => plain(text).replace(/\b(\p{L})\.(?=\p{L}\b)/gu, '$1').replace(/\(.*?\)|\[.*?\]/g, ' ').split(/[^\p{L}\p{N}]+/u).filter((word) => word && !/^(the|a|an|of|and|i|w|z|cd|ep|remaster(ed)?|deluxe|edition)$/.test(word));
const share = (words, among) => words.length ? words.filter((word) => among.includes(word)).length / words.length : 0;

async function searchCovers(text) {
    const query = encodeURIComponent(text);
    const answers = await Promise.allSettled([
        fetchText('https://api.deezer.com/search/album?limit=12&q=' + query).then((reply) => (JSON.parse(reply).data || []).map((one) => ({artist: one.artist.name, album: one.title, small: one.cover_medium, big: one.cover_xl}))),
        fetchText('https://itunes.apple.com/search?entity=album&country=PL&limit=12&term=' + query).then((reply) => JSON.parse(reply).results.map((one) => ({artist: one.artistName, album: one.collectionName,
            small: one.artworkUrl100.replace('100x100', '250x250'), big: one.artworkUrl100.replace('100x100', '1000x1000')}))),
    ]);
    if (answers.every((answer) => answer.status === 'rejected')) {
        throw answers[0].reason;
    }
    return answers.flatMap((answer) => answer.value || []).filter((one) => one.small && one.big);
}

const coverQuery = (record) => record.album ? [record.artist, record.album].filter(Boolean).join(' ') : record.name;

// Without asking, only a cover that fits both ways is taken: a wrong one is worse than none.
function bestCover(query, found) {
    const wanted = wordsOf(query);
    const rated = found.map((one) => ({one, rate: Math.min(share(wanted, wordsOf(one.artist + ' ' + one.album)), share(wordsOf(one.album), wanted))}));
    const top = Math.max(0, ...rated.map(({rate}) => rate));
    return top >= .75 ? rated.find(({rate}) => rate === top).one : null;
}

const waiting = [];
let looking = false;

async function wantCover(folder) {
    const last = state.covers[folder];
    if (folder === TAPES || !state.options.covers || waiting.includes(folder) || (last && Date.now() - last.at < 30 * DAY)) {
        return;
    }
    waiting.push(folder);
    if (looking) {
        return;
    }
    looking = true;
    while (waiting.length) {
        const record = records?.get(waiting[0]);
        try {
            if (record) {
                const best = bestCover(coverQuery(record), await searchCovers(coverQuery(record)));
                state.covers[record.folder] = {at: Date.now(), found: Boolean(best)};
                save();
                if (best) {
                    android?.saveCover(record.folder, best.big);
                }
            }
        } catch (error) {
            console.error(error); // no net: asked again the next time the record is shown
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
        waiting.shift();
    }
    looking = false;
}

// Called from Java when the picture is in place.
window.coverSaved = (folder, done) => {
    if (!done) {
        delete state.covers[folder];
        save();
        return;
    }
    coverStamp.set(folder, Date.now());
    if (screenName === 'muzyka' || (screenName === 'plyta' && sheet.hidden)) {
        route();
    }
    showPlayer();
};

function coverSheet(record) {
    const found = make('div', {}, spinner());
    const input = make('input', {type: 'search', value: coverQuery(record), 'aria-label': 'Wykonawca i tytuł', enterkeyhint: 'search'});
    const look = async () => {
        found.replaceChildren(spinner());
        try {
            const list = await searchCovers(input.value);
            found.replaceChildren(list.length ? make('div', {class: 'tiles records'}, list.map((one) => make('div', {class: 'tile'}, make('button', {onclick: () => closeSheet(() => {
                android?.saveCover(record.folder, one.big);
                toast('Pobieram okładkę');
            })}, make('span', {class: 'cover'}, icon('disc'), make('img', {alt: '', src: '/logo?url=' + encodeURIComponent(one.small)})), make('span', {class: 'name'}, one.album), make('span', {class: 'cut soft small'}, one.artist)))))
                : make('p', {class: 'status'}, 'Nic nie znalazłem. Zmień słowa powyżej.'));
        } catch (error) {
            found.replaceChildren(make('div', {class: 'status'}, 'Nie udało się poszukać okładki.', make('div', {}, wideButton('refresh', 'Spróbuj ponownie', look, 'quiet'))));
        }
    };
    openSheet('Okładka', make('form', {class: 'field', onsubmit: (event) => { event.preventDefault(); input.blur(); look(); }}, icon('search'), input), found);
    look();
}

// ---- settings: the layout of DESIGN.md, chapter 6 ----

const ACCENTS = {
    green: 'Zielony', emerald: 'Szmaragdowy', teal: 'Morski', cyan: 'Turkusowy', azure: 'Błękitny', blue: 'Niebieski',
    indigo: 'Indygo', violet: 'Fioletowy', purple: 'Purpurowy', magenta: 'Fuksja', pink: 'Różowy', crimson: 'Malinowy',
    red: 'Czerwony', orange: 'Pomarańczowy', amber: 'Bursztynowy', yellow: 'Żółty', lime: 'Limonkowy', graphite: 'Grafitowy',
};
const GLOWS = [['turquoise', 'Turkusowy'], ['ice', 'Lodowy, jak w Sony'], ['amber', 'Bursztynowy'], ['green', 'Zielony'], ['red', 'Czerwony'], ['blue', 'Niebieski']];
const OWN = ['tower', 'amp']; // looks with colours of their own
const knownAccent = (name) => Object.hasOwn(ACCENTS, name) ? name : 'green';

function tellOptions() {
    const {light, level, songCovers, shuffle, repeat, timeShift, glow, stock} = state.options;
    android?.options(Boolean(light), Boolean(level), Boolean(songCovers), Boolean(shuffle), [0, 1, 2].includes(repeat) ? repeat : 0, soundNow().join(), Boolean(timeShift), String(glow), Boolean(stock));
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
    document.documentElement.style.setProperty('--text-scale', size);
    document.documentElement.style.setProperty('--stations', tileSize(state.options.stations));
    document.documentElement.style.setProperty('--records', tileSize(state.options.records));
    const amp = theme === 'amp';
    document.documentElement.classList.toggle('hifi', tower);
    document.documentElement.classList.toggle('amp', amp);
    document.documentElement.dataset.glow = GLOWS.some(([name]) => name === state.options.glow) ? state.options.glow : 'turquoise';
    android?.bars(dark, screenName === 'zegar' ? 0 : tower ? 0x17181b : amp ? 0xc9c5bb : dark ? 0 : 0xf2f6f0);
    tellOptions();
    tellLook();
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
    return [...counts].sort(([one], [two]) => natural.compare(one, two)).map(([path, count]) => [path, path.slice(0, -1) + (count > 1 ? ' (płyt: ' + count + ')' : '')]);
}

function drawSettings(node) {
    const {options} = state;
    const set = (name, value) => {
        options[name] = value;
        save();
        applyOptions();
        route();
        tellAlarms();
        if (name === 'guide' && value) {
            guide.asked = 0;
            watchGuide().then(() => toast('Program ma stacji: ' + stationList.all.filter((station) => programmeOf(station).length).length)).catch((error) => { console.error(error); toast('Nie udało się pobrać programu. Spróbuję później.'); });
        }
    };
    const chooseCar = () => {
        const devices = JSON.parse(android.devices());
        window.bluetoothGiven = devices ? null : () => screenName === 'ustawienia' && chooseCar();
        if (devices) {
            choose('Graj po połączeniu z', [['', 'Wyłączone'], ...devices], options.car[0], (address) => {
                android.playAfter(address);
                set('car', [address, devices.find(([one]) => one === address)?.[1] || '']);
            });
        }
    };
    const letters = (value, label) => make('button', {class: options.size === value ? 'chip letter on' : 'chip letter', 'aria-label': label, title: label, 'aria-pressed': String(options.size === value), onclick: () => set('size', value)}, make('span', {}, 'A'));
    const theme = (value, label, image) => make('button', {class: options.theme === value ? 'chip bare on' : 'chip bare', 'aria-label': label, title: label, 'aria-pressed': String(options.theme === value), onclick: () => set('theme', value)}, icon(image));
    const look = (value, label, about, image) => make('button', {class: options.theme === value ? 'choice on' : 'choice', 'aria-pressed': String(options.theme === value), onclick: () => set('theme', options.theme === value ? 'auto' : value)}, icon(image),
        make('span', {class: 'grow'}, label, make('span', {class: 'soft small block'}, about)), options.theme === value ? icon('check') : '');
    const listed = make('span', {class: 'soft small block'}, state.listed ? 'Pobrana ' + new Date(state.listed).toLocaleDateString('pl-PL', {day: 'numeric', month: 'long'}) : 'Dołączona do apki');
    const tiles = (label, name) => make('button', {class: 'choice', onclick: () => choose(label, SIZES.map((value) => [value, percent(value)]), options[name], (value) => set(name, value))},
        make('span', {class: 'grow'}, label, make('span', {class: 'soft small block'}, percent(options[name]) + ', także dwoma palcami')), icon('chevron-right'));
    const tick = (name, label, about) => make('li', {}, make('label', {}, make('input', {type: 'checkbox', checked: Boolean(options[name]), onchange: (event) => set(name, event.target.checked)}),
        make('span', {}, label, make('span', {class: 'soft small block'}, about))));
    const alarmLabel = make('span', {class: 'soft small block'}, alarmText(options.alarm));
    window.alarmChanged = () => { alarmLabel.textContent = alarmText(state.options.alarm); };
    const soundLabel = make('span', {class: 'soft small block'}, soundName());
    let busy = false;
    add(node, underLine('Ustawienia'),
        make('h2', {}, 'Wygląd'), make('div', {class: 'chips'}, theme('auto', 'Jak w telefonie', 'device-mobile'), theme('light', 'Jasny', 'sun'), theme('dark', 'Ciemny', 'moon')),
        look('tower', 'Wieża z lat 90.', 'Klawisze i świecący wyświetlacz', 'radio'), look('amp', 'Wzmacniacz z lat 70.', 'Aluminium, drewno i wskaźniki wychyłowe', 'gauge'),
        options.theme === 'tower' ? [make('h2', {}, 'Kolor wyświetlacza'), make('div', {class: 'swatches'}, GLOWS.map(([name, label]) => make('button', {
            class: 'swatch', 'data-glow': name, title: label, 'aria-label': label, 'aria-pressed': String(name === document.documentElement.dataset.glow), onclick: () => set('glow', name)}, make('i'))))] : '',
        OWN.includes(options.theme) ? '' : make('h2', {}, 'Kolor akcentu'), OWN.includes(options.theme) ? '' : make('div', {class: 'swatches'}, Object.entries(ACCENTS).map(([name, label]) => make('button', {
            class: 'swatch', 'data-accent': name, title: label, 'aria-label': label, 'aria-pressed': String(name === knownAccent(options.accent)), onclick: () => set('accent', name)}, make('i')))),
        android?.canPin?.() ? [make('h2', {}, 'Ekran główny'), make('button', {class: 'choice', onclick: () => android.pin()}, make('span', {class: 'grow'}, 'Dodaj widget', make('span', {class: 'soft small block'}, 'Co gra, klawisze i pierwsze pięć ulubionych stacji')), icon('chevron-right'))] : '',
        make('h2', {}, 'Pełny ekran'), make('button', {class: 'choice', onclick: () => choose('Włączaj pełny ekran', WAITS, options.wholeAfter, (value) => set('wholeAfter', value))},
            make('span', {class: 'grow'}, 'Włączaj sam', make('span', {class: 'soft small block'}, (WAITS.find(([value]) => value === options.wholeAfter) || WAITS[0])[1] + (options.wholeAfter ? ' bez dotykania, gdy coś gra' : ''))), icon('chevron-right')),
        options.wholeAfter ? make('button', {class: 'choice', onclick: () => choose('Co włączać', WHOLES, options.whole, (value) => set('whole', value))},
            make('span', {class: 'grow'}, 'Co włączać', make('span', {class: 'soft small block'}, (WHOLES.find(([value]) => value === options.whole) || WHOLES[0])[1])), icon('chevron-right')) : '',
        make('h2', {}, 'Wielkość tekstu'), make('div', {class: 'chips'}, letters(.9, 'Mała'), letters(1, 'Zwykła'), letters(1.15, 'Duża'), letters(1.3, 'Bardzo duża')),
        make('h2', {}, 'Radio'), tiles('Wielkość kafelków stacji', 'stations'), make('button', {class: 'choice', onclick: async () => {
            if (busy) {
                return;
            }
            busy = true;
            listed.textContent = 'Pobieram…';
            try {
                await refreshStations();
                listed.textContent = 'Pobrana teraz, stacji: ' + stationList.all.length;
            } catch (error) {
                console.error(error);
                listed.textContent = 'Nie udało się pobrać. Zostaje poprzednia lista.';
            }
            busy = false;
        }}, make('span', {class: 'grow'}, 'Odśwież listę stacji', listed), icon('refresh')),
        make('ul', {class: 'ticks'}, tick('guide', 'Program radiowy', 'Co jest na antenie i co będzie potem, na osobnym ekranie, w odtwarzaczu i na LCD. Raz na dobę pobiera program z epg.ovh, około 0,4 MB'), options.guide ? tick('guideAbout', 'Opisy audycji', 'W programie stacji, jeśli audycja ma opis. Bez tego same nazwy') : '',
            options.guide && android?.alarms && !android.tv?.() ? tick('remind', 'Przypomnienia o audycjach', 'Stuknij audycję w programie stacji: powiadomienie albo samo włączenie radia' + (options.remind && state.reminders.length ? '. Ustawione: ' + state.reminders.length : '')) : '',
            tick('songCovers', 'Okładka granej piosenki', 'Wysyła wykonawcę i tytuł do Deezera'),
            tick('timeShift', 'Cofanie radia', 'Pamięta ostatnie 3 minuty stacji. Działa od następnego połączenia'),
            tick('stock', 'Większy zapas na trasę', 'Do 30 sekund dźwięku na dziury w zasięgu. Zanim się uzbiera, przez kilkanaście minut radio gra o 3% wolniej'),
            tick('light', 'Oszczędzaj dane poza Wi-Fi', 'Lżejszy strumień, jeśli stacja go ma. Działa od następnego połączenia')),
        android?.alarms && !android.tv?.() ? [make('h2', {}, 'Budzik radiem'), make('button', {class: 'choice', onclick: () => alarmSheet(() => { alarmLabel.textContent = alarmText(options.alarm); })}, icon('alarm'), make('span', {class: 'grow'}, 'Ustaw budzik', alarmLabel), icon('chevron-right'))] : '',
        make('h2', {}, 'Samo włączanie'), make('ul', {class: 'ticks'}, tick('resume', 'Graj od razu po otwarciu', 'Ostatnią stację albo płytę'),
            android ? make('li', {}, make('button', {class: 'choice', onclick: chooseCar}, make('span', {class: 'grow'}, 'Graj po połączeniu z Bluetooth', make('span', {class: 'soft small block'}, options.car[0] ? options.car[1] : 'Wyłączone. Na przykład z autem')), icon('chevron-right'))) : ''),
        make('h2', {}, 'Dźwięk'), make('ul', {class: 'ticks'}, make('li', {}, make('button', {class: 'choice', onclick: () => soundSheet(() => { soundLabel.textContent = soundName(); })}, make('span', {class: 'grow'}, 'Korektor dźwięku', soundLabel), icon('chevron-right'))), make('li', {}, make('button', {class: 'choice', onclick: () => choose('Analizator widma', SPECTRA, options.spectrum, (value) => set('spectrum', value))},
            make('span', {class: 'grow'}, 'Analizator widma', make('span', {class: 'soft small block'}, (SPECTRA.find(([name]) => name === spectrumStyle()) || SPECTRA.at(-1))[1] + ', na ekranie odtwarzania i na pasku na dole')), icon('chevron-right'))), tick('level', 'Wyrównuj głośność', 'Stacje i płyty grają podobnie głośno'), tick('laser', 'Dźwięk lasera CD', 'Silniczek odtwarzacza przy ręcznej zmianie utworu')),
        make('h2', {}, 'Muzyka'), make('ul', {class: 'ticks'},
            make('li', {}, tiles('Wielkość okładek płyt', 'records')),
            make('li', {}, make('button', {class: 'choice', onclick: () => {
                if (android && !android.musicAllowed()) {
                    android.askMusic();
                    return;
                }
                choose('Katalog z muzyką', [['', 'Cały telefon'], ...musicFolders()], options.folder, (value) => { records = null; set('folder', value); });
            }}, make('span', {class: 'grow'}, 'Katalog z muzyką', make('span', {class: 'soft small block'}, options.folder.slice(0, -1) || 'Cały telefon')), icon('chevron-right'))),
            options.hidden.length ? make('li', {}, make('button', {class: 'choice', onclick: hiddenSheet}, make('span', {class: 'grow'}, 'Ukryte katalogi', make('span', {class: 'soft small block'}, String(options.hidden.length))), icon('chevron-right'))) : '',
            make('li', {}, make('label', {}, make('input', {type: 'checkbox', checked: options.covers, onchange: (event) => set('covers', event.target.checked)}),
                make('span', {}, 'Szukaj brakujących okładek w sieci', make('span', {class: 'soft small block'}, 'Wysyła wykonawcę i tytuł płyty do Deezera i iTunes'))))),
        make('h2', {}, 'Kopia zapasowa'), make('p', {class: 'soft small'}, 'Ulubione stacje i ustawienia w jednym pliku w Pobranych.'),
        make('div', {class: 'chips'}, chip('Zapisz', false, () => android?.save(JSON.stringify({app: 'tuneport', favorites: state.favorites, own: state.own, options})), 'download'), chip('Wczytaj', false, () => android?.pick(), 'upload')),
        make('h2', {}, 'O aplikacji'), make('p', {}, 'Tuneport ' + (android?.version() || '')),
        android ? make('ul', {class: 'ticks'}, make('li', {}, updateButton()), tick('updates', 'Sprawdzaj nowe wersje', 'Raz na dobę pyta GitHuba, nic o Tobie nie wysyła')) : '',
        make('p', {class: 'small soft'}, 'Stacje: Radio Browser i lista junguler/m3u-radio-music-playlists z GitHuba. Okładki: Deezer i iTunes. Program radiowy: epg.ovh. Ikony: Tabler Icons.'));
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
        toast('To nie jest kopia z Tuneporta');
        return;
    }
    openSheet('Wczytać kopię?', make('p', {}, 'Ulubionych stacji w kopii: ' + stations.length + '. Kopia zastąpi obecne ulubione, własne stacje i ustawienia.'), wideButton('check', 'Wczytaj kopię', () => closeSheet(() => {
        state.favorites = stations;
        setOwn((Array.isArray(backup.own) ? backup.own : []).filter(isStation).map((one) => ({...one, cats: [MINE]})));
        state.options = {...DEFAULTS.options, ...backup.options};
        state.options.hidden = Array.isArray(state.options.hidden) ? state.options.hidden.filter((one) => typeof one === 'string') : [];
        state.options.alarm = cleanAlarm(state.options.alarm);
        records = null;
        save();
        applyOptions();
        tellAlarms();
        route();
        toast('Kopia wczytana');
    }), 'wide'));
};

// ---- moving between screens ----

const SCREENS = {ulubione: drawFavorites, radio: drawRadio, muzyka: drawMusic, szukaj: drawSearch, plyta: drawRecord, gra: drawNow, piosenki: drawSongs, znajdz: drawMusicSearch, ustawienia: drawSettings, zegar: drawFullScreen, program: drawGuide};
const TABS = [['ulubione', 'heart', 'Ulubione'], ['radio', 'radio', 'Radio'], ['muzyka', 'music', 'Muzyka'], ['program', 'calendar-time', 'Program']];
const scrolls = new Map(); // address -> place on the screen
let screenName = '';
let clockShown = false;
let address = '';

const goBack = () => history.length > 1 ? history.back() : go('#/radio');

function route() {
    if (address) {
        scrolls.set(address, window.scrollY);
    }
    address = location.hash;
    const [, name = '', rest = ''] = /^#\/([a-z]+)(?:\/(.+))?/.exec(address) || [];
    screenName = Object.hasOwn(SCREENS, name) ? name : 'radio';
    if (screenName !== 'zegar') {
        endAlarm();
    }
    const node = make('div');
    view.replaceChildren(node);
    arrange(false);
    seeking = false;
    pinch = null;
    view.classList.toggle('tight', Boolean(pinched[screenName]) && tileSize(state.options[pinched[screenName]]) < TIGHT);
    const drawn = SCREENS[screenName](node, decodeURIComponent(rest));
    const active = {szukaj: 'radio', piosenki: 'radio', plyta: 'muzyka', znajdz: 'muzyka'}[screenName] || screenName;
    tabs.replaceChildren(...TABS.filter(([tab]) => tab !== 'program' || state.options.guide).map(([tab, image, label]) => make('button', {class: tab === active ? 'on' : '', 'aria-label': label, title: label, onclick: () => go('#/' + tab)}, icon(image))));
    showPlayer();
    if (clockShown !== (screenName === 'zegar')) {
        clockShown = !clockShown;
        document.body.classList.toggle('clocked', clockShown);
        applyOptions();
        watchOver();
    }
    const shown = address;
    const place = () => shown === address && window.scrollTo(0, scrolls.get(shown) || 0);
    place();
    drawn?.then(place);
}

window.addEventListener('hashchange', route);
// The letters of a look come a moment later, and then a title may fit after all.
document.fonts.addEventListener('loadingdone', showPlayer);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyOptions);
applyOptions();
if (!location.hash) {
    history.replaceState(null, '', state.favorites.length ? '#/ulubione' : '#/radio');
}
route();
if (android) {
    window.playerState(JSON.parse(android.state()));
}
stationList.ready.then(tellAlarms).catch(console.error);
watchGuide().catch(console.error);
setInterval(() => watchGuide().catch(console.error), 20000);
document.addEventListener('visibilitychange', () => watchGuide().catch(console.error));
if (android?.alarming?.()) {
    window.alarmRings();
}
setTimeout(() => watchUpdates().catch(console.error), 3000);
// The new list is seen at the next opening of the screen, so tiles do not move under the finger.
stationList.ready.then(() => new Promise((resolve) => setTimeout(resolve, 8000))).then(() => Date.now() - state.listed > 7 * DAY && refreshStations()).catch(console.error);
