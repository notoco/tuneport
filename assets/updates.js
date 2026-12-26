'use strict';
// New versions: GitHub is asked once a day, and one tap downloads and installs the new one (Updates.java).

const RELEASES = 'https://api.github.com/repos/notoco/tuneport/releases?per_page=10';
let updateNews = null; // shows in the open sheet how the download goes

function newerThan(one, other) {
    const [a, b] = [one, other].map((text) => String(text).split('.').map(Number));
    const at = [0, 1, 2].find((index) => (a[index] || 0) !== (b[index] || 0));
    return at !== undefined && (a[at] || 0) > (b[at] || 0);
}

const newVersions = () => (state.update?.list || []).filter(({version, url}) => url && newerThan(version, android?.version() || '999'));

async function askForUpdates() {
    const all = JSON.parse(await fetchText(RELEASES));
    state.update = {at: Date.now(), list: all.filter((release) => !release.draft && !release.prerelease).map((release) => {
        const file = release.assets.find(({name}) => name.endsWith('.apk'));
        return {version: release.tag_name.replace(/^v/, ''), notes: release.body || '', url: file?.browser_download_url, size: file?.size};
    })};
    save();
}

const notesOf = ({notes}) => make('ul', {class: 'notes'}, notes.split(/\r?\n/).filter((line) => line.trim()).map((line) => make('li', {}, line.replace(/^\s*[-*]\s+/, ''))));

function updateSheet() {
    const fresh = newVersions();
    const list = fresh.length ? fresh : state.update?.list.slice(0, 5) || [];
    const told = make('p', {class: 'soft small', role: 'status'}, (player.playing ? 'Dźwięk umilknie, a Tuneport' : 'Tuneport') + ' się zamknie. Potem otwórz go jeszcze raz.');
    const start = fresh.length ? make('button', {class: 'button', onclick: () => {
        start.disabled = true;
        told.textContent = 'Pobieram…';
        updateNews = (news) => {
            const percent = Number(news);
            told.textContent = news === 'ask' ? 'Android pyta o zgodę.' : news === 'stopped' ? 'Przerwane, zostaje obecna wersja.' : news === 'failed' ? 'Nie udało się. Zostaje obecna wersja.'
                : percent < 100 ? `Pobieram… ${percent}%` : 'Instaluję. Ochrona Google Play może zapytać o zgodę. Gdy Tuneport się zamknie, otwórz go jeszcze raz.';
            start.disabled = !['stopped', 'failed'].includes(news);
        };
        android.update(fresh[0].url);
    }}, 'Aktualizuj' + (fresh[0].size ? ` (${(fresh[0].size / 1e6).toFixed(1).replace('.', ',')} MB)` : '')) : '';
    openSheet(fresh.length ? 'Jest wersja ' + fresh[0].version : 'Co nowego', start && make('div', {class: 'updating'}, start, told),
        list.length ? list.map((release) => [fresh.length === 1 ? '' : make('h3', {}, release.version), notesOf(release)]) : make('p', {class: 'soft'}, 'Nie udało się zapytać GitHuba. Spróbuj, gdy będzie sieć.'));
}

window.updateTold = (news) => updateNews?.(news);

// The settings: a tap asks at once.
function updateButton() {
    const text = () => newVersions().length ? 'Jest wersja ' + newVersions()[0].version : state.update ? 'Masz najnowszą wersję' : 'Lista zmian w kolejnych wersjach';
    const label = make('span', {class: 'soft small block'}, text());
    return make('button', {class: 'choice', onclick: async () => {
        label.textContent = 'Sprawdzam…';
        await askForUpdates().catch(console.error);
        label.textContent = text();
        updateSheet();
    }}, make('span', {class: 'grow'}, 'Co nowego i aktualizacja', label), icon('chevron-right'));
}

async function watchUpdates() {
    const version = android?.version();
    if (!version) {
        return;
    }
    const before = state.version;
    if (before !== version) {
        state.version = version;
        save();
    }
    const asked = state.options.updates && Date.now() - (state.update?.at || 0) > DAY;
    if (asked) {
        await askForUpdates();
    }
    if (asked && newVersions().length) {
        toast('Jest wersja ' + newVersions()[0].version, 'Zobacz', updateSheet);
    } else if (before && newerThan(version, before)) {
        toast('Tuneport ma już wersję ' + version, 'Co nowego', updateSheet);
    }
}
