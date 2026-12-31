'use strict';

const [view, tabs, now, sheet, shade, toastBox] = ['view', 'tabs', 'now', 'sheet', 'shade', 'toast'].map((id) => document.getElementById(id));
const android = window.App;
const onTv = Boolean(android?.tv?.()); // here, as the first screen may need it before remote.js is read
// The arrows of a remote are in use: also on a box that does not say it is a TV.
const byRemote = () => onTv || document.documentElement.classList.contains('framed');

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
// Tiles of the settings and of sheets: a name with a line under it, which may be a node changed later.
const under = (text) => make('span', {class: 'soft small block'}, text);
const row = (label, about, onclick, picture = 'chevron-right') => make('button', {class: 'choice', onclick}, make('span', {class: 'grow'}, label, about instanceof Node ? about : under(about)), icon(picture));
const tickTile = (label, about, checked, onchange) => make('label', {}, make('input', {type: 'checkbox', checked: Boolean(checked), onchange: (event) => onchange(event.target.checked)}), make('span', {}, label, under(about)));
const spinner = () => make('div', {class: 'spinner', role: 'status', 'aria-label': t('Wczytuję')});
const status = (picture, text, ...more) => make('div', {class: 'status'}, icon(picture), text, more.length ? make('div', {}, more) : '');
const go = (address) => {
    if (document.readyState === 'complete' || location.hash === address) {
        location.hash = address;
        return;
    }
    // Until the page has loaded a new hash takes the place of the last one, and then there is nothing to go back to.
    history.pushState(null, '', address);
    route();
};

let toastTimer;
function toast(text, label, action) {
    clearTimeout(toastTimer);
    if (screenName === 'zegar') { // nothing covers the display: it tells by itself, without the key
        toastBox.hidden = true;
        displayTells(text);
        return;
    }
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
    sources: {}, // what the tuner and the CD played before the other one took over
    listed: 0, // when the list of stations was downloaded
    covers: {}, // folder -> {at, found, query}: covers looked for in the net
    options: {country: 'PL', carVolume: 0, recording: true, meter: '', ampGlow: 'red', badge: true, badgeLook: '', androidKeys: false, plainShell: '', shell: '', quality: {}, pane: '', tapeKey: false, theme: 'tower', accent: 'green', size: 1, stations: 1, records: 1, folder: '', hidden: [], covers: true, language: '', light: false, level: false, songCovers: true, shuffle: false, repeat: 0, sound: [0, 0, 0, 0, 0, 0, 0], glow: 'turquoise', timeLeft: false, timeShift: false, stock: false, lag: false, resume: false, laser: false, guide: false, guideAbout: true, remind: false, alarm: {on: false, time: '07:00', days: [], once: 0, station: null, screen: true, level: 60, note: true}, updates: true, car: ['', ''], wholeAfter: 30, whole: 'zegar', phoneKey: false, map: '', wayBack: '', wayBackLook: 'lcd', wayBackSong: false, wayBackKey: true, wayBackHide: '', lcdOnLock: '', front: false},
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
    return {...DEFAULTS, ...saved, covers: {...saved.covers}, options: readOptions(saved.options)};
}

// Up to 2.14 the player had an analyser of its own, and an amplifier always had needles.
function readOptions({spectrum, ...options} = {}) {
    if (spectrum !== undefined) {
        options.meter = spectrum === '' ? 'off' : options.theme !== 'amp' && {dots: 'dots', bars: 'lines', mirror: 'mirror', vu: 'needles'}[spectrum] || options.meter || '';
    }
    return {...DEFAULTS.options, ...options};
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
            stations: {stations: stationList.all, cats: [...state.own.length ? [[MINE, t('Własne')]] : [], ...CATEGORIES.map(([id, name]) => [id, name])]},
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
    sheet.replaceChildren(make('div', {class: 'top'}, make('h2', {}, title), iconButton('x', t('Zamknij'), () => closeSheet())));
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
    const list = choices.map(([value, label]) => make('button', {
        class: value === current ? 'choice on' : 'choice', onclick: () => closeSheet(() => onchoose(value)),
    }, make('span', {class: 'grow'}, label), value === current ? icon('check') : ''));
    const find = choices.length > 20 && make('input', {type: 'search', placeholder: t('Szukaj'), 'aria-label': t('Szukaj'), oninput: () => {
        const words = plain(find.value.trim());
        list.forEach((one) => { one.hidden = !plain(one.textContent).includes(words); });
    }});
    openSheet(title, find ? make('div', {class: 'field'}, icon('search'), find) : '', list);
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

// The tuner, the CD and the tape each remember where they were left, for the keys beside the display.
function leaveSource(next) {
    const item = currentItem();
    if (item && sourceOf(item) !== next) {
        state.sources[sourceOf(item)] = {...state.last, position: item.kind === 'track' ? position() : 0};
    }
}

function switchSource(kind) {
    if (sourceOf(currentItem()) === kind) {
        if (!player.playing) {
            toggle();
        }
        return;
    }
    const left = state.sources[kind];
    if (left?.items?.[left.index] && sourceOf(left.items[left.index]) === kind) {
        // After the app was closed only Java knows the place in the song.
        const item = left.items[left.index];
        const place = kind !== 'radio' && !left.position ? placeIn(item.folder) : null;
        start(left.items, left.index, place?.id === item.id ? place.position : left.position);
    } else if (kind === 'tape') {
        if (!records && (!android || android.musicAllowed())) {
            readMusic();
        }
        const tapes = records?.get(TAPES)?.items;
        if (tapes) {
            start(tapes, tapes.length - 1); // the newest
        } else {
            toast(t('Nie ma jeszcze nagrań. Czerwony klawisz nagrywa radio.'));
        }
    } else if (kind === 'track') {
        skipDisc(1); // nothing was played yet: the first record
    } else if (state.favorites.length || stationList.all.length) {
        playStation(state.favorites[0] || stationList.all[0], stationList.all);
    }
}

function start(items, index, position = 0, reach = 100) {
    // Long lists are cut: next and previous need only the neighbours.
    const from = Math.max(0, index - reach);
    const before = currentItem();
    leaveSource(sourceOf(items[index]));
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
            leaveSource(sourceOf(chosen.items.find((item) => item.id === told.id)));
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

const playButton = () => make('button', {class: player.waiting && player.playing ? 'play waiting' : 'play', 'aria-label': player.playing ? t('Pauza') : t('Graj'), onclick: toggle}, icon(player.playing ? 'player-pause' : 'player-play'));

function muteButton() {
    const label = player.muted ? t('Włącz dźwięk') : t('Wycisz');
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

let taped = null; // {can, time: ms or -1, ended: how many}

function readTape() {
    const [can, time, ended, kept] = JSON.parse(android?.recorded() || '[false,-1,0,false]');
    const before = taped;
    taped = {can, time, ended};
    if (before && ended > before.ended) {
        records = null;
        if (kept) {
            toast(t('Nagranie zapisane'), t('Pokaż'), () => go('#/plyta/' + encodeURIComponent(TAPES)));
        } else {
            toast(t('Nagranie się nie udało'));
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
    if (currentItem()?.kind !== 'radio' || !(on || taped?.can && state.options.recording)) {
        return '';
    }
    const node = iconButton(on ? 'player-stop' : 'player-record', on ? t('Zakończ nagrywanie') : t('Nagrywaj'), () => { android?.record(!on); setTimeout(readTape, 150); }, on ? 'tape on' : 'tape');
    add(node, make('span', {class: 'time'}, on ? clock(taped.time) : ''));
    return node;
}

function skipButton(step) {
    const node = iconButton(step > 0 ? 'player-skip-forward' : 'player-skip-back', step > 0 ? t('Następny') : t('Poprzedni'), () => skip(step), step > 0 ? 'after' : 'before');
    node.disabled = !hasNeighbour(step);
    return node;
}

// The second line: the song a station gives, or the artist.
function underTitle(item) {
    if (player.id === item.id && player.error) {
        return item.kind === 'radio' ? t('Stacja nie odpowiada') : t('Nie udało się odtworzyć pliku');
    }
    if (player.id === item.id && player.playing && player.waiting) {
        return t('Łączę…');
    }
    if (item.kind !== 'radio') {
        return [item.artist, item.when].filter(Boolean).join(', ');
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
        const quality = item.kind === 'radio' ? qualityKey(freshStation(item)) : '';
        now.replaceChildren(quality && spectrumStyle() ? make('div', {class: 'meter'}, spectrumNode(), quality) : spectrumNode(), quality && !spectrumStyle() ? quality : '',
            make('button', {class: 'what', 'aria-label': t('Pokaż odtwarzacz: {}', item.name), onclick: () => go('#/gra')}, playingPicture(item),
                make('span', {class: 'grow words'}, make('span', {class: 'cut rolls'}, item.name), make('span', {class: 'cut soft small rolls'}, underTitle(item) || (item.kind === 'radio' ? t('Radio') : item.album)))),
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
    const [image, label] = name === 'shuffle' ? ['arrows-shuffle', options.shuffle ? t('Losowo') : t('Po kolei')]
        : [['repeat', t('Bez powtarzania')], ['repeat-once', t('Powtarzaj utwór')], ['repeat', t('Powtarzaj wszystko')]][options.repeat];
    return iconButton(image, label, () => {
        options[name] = name === 'shuffle' ? !options.shuffle : {0: 2, 2: 1, 1: 0}[options.repeat];
        save();
        tellOptions();
        drawPlayer();
        drawKeys();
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
    const told = android && player.id && currentItem()?.kind === 'radio' ? JSON.parse(android.shifted() || 'null') : null;
    shifted = state.options.timeShift || told?.[0] ? told : null; // switched off, it still has to lead back to the live sound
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
    return make('div', {class: 'seek shift'}, make('input', {type: 'range', min: -Math.max(back, 1000), max: 0, value: -behind, 'aria-label': t('Cofnięcie radia'),
        oninput: (event) => { seeking = true; paintShift(-event.target.value); },
        onchange: (event) => { seeking = false; shiftTo(-event.target.value); }}),
    make('span', {}, behind ? '−' + clock(behind) : ''), make('button', {class: behind ? 'live' : 'live on', onclick: () => shifted?.[0] && shiftTo(0)}, behind ? t('Wróć na żywo') : t('Na żywo')));
}

function paintShift(behind) {
    const bar = view.querySelector('.shift');
    bar.children[1].textContent = behind >= 1000 ? '−' + clock(behind) : '';
    bar.children[2].textContent = behind >= 1000 ? t('Wróć na żywo') : t('Na żywo');
    bar.children[2].classList.toggle('on', behind < 1000);
}

function jumpButton(back) {
    const node = iconButton(back ? 'rewind-backward-30' : 'rewind-forward-30', back ? t('Cofnij o 30 sekund') : t('Do przodu o 30 sekund'),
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
        make('input', {type: 'range', min: 0, max: Math.round(player.duration), value: position(), 'aria-label': t('Miejsce w utworze'),
            oninput: (event) => { seeking = true; event.target.nextSibling.textContent = clock(event.target.value); },
            onchange: (event) => {
                seeking = false;
                seekTo(Number(event.target.value));
            }}), make('span', {}, clock(position())), make('span', {}, clock(player.duration))) : radio ? shiftBar() : '';
    document.getElementById('quiet').replaceChildren(muteButton());
    const {level, shuffle, repeat} = state.options;
    // Seen only in the look of a hi-fi tower.
    const lamps = [['Tuner', radio], ['Music', !radio], ['EQ', soundNow().some(Boolean)], ['Level', level], ['Shuf', !radio && shuffle], ['Rep', !radio && repeat], ['Mute', player.muted]];
    const tape = tapeButton();
    // The whole display is the key to the clock: easy to hit in a car.
    const side = make('div', {class: 'side'}, make('div', {class: 'screen', onclick: (event) => event.target.closest('button') || go('#/zegar')},
        make('div', {class: 'lamps', 'aria-hidden': 'true'}, lamps.map(([name, lit]) => make('span', {class: lit ? 'lit' : ''}, name))),
        spectrumNode(), make('h1', {class: 'rolls'}, item.name), make('div', {class: 'songline'}, make('p', {class: player.id === item.id && player.error ? 'song wrong rolls' : 'song soft rolls'}, underTitle(item)), radio && songNow() ? likeButton(player.song, item.name) : '', radio ? qualityKey(freshStation(item)) : ''), radio ? airButton(item) : ''),
        bar, make('div', {class: 'controls'}, radio ? shifted ? jumpButton(true) : '' : modeButton('shuffle'), skipButton(-1), playButton(), skipButton(1), radio ? shifted ? jumpButton(false) : '' : modeButton('repeat'), tape));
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

// The keys are never cut: on an upright phone the cover takes what the display and the keys leave, and where even that is too little, these are made smaller.
function fitCover(node) {
    const side = node.querySelector('.side');
    const {paddingTop, paddingBottom, rowGap} = getComputedStyle(node);
    const room = innerHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
    side.style.zoom = '';
    const left = room - parseFloat(rowGap) - side.offsetHeight;
    node.style.setProperty('--left', Math.max(96, left) + 'px');
    const most = lying.matches ? room : room - parseFloat(rowGap) - 96;
    side.style.zoom = side.offsetHeight > most ? most / side.offsetHeight : '';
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

const spectrumStyle = () => ({bars: 'tower', lines: 'bars', dots: 'dots', mirror: 'mirror', needles: 'vu', 'needles-night': 'vu'})[meterNow()] || '';
const TONES = 28; // as in Spectrum.java
const ROWS = 7;
const spectrumCanvas = make('canvas', {class: 'spectrum', role: 'img', 'aria-label': t('Analizator widma'), onclick: () => screenName !== 'gra' && go('#/gra')});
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
    spectrumCanvas.className = 'spectrum ' + spectrumStyle().replace('mirror', 'tower mirror');
    return spectrumCanvas;
}

// As on the hi-fi towers of the nineties: glowing segments, red at the top, and the highest one hangs for a moment before it falls.
function drawTower(pen, width, height, time, passed, color) {
    const [glowing, dark, hot, cold] = ['--lit', '--unlit', '--hot', '--cold'].map(color);
    const tall = spectrumCanvas.clientHeight;
    const rows = tall < SMALL ? 5 : tall < 56 ? 9 : tall < 100 ? 14 : 20;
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
            const place = [across * (index + .09), height - down * (row + .82), across * .82, down * .64];
            pen.fillStyle = row >= rows - red ? cold : dark;
            pen.fillRect(...place);
            pen.globalAlpha = fading('tower' + index + ',' + row, on, passed);
            pen.fillStyle = row >= rows - red ? hot : glowing;
            pen.fillRect(...place);
            pen.globalAlpha = 1;
        }
    });
}

// Needles as in the amplifiers of the seventies: they swing after the sound with a weight of their own.
const needles = [{at: 0, speed: 0}, {at: 0, speed: 0}];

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

// In the plain looks the dark glass is lit in the accent, as on the LCD, and what is not lit is the same colour, only dark.
let glassLit = ['']; // the accent of the app, and how it shines on the dark glass

function glassColors(color) {
    if (['tower', 'amp'].includes(state.options.theme)) {
        return color;
    }
    const chosen = document.documentElement.dataset.accent || '-';
    if (glassLit[0] !== chosen) {
        Object.assign(spectrumCanvas.dataset, {theme: 'dark', accent: chosen});
        glassLit = [chosen, getComputedStyle(spectrumCanvas).getPropertyValue('--accent').trim()];
    }
    const accent = glassLit[1];
    const unlit = '#' + (accent.match(/[\da-f]{2}/gi) || []).map((part) => Math.round(parseInt(part, 16) * .16).toString(16).padStart(2, '0')).join('');
    return (name) => ({'--lit': accent, '--unlit': unlit, '--song': '#e9efe8'})[name] || color(name);
}

const spectrumLook = () => [meterNow(), screenName, spectrumCanvas.clientWidth, document.documentElement.className, ...Object.values(document.documentElement.dataset)].join();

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
    const color = glassColors((name) => colors.getPropertyValue(name));
    const accent = colors.getPropertyValue('--accent');
    const pale = colors.getPropertyValue('--line');
    const pen = spectrumCanvas.getContext('2d');
    pen.clearRect(0, 0, width, height);
    if (style === 'vu') {
        drawNeedles(pen, width, height, sharp, color, false, wideMeter() === 'needles-night');
    }
    if (style === 'tower' || style === 'mirror') {
        const edge = Math.round((clientHeight < 56 ? 4 : 8) * sharp);
        pen.save();
        pen.translate(edge, edge);
        const [wide, tall] = [width - 2 * edge, height - 2 * edge];
        const shade = (name) => color({dim: '--unlit', print: '--song'}[name] || name);
        if (style === 'tower') {
            drawTower(pen, wide, tall, time, passed, color);
        } else if (state.options.theme === 'amp') {
            drawDiodes(pen, wide, tall, shade, clientHeight < 56 ? 0 : tall * .07, time, passed, clientHeight >= 90);
        } else {
            drawMirror(pen, wide, tall, shade, time, passed);
        }
        pen.restore();
    }
    if (style === 'dots' || style === 'bars') {
        const glass = state.options.theme === 'amp'; // the only style with a dark player and a dark accent
        drawPlain(pen, width, height, glass ? color('--lit') : accent, glass ? color('--unlit') : pale, clientHeight < SMALL ? 4 : ROWS, style === 'dots', time, passed);
    }
    spectrumCanvas.dataset.drawn = spectrumLook();
}

// ---- equalizer ----

const LOUDEST = 10; // dB
const BANDS = ['60', '150', '400', '1k', t('2,4k'), '6k', '15k']; // Hz, as in Equalizer.java
const FLAT = [0, 0, 0, 0, 0, 0, 0];
const SOUNDS = [[t('Bez zmian'), FLAT], [t('Więcej basu'), [6, 5, 2, 0, 0, 0, 0]], [t('Więcej góry'), [0, 0, 0, 0, 2, 4, 6]], [t('Bas i góra'), [6, 4, 0, -2, 0, 3, 5]],
    [t('Rock'), [5, 3, -1, -2, 1, 3, 4]], [t('Mowa'), [-8, -4, 0, 3, 4, 2, 0]], [t('Łagodnie'), [0, 0, 0, 0, -1, -4, -6]]];

// A copy made by hand could hold anything.
function soundNow() {
    const {sound} = state.options;
    return Array.isArray(sound) && sound.length === BANDS.length && sound.every((value) => Number.isInteger(value) && Math.abs(value) <= LOUDEST) ? sound : FLAT;
}

const soundName = () => SOUNDS.find(([, sound]) => sound.join() === soundNow().join())?.[0] ?? t('Własny');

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
        const range = make('input', {type: 'range', min: -LOUDEST, max: LOUDEST, step: 1, 'aria-label': hertz.replace('k', t(' tys.')) + ' Hz',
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
    openSheet(t('Korektor dźwięku'), chips, bands, make('p', {class: 'soft small'}, t('Z lewej bas, z prawej góra. Wartości w dB.')));
}

function drawNow(node) {
    if (!currentItem()) {
        go('#/radio');
        return;
    }
    add(node, make('header', {class: 'head'}, iconButton('chevron-down', t('Wstecz'), goBack), make('span', {class: 'grow'}), make('span', {class: 'corner'}, make('span', {id: 'like'}), make('span', {id: 'quiet'}), iconButton('microphone-2', t('Tekst piosenki'), () => { lyricsShown = !lyricsShown; drawPlayer(); }, 'words-on'), iconButton('maximize', t('LCD na pełnym ekranie'), () => go('#/zegar')), iconButton('adjustments-horizontal', t('Korektor dźwięku'), () => soundSheet()), gear())), make('div', {class: 'player'}));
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

const EDITION = 5;
const stationList = {all: [], ready: null};

async function loadStations() {
    try {
        stationList.all = JSON.parse(localStorage.getItem('stations')) || [];
    } catch (error) {
        console.error(error);
    }
    // A new edition of the app may bring a better list than the one downloaded before. It has only Polish stations.
    const {country} = state.options;
    const strange = (stationList.all[0]?.country || 'PL') !== country; // the choice came from a backup
    if (!stationList.all.length || strange || country === 'PL' && state.edition !== EDITION) {
        stationList.all = await (await fetch('stations.json')).json();
        localStorage.removeItem('stations');
        updateFavorites();
        state.edition = EDITION;
        state.listed = country === 'PL' ? state.listed : 0; // so the right list is downloaded soon
        save();
    }
    stationList.all = withOwn(stationList.all).map((station) => tuned(station, state.options));
}

// Their addresses change; the user's order stays.
function updateFavorites() {
    stationList.all = withOwn(stationList.all).map((station) => tuned(station, state.options));
    const byId = new Map(stationList.all.map((station) => [station.id, station]));
    state.favorites = state.favorites.map((station) => byId.has(station.id) ? {...byId.get(station.id), kind: 'radio'} : station);
}
stationList.ready = loadStations();

// After a change of the quality: what is known, what is liked and what plays get the right addresses.
function tuneAll() {
    const tune = (station) => tuned(station, state.options);
    updateFavorites();
    state.favorites = state.favorites.map(tune);
    if (state.last) {
        state.last.items = state.last.items.map((item) => item.kind === 'radio' ? tune(freshStation(item)) : item);
    }
    save();
    tellAlarms();
}

// Beside the song, and only when there is something to choose from: a frame as on the display, with the kind of the sound.
function qualityKey(station) {
    if (!station.kinds) {
        return '';
    }
    const [rate, codec] = station.kinds.find((kind) => kindName(kind) === state.options.quality?.[station.id]) || [];
    return make('button', {class: 'quality', title: t('Jakość stacji'), 'aria-label': t('Jakość stacji'), onclick: () => qualitySheet(station)}, make('b', {}, codec === undefined ? 'AUTO' : codec, rate ? make('span', {}, rate) : ''));
}

function qualitySheet(item) {
    const {quality} = state.options;
    choose(t('Jakość stacji'), [['', 'Auto'], ...item.kinds.map((kind) => [kindName(kind), kindName(kind)])], quality?.[item.id] || '', (value) => {
        const {[item.id]: old, ...others} = quality || {};
        state.options.quality = value ? {...others, [item.id]: value} : others;
        tuneAll();
        resume(0);
        toast(value || 'Auto');
    });
}
tellCar(5000);

async function refreshStations(country = state.options.country) {
    const fresh = await (country === 'PL' ? downloadStations() : countryStations(country, fetchText, false));
    if (fresh.length < (country === 'PL' ? 300 : 10)) {
        throw new Error('za krótka lista');
    }
    if (country !== state.options.country) {
        state.options.country = country;
        state.category = '';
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
        toast(t('Usunięto z ulubionych'), t('Cofnij'), () => { state.favorites = before; save(); route(); });
    } else {
        state.favorites = [...state.favorites, {...station, kind: 'radio'}];
        toast(t('Dodano do ulubionych'));
    }
    save();
}

function heart(station) {
    const node = iconButton('heart', '', () => { toggleFavorite(station); paint(); if (screenName === 'ulubione') { route(); } });
    const paint = () => {
        node.classList.toggle('loved', isFavorite(station.id));
        node.title = isFavorite(station.id) ? t('Usuń z ulubionych') : t('Dodaj do ulubionych');
        node.setAttribute('aria-label', node.title);
    };
    paint();
    return node;
}

// A favorite plays among favorites, so "next" on the headphones goes through them.
function playStation(station, among) {
    const all = isFavorite(station.id) ? state.favorites : among;
    const list = all.some((one) => one.id === station.id) ? all : [station]; // the list may be newer than what is on the screen
    start(list.map((one) => ({...one, kind: 'radio'})), list.findIndex((one) => one.id === station.id));
}

function stationTile(station, among) {
    const node = make('div', {class: station.id === currentItem()?.id ? 'tile on' : 'tile', 'data-id': station.id},
        make('button', {onclick: () => playStation(station, among)}, picture(station), make('span', {class: 'name'}, station.name, station.place ? make('span', {class: 'soft block'}, station.place) : ''), airLine(station)),
        guideCorner(station), heart(station));
    return withMenu(node, station);
}

// What a tile and a row do when they are held.
function withMenu(node, station) {
    node.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        if (byRemote() && !state.held) {
            state.held = true; // it is known now, see remote.js
            save();
        }
        if (byRemote() || !pinch && screenName !== 'ulubione' && station.cats?.includes(MINE)) {
            stationSheet(station);
        }
    });
    return node;
}

// Only for what a tile has no key for: changing an own station, and with a remote, where nothing can be dragged, the order of favorites.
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
        byRemote() && hasGuide(station) ? choice('calendar-time', t('Program stacji'), () => guideSheet(station)) : '',
        byRemote() && !state.options.guide && !station.country && !station.id.startsWith('url:') ? choice('calendar-time', t('Włącz program radiowy'), () => closeSheet(() => go('#/ustawienia/program'))) : '',
        byRemote() && choice('heart', place >= 0 ? t('Usuń z ulubionych') : t('Dodaj do ulubionych'), () => closeSheet(() => { toggleFavorite(station); route(); })),
        byRemote() && place > 0 ? choice('arrow-up', t('Przesuń wcześniej'), move(-1)) : '',
        byRemote() && place >= 0 && place < state.favorites.length - 1 ? choice('arrow-down', t('Przesuń dalej'), move(1)) : '',
        station.cats?.includes(MINE) ? [choice('pencil', t('Zmień nazwę lub adres'), () => ownSheet(station)), choice('trash', t('Usuń stację'), () => closeSheet(() => dropOwn(station)))] : '');
}

// What was searched for is mostly to be kept, so each found station has its heart, whatever the size of the tiles.
const stationRow = (station, among) => withMenu(make('li', {class: station.id === currentItem()?.id ? 'on' : '', 'data-id': station.id},
    make('button', {class: 'track', onclick: () => playStation(station, among)}, picture(station), make('span', {class: 'grow'}, station.name, station.place ? under(station.place) : '', airLine(station))), guideCorner(station), heart(station)), station);

// Tiles come in portions as the list is scrolled. A screen drawn again has as many as before, or it would jump to its top.
const drawnTiles = new Map(); // address of a screen -> how many
function tileGrid(list, rows = false) {
    const grid = rows ? make('ul', {class: 'list stations'}) : make('div', {class: 'tiles'});
    const end = make('div');
    let shown = 0;
    const more = (count = 90) => {
        add(grid, list.slice(shown, shown + count).map((station) => rows ? stationRow(station, list) : stationTile(station, list)));
        shown += count;
        drawnTiles.set(address, shown);
    };
    more(Math.max(90, drawnTiles.get(address) || 0));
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

const gear = () => {
    const node = iconButton('settings', t('Ustawienia'), () => go('#/ustawienia'), 'gear');
    markGear(node);
    return node;
};
const topLine = (title, ...buttons) => make('header', {class: 'head'}, make('h1', {}, title), buttons, gear());
const underLine = (title, ...buttons) => make('header', {class: 'head'}, iconButton('arrow-left', t('Wstecz'), goBack), make('h1', {class: 'cut'}, title), buttons);
const searchButton = () => iconButton('search', t('Szukaj stacji'), () => go('#/szukaj'));

function drawFavorites(node) {
    add(node, topLine(t('Ulubione'), searchButton()), state.favorites.length ? tileGrid(state.favorites)
        : status('heart', t('Serduszko na kafelku stacji doda ją tutaj.'), wideButton('radio', t('Wybierz stacje'), () => go('#/radio'))));
}

async function drawRadio(node) {
    const body = make('div', {}, spinner());
    const chips = make('div', {class: 'chips line'});
    add(node, topLine(t('Radio'), iconButton('history', t('Co leciało'), () => go('#/piosenki')), iconButton('plus', t('Dodaj własną stację'), () => ownSheet()), searchButton()), chips, body);
    await stationList.ready;
    if (state.category === MINE && !state.own.length) {
        state.category = '';
    }
    const paint = () => {
        const scrolled = chips.scrollLeft;
        chips.replaceChildren(...[['', t('Popularne'), 'trending-up'], ...state.own.length ? [[MINE, t('Własne'), 'link']] : [], ...CATEGORIES.filter(([id]) => stationList.all.some((station) => station.cats.includes(id)))].map(([id, label, image]) => chip(label, state.category === id, () => {
            state.category = id;
            save();
            drawnTiles.delete(address);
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
let abroad = {text: '', list: []}; // what was found in the whole world, kept for the way back

async function drawSearch(node) {
    const found = make('div');
    const input = make('input', {type: 'search', placeholder: t('Nazwa stacji lub adres strumienia'), 'aria-label': t('Szukaj stacji'), value: searched, enterkeyhint: 'search'});
    add(node, underLine(t('Szukaj stacji')), make('form', {class: 'field', onsubmit: (event) => { event.preventDefault(); input.blur(); }}, icon('search'), input), found);
    await stationList.ready;
    const worldList = () => [make('h2', {}, t('Cały świat')), ...abroad.list.length ? tileGrid(abroad.list, true) : [make('p', {class: 'soft'}, t('Nie ma takiej stacji.'))]];
    const world = async (text, button) => {
        const place = make('div', {}, spinner());
        button.replaceWith(place);
        try {
            abroad = {text, list: await searchWorld(text)};
            place.replaceChildren(...worldList());
        } catch (error) {
            const again = wideButton('refresh', t('Spróbuj ponownie'), () => world(text, place), 'quiet');
            place.replaceChildren(make('div', {class: 'status'}, t('Nie udało się przeszukać bazy stacji.'), make('div', {}, again)));
        }
    };
    const paint = () => {
        searched = input.value.trim();
        found.replaceChildren();
        if (isUrl(searched)) {
            const own = {id: 'url:' + searched, name: new URL(searched).hostname, logo: '', cats: [], urls: [searched]};
            add(found, make('h2', {}, t('Własny adres')), tileGrid([own], true), wideButton('plus', t('Dodaj do własnych stacji'), () => ownSheet(null, searched), 'quiet wide'));
        } else if (searched.length > 1) {
            const words = plain(searched).split(/\s+/);
            const list = stationList.all.filter((station) => words.every((word) => plain(station.name).includes(word)));
            const button = wideButton('world', t('Szukaj na całym świecie'), () => world(searched, button), 'quiet wide');
            add(found, list.length ? tileGrid(list, true) : make('p', {class: 'status'}, state.options.country === 'PL' ? t('Nie ma takiej polskiej stacji.') : t('Nie ma takiej stacji.')), abroad.text === searched ? worldList() : button);
        }
    };
    input.addEventListener('input', paint);
    paint();
    if (!searched) {
        input.focus();
    }
}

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
        toast(t('Usunięto z polubionych'), t('Cofnij'), () => { state.liked = before; save(); route(); });
    } else {
        state.liked = [{song, station, time: Date.now()}, ...before];
        toast(t('Dodano do polubionych piosenek'));
    }
    save();
}

function likeButton(song, station) {
    const node = iconButton('music-heart', '', () => { toggleLiked(song, station); paint(); });
    const paint = () => {
        node.classList.toggle('loved', isLiked(song));
        node.title = isLiked(song) ? t('Usuń z polubionych piosenek') : t('Polub piosenkę');
        node.setAttribute('aria-label', node.title);
    };
    paint();
    return node;
}

function songSheet(one) {
    const query = encodeURIComponent(one.song);
    const [artist, title] = halves(one.song);
    openSheet(one.song, make('p', {class: 'soft small'}, one.station),
        choice('microphone-2', t('Tekst piosenki'), () => {
            const place = make('div', {class: 'lyrics-sheet'}, spinner());
            openSheet(one.song, place);
            fillLyrics(place, {artist, title});
        }),
        choice('brand-youtube', t('Znajdź w YouTube'), () => closeSheet(() => android?.open('https://www.youtube.com/results?search_query=' + query))),
        choice('copy', t('Kopiuj tytuł'), () => closeSheet(() => { android?.copy(one.song); toast(t('Skopiowano')); })));
}

let likedOnly = false;

function drawSongs(node) {
    const songs = likedOnly ? state.liked : JSON.parse(android?.songs() || '[]');
    const clear = () => openSheet(t('Wyczyścić listę piosenek?'), wideButton('trash', t('Wyczyść'), () => closeSheet(() => { android?.clearSongs(); route(); }), 'wide'));
    add(node, underLine(t('Piosenki z radia'), songs.length && !likedOnly ? iconButton('trash', t('Wyczyść listę'), clear) : ''),
        make('div', {class: 'chips'}, chip(t('Co leciało'), !likedOnly, () => { likedOnly = false; route(); }, 'history'), chip(t('Polubione'), likedOnly, () => { likedOnly = true; route(); }, 'music-heart')));
    if (!songs.length) {
        add(node, likedOnly ? status('music-heart', t('Nutka z serduszkiem przy granej piosence zapisze ją tutaj.')) : status('history', t('Tu zobaczysz piosenki, które grały stacje. Nie każda stacja podaje tytuły.')));
        return;
    }
    let day = '';
    for (const one of songs) {
        const time = new Date(one.time);
        const its = time.toDateString();
        if (its !== day) {
            day = its;
            const ago = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(time).setHours(12, 0, 0, 0)) / DAY);
            add(node, make('h2', {}, ago === 0 ? t('Dzisiaj') : ago === 1 ? t('Wczoraj') : time.toLocaleDateString(LOCALE, {weekday: 'long', day: 'numeric', month: 'long'})), make('ul', {class: 'list'}));
        }
        add(node.lastChild, make('li', {}, make('button', {class: 'track', onclick: () => songSheet(one)}, make('span', {class: 'grow'}, one.song, under(one.station)),
            make('span', {class: 'soft'}, time.toLocaleTimeString(LOCALE, {hour: '2-digit', minute: '2-digit'}))), likeButton(one.song, one.station)));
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
    toast(t('Ukryto. Przywrócisz w ustawieniach'), t('Cofnij'), () => set(before));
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
    openSheet(record.name, make('p', {class: 'soft small'}, record.folder.slice(0, -1) || t('Pamięć telefonu')),
        choice('eye-off', t('Ukryj ten katalog'), hide(record.folder)),
        inside ? choice('eye-off', t('Ukryj razem z podkatalogami'), hide(record.folder + '*')) : '');
}

function hiddenSheet() {
    openSheet(t('Ukryte katalogi'), make('p', {class: 'soft small'}, t('Stuknij katalog, żeby znów był na liście.')), state.options.hidden.map((entry) => make('button', {class: 'choice', onclick: () => {
        state.options.hidden = state.options.hidden.filter((one) => one !== entry);
        records = null;
        save();
        closeSheet(() => { route(); toast(t('Katalog wrócił na listę')); });
    }}, make('span', {class: 'grow'}, entry.replace(/\/?\*?$/, '') || t('Pamięć telefonu'), entry.endsWith('*') ? under(t('z podkatalogami')) : ''), icon('eye'))));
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

// Recordings are named by their files, as Android does not read the names inside of AAC: "2026-12-26 12.29 ESKA ROCK - Maanam - Krakowski spleen.aac".
// After the station comes a song, a programme or nothing.
function nameTape(track) {
    const [, month, day, hour, minute, rest] = /^\d{4}-(\d\d)-(\d\d) (\d\d)\.(\d\d) (.+?)(?: \(\d+\))?\.\w+$/.exec(track.file) || [];
    if (rest) {
        const [station, name, ...title] = rest.split(' - ');
        track.title = title.join(' - ') || name || station;
        track.artist = title.length ? name : name ? station : '';
        track.when = `${Number(day)}.${month} ${Number(hour)}:${minute}`;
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
        const leaf = parts.at(-1) || t('Pamięć telefonu');
        record.name = /^(cd|dis[ck]|płyta) ?\d+$/i.test(leaf) && parts.length > 1 ? parts.at(-2) + ' – ' + leaf : leaf;
        record.artist = mostCommon(record.tracks.map((track) => track.artist));
        record.album = mostCommon(record.tracks.map((track) => track.album));
        record.tracks.sort((one, two) => one.number - two.number || natural.compare(one.file, two.file));
        record.items = record.tracks.map((track) => ({kind: 'track', id: 'track:' + track.id, track: track.id, name: tidy(track.title.replace(/^\d{1,2}[.\s_-]+(?=\p{L})/u, track.file.startsWith(track.title) ? '' : '$&')), artist: track.artist || (track.when ? '' : record.name), album: record.album || record.name,
            folder: record.folder, duration: track.duration, urls: [track.url], ...track.when && {when: track.when}}));
        delete record.tracks;
    }
    records = new Map([...records].sort(([, one], [, two]) => natural.compare(one.name, two.name)));
}

const askForMusic = () => status('folder', t('Tuneport potrzebuje zgody na odczyt muzyki z telefonu.'), wideButton('check', t('Zezwól'), () => android?.askMusic()));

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
    const input = make('input', {type: 'search', placeholder: t('Tytuł, wykonawca lub płyta'), 'aria-label': t('Szukaj muzyki'), value: musicSearched, enterkeyhint: 'search'});
    add(node, underLine(t('Szukaj muzyki')), make('form', {class: 'field', onsubmit: (event) => { event.preventDefault(); input.blur(); }}, icon('search'), input), found);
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
        add(found, albums.length ? [make('h2', {}, t('Płyty')), make('div', {class: 'tiles records'}, albums.map(recordTile))] : '',
            items.length ? [make('h2', {}, t('Utwory')), make('ul', {class: 'list'}, items.map((item, index) => make('li', {'data-id': item.id}, make('button', {class: 'track', onclick: () => start(items, index)},
                make('span', {class: 'grow'}, item.name, under([...new Set([item.artist, item.album])].filter(Boolean).join(' · '))), make('span', {class: 'soft'}, clock(item.duration))))))] : '',
            albums.length || items.length ? '' : make('p', {class: 'status'}, t('Nic nie pasuje.')));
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
    add(node, topLine(t('Muzyka'), ...(allowed ? [iconButton('arrows-shuffle', t('Cała muzyka losowo'), mixAll), iconButton('search', t('Szukaj muzyki'), () => go('#/znajdz'))] : [])));
    if (!allowed) {
        add(node, askForMusic());
        return;
    }
    if (!records) {
        readMusic();
    }
    add(node, records.size ? make('div', {class: 'tiles records'}, [...records.values()].map(recordTile))
        : status('music', state.options.hidden.length ? t('Nie ma nic do pokazania. Ukryte katalogi przywrócisz w ustawieniach.') : state.options.folder ? t('W wybranym katalogu nie ma muzyki. Zmienisz go w ustawieniach.') : t('Nie ma muzyki w telefonie. Wgraj ją np. do katalogu Music, każdą płytę w osobnym katalogu.')));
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
    add(node, underLine(t('Płyta'), iconButton('eye-off', t('Ukryj katalog'), () => recordSheet(record)), iconButton('photo-search', t('Zmień okładkę'), () => coverSheet(record))),
        make('div', {class: 'record'}, picture(record.items[0]), make('div', {}, make('h2', {}, record.name), make('div', {class: 'soft small'}, [record.artist, t('utwory: {}', record.items.length), Math.max(1, Math.round(length / 60000)) + ' min'].filter(Boolean).join(' · ')),
            make('div', {class: 'row'}, pictureButton('player-play', t('Graj'), () => startAll(record.items, false)), pictureButton('arrows-shuffle', t('Losowo'), () => startAll(record.items, true), 'quiet')))),
        again ? make('button', {class: 'choice', onclick: () => start(record.items, stopped, place.position)}, icon('history'),
            make('span', {class: 'grow'}, t('Wznów'), under(record.items[stopped].name + ', ' + clock(place.position)))) : '',
        make('ul', {class: 'list'}, record.items.map((item, index) => make('li', {'data-id': item.id}, make('button', {class: 'track', onclick: () => start(record.items, index)},
            make('span', {class: 'soft'}, String(index + 1)), make('span', {class: 'grow'}, item.name, item.when || item.artist !== record.artist && item.artist !== record.name ? under([item.artist, item.when].filter(Boolean).join(', ')) : ''),
            make('span', {class: 'soft'}, clock(item.duration))), folder === TAPES ? iconButton('trash', t('Usuń nagranie'), () => dropTape(item)) : ''))));
}

function dropTape(item) {
    openSheet(t('Usunąć nagranie?'), make('p', {}, item.name), wideButton('trash', t('Usuń'), () => closeSheet(() => {
        const gone = android?.removeRecording(item.track);
        records = null;
        route();
        toast(gone ? t('Nagranie usunięte') : t('Nie mogę go usunąć. Zrób to w aplikacji Pliki.'));
    }), 'wide'));
}

// The numbers on the display: the tracks of the record, or the favorite stations.
function calendarNow() {
    const item = currentItem();
    const list = item?.kind === 'track' ? records?.get(item.folder)?.items || state.last.items : state.favorites;
    return {count: list.length, at: list.findIndex((one) => one.id === item?.id)};
}

// The loudness of the phone, {step, steps}.
const volumeNow = () => JSON.parse(android?.volume?.() || 'null');

// The changer: the record before or after the one that plays, from its first track. Recordings are tapes, not records.
function skipDisc(step) {
    if (!records && (!android || android.musicAllowed())) {
        readMusic();
    }
    const all = [...records?.values() ?? []].filter(({folder}) => folder !== TAPES);
    if (!all.length) {
        go('#/muzyka');
        return;
    }
    const at = all.findIndex((record) => record.folder === currentItem()?.folder);
    start(all[at < 0 ? 0 : (at + step + all.length) % all.length].items, 0);
}

window.openEqualizer = () => soundSheet();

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
    if (event.touches.length !== 2 || drag || !pinched[screenName] || !view.querySelector('.tiles')) {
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

// ---- moving the favorites: a tile held for a moment goes with the finger, and stays where it is let go ----

const HOLD = 420; // ms
let holding = 0;
let held = null; // {x, y} of the finger waiting for the hold
let drag = null;
let droppedAt = 0;

const tilesNow = () => [...view.querySelectorAll('.tiles > .tile')];

function takeTile(tile, x, y) {
    android?.tick();
    // Places come from the layout, not from where a tile is seen while it moves.
    drag = {tile, x, y, left: x - (tile.offsetLeft - window.scrollX), top: y - (tile.offsetTop - window.scrollY)};
    tile.classList.add('dragged');
    view.classList.add('moving');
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
    droppedAt = Date.now();
    view.classList.remove('moving');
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
    if (screenName !== 'ulubione' || !tile) {
        return;
    }
    if (event.touches.length > 1) {
        if (drag) {
            dropTile();
        }
        return;
    }
    const [{clientX: x, clientY: y}] = event.touches;
    held = {x, y};
    holding = setTimeout(() => {
        if (pinch || !tile.isConnected) {
            return;
        }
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
// Letting a tile go is not pressing it.
view.addEventListener('click', (event) => {
    if (Date.now() - droppedAt < 400) {
        event.stopPropagation();
    }
}, true);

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
    const input = make('input', {type: 'search', value: coverQuery(record), 'aria-label': t('Wykonawca i tytuł'), enterkeyhint: 'search'});
    const look = async () => {
        found.replaceChildren(spinner());
        try {
            const list = await searchCovers(input.value);
            found.replaceChildren(list.length ? make('div', {class: 'tiles records'}, list.map((one) => make('div', {class: 'tile'}, make('button', {onclick: () => closeSheet(() => {
                android?.saveCover(record.folder, one.big);
                toast(t('Pobieram okładkę'));
            })}, make('span', {class: 'cover'}, icon('disc'), make('img', {alt: '', src: '/logo?url=' + encodeURIComponent(one.small)})), make('span', {class: 'name'}, one.album), make('span', {class: 'cut soft small'}, one.artist)))))
                : make('p', {class: 'status'}, t('Nic nie znalazłem. Zmień słowa powyżej.')));
        } catch (error) {
            found.replaceChildren(make('div', {class: 'status'}, t('Nie udało się poszukać okładki.'), make('div', {}, wideButton('refresh', t('Spróbuj ponownie'), look, 'quiet'))));
        }
    };
    openSheet(t('Okładka'), make('form', {class: 'field', onsubmit: (event) => { event.preventDefault(); input.blur(); look(); }}, icon('search'), input), found);
    look();
}

// ---- moving between screens ----

const SCREENS = {ulubione: drawFavorites, radio: drawRadio, muzyka: drawMusic, szukaj: drawSearch, plyta: drawRecord, gra: drawNow, piosenki: drawSongs, znajdz: drawMusicSearch, ustawienia: drawSettings, zegar: drawFullScreen, program: drawGuide};
const TABS = [['ulubione', 'heart', t('Ulubione')], ['radio', 'radio', t('Radio')], ['muzyka', 'music', t('Muzyka')], ['program', 'calendar-time', t('Program')]];
const scrolls = new Map(); // address -> place on the screen
let screenName = '';
let clockShown = false;
let address = '';

// The screen the app was opened with, e.g. the display in a car, has nothing of the app before it.
if (!history.state) {
    history.replaceState({first: true}, '');
}
const goBack = () => history.state?.first ? go('#/radio') : history.back();

// The display gives way to the player with the cover, wherever it was opened from.
let displayFrom = '';
function closeDisplay() {
    if (alarmOn) {
        return;
    }
    if (!currentItem() || displayFrom === '#/gra') {
        goBack();
        return;
    }
    history.replaceState(history.state, '', '#/gra'); // it may be the first one, with nothing before it
    route();
}

function route() {
    if (address) {
        scrolls.set(address, window.scrollY);
    }
    const before = address;
    address = location.hash;
    const [, name = '', rest = ''] = /^#\/([a-z]+)(?:\/(.+))?/.exec(address) || [];
    screenName = Object.hasOwn(SCREENS, name) ? name : 'radio';
    if (screenName !== 'zegar') {
        endAlarm();
    } else if (address !== before) {
        displayFrom = before;
    }
    if (address !== before && ['gra', 'zegar'].includes(screenName)) {
        toastBox.hidden = true; // it would cover the display
    }
    const node = make('div');
    view.replaceChildren(node);
    clearTimeout(holding);
    if (drag) {
        dropTile();
    }
    seeking = false;
    pinch = null;
    view.classList.toggle('tight', Boolean(pinched[screenName]) && tileSize(state.options[pinched[screenName]]) < TIGHT);
    const drawn = SCREENS[screenName](node, decodeURIComponent(rest));
    const active = {szukaj: 'radio', piosenki: 'radio', plyta: 'muzyka', znajdz: 'muzyka'}[screenName] || screenName;
    tabs.replaceChildren(...TABS.filter(([tab]) => tab !== 'program' || state.options.guide).map(([tab, image, label]) => make('button', {class: tab === active ? 'on' : '', 'aria-label': label, title: label, onclick: () => go('#/' + tab)}, icon(image))));
    // Before the player, which measures how much room there is.
    if (clockShown !== (screenName === 'zegar')) {
        clockShown = !clockShown;
        document.body.classList.toggle('clocked', clockShown);
        applyOptions();
        watchOver();
    }
    showPlayer();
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
    history.replaceState({first: true}, '', state.favorites.length ? '#/ulubione' : '#/radio');
}
if (sessionStorage.getItem('scroll')) { // after a change of the language
    scrolls.set(location.hash, Number(sessionStorage.getItem('scroll')));
    sessionStorage.removeItem('scroll');
}
route();
if (android?.inCar?.()) {
    window.carCame();
}
android?.speak?.(english ? 'en' : 'pl');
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
setInterval(() => document.hidden || watchUpdates().catch(console.error), 3600000);
document.addEventListener('visibilitychange', () => document.hidden || watchUpdates().catch(console.error));
// The new list is seen at the next opening of the screen, so tiles do not move under the finger.
stationList.ready.then(() => new Promise((resolve) => setTimeout(resolve, 8000))).then(() => Date.now() - state.listed > 7 * DAY && refreshStations()).catch(console.error);
