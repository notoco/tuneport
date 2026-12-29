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

// A dot on the gear stays until the new version is installed.
function markGear(node) {
    const [fresh] = newVersions();
    node.classList.toggle('news', Boolean(fresh));
    node.setAttribute('aria-label', t('Ustawienia') + (fresh ? '. ' + t('Jest wersja {}', fresh.version) : ''));
}

async function askForUpdates() {
    const all = JSON.parse(await fetchText(RELEASES));
    state.update = {at: Date.now(), list: all.filter((release) => !release.draft && !release.prerelease).map((release) => {
        const file = release.assets.find(({name}) => name.endsWith('.apk'));
        return {version: release.tag_name.replace(/^v/, ''), notes: release.body || '', url: file?.browser_download_url, size: file?.size};
    })};
    save();
    document.querySelectorAll('.gear').forEach(markGear);
}

// In Polish, then after the line "English" in English; the oldest have no English.
const notesOf = ({notes}) => make('ul', {class: 'notes'}, (notes.split(/^#* *English *$/m)[english ? 1 : 0] || notes).split(/\r?\n/).filter((line) => line.trim()).map((line) => make('li', {}, line.replace(/^\s*[-*]\s+/, ''))));

function updateSheet() {
    const fresh = newVersions();
    const list = fresh.length ? fresh : state.update?.list.slice(0, 5) || [];
    const told = make('p', {class: 'soft small', role: 'status'}, player.playing ? t('Dźwięk umilknie, a Tuneport się zamknie. Potem otwórz go jeszcze raz.') : t('Tuneport się zamknie. Potem otwórz go jeszcze raz.'));
    const start = fresh.length ? make('button', {class: 'button', onclick: () => {
        start.disabled = true;
        told.textContent = t('Pobieram…');
        updateNews = (news) => {
            const percent = Number(news);
            told.textContent = news === 'ask' ? t('Android pyta o zgodę.') : news === 'stopped' ? t('Przerwane, zostaje obecna wersja.') : news === 'failed' ? t('Nie udało się. Zostaje obecna wersja.')
                : percent < 100 ? t('Pobieram… {}%', percent) : t('Instaluję. Ochrona Google Play może zapytać o zgodę. Gdy Tuneport się zamknie, otwórz go jeszcze raz.');
            start.disabled = !['stopped', 'failed'].includes(news);
        };
        android.update(fresh[0].url);
    }}, t('Aktualizuj') + (fresh[0].size ? ` (${(fresh[0].size / 1e6).toLocaleString(LOCALE, {maximumFractionDigits: 1})} MB)` : '')) : '';
    openSheet(fresh.length ? t('Jest wersja {}', fresh[0].version) : t('Co nowego'), start && make('div', {class: 'updating'}, start, told),
        list.length ? list.map((release) => [fresh.length === 1 ? '' : make('h3', {}, release.version), notesOf(release)]) : make('p', {class: 'soft'}, t('Nie udało się zapytać GitHuba. Spróbuj, gdy będzie sieć.')));
}

window.updateTold = (news) => updateNews?.(news);

// The settings: a tap asks at once.
function updateButton() {
    const text = () => newVersions().length ? t('Jest wersja {}', newVersions()[0].version) : state.update ? t('Masz najnowszą wersję') : t('Lista zmian w kolejnych wersjach');
    const label = under('');
    const show = () => {
        label.textContent = text();
        label.classList.toggle('fresh', newVersions().length > 0);
    };
    show();
    return row(t('Co nowego i aktualizacja'), label, async () => {
        label.textContent = t('Sprawdzam…');
        await askForUpdates().catch(console.error);
        show();
        updateSheet();
    });
}

// Once in a day of the calendar: at the start, at coming back to the app, and while it runs on.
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
    const asked = state.options.updates && new Date(state.update?.at || 0).toDateString() !== new Date().toDateString();
    if (asked) {
        await askForUpdates();
    }
    if (asked && newVersions().length) {
        toast(t('Jest wersja {}', newVersions()[0].version), t('Zobacz'), updateSheet);
    } else if (before && newerThan(version, before)) {
        toast(t('Tuneport ma już wersję {}', version), t('Co nowego'), updateSheet);
    }
}
