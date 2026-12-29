'use strict';
// The list of stations: Radio Browser (names, logos, popularity) joined with a playlist from GitHub, checked daily by its author.
// One station is often listed many times. The copies are not shown: their addresses are spares, used when the first one fails.

const SERVERS = ['de1', 'de2', 'fi1', 'all'].map((name) => `https://${name}.api.radio-browser.info`);
const GITHUB_LISTS = ['poland'].map((name) => `https://raw.githubusercontent.com/junguler/m3u-radio-music-playlists/main/%2Bchecked%2B/p/${name}.m3u`);
const SPARES = 5;

const plain = (text) => text.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

async function fetchText(address) {
    const reply = await fetch('/fetch?url=' + encodeURIComponent(address));
    if (!reply.ok) {
        throw new Error(await reply.text());
    }
    return reply.text();
}

async function radioBrowser(path, load = fetchText) {
    let last;
    for (const server of SERVERS) {
        try {
            return JSON.parse(await load(server + '/json/stations/' + path));
        } catch (error) {
            last = error;
        }
    }
    throw last;
}

// Stations known under many spellings: [pattern on the key, the one name, categories].
const KNOWN = [
    [/^rmf( krakow)?$/, 'RMF FM', 'pop'],
    [/^rmf maxx?( krakow)?$/, 'RMF MAXX', 'pop dance'],
    [/^rmf classic$/, 'RMF Classic', 'klasyka'],
    [/^rmf ?24$/, 'RMF24', 'info'],
    [/^(radia )?zet( \d)?$/, 'Radio ZET', 'pop'],
    [/^(chilli ?zet|zet chilli)$/, 'Chillizet', 'spokojne'],
    [/^anty ?radio$|^anty$/, 'Antyradio', 'rock'],
    [/^melo ?(radio)?$/, 'Meloradio', 'pop spokojne'],
    [/^eska( warszawa)?$/, 'Radio ESKA', 'pop dance'],
    [/^eska ?2$/, 'ESKA2', 'pop'],
    [/^eska ?rock$/, 'ESKA ROCK', 'rock'],
    [/^vox$/, 'VOX FM', 'disco'],
    [/^zlote ?przeboje( warszawa)?$/, 'Złote Przeboje', 'pop retro'],
    [/^pogoda( warszawa)?$/, 'Radio Pogoda', 'retro'],
    [/^rock$/, 'Rock Radio', 'rock'],
    [/^muzyczne$/, 'Muzyczne Radio', 'pop lokalne'],
    [/^tok ?(fm)?$/, 'TOK FM', 'info'],
    [/^(radio ?|r)?357$/, 'Radio 357', 'pop rock'],
    [/^nowy ?swiat$/, 'Radio Nowy Świat', 'pop rock'],
    [/^((polskie|mojepolskieradio|pr|radiowa|program) )*(1|i|jedynka|1 jedynka|jedynka 1)$|^program pierwszy polskiego radia$/, 'Polskie Radio Jedynka', 'info pop'],
    [/^((polskie|mojepolskieradio|pr|radiowa|program) )*(2|ii|dwojka|2 dwojka|dwojka 2)$|^dwojka polskie program 2$|^second classical$/, 'Polskie Radio Dwójka', 'klasyka'],
    [/^((polskie|mojepolskieradio|pr|radiowa|program) )*(3|iii|trojka|3 trojka|trojka 3)$/, 'Polskie Radio Trójka', 'pop rock'],
    [/^((polskie|mojepolskieradio|pr|radiowa|program) )*(4|iv|czworka|4 czworka|czworka 4|czworka program 4)$/, 'Polskie Radio Czwórka', 'pop dance'],
    [/^(polskie|pr) 24$|^mojepolskieradio polskieradio24$/, 'Polskie Radio 24', 'info'],
    [/^(polskie )?chopin$/, 'Polskie Radio Chopin', 'klasyka'],
    [/^((polskie|mojepolskieradio) )?dzieciom$/, 'Polskie Radio Dzieciom', 'dzieci'],
    [/^((polskie|pr) )?kierowcow$/, 'Polskie Radio Kierowców', 'pop rock'],
    [/^plus( warszawa)?$/, 'Radio Plus', 'pop retro'],
    [/^wnet$/, 'Radio Wnet', 'info'],
    [/^(tv )?republika$/, 'Radio Republika', 'info'],
    [/^maryja$/, 'Radio Maryja', 'religia'],
    [/^jasna gora$/, 'Radio Jasna Góra', 'religia'],
    [/^kolor$/, 'Radio Kolor', 'pop'],
    [/^muzo$/, 'Muzo.FM', 'rock'],
    [/^smoothjazz( com)?$/, 'SmoothJazz.com.pl', 'jazz spokojne'],
    [/^kampus$|^akademickie kampus$/, 'Radio Kampus', 'rock'],
    [/^krakow$/, 'Radio Kraków', 'lokalne'],
    [/^wroclaw$/, 'Radio Wrocław', 'lokalne'],
    [/^ram$/, 'Radio RAM', 'spokojne lokalne'],
];

const CATEGORIES = [
    ['pop', t('Pop'), 'music', /\b(pop|hits?|hity|top ?\d+|przeboje|adult contemporary|goraca|poplista)\b/],
    ['rock', t('Rock'), 'guitar-pick', /rock|metal|punk|grunge|alternat|\bindie\b/],
    ['dance', t('Taneczna'), 'flame', /dance|house|trance|techno|\bedm\b|electr|club|klub|party|impre[zs]|\bdj\b|dubstep|dnb|drum/],
    ['disco', t('Disco polo'), 'confetti', /disco ?polo|biesiad|szlagier|vixa|\bvox\b/],
    ['retro', t('Dawne lata'), 'history', /oldies|classic hits|retro|(19)?[6789]0'?s|lata \d0|zlote|nostalg|italo|eurodance|\b[6789]0\b/],
    ['spokojne', t('Spokojna'), 'leaf', /chill|relax|relaks|ambient|lounge|lo-?fi|ballad|smooth|spokoj|love/],
    ['jazz', t('Jazz i blues'), 'piano', /jazz|blues|soul|swing|funk/],
    ['klasyka', t('Poważna'), 'microphone-2', /classical|klasycz|chopin|opera|filmow|soundtrack|rmf classic\b(?! rock)/],
    ['hiphop', t('Hip-hop'), 'headphones', /hip ?-?hop|\brap\b|r'?n'?b|\btrap\b/],
    ['info', t('Informacje'), 'news', /\bnews\b|talk|informa|politics|publicyst|wiadomosci/],
    ['religia', t('Religijne'), 'cross', /cathol|christian|relig|katolick|jasna gora|maryja|\bvatican|watykan|worship/],
    ['dzieci', t('Dla dzieci'), 'mood-kid', /\bkids?\b|children|dzieci|bajk/],
    ['lokalne', t('Lokalne'), 'map-pin', /local|lokaln|regional|city radio|\b(krakow|warszawa|wroclaw|poznan|szczecin|gdansk|gdynia|lodz|katowice|slask|silesia|lublin|rzeszow|bialystok|torun|bydgoszcz|kielce|opole|olsztyn|zielona gora|rybnik|bielsko)\b/],
    ['swieta', t('Świąteczne'), 'christmas-tree', /christmas|swiat|swiet|koled|xmas/],
];

// "Radio RMF FM (128 kbps)" and "rmf" are one station: only what tells it apart is left.
function keyOf(name) {
    const text = plain(name).replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\brmf ?on\b[^a-z0-9]*(?=rmf)/, '').replace(/\brmf ?fm\b/g, 'rmf ')
        .replace(/\b\d{2,3}[.,]\d+( ?(fm|mhz))?\b/g, ' ').replace(/\b(\d+) ?(kbps|kbit|kb|k)\b/g, ' ').replace(/maxxx/g, 'maxx').replace(/\.(pl|fm|com|eu)\b/g, ' ');
    const words = text.split(/[^\p{L}\p{N}]+/u).filter((word) => word && !/^(radio|fm|am|pl|polska|poland|polish|online|live|stream|listen|hd|aac|mp3|ogg|hls|https?|www|no|na zywo|32|48|64|96|128|192|256|320)$/.test(word));
    return words.join(' ') || plain(name).trim();
}

// Names in the GitHub list drag descriptions behind them: "RMF Groove – Krakow – Lesser Poland Voivodeship – PL".
const tidyName = (name) => name.replace(/\s+/g, ' ').replace(/\s*(listen live|\((aac\+?|mp3|hls|\d+ ?k.*?)\))\s*$/i, '')
    .replace(/\s+[–-]\s+.*\b(poland|voivodeship.*|voivodesh.*|PL|PL-[A-Z]+)$/, '').replace(/\s+\d+ ?kbps$/i, '').replace(/^[\s_\-–.*]+|[\s_\-–|]+$/g, '');

// Two addresses of the same channel at the big broadcasters.
function channelOf(address) {
    const rmf = address.match(/(?:rmfstream\.pl|\/\/(?:195\.150\.20|217\.74\.72|31\.192\.216)\.\d+)(?::\d+)?\/([\w-]+)/);
    const eska = address.match(/smcdn\.pl(?::\d+)?\/(\d+)-/);
    const revma = address.match(/revma\.com\/(\w+)/);
    return rmf ? 'rmf:' + rmf[1].toLowerCase().replace(/^rmf_?|_/g, '') : eska ? 'eska:' + eska[1] : revma ? 'revma:' + revma[1] : address.replace(/^https?:\/\/|[?#].*$|[/;]+$/g, '');
}

// The broadcaster an address belongs to, if it is a big one.
const networkOf = (address) => /rmfstream|\/\/(195\.150\.20|217\.74\.72|31\.192\.216)\./.test(address) ? 'rmf' : /eurozet|radiostream\.pl/.test(address) ? 'zet' : /smcdn/.test(address) ? 'eska'
    : /polskieradio/.test(address) ? 'pr' : '';

const categoriesOf = (text) => CATEGORIES.filter(([, , , words]) => words.test(text)).map(([id]) => id);
const isUrl = (text) => /^https?:\/\/[^\s"']+$/.test(text);

// Icons of catalogues, hosting and shops, or empty squares, given as if they were the station's own.
const FOREIGN = /(\/\/radioi\.pl\/|\/\/([\w-]+\.)*facebook\.com\/|asurahosting\.com\/static\/|panelradiowy\.pl\/+(apple-touch-icon|images\/(playfacebook|appleicon))|faviconV2|impreska-volume|kujawy\.info\/.*favicon)/;
const fromBrowser = (entry) => ({name: entry.name, url: (entry.url_resolved || entry.url).trim(), logo: isUrl(entry.favicon) && !FOREIGN.test(entry.favicon) ? entry.favicon : '', tags: entry.tags,
    bitrate: entry.bitrate, codec: /^(unknown)?$/i.test(entry.codec || '') ? '' : entry.codec.split(',')[0], clicks: entry.clickcount, trusted: true, place: entry.country});

function readPlaylist(text) {
    const lines = text.split(/\r?\n/);
    return lines.flatMap((line, index) => line.startsWith('#EXTINF') && isUrl(lines[index + 1] || '')
        ? [{name: line.slice(line.indexOf(',') + 1), url: lines[index + 1], logo: '', tags: '', bitrate: 0, clicks: 0}] : []);
}

// The good ones first, and apart from them a light one for the phone's own network. HLS is left out of it: the player has to know it in advance.
function addressesOf(streams) {
    const urls = streams.sort((one, two) => one.poor - two.poor).slice(0, SPARES).map((stream) => stream.url);
    const [lightest] = streams.filter((stream) => stream.bitrate >= 24 && stream.bitrate <= 80 && !stream.url.includes('.m3u8')).sort((one, two) => one.bitrate - two.bitrate);
    // What the user may choose from: one address of each quality, the best first.
    const kinds = new Map();
    for (const {url, bitrate, codec} of [...streams].sort((one, two) => !one.bitrate - !two.bitrate)) {
        const rate = [32, 48, 56, 64, 96, 128, 160, 192, 224, 256, 320].find((usual) => Math.abs(usual - bitrate) <= 4) || bitrate; // 194 and 192 are one
        const family = codec.replace('+', '');
        // One of an unknown quality is worth a place only as another kind of sound.
        if (rate ? !kinds.has(family + rate) : family && ![...kinds.values()].some(([, other]) => other === family)) {
            kinds.set(family + rate, [rate, family, url]);
        }
    }
    return {...kinds.size > 1 && {kinds: [...kinds.values()].sort(([one], [two]) => two - one)}, urls, light: lightest && lightest.url !== urls[0] && !urls[0].includes('.m3u8') ? lightest.url : ''};
}

// Abroad anything is put in a name: kinds of files, slogans, signs that bring it to the top of a list.
const WASTE = '(?:\\d{2,4} ?k(?:bps|bits?|bit\\/s|b\\/s|b)?|(?:\\d{2,3} ?)?(?:mp3|aac\\+?)|m4a|he-?aac|opus|flac|ogg|hls|hq|hd|hi-?fi|\\d+p|official stream)';
function tidyForeign(name) {
    const text = name.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–_#.*|:0]*0 ?[RN]\s+[-–]\s+/, '').replace(/^[\s\-–_#*|:.]+/, '')
        .replace(new RegExp(`\\s*[(\\[](?:${WASTE}[\\s,.]*)+[)\\]]`, 'gi'), '').replace(new RegExp(`(?:[\\s\\-–,|]+${WASTE})+$`, 'i'), '').replace(/[\s\-–_*|:,]+$/, '');
    return text.length > 1 ? text : tidyName(name);
}
const withoutSlogan = (name) => name.split(/\s*(?:\|\|?|-+>|-{2,}|@ )\s*/)[0].replace(/^(.{3,}?)(?:\s+[-–]\s+|\s*:\s+)(?:\S+\s+){4,}\S+$/, '$1').replace(/[\s\-–_*|:,]+$/, '');

// The slogan stays where it tells apart the channels of one broadcaster.
function foreignNames(entries) {
    const full = entries.map((entry) => tidyForeign(entry.name));
    const channels = new Map();
    full.forEach((name) => {
        const brand = plain(withoutSlogan(name));
        channels.set(brand, (channels.get(brand) || new Set()).add(plain(name)));
    });
    return full.map((name) => {
        const short = withoutSlogan(name);
        return short.length > 1 && channels.get(plain(short)).size === 1 || name.length > 60 ? short : name;
    });
}
const sameWords = (one, two) => [one, two].map((name) => plain(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ')).reduce((first, second) => first === second);

function joinStations(entries, knownOnes = KNOWN) {
    const byKey = new Map();
    const channels = new Set();
    for (const entry of entries) {
        const name = tidyName(entry.name);
        if (!isUrl(entry.url) || name.length < 2 || name.length > 60 || /\.(m3u|pls)(\?|$)/.test(entry.url)) {
            continue;
        }
        const key = keyOf(name);
        const known = knownOnes.find(([words]) => words.test(key));
        let id = known ? plain(known[1]) : key;
        // Jazz FM and Jazz Radio of another country are two stations, unless they have one page.
        if (entry.site !== undefined && byKey.has(id) && !sameWords(byKey.get(id).name, name) && !(entry.site && byKey.get(id).site === entry.site)) {
            id = plain(name);
        }
        const channel = channelOf(entry.url);
        let station = byKey.get(id);
        if (!station) {
            // The same channel under another name, e.g. of a town.
            if (channels.has(channel)) {
                continue;
            }
            station = {id, site: entry.site, name: known ? known[1] : name, logos: new Set(), cats: new Set(known ? known[2].split(' ') : categoriesOf(plain(name + ' ' + entry.tags))), clicks: 0, streams: [], known: Boolean(known)};
            byKey.set(id, station);
        } else if (!station.known) {
            categoriesOf(plain(entry.tags)).forEach((cat) => station.cats.add(cat));
        }
        // Names in the lists are often wrong (Antyradio signed as RMF FM), so a spare has to prove it is the same station:
        // the same channel, or a Radio Browser entry from the same broadcaster.
        const first = station.streams[0];
        if (first && !station.streams.some((stream) => channelOf(stream.url) === channel) && !(entry.trusted && networkOf(entry.url) === networkOf(first.url))) {
            continue;
        }
        channels.add(channel);
        station.clicks += entry.clicks;
        if (entry.logo) {
            station.logos.add(entry.logo);
        }
        if (!station.streams.some((stream) => stream.url === entry.url)) {
            station.streams.push({url: entry.url, bitrate: entry.bitrate, codec: entry.codec || '', poor: entry.bitrate > 0 && entry.bitrate < 96});
        }
    }
    return [...byKey.values()].sort((one, two) => two.clicks - one.clicks).map((station) => ({
        id: station.id, name: station.name, logo: [...station.logos][0] || '', logos: [...station.logos].slice(1, 4), cats: CATEGORIES.map(([id]) => id).filter((id) => station.cats.has(id)),
        ...addressesOf(station.streams),
    }));
}

// The quality chosen for a station goes first, or else the best known one, and the other addresses stay as spares. It is kept by its name, as addresses change.
const kindName = ([bitrate, codec]) => [codec, bitrate && bitrate + ' kb/s'].filter(Boolean).join(', ');
function tuned(station, {quality}) {
    const {base = {urls: station.urls, light: station.light || ''}, ...rest} = station;
    const asked = station.kinds?.find((kind) => kindName(kind) === quality?.[station.id]);
    const [, , url] = asked || station.kinds?.[0][0] && station.kinds[0] || [];
    return url ? {...rest, base, urls: [url, ...base.urls.filter((one) => one !== url)], light: asked ? '' : base.light} : {...rest, ...base};
}

// Radio Browser is a must; without GitHub there are just fewer small stations.
// Logos found and checked by test/make-logos.py, as a third of the stations have none in the databases: {station: [address]}.
let extraLogos = null;

async function addLogos(stations) {
    extraLogos ||= await fetch('logos.json').then((reply) => reply.ok ? reply.json() : {}).catch(() => ({}));
    return stations.map((station) => {
        const [logo = '', ...logos] = new Set([...extraLogos[station.id] || [], station.logo, ...station.logos].filter(Boolean));
        return {...station, logo, logos: logos.slice(0, 3)};
    });
}

// Beginnings of addresses, without https://www., which stood in the lists but gave no sound in three tries on 29 December 2026: pages, errors, closed servers.
const DEAD = [
    'open.fm/stacje-muzyczne/',
    'eska.pl/',
    'getradio.reconv.pl/openfm?s=trap',
    'getradio.reconv.pl/rmfon?s=rmf-klasyka-polskiego-hip-hop',
    'hydroflask.us/',
    'mpc.my-control-panel.eu:8034/stream',
    'n-6-2.dcs.redcdn.pl/sc/o2/Eurozet/live/meloradio.livx?audio=5?t=1642403290286',
    'pldm.ml/radio.php?id=-1\\u0026url=http://www.eskago.pl/radio/disco-party',
    'radio.dangeru.us:8000/stream.ogg',
    'radiojar.com/g/404/',
    's3.slotex.pl:7332/stream/1/?sid=1',
    's3.slotex.pl:7580/stream/1/?sid=1',
    's5.radio.co/s3c0051f8f/listen',
    's7.radiohost.pl/panel/',
    'stream9.hosterion.pl/8024/stream',
    'technikum.mooo.com:4534/listen',
    'uk26freenew.listen2myradio.com:6800/;',
    'webfm.dk/',
    'xvibe.pl/stream.php'
];
const isDead = (url) => DEAD.some((start) => url.replace(/^https?:\/\/(www\.)?/, '').startsWith(start));

// The list made every third day by .github/workflows/stations.yml. Older versions of the app read it too, so its shape has to stay.
const READY = 'https://raw.githubusercontent.com/notoco/tuneport/main/assets/stations.json';

async function polishStations(wanted) {
    if (!wanted) {
        return downloadStations();
    }
    try {
        const ready = JSON.parse(await fetchText(READY));
        if (ready.length >= 300 && ready.every(({id, name, cats, logos, urls}) => id && name && cats && logos && urls.length)) {
            return ready;
        }
    } catch { /* made here then, as it was before */ }
    return downloadStations();
}

async function downloadStations() {
    const [browser, ...lists] = await Promise.all([
        radioBrowser('bycountrycodeexact/PL?hidebroken=true&order=clickcount&reverse=true'),
        ...GITHUB_LISTS.map((address) => fetchText(address).then(readPlaylist).catch(() => [])),
    ]);
    return addLogos(joinStations([...browser.map(fromBrowser), ...lists.flat()].filter(({url}) => !isDead(url))));
}

const COUNTRIES = 'US DE FR BR GB CN RU GR IT MX ES AU CA CO NL AR PL IN RO TR CL CH AE PH ID BE PT PE VE RS AT BG HU UA UY CZ EC HR DK SE IE NZ ZA KW UG NO IL BA TW GH DO LV FI NP SK BO JP PY SI TH KE HN EE LB LT AL MD NG DZ AF MY EG SV GT KR LK CY PK PA ZM MA HK SG NI TZ AO JM MW BY SN SA TN CR HT CI MK ME KZ'.split(' '); // with 50 stations or more
const countryNames = new Intl.DisplayNames([LOCALE], {type: 'region'});
const countryChoices = () => ['PL', ...COUNTRIES.filter((code) => code !== 'PL').sort((one, other) => countryNames.of(one).localeCompare(countryNames.of(other), LOCALE))].map((code) => [code, countryNames.of(code)]);

// The popular stations of another country. Their ids have its code, as many a name is met in more than one. A page plays only https.
async function countryStations(code, load, secure = true) {
    const found = await radioBrowser(`search?countrycode=${code}&hidebroken=true${secure ? '&is_https=true' : ''}&order=clickcount&reverse=true&limit=1000`, load);
    const names = foreignNames(found);
    return joinStations(found.map((entry, index) => ({...fromBrowser(entry), name: names[index], site: entry.homepage.replace(/^https?:\/\/(www\.)?|[/?#].*$/g, '')})), []).map((station) => ({...station, id: code.toLowerCase() + ' ' + station.id, country: code, cats: station.cats.filter((cat) => cat !== 'disco')})); // disco polo is only ours
}

// Any country, for the search.
async function searchWorld(text) {
    const found = await radioBrowser('search?hidebroken=true&order=clickcount&reverse=true&limit=60&name=' + encodeURIComponent(text));
    return found.map(fromBrowser).filter((entry) => isUrl(entry.url)).map((entry) => ({id: 'url:' + entry.url, name: tidyName(entry.name) || entry.name, logo: entry.logo, cats: [], urls: [entry.url], place: entry.place}));
}
