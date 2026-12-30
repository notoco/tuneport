'use strict';
// Reminders of programmes and the radio alarm clock (Alarms.java wakes the phone). Both are options, and a TV has none: it shows no notifications.

const LOUD = 60; // %
const WEEK = [t('pn'), t('wt'), t('śr'), t('cz'), t('pt'), t('sb'), t('nd')];
const freshStation = (station) => ({...stationList.all.find((one) => one.id === station.id) || station, kind: 'radio'});
const mayRemind = () => Boolean(android?.alarms && !onTv && state.options.guide && state.options.remind);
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
    if (android.alarmTurnedOff?.()) {
        alarm.on = false;
        save();
    }
    if (alarm.on && !alarm.days.length && alarm.once <= now) {
        alarm.on = false; // it was for one time
        save();
    }
    if (state.reminders.some(({from}) => from <= now)) {
        state.reminders = state.reminders.filter(({from}) => from > now);
        save();
    }
    const [hour, minute] = alarm.time.split(':').map(Number);
    const list = mayRemind() ? state.reminders.map(({station, from, to, title, how}) => ({kind: how === 'record' && !state.options.recording ? 'tell' : how, at: from, to, title, item: freshStation(station)})) : [];
    if (alarm.on && alarm.station) {
        list.push({kind: 'alarm', level: alarm.level ?? LOUD, note: alarm.note !== false, screen: alarm.screen !== false, item: freshStation(alarm.station), ...alarm.days.length ? {hour, minute, days: alarm.days} : {at: alarm.once}});
    }
    android.alarms(JSON.stringify(list));
}

// The notification has a key that turns the alarm off.
window.lookAtAlarm = () => {
    const was = state.options.alarm.on;
    tellAlarms();
    if (was && !state.options.alarm.on) {
        window.alarmChanged?.();
    }
};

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

// Taken by Taping.java as it comes; a station sent in pieces (HLS) cannot be.
const mayTape = (station) => state.options.recording && freshStation(station).urls.some((url) => !url.includes('.m3u8'));

function reminderSheet(station, {from, to, title}) {
    const set = (how) => () => {
        const keep = () => {
            state.reminders = [...state.reminders.filter((one) => one !== reminderOf(station, from)), ...how ? [{station, from, to, title, how}] : []];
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
        make('span', {class: 'grow'}, label, under(about)), how === value ? icon('check') : '');
    openSheet(title, make('p', {class: 'soft'}, station.name + ', ' + new Date(from).toLocaleString(LOCALE, {weekday: 'long', hour: '2-digit', minute: '2-digit'})),
        option('tell', 'bell', t('Przypomnij'), t('Powiadomienie 2 minuty wcześniej')), option('play', 'radio', t('Włącz wtedy tę stację'), t('Zagra sama, także zamiast tego, co wtedy gra')),
        mayTape(station) ? option('record', 'player-record', t('Nagraj'), t('Po cichu, od początku do końca. Zwykle około 60 MB na godzinę, także z danych komórkowych')) : '',
        how ? choice('trash', t('Usuń przypomnienie'), set('')) : '');
}

const alarmText = ({on, time, days, station}) => on && station ? [time.replace(/^0/, ''), days.length === 7 ? t('codziennie') : days.length ? WEEK.filter((name, index) => days.includes(index + 1)).join(', ') : t('jeden raz'), station.name].join(', ') : t('Wyłączony');

// When it rings next, or 0.
function nextRing({on, time, days, once}) {
    if (!on || !days.length) {
        return on ? once : 0;
    }
    const [hour, minute] = time.split(':').map(Number);
    for (let step = 0; step < 8; step++) {
        const when = new Date();
        when.setDate(when.getDate() + step);
        when.setHours(hour, minute, 0, 0);
        if (when > Date.now() && days.includes(when.getDay() || 7)) {
            return when.getTime();
        }
    }
    return 0;
}

function ringText(alarm) {
    const at = nextRing(alarm);
    if (!at) {
        return t('Wyłączony, nie zadzwoni.');
    }
    const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
    const minutes = Math.ceil((at - Date.now()) / 60000);
    const left = minutes < 60 ? minutes + ' min' : t('{} godz.', Math.floor(minutes / 60)) + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');
    return days === 0 ? t('Zadzwoni dzisiaj o {}, za {}.', hourOf(at), left) : days === 1 ? t('Zadzwoni jutro o {}, za {}.', hourOf(at), left)
        : t('Zadzwoni za kilka dni: {}, {}.', new Date(at).toLocaleDateString(LOCALE, {weekday: 'long'}), hourOf(at));
}

function alarmSheet(done) {
    const alarm = {...state.options.alarm};
    state.options.alarm = alarm;
    const change = (what) => {
        android.alarmTurnedOff?.(); // what was turned off before this is no more of any meaning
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
        window.alarmChanged();
    };
    // Who sets the hour, the days or the station wants to be woken.
    const set = (what) => {
        change(what);
        if (!alarm.on) {
            withNotes(() => change({on: true}));
        }
    };
    const rings = make('p', {class: 'rings', role: 'status'}, ringText(alarm));
    window.alarmChanged = () => {
        turned.checked = alarm.on;
        rings.textContent = ringText(alarm);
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
    const time = make('input', {type: 'time', 'aria-label': t('Godzina'), value: alarm.time, onchange: () => /^\d\d:\d\d$/.test(time.value) && set({time: time.value})});
    const days = make('div', {class: 'chips'});
    const paint = () => days.replaceChildren(...WEEK.map((name, index) => chip(name, alarm.days.includes(index + 1), () => {
        set({days: alarm.days.includes(index + 1) ? alarm.days.filter((day) => day !== index + 1) : [...alarm.days, index + 1].sort()});
        paint();
    })));
    paint();
    const loud = make('span', {});
    const showLoud = (level) => { loud.textContent = t('Głośność {}%', level); };
    showLoud(alarm.level ?? LOUD);
    const stations = new Map([alarm.station, currentItem()?.kind === 'radio' ? currentItem() : null, ...state.favorites].filter(Boolean).map((station) => [station.id, station]));
    // Android may have taken away the right to light the screen: then only the notification would come.
    const light = row(t('Brakuje zgody Androida'), t('Budzik na pełnym ekranie'), () => android.askLight());
    window.lightAsked = () => { light.hidden = alarm.screen === false || !android.mayLight || android.mayLight(); };
    window.lightAsked();
    openSheet(t('Budzik radiem'), rings, make('ul', {class: 'ticks'}, make('li', {}, make('label', {}, turned, make('span', {}, t('Włączony')))),
        make('li', {}, tickTile(t('Zapal ekran i pokaż LCD'), t('Także na zablokowanym telefonie. Bez tego tylko powiadomienie'), alarm.screen !== false, (screen) => { change({screen}); window.lightAsked(); })),
        make('li', {}, tickTile(t('Pokazuj, że jest ustawiony'), t('Ikonka na górnym pasku i ciche powiadomienie z klawiszem „Wyłącz”'), alarm.note !== false, (note) => change({note})))), light,
        make('div', {class: 'field alarm-time'}, time), days, make('p', {class: 'soft small'}, t('Bez wybranych dni zadzwoni jeden raz.')),
        row(t('Stacja'), alarm.station?.name || '', () => choose(t('Stacja budzika'), [...stations].map(([id, {name}]) => [id, name]), alarm.station.id, (id) => { set({station: stations.get(id)}); alarmSheet(done); })),
        make('label', {class: 'loud'}, loud, make('input', {type: 'range', min: 10, max: 100, step: 10, value: alarm.level ?? LOUD, oninput: (event) => showLoud(event.target.value), onchange: (event) => change({level: Number(event.target.value)})})),
        make('p', {class: 'soft small'}, t('Gra głośnością alarmu, także przy wyciszonym telefonie i ściszonej muzyce, i przez 20 sekund robi się coraz głośniejszy. Jeśli radio nie zagra w 40 sekund, zadzwoni zwykły dźwięk alarmu.')));
}

// From a backup: only what has the right form.
const cleanAlarm = (one) => ({...DEFAULTS.options.alarm, ...one && /^([01]\d|2[0-3]):[0-5]\d$/.test(one.time) && Array.isArray(one.days) && isStation(one.station)
    ? {on: one.on === true && one.days.length > 0, time: one.time, screen: one.screen !== false, note: one.note !== false, level: one.level >= 10 && one.level <= 100 ? Math.round(one.level) : LOUD, days: one.days.filter((day) => WEEK[day - 1]), station: one.station} : {}});
