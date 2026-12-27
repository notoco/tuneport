'use strict';
// The user's own stations: an address of a stream or of a playlist (m3u, pls), kept in state.own.

const MINE = 'own'; // their category
const MOST = 300; // from one playlist
const LINKS = /\s*\(#\d+[^)]*\)\s*/; // "SomaFM (#1 128k)": many addresses of one station

const ownStation = (name, urls, id) => ({id: id || 'own:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, logo: '', logos: [], cats: [MINE], urls});
// Servers tell whole sentences: "Groove Salad: a nicely chilled plate of ambient beats".
const shortName = (name) => name.replace(/https?:\S+/g, '').replace(/^SomaFM: |[\s:–-]+$/g, '').replace(/^(.{3,}?): .{25,}$/, '$1').slice(0, 60).trim();
const isStation = (one) => Boolean(one?.id && one.name && Array.isArray(one.urls) && one.urls.length && one.urls.every((url) => typeof url === 'string' && isUrl(url)));
// They stand after all others, so they are found by the search, in the car and in favorites as any station.
const withOwn = (all) => [...all.filter((station) => !station.cats.includes(MINE)), ...state.own];

function setOwn(list) {
    state.own = list;
    stationList.all = withOwn(stationList.all);
    updateFavorites();
    save();
}

// [{name, url}] of an m3u or pls file.
function readList(text) {
    const found = [];
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    if (/^\[playlist\]/i.test(text.trim())) {
        const told = Object.fromEntries(lines.map((line) => line.split(/=(.*)/s)).map(([key, value]) => [key.trim().toLowerCase(), (value || '').trim()]));
        for (let number = 1; told['file' + number]; number++) {
            found.push({name: told['title' + number] || '', url: told['file' + number]});
        }
    } else {
        let name = '';
        for (const line of lines) {
            if (/^#EXTINF/i.test(line)) {
                name = line.replace(/^#EXTINF:(?:[^,"]|"[^"]*")*,?/i, '').trim();
            } else if (line && !line.startsWith('#')) {
                found.push({name, url: line});
                name = '';
            }
        }
    }
    return found.filter(({url}) => isUrl(url)).slice(0, MOST);
}

// Asks the address what it is: {stations: [{name, urls}]}. Throws words for the user.
async function askStream(url) {
    const reply = await fetch('/stream?url=' + encodeURIComponent(url));
    if (!reply.ok) {
        throw new Error(await reply.text());
    }
    const told = await reply.json();
    if (!told.list) {
        return [{name: told.name, urls: [url]}];
    }
    const byName = new Map();
    for (const {name, url: one} of readList(told.list)) {
        const key = name.replace(LINKS, '').trim();
        byName.set(key, {name: key, urls: [...byName.get(key)?.urls || [], one].slice(0, 5)});
    }
    if (!byName.size) {
        throw new Error(t('Na tej liście nie ma adresów stacji.'));
    }
    return [...byName.values()];
}

function ownSheet(station, address = '') {
    const name = make('input', {type: 'text', placeholder: t('Nazwa, może zostać pusta'), 'aria-label': t('Nazwa stacji'), enterkeyhint: 'go', value: station?.name || '', maxlength: 80});
    const url = make('input', {type: 'url', placeholder: 'https://…', 'aria-label': t('Adres strumienia albo listy m3u lub pls'), value: station?.urls[0] || address, enterkeyhint: 'go', autocapitalize: 'off', autocomplete: 'off', spellcheck: false});
    const told = make('p', {class: 'soft small', role: 'status'}, t('Adres strumienia albo listy m3u lub pls.'));
    const keep = (found) => {
        const byUser = name.value.trim();
        const fresh = found.map((one) => ownStation(found.length === 1 && byUser || shortName(one.name) || new URL(one.urls[0]).hostname, one.urls, found.length === 1 ? station?.id : ''));
        setOwn(station ? [...state.own.flatMap((one) => one.id === station.id ? fresh : [one])] : [...state.own, ...fresh]);
        state.category = MINE;
        save();
        closeSheet(() => {
            go('#/radio');
            route();
            toast(fresh.length > 1 ? t('Dodane stacje: {}', fresh.length) : t(station ? 'Zmieniona: {}' : 'Dodana: {}', fresh[0].name));
        });
    };
    const anyway = make('button', {type: 'button', class: 'button quiet wide', hidden: true, onclick: () => keep([{name: '', urls: [url.value.trim()]}])}, t('Zapisz mimo to'));
    const send = make('button', {class: 'button wide'}, station ? t('Sprawdź i zapisz') : t('Sprawdź i dodaj'));
    const form = make('form', {class: 'own', onsubmit: async (event) => {
        event.preventDefault();
        let text = url.value.trim();
        if (text && !/^\w+:\/\//.test(text)) {
            url.value = text = 'http://' + text;
        }
        anyway.hidden = true;
        if (!isUrl(text)) {
            told.textContent = t('Wpisz adres, na przykład https://radio.pl/stream.mp3');
            url.focus();
            return;
        }
        send.disabled = true;
        told.textContent = t('Sprawdzam…');
        try {
            const found = await askStream(text);
            if (form.isConnected) {
                keep(found);
            }
        } catch (error) {
            told.textContent = error.message;
            anyway.hidden = false;
        }
        send.disabled = false;
    }}, station ? name : '', url, told, send, anyway); // a new one gets its name from the server
    openSheet(station ? t('Zmień stację') : t('Własna stacja'), form);
    if (!url.value) {
        url.focus();
    }
}

function dropOwn(station) {
    const before = {own: state.own, favorites: state.favorites};
    state.favorites = state.favorites.filter((one) => one.id !== station.id);
    setOwn(state.own.filter((one) => one.id !== station.id));
    route();
    toast(t('Usunięta: {}', station.name), t('Cofnij'), () => {
        state.favorites = before.favorites;
        setOwn(before.own);
        route();
    });
}
