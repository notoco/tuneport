'use strict';
// Records from the computer: a folder chosen by the user or dropped on the page. The files are only read here, nothing is sent anywhere.

const SOUNDS = /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav)$/i;
const COVERS = /^(cover|folder|front|album|okladka)\b.*\.(jpe?g|png|webp)$/i;
const TAG_LIMIT = 6_000_000; // a cover inside a file
const DEEPEST = 8;
let records = []; // {id, name, artist, cover, tracks: [{id, kind, name, place, record, file()}]}
let folderKept = null; // the folder of the last visit, waiting for a yes

// ---- the folder ----

// One small drawer in the browser: Chrome and Edge can keep a chosen folder, but not in localStorage.
function drawer(does) {
    return new Promise((resolve, reject) => {
        const opening = indexedDB.open('tuneport-web', 1);
        opening.onupgradeneeded = () => opening.result.createObjectStore('kept');
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
            const asked = does(opening.result.transaction('kept', 'readwrite').objectStore('kept'));
            asked.onsuccess = () => { resolve(asked.result); opening.result.close(); };
            asked.onerror = () => { reject(asked.error); opening.result.close(); };
        };
    });
}

// All files as [path, file()], whichever way the browser gives them.
async function walkHandle(folder, path = folder.name, found = [], depth = 0) {
    for await (const one of folder.values()) {
        if (one.kind === 'file') {
            found.push([path + '/' + one.name, () => one.getFile()]);
        } else if (depth < DEEPEST && !one.name.startsWith('.')) {
            await walkHandle(one, path + '/' + one.name, found, depth + 1);
        }
    }
    return found;
}

async function walkEntry(entry, path = '', found = [], depth = 0) {
    if (entry.isFile) {
        found.push([path + entry.name, () => new Promise((resolve, reject) => entry.file(resolve, reject))]);
    } else if (depth <= DEEPEST && !entry.name.startsWith('.')) {
        const reader = entry.createReader();
        for (let part; (part = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))).length;) {
            for (const one of part) {
                await walkEntry(one, path + entry.name + '/', found, depth + 1);
            }
        }
    }
    return found;
}

const inOrder = new Intl.Collator('pl', {numeric: true}).compare;

// Each folder with music is a record.
function sortRecords(files) {
    const folders = new Map();
    for (const [path, file] of files.sort(([one], [other]) => inOrder(one, other))) {
        const [, folder, name] = path.match(/^(?:(.*)\/)?([^/]*)$/);
        const record = folders.get(folder) || {id: 'disc ' + (folder || ''), name: (folder || t('Muzyka')).split('/').pop(), artist: '', cover: '', tracks: [], picture: null, read: false};
        folders.set(folder, record);
        if (SOUNDS.test(name)) {
            record.tracks.push({id: 'file ' + path, kind: 'track', name: name.replace(SOUNDS, '').replace(/^\d{1,3}[\s._-]+(?=\S)/, '').replaceAll('_', ' '), place: record.name, record: record.id, file});
        } else if (COVERS.test(name)) {
            record.picture ||= file;
        }
    }
    return [...folders.values()].filter(({tracks}) => tracks.length);
}

async function openFiles(files) {
    const found = sortRecords(files);
    if (!found.length) {
        toast(t('W tym katalogu nie ma muzyki'));
        return false;
    }
    if (current?.kind === 'track') {
        stop();
        current = null;
        among = [];
    }
    sources.track = null;
    records.forEach(({cover}) => cover && URL.revokeObjectURL(cover));
    records = found;
    drawRecords();
    openPart(shelf, shelfKey, true, 'disc', t('Płyty')); // just chosen, so it is what one wants to see
    show();
    // The names and covers come one after another, so a big folder does not stop the page.
    for (const record of found) {
        if (records !== found) {
            break;
        }
        await dressRecord(record).catch(console.error);
        drawRecord(record);
    }
    return true;
}

async function openFolder(folder) {
    if (await openFiles(await walkHandle(folder))) {
        folderKept = null;
        await drawer((kept) => kept.put(folder, 'folder')).catch(console.error);
        drawRecords();
    }
}

async function chooseFolder() {
    if (!window.showDirectoryPicker) {
        picker.click();
        return;
    }
    let folder;
    try {
        folder = await showDirectoryPicker({id: 'music', startIn: 'music'});
    } catch (error) {
        if (error.name === 'AbortError') {
            return; // closed without choosing
        }
        throw error;
    }
    await openFolder(folder);
}

async function forgetFolder() {
    if (current?.kind === 'track') {
        stop();
        current = null;
        among = [];
    }
    sources.track = null;
    records.forEach(({cover}) => cover && URL.revokeObjectURL(cover));
    records = [];
    folderKept = null;
    await drawer((kept) => kept.delete('folder')).catch(console.error);
    drawRecords();
    show();
}

// After a new visit Chrome opens the folder at once, or after one click, as the user has chosen there.
async function rememberFolder() {
    const folder = window.showDirectoryPicker && await drawer((kept) => kept.get('folder'));
    if (!folder) {
        return;
    }
    if (await folder.queryPermission({mode: 'read'}) === 'granted') {
        await openFolder(folder);
    } else {
        folderKept = folder;
        drawRecords();
    }
}

async function reopenFolder() {
    if (await folderKept.requestPermission({mode: 'read'}) === 'granted') {
        await openFolder(folderKept);
    }
}

const troubled = (does) => () => does().catch((error) => { console.error(error); toast(t('Nie udało się otworzyć katalogu')); });

function watchDrops() {
    const withFiles = ({dataTransfer}) => dataTransfer?.types.includes('Files');
    addEventListener('dragover', (event) => {
        if (withFiles(event)) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
        }
    });
    addEventListener('drop', (event) => {
        if (!withFiles(event)) {
            return;
        }
        event.preventDefault();
        // All has to be asked for at once: after the first wait the list is empty.
        const items = [...event.dataTransfer.items].filter(({kind}) => kind === 'file');
        const entries = items.map((item) => item.webkitGetAsEntry()).filter(Boolean);
        const kept = items.length === 1 && entries[0]?.isDirectory && items[0].getAsFileSystemHandle?.();
        troubled(async () => {
            const files = [];
            for (const entry of entries) {
                await walkEntry(entry, '', files);
            }
            if (await openFiles(files)) {
                folderKept = null;
                // To open it again at the next visit; the music does not wait for it, as the answer may never come.
                kept && kept.then((folder) => drawer((place) => place.put(folder, 'folder'))).catch(console.error);
                drawRecords();
            }
        })();
    });
}

// ---- what the files say of themselves: ID3 of mp3 ----

const TAGS = {TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album', TRCK: 'number', TRK: 'number', APIC: 'cover', PIC: 'cover'};

function tagText(bytes) {
    // What calls itself Latin-1 was in Poland mostly written in Windows-1250.
    const text = new TextDecoder(['windows-1250', 'utf-16', 'utf-16be', 'utf-8'][bytes[0]] || 'utf-8').decode(bytes.subarray(1));
    return text.split('\0')[0].trim();
}

function tagPicture(bytes, old) {
    const wide = bytes[0] === 1 || bytes[0] === 2;
    let at = old ? 4 : bytes.indexOf(0, 1) + 1;
    const type = old ? 'image/' + String.fromCharCode(...bytes.subarray(1, 4)).toLowerCase().replace('jpg', 'jpeg') : new TextDecoder().decode(bytes.subarray(1, at - 1));
    at++; // the kind of picture
    while (at < bytes.length && (bytes[at] || wide && bytes[at + 1])) {
        at += wide ? 2 : 1;
    }
    at += wide ? 2 : 1;
    return /^image\/(jpe?g|png|webp|gif)$/.test(type) && at < bytes.length ? new Blob([bytes.subarray(at)], {type}) : null;
}

async function tagsOf(file) {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    const found = {};
    if (head.length < 10 || String.fromCharCode(...head.subarray(0, 3)) !== 'ID3') {
        return found;
    }
    const [version, flags] = [head[3], head[5]];
    const plainSize = (bytes, at) => bytes[at] * 0x1000000 + (bytes[at + 1] << 16 | bytes[at + 2] << 8 | bytes[at + 3]);
    const softSize = (bytes, at) => bytes[at] << 21 | bytes[at + 1] << 14 | bytes[at + 2] << 7 | bytes[at + 3];
    let bytes = new Uint8Array(await file.slice(10, 10 + Math.min(TAG_LIMIT, softSize(head, 6))).arrayBuffer());
    if (flags & 0x80 && version < 4) {
        bytes = bytes.filter((byte, index) => byte || bytes[index - 1] !== 0xff);
    }
    const [letters, header] = version === 2 ? [3, 6] : [4, 10];
    let at = version > 2 && flags & 0x40 ? version === 4 ? softSize(bytes, 0) : plainSize(bytes, 0) + 4 : 0;
    while (at + header < bytes.length && bytes[at]) {
        const name = TAGS[String.fromCharCode(...bytes.subarray(at, at + letters))];
        const size = version === 2 ? bytes[at + 3] << 16 | bytes[at + 4] << 8 | bytes[at + 5] : version === 4 ? softSize(bytes, at + 4) : plainSize(bytes, at + 4);
        const from = at + header;
        at = from + size;
        if (name && size > 1 && at <= bytes.length) {
            const inside = bytes.subarray(from, at);
            found[name] ||= name === 'cover' ? tagPicture(inside, version === 2) : tagText(inside);
        }
    }
    return found;
}

// For a tile only the first file is read; the rest when the record is played.
async function dressRecord(record) {
    const first = await tagsOf(await record.tracks[0].file());
    record.name = first.album || record.name;
    record.artist = first.artist || '';
    const cover = first.cover || await record.picture?.();
    record.cover = cover ? URL.createObjectURL(cover) : '';
}

async function readTracks(record) {
    if (record.read) {
        return;
    }
    record.read = true;
    for (const track of record.tracks) {
        const {title, artist, album, number} = await tagsOf(await track.file()).catch(() => ({}));
        track.name = title || track.name;
        track.place = [artist, album || record.name].filter(Boolean).join(' – ');
        track.number = parseInt(number, 10) || 0;
    }
    if (record.tracks.every(({number}) => number) && new Set(record.tracks.map(({number}) => number)).size === record.tracks.length) {
        record.tracks.sort((one, other) => one.number - other.number);
    }
}

// ---- on the page ----

const picker = document.createElement('input'); // for browsers that cannot keep a folder
Object.assign(picker, {type: 'file', multiple: true, webkitdirectory: true});
picker.addEventListener('change', () => troubled(() => openFiles([...picker.files].map((file) => [file.webkitRelativePath || file.name, async () => file])))());

const discs = document.createElement('div');
const discKeys = document.createElement('div');

function recordTile(record) {
    const cover = make('span', {class: 'cover'}, record.cover ? make('img', {alt: '', draggable: false, src: record.cover}) : icon('disc'));
    return make('div', {class: 'tile', 'data-id': record.id}, make('button', {title: record.artist, onclick: () => playRecord(record)}, cover, make('span', {class: 'name'}, record.name)));
}

function drawRecord(record) {
    const old = [...discs.children].find(({dataset}) => dataset.id === record.id);
    old?.replaceWith(recordTile(record));
    show();
}

function drawRecords() {
    const key = (sign, name, does) => make('button', {class: 'chip', onclick: does}, icon(sign), name);
    discs.className = 'tiles';
    discKeys.className = 'chips';
    discs.replaceChildren(...records.map(recordTile));
    discKeys.replaceChildren(...[folderKept && key('disc', t('Otwórz katalog {}', folderKept.name), troubled(reopenFolder)),
        key('folder', records.length || folderKept ? t('Inny katalog') : t('Wybierz katalog z muzyką'), troubled(chooseFolder)),
        (records.length || folderKept) && key('x', t('Zapomnij katalog'), troubled(forgetFolder))].filter(Boolean));
}
