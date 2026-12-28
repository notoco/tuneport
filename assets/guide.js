'use strict';
// What is on the air: an option. Guide.java downloads the programme of the stations once a day from epg.ovh and keeps today and tomorrow.

const guide = {at: 0, by: new Map(), asked: 0, busy: false};
const keyByName = new Map();

// A station is called one way in the guide and another in our list.
function guideKey(name) {
    if (!keyByName.has(name)) {
        const key = keyOf(tidyName(name));
        const known = KNOWN.find(([words]) => words.test(key));
        keyByName.set(name, (known ? plain(known[1]) : key).replace(/^polskie (radio )?(?!24)/, ''));
    }
    return keyByName.get(name);
}

// The source gives some stations the programme of another one. Nobody knows whose it is, so none of them has it, unless they are of one family (ESKA, ESKA Gorąca 20).
function doubtful(stations) {
    const wrong = new Set();
    const all = Object.entries(stations).map(([name, list]) => ({name, words: plain(name).split(/[^\p{L}\p{N}]+/u).filter((word) => !/^(radio|polskie|fm|)$/.test(word)), marks: new Set(list.map(([from, , title]) => from + title))}));
    all.forEach((one, index) => all.slice(index + 1).forEach((other) => {
        const [less, more] = one.marks.size < other.marks.size ? [one, other] : [other, one];
        if (less.marks.size > 4 && !one.words.some((word) => other.words.includes(word)) && [...less.marks].filter((mark) => more.marks.has(mark)).length > less.marks.size * .8) {
            wrong.add(one.name).add(other.name);
        }
    }));
    return wrong;
}

const guideText = (text) => text.replace(/&#(\d+);/g, (all, code) => code < 65536 ? String.fromCharCode(code) : all);

async function readGuide() {
    guide.asked = Date.now();
    guide.busy = true;
    try {
        if (screenName === 'program') {
            view.firstChild?.repaint?.();
        }
        await askGuide();
        tellCar(); // the widget shows it too
    } finally {
        guide.busy = false;
        if (screenName === 'program') {
            view.firstChild?.repaint?.();
        }
    }
}

async function askGuide(address = '/guide') { // the page on GitHub has a file instead
    const reply = await fetch(address, {cache: 'no-cache'});
    if (!reply.ok) {
        throw new Error(await reply.text());
    }
    const {at, stations} = await reply.json();
    const wrong = doubtful(stations);
    guide.at = at;
    guide.by = new Map(Object.entries(stations).filter(([name]) => !wrong.has(name)).map(([name, list]) => [guideKey(name),
        list.map(([from, to, title, about]) => ({from: from * 60000, to: to * 60000, title: guideText(title), about: guideText(about)}))]));
}

const programmeOf = (station) => state.options.guide && !station.country && guide.by.get(guideKey(station.name)) || [];
const onAir = (station, now = Date.now()) => programmeOf(station).find(({from, to}) => from <= now && now < to);
const hourOf = (time) => new Date(time).toLocaleTimeString(LOCALE, {hour: '2-digit', minute: '2-digit'});

// The line under the name on a tile.
const airLine = (station) => programmeOf(station).length ? make('span', {class: 'soft cut air', 'data-air': station.name}, onAir(station)?.title || '') : '';

// A key of its own on a tile and in a list.
function guideCorner(station) {
    if (!hasGuide(station)) {
        return '';
    }
    return iconButton('calendar-time', t('Program: {}', station.name), () => guideSheet(station), 'to-guide');
}

// In the player: how long the programme lasts and what is next; its title too, when the line above shows a song.
function airButton(station) {
    const list = programmeOf(station);
    if (!hasGuide(station)) {
        return '';
    }
    const now = onAir(station);
    const next = list.find(({from}) => from > Date.now());
    const text = now ? (underTitle(station) === now.title ? '' : now.title + ' ') + t('do {}', hourOf(now.to)) : next ? hourOf(next.from) + ' ' + next.title : t('Program stacji');
    return make('button', {class: 'air-now', 'aria-label': t('Program stacji: {}', text), onclick: () => guideSheet(station)}, icon('calendar-time'), make('span', {class: 'cut'}, text), icon('chevron-right'));
}

const hasGuide = (station) => programmeOf(station).some(({to}) => to > Date.now());

// On the LCD, next to recording.
const guideKeyButton = (station) => hasGuide(station) ? iconButton('calendar-time', t('Program stacji'), () => guideSheet(station)) : null;

// All stations with a programme: what is on now and next.
let guideOf = '';
function drawGuide(node) {
    const body = make('div', {id: 'on-air'});
    const chips = make('div', {class: 'chips'});
    add(node, topLine(t('Program'), searchButton()), chips, body);
    const paint = () => {
        const known = stationList.all.filter(hasGuide);
        const loved = known.filter(({id}) => isFavorite(id));
        const mine = guideOf !== 'all' && loved.length > 0;
        chips.replaceChildren(...loved.length ? [chip(t('Ulubione'), mine, () => { guideOf = ''; paint(); }, 'heart'), chip(t('Wszystkie'), !mine, () => { guideOf = 'all'; paint(); }, 'radio')] : []);
        body.replaceChildren(known.length ? make('ul', {class: 'list stations'}, (mine ? state.favorites.filter(hasGuide) : known).map(airRow))
            : guide.busy ? status('calendar-time', t('Pobieram program…')) : status('calendar-time', guide.at ? t('Na dziś nie ma już programu.') : t('Program jeszcze się nie pobrał.'), wideButton('refresh', t('Pobierz teraz'), () => {
                guide.at = guide.asked = 0;
                watchGuide().catch((error) => { console.error(error); toast(t('Nie udało się pobrać programu.')); });
            })));
    };
    node.repaint = paint;
    stationList.ready.then(paint);
}

function airRow(station) {
    const now = onAir(station);
    const next = programmeOf(station).find(({from}) => from > Date.now());
    return make('li', {class: station.id === currentItem()?.id ? 'on' : '', 'data-id': station.id}, make('button', {class: 'track', onclick: () => guideSheet(station)}, picture(station),
        make('span', {class: 'grow words'}, make('span', {class: 'cut soft small'}, station.name + (now ? ', ' + t('do {}', hourOf(now.to)) : '')), make('span', {class: 'cut'}, now?.title || t('Przerwa w programie')),
            next ? make('span', {class: 'cut soft small'}, hourOf(next.from) + ' ' + next.title) : '')));
}

function guideSheet(station) {
    const now = Date.now();
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const rest = programmeOf(station).filter(({to}) => to > now);
    const days = [[t('Dziś'), rest.filter(({from}) => from < tomorrow)], [t('Jutro'), rest.filter(({from}) => from >= tomorrow)]].filter(([, list]) => list.length);
    const here = station.id === currentItem()?.id && player.playing;
    openSheet([picture(station), station.name], here ? '' : wideButton('player-play', t('Włącz stację'), () => closeSheet(() => playStation(station, stationList.all)), 'wide'), days.map(([day, list]) => [make('h3', {}, day), make('ul', {class: 'programme'}, list.map(({from, to, title, about}) => {
        const row = [make('span', {class: 'time'}, hourOf(from)), make('span', {class: 'grow'}, title, from <= now ? under(t('Teraz, do {}', hourOf(to))) : '',
            state.options.guideAbout && about && about !== title ? under(about) : '')];
        const mark = mayRemind() && reminderOf(station, from);
        return make('li', {class: from <= now ? 'on' : ''}, mayRemind() && from > now ? make('button', {onclick: () => reminderSheet(station, {from, to, title})}, row, mark ? icon({tell: 'bell', record: 'player-record'}[mark.how] || 'radio') : '') : make('div', {}, row));
    }))]), days.length ? make('p', {class: 'soft small'}, t('Program: epg.ovh')) : make('p', {class: 'soft'}, t('Na dziś nie ma już programu.')));
}

function showAir() {
    document.querySelectorAll('[data-air]').forEach((node) => {
        const title = onAir({name: node.dataset.air})?.title || '';
        if (node.textContent !== title) {
            node.textContent = title;
        }
    });
}

let airShown = '';
async function watchGuide() {
    if (!state.options.guide || document.hidden) {
        return;
    }
    // After a failure it is asked again in an hour, not each minute.
    const old = Date.now() - guide.at > DAY;
    if (old && Date.now() - guide.asked > 3600000) {
        await readGuide();
        route();
    }
    showAir();
    const minute = Math.floor(Date.now() / 60000);
    if (screenName === 'program' && sheet.hidden && minute !== guide.drawn) {
        guide.drawn = minute;
        view.firstChild?.repaint?.();
    }
    const item = currentItem();
    const air = item?.kind === 'radio' ? onAir(item)?.title || '' : '';
    if (air !== airShown) {
        airShown = air;
        showPlayer();
    }
}
