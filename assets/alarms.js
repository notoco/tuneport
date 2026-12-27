'use strict';
// Reminders of programmes and the radio alarm clock (Alarms.java wakes the phone). Both are options, and a TV has none: it shows no notifications.

const WEEK = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];
const freshStation = (station) => ({...stationList.all.find((one) => one.id === station.id) || station, kind: 'radio'});
const mayRemind = () => Boolean(android?.alarms && state.options.guide && state.options.remind);
const reminderOf = (station, from) => state.reminders.find((one) => one.station.id === station.id && one.from === from);

// Android asks once for the right to show notifications; then the page goes on.
function withNotes(then) {
    window.notesGiven = null;
    if (android.mayTell()) {
        then();
    } else {
        window.notesGiven = then;
    }
}

function tellAlarms() {
    if (!android?.alarms) {
        return;
    }
    const now = Date.now();
    const {alarm} = state.options;
    if (alarm.on && !alarm.days.length && alarm.once <= now) {
        alarm.on = false; // it was for one time
        save();
    }
    if (state.reminders.some(({from}) => from <= now)) {
        state.reminders = state.reminders.filter(({from}) => from > now);
        save();
    }
    const [hour, minute] = alarm.time.split(':').map(Number);
    const list = mayRemind() ? state.reminders.map(({station, from, title, how}) => ({kind: how, at: from, title, item: freshStation(station)})) : [];
    if (alarm.on && alarm.station) {
        list.push({kind: 'alarm', screen: alarm.screen !== false, item: freshStation(alarm.station), ...alarm.days.length ? {hour, minute, days: alarm.days} : {at: alarm.once}});
    }
    android.alarms(JSON.stringify(list));
}

// Opened by the alarm clock: the LCD has only the two answers, and leaving it locks the phone again.
let alarmOn = false;
window.alarmRings = () => {
    alarmOn = true;
    if (!sheet.hidden) {
        sheet.hidden = shade.hidden = true;
        document.body.style.overflow = '';
    }
    go('#/zegar');
    drawKeys();
};

const answerKey = (picture, label, later) => make('button', {onclick: () => {
    android.answerAlarm(later);
    endAlarm();
    drawKeys();
}}, icon(picture), label);

function endAlarm() {
    if (alarmOn) {
        alarmOn = false;
        android.alarmDone();
    }
}

function reminderSheet(station, {from, title}) {
    const set = (how) => () => {
        const keep = () => {
            state.reminders = [...state.reminders.filter((one) => one !== reminderOf(station, from)), ...how ? [{station, from, title, how}] : []];
            save();
            tellAlarms();
            guideSheet(station);
        };
        if (how) {
            withNotes(keep);
        } else {
            keep();
        }
    };
    const how = reminderOf(station, from)?.how;
    const option = (value, picture, label, about) => make('button', {class: how === value ? 'choice on' : 'choice', 'aria-pressed': String(how === value), onclick: set(value)}, icon(picture),
        make('span', {class: 'grow'}, label, make('span', {class: 'soft small block'}, about)), how === value ? icon('check') : '');
    openSheet(title, make('p', {class: 'soft'}, station.name + ', ' + new Date(from).toLocaleString('pl-PL', {weekday: 'long', hour: '2-digit', minute: '2-digit'})),
        option('tell', 'bell', 'Przypomnij', 'Powiadomienie 2 minuty wcześniej'), option('play', 'radio', 'Włącz wtedy tę stację', 'Zagra sama, także zamiast tego, co wtedy gra'),
        how ? choice('trash', 'Usuń przypomnienie', set('')) : '');
}

const alarmText = ({on, time, days, station}) => on && station ? [time.replace(/^0/, ''), days.length === 7 ? 'codziennie' : days.length ? WEEK.filter((name, index) => days.includes(index + 1)).join(', ') : 'jeden raz', station.name].join(', ') : 'Wyłączony';

function alarmSheet(done) {
    const alarm = {...state.options.alarm};
    state.options.alarm = alarm;
    const change = (what) => {
        Object.assign(alarm, what);
        const [hour, minute] = alarm.time.split(':').map(Number);
        const once = new Date();
        once.setHours(hour, minute, 0, 0);
        if (once <= Date.now()) {
            once.setDate(once.getDate() + 1);
        }
        alarm.once = once.getTime();
        save();
        tellAlarms();
        done();
    };
    alarm.station ||= state.favorites[0] || (currentItem()?.kind === 'radio' ? currentItem() : null) || stationList.all[0];
    const turned = make('input', {type: 'checkbox', checked: alarm.on, onchange: () => {
        if (!turned.checked) {
            change({on: false});
            return;
        }
        turned.checked = false;
        withNotes(() => { turned.checked = true; change({on: true}); });
    }});
    const time = make('input', {type: 'time', 'aria-label': 'Godzina', value: alarm.time, onchange: () => /^\d\d:\d\d$/.test(time.value) && change({time: time.value})});
    const days = make('div', {class: 'chips'});
    const paint = () => days.replaceChildren(...WEEK.map((name, index) => chip(name, alarm.days.includes(index + 1), () => {
        change({days: alarm.days.includes(index + 1) ? alarm.days.filter((day) => day !== index + 1) : [...alarm.days, index + 1].sort()});
        paint();
    })));
    paint();
    const stations = new Map([alarm.station, currentItem()?.kind === 'radio' ? currentItem() : null, ...state.favorites].filter(Boolean).map((station) => [station.id, station]));
    openSheet('Budzik radiem', make('ul', {class: 'ticks'}, make('li', {}, make('label', {}, turned, make('span', {}, 'Włączony'))),
        make('li', {}, make('label', {}, make('input', {type: 'checkbox', checked: alarm.screen !== false, onchange: (event) => change({screen: event.target.checked})}),
            make('span', {}, 'Zapal ekran i pokaż LCD', make('span', {class: 'soft small block'}, 'Także na zablokowanym telefonie. Bez tego tylko powiadomienie'))))),
        make('div', {class: 'field alarm-time'}, time), days, make('p', {class: 'soft small'}, 'Bez wybranych dni zadzwoni jeden raz.'),
        make('button', {class: 'choice', onclick: () => choose('Stacja budzika', [...stations].map(([id, {name}]) => [id, name]), alarm.station.id, (id) => { change({station: stations.get(id)}); alarmSheet(done); })},
            make('span', {class: 'grow'}, 'Stacja', make('span', {class: 'soft small block'}, alarm.station?.name || '')), icon('chevron-right')),
        make('p', {class: 'soft small'}, 'Gdy muzyka w telefonie jest ściszona, budzik ją podgłośni. Jeśli radio nie zagra w 40 sekund, zadzwoni zwykły dźwięk alarmu.'));
}

// From a backup: only what has the right form.
const cleanAlarm = (one) => ({...DEFAULTS.options.alarm, ...one && /^([01]\d|2[0-3]):[0-5]\d$/.test(one.time) && Array.isArray(one.days) && isStation(one.station)
    ? {on: one.on === true && one.days.length > 0, time: one.time, screen: one.screen !== false, days: one.days.filter((day) => WEEK[day - 1]), station: one.station} : {}});
