'use strict';
// Words of songs, from LRCLIB: over the cover in the player, line by line when the time of each is known, and in the list of songs.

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
        place.replaceChildren(make('div', {class: 'status'}, t('Nie udało się pobrać tekstu.'), make('div', {}, wideButton('refresh', t('Spróbuj ponownie'), () => { place.replaceChildren(spinner()); fillLyrics(place, song, follow); }, 'quiet'))));
        return;
    }
    if (!place.isConnected) {
        return;
    }
    if (!found) {
        // Its pages are for reading, not for programs, so it opens in the browser.
        const asked = [song.artist, song.title].map((text) => encodeURIComponent(text).replace(/%20/g, '+')).join();
        place.replaceChildren(status('microphone-2', t('Nie ma tekstu tej piosenki.'), wideButton('search', t('Szukaj na tekstowo.pl'), () => android?.open('https://www.tekstowo.pl/szukaj/' + asked), 'quiet')));
        return;
    }
    const lines = follow ? timed(found.timed) : [];
    const nodes = lines.length ? lines.map(({at, text}) => make('p', {onclick: () => { lyricsTouched = 0; seekTo(at); }}, text || '♪')) : found.plain.split('\n').map((line) => make('p', {}, line || '\u00a0'));
    place.replaceChildren(...nodes, make('p', {class: 'soft small'}, t('Tekst: lrclib.net')));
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
        place.replaceChildren(status('microphone-2', t('Stacja nie podaje teraz tytułu piosenki.')));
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
