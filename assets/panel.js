// The whole screen as the fluorescent display of a hi-fi tower from the nineties. Drawn after photos of real ones: bars of small dots with a hanging peak
// and the frequencies printed under them, a level meter with a red end, digits of seven segments, letters of 5 x 7 dots, and all that is not lit just visible.

// Columns of dots from the left, the lowest bit at the top.
const GLYPHS = {
    ' ': '0000000000', '!': '00005f0000', '"': '0007000700', '#': '147f147f14', '$': '242a7f2a12', '%': '2313086462', '&': '3649562050', "'": '0005030000', '(': '001c224100', ')': '0041221c00',
    '*': '2a1c7f1c2a', '+': '08083e0808', ',': '0050300000', '-': '0808080808', '.': '0060600000', '/': '2010080402', '0': '3e5149453e', '1': '00427f4000', '2': '7249494946', '3': '2141494d33',
    '4': '1814127f10', '5': '2745454539', '6': '3c4a494931', '7': '4121110907', '8': '3649494936', '9': '464949291e', ':': '0000140000', ';': '0040340000', '<': '0008142241', '=': '1414141414',
    '>': '0041221408', '?': '0201590906', '@': '3e415d594e', A: '7c1211127c', B: '7f49494936', C: '3e41414122', D: '7f4141413e', E: '7f49494941', F: '7f09090901', G: '3e41415173', H: '7f0808087f',
    I: '00417f4100', J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f021c027f', N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946', S: '2649494932',
    T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f', X: '6314081463', Y: '0304780403', Z: '6151494543', 'Ł': '107f484440',
};
const MARKED = {'Ą': 'Aą', 'Ę': 'Eą', 'Ć': 'C´', 'Ń': 'N´', 'Ó': 'O´', 'Ś': 'S´', 'Ź': 'Z´', 'Ż': 'Z.'};
const DOT_ROWS = 10; // two over the letter for its mark, seven, and one under it

function glyph(sign) {
    const [base, mark] = MARKED[sign] || [sign, ''];
    const columns = (GLYPHS[base] || GLYPHS[' ']).match(/../g).map((two) => parseInt(two, 16) << 2);
    if (mark === 'ą') {
        columns[3] |= 1 << 9;
        columns[4] |= 1 << 9;
    } else if (mark === '´') {
        columns[2] |= 2;
        columns[3] |= 1;
    } else if (mark === '.') {
        columns[2] |= 1;
    }
    return columns;
}

// The display has only Latin letters, so names in Cyrillic and Greek are spelled with them.
const SPELLED = {А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'E', Ж: 'ZH', З: 'Z', И: 'I', Й: 'J', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'H', Ц: 'C', Ч: 'CH', Ш: 'SH', Щ: 'SCH', Ъ: '', Ы: 'Y', Ь: '', Э: 'E', Ю: 'YU', Я: 'YA', І: 'I', Ї: 'I', Є: 'E', Ґ: 'G', Ј: 'J', Љ: 'LJ', Њ: 'NJ', Ћ: 'C', Ђ: 'DJ', Џ: 'DZ', Α: 'A', Β: 'V', Γ: 'G', Δ: 'D', Ε: 'E', Ζ: 'Z', Η: 'I', Θ: 'TH', Ι: 'I', Κ: 'K', Λ: 'L', Μ: 'M', Ν: 'N', Ξ: 'X', Ο: 'O', Π: 'P', Ρ: 'R', Σ: 'S', Τ: 'T', Υ: 'Y', Φ: 'F', Χ: 'CH', Ψ: 'PS', Ω: 'O'};
const spelled = (text) => text.toUpperCase().replace(/[\p{Script=Cyrillic}\p{Script=Greek}]/gu, (sign) => SPELLED[sign] ?? SPELLED[sign.normalize('NFD')[0]] ?? '');

const forDots = (text) => [...text.toUpperCase().replace(/[–—]/g, '-').replace(/[’‘`]/g, "'").replace(/[„”“]/g, '"').replace(/…/g, '...')]
    .map((sign) => GLYPHS[sign] || MARKED[sign] ? sign : sign.normalize('NFD')[0]).join('');

const SEGMENTS = {0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': ''};
const TONE_BARS = [['63', 63], ['125', 125], ['250', 250], ['500', 500], ['1k', 1000], ['2k', 2000], ['4k', 4000], ['8k', 8000], ['16k', 15000]];
const TONE_ROWS = 14;
const AFTERGLOW = .16; // s
const METER = [-30, -25, -20, -17, -15, -12, -10, -8, -7, -5, -3, -1, 0, 1, 2, 3]; // dB of each piece
const METER_MARKS = [[0, '−∞'], [2, '20'], [4, '15'], [6, '10'], [8, '7'], [9, '5'], [10, '3'], [11, '1'], [12, '0'], [13, '+1'], [15, '+3']];

const panelCanvas = document.createElement('canvas');
panelCanvas.className = 'panel';
const panelKeys = document.createElement('div');
panelKeys.className = 'keys';
panelKeys.addEventListener('click', (event) => event.stopPropagation());
const panelPlate = document.createElement('canvas'); // what does not move: print and unlit pieces
const panelGlow = document.createElement('canvas');
const panelBars = Array.from({length: TONE_BARS.length + 1}, () => ({level: 0, since: 0, after: new Array(TONE_ROWS).fill(0)}));
const panelLevels = [0, 1].map(() => ({now: -30, top: -30, since: 0, after: METER.map(() => 0)}));
let panelRuns = false;
let panelAt = 0;
let panelLook = '';
let panelPlaces = null;

function segments(pen, text, right, top, height, lit, unlit) {
    const wide = height * .5;
    const thick = height * .115;
    const step = wide * 1.36;
    const lean = .13;
    const piece = (left, points) => {
        pen.beginPath();
        points.forEach(([x, y], index) => pen[index ? 'lineTo' : 'moveTo'](left + x + (height - y) * lean, top + y));
        pen.fill();
    };
    const flat = (y) => [[thick * .6, y], [thick * 1.1, y - thick / 2], [wide - thick * 1.1, y - thick / 2], [wide - thick * .6, y], [wide - thick * 1.1, y + thick / 2], [thick * 1.1, y + thick / 2]];
    const upright = (x, from, to) => [[x, from + thick * .6], [x + thick / 2, from + thick * 1.1], [x + thick / 2, to - thick * 1.1], [x, to - thick * .6], [x - thick / 2, to - thick * 1.1], [x - thick / 2, from + thick * 1.1]];
    const [high, half, low] = [thick / 2, height / 2, height - thick / 2];
    const shapes = {a: flat(high), g: flat(half), d: flat(low), f: upright(thick / 2, high, half), b: upright(wide - thick / 2, high, half), e: upright(thick / 2, half, low), c: upright(wide - thick / 2, half, low)};
    let x = right - height * lean + step - wide; // the last digit ends at the edge
    for (const sign of [...text].reverse()) {
        if (sign === '_') {
            x -= step * .42;
            continue;
        }
        if (sign === ':') {
            x -= step * .42;
            pen.fillStyle = lit || unlit;
            for (const y of [height * .3, height * .7]) {
                pen.fillRect(x + (height - y) * lean, top + y - thick / 2, thick, thick);
            }
            continue;
        }
        x -= step;
        for (const [name, points] of Object.entries(shapes)) {
            const on = lit && SEGMENTS[sign]?.includes(name);
            if (on || unlit) {
                pen.fillStyle = on ? lit : unlit;
                piece(x, points);
            }
        }
    }
    return x;
}

// Letters of fourteen straight pieces, as on the red displays before the dots: a-f go round, G and g are the halves of the middle,
// h i j stand over it and k l m under it, from the left.
const PIECES = {A: 'abcefGg', B: 'abcdgil', C: 'adef', D: 'abcdil', E: 'adefGg', F: 'aefG', G: 'acdefg', H: 'bcefGg', I: 'adil', J: 'bcde', K: 'efGjm', L: 'def', M: 'bcefhj', N: 'bcefhm', O: 'abcdef', P: 'abefGg', Q: 'abcdefm',
    R: 'abefGgm', S: 'acdfGg', T: 'ail', U: 'bcdef', V: 'efjk', W: 'bcefkm', X: 'hjkm', Y: 'hjl', Z: 'adjk', 0: 'abcdef', 1: 'bc', 2: 'abdeGg', 3: 'abcdg', 4: 'bcfGg', 5: 'acdfGg', 6: 'acdefGg', 7: 'abc', 8: 'abcdefGg', 9: 'abcdfGg',
    '-': 'Gg', '+': 'Ggil', '*': 'Gghijklm', '/': 'jk', "'": 'j', '"': 'fi', '(': 'jm', ')': 'hk', ',': 'k', ';': 'k', '=': 'dGg', '!': 'il', '?': 'abgl', '&': 'adehijm', '#': 'bcdGgil', '$': 'acdfGgil', '%': 'cfjk', '@': 'abdefgi', '<': 'jm', '>': 'hk', 'Ł': 'defjk'};
const ALL_PIECES = 'abcdefGghijklm';

// Adds the pieces of one sign to the path that is being made.
function pieces(pen, left, top, wide, tall, names, mark) {
    const thick = tall * .1;
    const [half, middle, gap] = [tall / 2, wide / 2, thick * .14];
    const shape = (points) => points.forEach(([x, y], index) => pen[index ? 'lineTo' : 'moveTo'](left + x + (tall - y) * .1, top + y));
    const flat = (from, to, y) => shape([[from + gap, y], [from + thick / 2 + gap, y - thick / 2], [to - thick / 2 - gap, y - thick / 2], [to - gap, y], [to - thick / 2 - gap, y + thick / 2], [from + thick / 2 + gap, y + thick / 2]]);
    const upright = (x, from, to) => shape([[x, from + gap], [x + thick / 2, from + thick / 2 + gap], [x + thick / 2, to - thick / 2 - gap], [x, to - gap], [x - thick / 2, to - thick / 2 - gap], [x - thick / 2, from + thick / 2 + gap]]);
    // A slanting piece fills the window between the others, from corner to corner.
    const slant = (from, to, y, falls) => {
        const [near, far, high, low] = [from + thick * .62, to - thick * .62, y + thick * .7, y + half - thick * .7];
        const [across, down] = [thick * .75, thick * .95];
        shape(falls ? [[near, high], [near + across, high], [far, low - down], [far, low], [far - across, low], [near, high + down]]
            : [[far, high], [far - across, high], [near, low - down], [near, low], [near + across, low], [far, high + down]]);
    };
    const [first, last, high, low] = [thick / 2, wide - thick / 2, thick / 2, tall - thick / 2];
    for (const name of names) {
        switch (name) {
            case 'a': flat(first, last, high); break;
            case 'd': flat(first, last, low); break;
            case 'G': flat(first, middle, half); break;
            case 'g': flat(middle, last, half); break;
            case 'f': upright(first, high, half); break;
            case 'b': upright(last, high, half); break;
            case 'e': upright(first, half, low); break;
            case 'c': upright(last, half, low); break;
            case 'i': upright(middle, high, half); break;
            case 'l': upright(middle, half, low); break;
            case 'h': slant(first, middle, 0, true); break;
            case 'j': slant(middle, last, 0, false); break;
            case 'k': slant(first, middle, half, false); break;
            case 'm': slant(middle, last, half, true); break;
        }
    }
    if (mark === '\u00b4') {
        shape([[middle, -thick * .5], [middle + thick * 1.1, -thick * 1.7], [middle + thick * 2.1, -thick * 1.7], [middle + thick, -thick * .5]]);
    } else if (mark === '.') {
        shape([[middle - thick / 2, -thick * 1.6], [middle + thick / 2, -thick * 1.6], [middle + thick / 2, -thick * .6], [middle - thick / 2, -thick * .6]]);
    } else if (mark === 'ą') {
        shape([[last - thick, tall + thick * .4], [last, tall + thick * .4], [last + thick * .6, tall + thick * 1.4], [last - thick * .4, tall + thick * 1.4]]);
    } else if (mark === 'low') {
        shape([[middle - thick / 2, tall - thick], [middle + thick / 2, tall - thick], [middle + thick / 2, tall], [middle - thick / 2, tall]]);
    } else if (mark === ':') {
        for (const y of [.3, .7]) {
            shape([[middle - thick / 2, tall * y - thick / 2], [middle + thick / 2, tall * y - thick / 2], [middle + thick / 2, tall * y + thick / 2], [middle - thick / 2, tall * y + thick / 2]]);
        }
    }
}

// null in place of the text: all the pieces, not lit.
function pieceText(pen, shown, {x, y, pitch, signs}, color) {
    pen.fillStyle = color;
    pen.beginPath();
    for (let place = 0; place < signs; place++) {
        const sign = shown?.[place] || ' ';
        const [base, mark] = MARKED[sign] || [sign, sign === ':' ? ':' : sign === '.' ? 'low' : ''];
        pieces(pen, x + place * 6 * pitch, y + 1.7 * pitch, 4.75 * pitch, 7.4 * pitch, shown ? PIECES[base] || '' : ALL_PIECES, mark);
    }
    pen.fill();
}

// The amplifier has the older letters.
const inPieces = () => state.options.theme === 'amp' || Boolean(state.options.pieces); // the page sets the second

// Text longer than its window goes on by whole letters, as it did.
function dotText(pen, text, {x, y, pitch, signs}, color, time) {
    let shown = forDots(spelled(text));
    if (shown.length > signs) {
        const round = shown + '    ';
        const from = Math.max(0, Math.floor(time / 300) % (round.length + 5) - 5);
        shown = (round + round).slice(from, from + signs);
    } else {
        shown = shown.padStart(shown.length + Math.floor((signs - shown.length) / 2));
    }
    if (inPieces()) {
        pieceText(pen, shown, {x, y, pitch, signs}, color);
        return;
    }
    pen.fillStyle = color;
    const size = pitch * .8;
    [...shown].forEach((sign, place) => glyph(sign).forEach((column, across) => {
        for (let row = 0; row < DOT_ROWS; row++) {
            if (column >> row & 1) {
                pen.fillRect(x + (place * 6 + across) * pitch, y + row * pitch, size, size);
            }
        }
    }));
}

function plateDots(pen, {x, y, pitch, signs}, unlit) {
    if (inPieces()) {
        pieceText(pen, null, {x, y, pitch, signs}, unlit);
        return;
    }
    pen.fillStyle = unlit;
    for (let place = 0; place < signs; place++) {
        for (let across = 0; across < 5; across++) {
            for (let row = 2; row < 9; row++) {
                pen.fillRect(x + (place * 6 + across) * pitch, y + row * pitch, pitch * .8, pitch * .8);
            }
        }
    }
}

// Where all stands: on its side in rows with the clock at the right, upright one under another.
const square = (x, y, wide, tall) => {
    const side = Math.min(wide, tall);
    return {x: x + wide - side, y: y + (tall - side) / 2, wide: side, tall: side};
};

function placesOf(width, height, amp) {
    const upright = height > width;
    const edge = Math.min(width, height) * (upright ? .05 : .07);
    const wide = width - 2 * edge;
    const tall = height - 2 * edge;
    const matrix = (x, y, room, signs) => ({x, y, signs, pitch: room / (signs * 6 - 1.2)});
    if (upright) {
        // On a screen that is not much higher than wide all rows are made smaller, until there is room between them.
        const fit = (less) => {
            const print = wide * .027 * less;
            const clockTall = Math.min(wide * .235 * less, tall * .17);
            const [name, song] = [11, 18].map((signs) => matrix(edge, 0, wide, Math.floor(signs / less)));
            const parts = [print * 7.5, clockTall, name.pitch * DOT_ROWS, song.pitch * DOT_ROWS, print * 2.6, print * 1.4, tall * .27, tall * .11];
            const gap = (tall - parts.reduce((sum, part) => sum + part, 0)) / (parts.length - 1);
            return gap < print * 1.5 && less > .5 ? fit(less - .04) : {print, clockTall, name, song, parts, gap, less};
        };
        const {print, clockTall, name, song, parts, gap, less} = fit(1);
        const tops = [edge];
        parts.forEach((part) => tops.push(tops.at(-1) + part + gap));
        name.y = tops[2];
        song.y = tops[3];
        const small = wide * less;
        return {upright, edge, wide, tall, print, name, song, lamps: {x: edge, y: tops[0], wide, rows: 2}, clock: {right: edge + wide, y: tops[1], tall: clockTall}, count: {right: edge + small * .235, y: tops[1] + clockTall - small * .072, tall: small * .072}, outputs: {x: edge, y: tops[1], size: small * .062, step: small * .08},
            format: {x: edge, y: tops[4], wide}, volume: {x: edge, y: tops[5], wide}, tones: {x: edge, y: tops[6], wide: wide * .59, tall: parts[6]}, calendar: square(edge + wide * .63, tops[6], wide * .37, parts[6]),
            meter: {x: edge, y: tops[7], wide, tall: parts[7]}, both: {x: edge, y: tops[6], wide: wide * .59, tall: edge + tall - tops[6]}};
    }
    const print = Math.min(wide * .0135, tall * .032);
    const side = wide * .27;
    const lampsTall = print * 3.2;
    const name = matrix(edge, edge + lampsTall + tall * .035, wide - side - edge * .6, 13);
    const song = matrix(edge, name.y + name.pitch * DOT_ROWS + tall * .03, wide, 28);
    const under = song.y + song.pitch * DOT_ROWS + tall * .08;
    const rest = edge + tall - under;
    const clockTall = Math.min(side / 3.2, tall * .23);
    // The square and the cassette stand in the middle beside the meters.
    const over = amp && android ? print * 3.4 : 0;
    const squareTall = Math.min(rest - over, wide * .24);
    const lamps = android?.format ? print * 3.7 : 0; // a browser does not tell the format
    return {upright, edge, wide, tall, print, name, song, lamps: {x: edge, y: edge, wide: wide - side - edge * .6, rows: 1}, clock: {right: edge + wide, y: edge, tall: clockTall}, count: {right: edge + wide, y: edge + clockTall + tall * .05, tall: clockTall * .46}, outputs: {x: edge + wide - clockTall * 3.05, y: edge + clockTall + tall * .05, size: clockTall * .46, step: clockTall * .54},
        tones: {x: edge, y: under, wide: wide * .45, tall: rest}, format: {x: edge + wide * .48, y: under, wide: wide * .3}, meter: {x: edge + wide * .48, y: under + lamps, wide: wide * .3, tall: rest - lamps - print * 2.9},
        volume: amp && !android ? null : {x: amp ? edge : edge + wide * .48, y: amp ? under + print * .5 : under + rest - print * 1.4, wide: wide * (amp ? .44 : .3)}, calendar: {x: edge + wide * .8, y: under + over + (rest - over - squareTall) / 2, wide: wide * .2, tall: squareTall}, both: {x: edge, y: under + over, wide: wide * .78, tall: rest - over}};
}

const lampsNow = () => {
    const radio = currentItem()?.kind === 'radio';
    const {level, shuffle, repeat} = state.options;
    return [['TUNER', Boolean(player.playing && radio), 'box'], [sourceOf(currentItem()) === 'tape' && state.options.tapeKey ? 'TAPE' : 'MUSIC', Boolean(player.playing && !radio), 'box'], ['PLAY', player.playing], ['EQ', soundNow().some(Boolean)], ['LEVEL', level],
        ['SHUF', !radio && shuffle], ['REP', !radio && Boolean(repeat)], ['SHIFT', Boolean(shifted?.[0])], ['MUTING', player.muted, 'hot'], ['REC', taped?.time >= 0, 'hot'], ...stocked < 0 ? [] : [['', stocked > 0, 'stock', stocked]], ...battery ? [['', true, 'battery', battery]] : []];
};

function drawLamps(pen, {x, y, wide, rows}, print, color, lamps, plate) {
    const perRow = Math.ceil(lamps.length / rows);
    const step = (wide + print * .7) / perRow;
    pen.font = `${print}px Case, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineWidth = Math.max(1, print * .09);
    lamps.forEach(([label, lit, kind, value], index) => {
        if (!plate && !lit) {
            return;
        }
        const left = x + index % perRow * step;
        const top = y + Math.floor(index / perRow) * print * 3.9;
        const room = step - print * .7;
        if (kind === 'battery') {
            const long = Math.min(room, print * 3.4);
            drawBattery(pen, left + room - long, top + print * .45, long, print * 1.6, value, color, plate);
            return;
        }
        if (kind === 'stock') {
            drawStock(pen, left + room / 2, top + print * 1.25, print * 2.7, value, color, plate);
            return;
        }
        const paint = plate ? color('dim') : kind === 'hot' ? color('--hot') : kind === 'box' ? color('--lit') : color('--song');
        pen.fillStyle = pen.strokeStyle = paint;
        pen.beginPath();
        pen.roundRect(left, top, room, print * 2.5, print * .35);
        if (kind === 'box' && lit && !plate) {
            pen.fill();
            pen.fillStyle = '#000';
        } else {
            pen.stroke();
        }
        pen.fillText(label, left + room / 2, top + print * 1.32, room - print * .6);
    });
}

// The sound kept for holes in the network, as a road that lights up from its near end; per cent, or -1 without this option.
let stocked = -1;

function drawStock(pen, middle, y, size, full, color, plate) {
    pen.save();
    pen.translate(middle - size / 2, y - size / 2);
    pen.scale(size / 24, size / 24);
    if (!plate) {
        pen.beginPath();
        pen.rect(0, 20 - 16 * full / 100, 24, 24);
        pen.clip();
    }
    pen.strokeStyle = plate ? color('dim') : color('--song');
    pen.lineWidth = 2.2;
    pen.lineCap = pen.lineJoin = 'round';
    pen.stroke(new Path2D(ICONS.road));
    pen.restore();
}

// The charge of the phone, five pieces; while it charges, the next one blinks.
let battery = null; // {charge: 0-1, charging}
const CELLS = 5;

function drawBattery(pen, x, y, wide, tall, {charge, charging}, color, plate) {
    const line = Math.max(1, tall * .06);
    const body = wide - tall * .16;
    const cell = (body - line * 4) / CELLS;
    const on = Math.max(charge > .03 ? 1 : 0, Math.round(charge * CELLS));
    const low = charge <= .15 && !charging;
    pen.lineWidth = line;
    pen.fillStyle = pen.strokeStyle = plate ? color('dim') : low ? color('--hot') : color('--song');
    pen.beginPath();
    pen.roundRect(x, y, body, tall, tall * .14);
    pen.stroke();
    pen.fillRect(x + body + line * .5, y + tall * .3, tall * .12, tall * .4);
    for (let place = 0; place < CELLS; place++) {
        if (plate || place < on || charging && place === on && Date.now() % 1200 < 600) {
            pen.fillRect(x + line * 2 + cell * place + cell * .1, y + line * 2, cell * .8, tall - line * 4);
        }
    }
}

// What the sound is made of, as the tuner of the tower told STEREO: {codec, channels, rate, bits}, or null when it is not known.
let format = null;
// Some streams do not tell how dense they are; then it is known from the list, if the kind agrees.
const denseness = () => format?.bits || freshStation(currentItem() || {}).kinds?.find(([, codec, url]) => url === currentItem().urls?.[0] && codec === format?.codec)?.[0];
const formatLamps = () => [[format?.channels === 1 ? 'MONO' : 'STEREO', Boolean(format?.channels)], [format?.codec || '', Boolean(format?.codec)], [denseness() ? denseness() + ' k' : '', Boolean(denseness())], [format?.rate ? format.rate / 1000 + ' kHz' : '', Boolean(format?.rate)]];

function drawFormat(pen, {x, y, wide}, print, color, plate) {
    if (!android?.format) {
        return;
    }
    const step = (wide + print * .7) / 4;
    pen.font = `${print}px Case, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineWidth = Math.max(1, print * .09);
    formatLamps().forEach(([label, lit], index) => {
        if (!plate && !(lit && player.playing)) {
            return;
        }
        pen.fillStyle = pen.strokeStyle = plate ? color('dim') : index ? color('--song') : color('--hot');
        const room = step - print * .7;
        if (index) { // STEREO has no frame, as on the tower
            pen.beginPath();
            pen.roundRect(x + index * step, y, room, print * 2.5, print * .35);
            pen.stroke();
        }
        pen.textAlign = index ? 'center' : 'left';
        pen.fillText(plate ? index ? '' : 'STEREO' : label, index ? x + index * step + room / 2 : x, y + print * 1.32, room - print * .5);
    });
}

// The "music calendar" of the Sony MHC-550: a number for each track of the record, or for each favorite station; the one that plays shines.
// {count, at} comes from the page; longer lists turn over by whole calendars.
const DAYS = 5;

function drawCalendar(pen, {x, y, wide, tall}, print, color, plate) {
    const {count, at} = calendarNow();
    const page = DAYS * DAYS * Math.floor(Math.max(0, at) / (DAYS * DAYS));
    const inner = print * .5;
    const [across, down] = [(wide - 2 * inner) / DAYS, (tall - 2 * inner) / DAYS];
    pen.lineWidth = Math.max(1, print * .09);
    if (plate) {
        pen.strokeStyle = color('print');
        pen.beginPath();
        pen.roundRect(x, y, wide, tall, print * .5);
        pen.stroke();
    }
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    for (let place = 0; place < DAYS * DAYS; place++) {
        const number = page + place;
        if (!plate && number >= count) {
            break;
        }
        const now = number === at;
        const left = x + inner + across * (place % DAYS);
        const top = y + inner + down * Math.floor(place / DAYS);
        pen.font = `${Math.min(across * (number > 98 ? .34 : .43), down * .6)}px Case, sans-serif`;
        pen.fillStyle = color('--song');
        pen.strokeStyle = plate ? '#ffffff24' : color('--lit');
        pen.globalAlpha = plate || now ? 1 : .4;
        pen.beginPath();
        pen.roundRect(left + across * .06, top + down * .06, across * .88, down * .88, print * .2);
        pen[now && !plate ? 'fill' : 'stroke']();
        pen.fillStyle = plate ? color('dim') : now ? '#000' : color('--lit');
        pen.globalAlpha = plate || now ? 1 : .75;
        pen.fillText(String(number + 1), left + across / 2, top + down * .53);
    }
    pen.globalAlpha = 1;
}

// ---- the tape deck: recordings of the radio ----

const TAPES = 'Music/Nagrania z radia/'; // as in Recorder.java
const sourceOf = (item) => item?.folder === TAPES ? 'tape' : item?.kind || '';
// In place of the numbers: while a recording plays, or while the radio is being recorded.
const tapeSeen = () => Boolean(state.options?.tapeKey && (taped?.time >= 0 || sourceOf(currentItem()) === 'tape'));
const TAPE_SPEED = .47; // widths of the cassette a second, as the real ones: 4.76 cm
const reels = [0, 0]; // how far each has turned

function drawTape(pen, {x, y, wide, tall}, print, color, plate, passed) {
    const high = wide * .64;
    const top = y + (tall - high) / 2;
    const recording = taped?.time >= 0;
    const line = Math.max(1, print * .09);
    const middle = top + high * .45;
    const [core, full] = [wide * .07, wide * .19];
    pen.lineWidth = line;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    if (plate) {
        pen.strokeStyle = color('print');
        pen.beginPath();
        pen.roundRect(x, top, wide, high, wide * .04);
        pen.moveTo(x + wide * .2, top + high);
        pen.lineTo(x + wide * .24, top + high * .82);
        pen.lineTo(x + wide * .76, top + high * .82);
        pen.lineTo(x + wide * .8, top + high);
        pen.stroke();
        pen.fillStyle = color('dim');
        for (const [across, down] of [[.05, .08], [.95, .08], [.05, .92], [.95, .92]]) {
            pen.beginPath();
            pen.arc(x + wide * across, top + high * down, wide * .015, 0, 7);
            pen.fill();
        }
        return;
    }
    const part = recording ? Math.min(1, taped.time / 3600000) : player.duration ? Math.min(1, position() / player.duration) : 0;
    const paint = color(recording ? '--hot' : '--lit');
    [1 - part, part].forEach((wound, side) => {
        const across = x + wide * (side ? .71 : .29);
        const pack = Math.sqrt(core * core + wound * (full * full - core * core));
        if (player.playing) {
            reels[side] = (reels[side] - passed * TAPE_SPEED * wide / pack) % (2 * Math.PI); // both turn to the left, the thinner one faster
        }
        pen.fillStyle = pen.strokeStyle = color('--song');
        pen.globalAlpha = .28;
        pen.beginPath();
        pen.arc(across, middle, pack, 0, 2 * Math.PI);
        pen.closePath();
        pen.moveTo(across + core, middle);
        pen.arc(across, middle, core, 0, 2 * Math.PI);
        pen.fill('evenodd');
        pen.globalAlpha = 1;
        pen.strokeStyle = paint;
        pen.lineWidth = line * 1.6;
        pen.beginPath();
        pen.arc(across, middle, core, 0, 7);
        for (let tooth = 0; tooth < 6; tooth++) {
            const angle = reels[side] + tooth * Math.PI / 3;
            pen.moveTo(across + Math.cos(angle) * core, middle + Math.sin(angle) * core);
            pen.lineTo(across + Math.cos(angle) * core * .5, middle + Math.sin(angle) * core * .5);
        }
        pen.stroke();
    });
    const {count, at} = calendarNow();
    pen.font = `${print}px Case, sans-serif`;
    pen.fillStyle = paint;
    pen.fillText(recording ? 'REC' : count ? `${at + 1} / ${count}` : 'TAPE', x + wide / 2, top + high * .91);
}

// The number of the song or station in the square at a place of the display, or -1.
function numberAt({offsetX, offsetY}) {
    const {x, y, wide, tall} = panelPlaces?.calendar || {};
    const sharp = panelCanvas.width / panelCanvas.clientWidth;
    const inner = (panelPlaces?.print || 0) * .5;
    const [column, line] = [(offsetX * sharp - x - inner) / (wide - 2 * inner), (offsetY * sharp - y - inner) / (tall - 2 * inner)].map((part) => Math.floor(part * DAYS));
    const {count, at} = calendarNow();
    const number = DAYS * DAYS * Math.floor(Math.max(0, at) / (DAYS * DAYS)) + line * DAYS + column;
    return column >= 0 && column < DAYS && line >= 0 && line < DAYS && number < count ? number : -1;
}

// How loud the phone plays: a bar that is always there, and for a moment after a change also words in the line of the song.
const LOUD_PIECES = 20;
let loudness = null; // {step, steps}
let loudnessAt = -Infinity;
let loudnessTold = -Infinity;

function readLoudness(time) {
    if (time - loudnessAt < 150) {
        return;
    }
    loudnessAt = time;
    const now = volumeNow();
    if (loudness && now && now.step !== loudness.step) {
        loudnessTold = time;
    }
    loudness = now;
}

function drawLoudness(pen, area, print, color, plate) {
    if (!loudness || !area) { // the page has its slider just under the display
        return;
    }
    const {x, y, wide} = area;
    const left = x + print * 5.6;
    const step = (wide - print * 7.6) / LOUD_PIECES;
    pen.font = `${print * .82}px Case, sans-serif`;
    pen.textBaseline = 'middle';
    pen.textAlign = 'left';
    pen.fillStyle = plate ? color('print') : color('--song');
    if (plate) {
        pen.fillText('VOLUME', x, y + print * .7);
    } else {
        pen.textAlign = 'right';
        pen.fillText(String(loudness.step), x + wide, y + print * .7);
    }
    const on = Math.round(loudness.step / loudness.steps * LOUD_PIECES);
    pen.fillStyle = plate ? color('dim') : color('--lit');
    for (let piece = 0; piece < (plate ? LOUD_PIECES : on); piece++) {
        pen.fillRect(left + step * piece, y, step * .7, print * 1.4);
    }
}

// Where the sound goes: a loudspeaker, headphones or bluetooth, the one in use lit.
const OUTPUTS = [['speaker', 'device-speaker'], ['headphones', 'headphones'], ['bluetooth', 'bluetooth']];
let output = '';
let outputAt = -Infinity;

function outputNow(time) {
    if (time - outputAt > 1500) {
        outputAt = time;
        output = android?.output?.() || '';
        stocked = state.options.stock && currentItem()?.kind === 'radio' ? android?.stocked?.() ?? -1 : -1;
        [battery, format] = [android?.battery?.(), android?.format?.()].map((told) => JSON.parse(told || 'null'));
    }
    return output;
}

function drawOutputs(pen, {x, y, size, step}, paint, only) {
    OUTPUTS.forEach(([name, sign], index) => {
        if (only !== undefined && name !== only) {
            return;
        }
        pen.save();
        pen.translate(x + index * step, y);
        pen.scale(size / 24, size / 24);
        pen.strokeStyle = paint;
        pen.lineWidth = 2;
        pen.lineCap = pen.lineJoin = 'round';
        pen.stroke(new Path2D(ICONS[sign]));
        pen.restore();
    });
}

function tonePlaces({x, y, wide, tall}, print) {
    const scale = print * 3;
    const step = (wide - scale * 1.2) / (TONE_BARS.length + 1.35);
    const foot = print * 2;
    const row = (tall - foot) / (TONE_ROWS - .18); // the highest piece begins at the very top
    return {left: x + scale, step, bar: step * .74, row, bottom: y + tall - foot, top: y - row * .18};
}

function meterPlaces({x, y, wide, tall}, print) {
    const label = print * 1.8;
    const title = print * 2.2;
    const step = (wide - label) / (METER.length - .16);
    const thick = Math.min(print * 2, (tall - title) * .24);
    return {left: x + label, step, thick, y, title: y + print * .6, one: y + title, scale: y + title + thick + (tall - title - 2 * thick) / 2, two: y + tall - thick};
}

function drawPlate(places, color, amp) {
    const pen = panelPlate.getContext('2d');
    const {print} = places;
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, panelPlate.width, panelPlate.height);
    const dim = color('dim');
    drawLamps(pen, places.lamps, print, color, lampsNow(), true);
    plateDots(pen, places.name, dim);
    plateDots(pen, places.song, dim);
    segments(pen, '88:88', places.clock.right, places.clock.y, places.clock.tall, '', dim);
    segments(pen, '88:88', places.count.right, places.count.y, places.count.tall, '', dim);
    drawOutputs(pen, places.outputs, dim);
    drawFormat(pen, places.format, print, color, true);
    (tapeSeen() ? drawTape : drawCalendar)(pen, places.calendar, print, color, true);
    drawLoudness(pen, places.volume, print, color, true);
    const ink = color('print');
    pen.strokeStyle = pen.fillStyle = ink;
    pen.lineWidth = Math.max(1, print * .09);
    if (amp) {
        return;
    }
    const tones = tonePlaces(places.tones, print);
    pen.font = `${print * .82}px Case, sans-serif`;
    pen.textBaseline = 'middle';
    TONE_BARS.concat([['RANGE']]).forEach(([label], index) => {
        const wide = index === TONE_BARS.length ? tones.bar * 1.3 : tones.bar;
        const left = tones.left + index * tones.step + (index === TONE_BARS.length ? tones.step * .15 : 0);
        pen.fillStyle = dim;
        for (let row = 0; row < TONE_ROWS; row++) {
            toneRow(pen, tones, left, wide, row, index === TONE_BARS.length);
        }
        pen.fillStyle = ink;
        pen.textAlign = 'center';
        pen.font = `${Math.min(print * .82, tones.step * .27)}px Case, sans-serif`;
        pen.fillText(label, left + wide / 2, tones.bottom + print * 1.35);
    });
    pen.font = `${print * .82}px Case, sans-serif`;
    pen.textAlign = 'right';
    for (const [row, label] of [[1, '+10'], [7, '0'], [13, '−10']]) {
        pen.fillText(label, tones.left - print * .7, tones.top + tones.row * (row - .5));
    }
    pen.beginPath();
    for (let row = 0; row < TONE_ROWS; row++) {
        const y = tones.top + tones.row * (row + .5);
        pen.moveTo(tones.left - print * .45, y);
        pen.lineTo(tones.left - print * .2, y);
    }
    pen.moveTo(tones.left, tones.bottom + print * .45);
    pen.lineTo(tones.left + tones.step * (TONE_BARS.length + 1.05) + tones.bar * .45, tones.bottom + print * .45);
    pen.stroke();
    const meter = meterPlaces(places.meter, print);
    pen.textAlign = 'left';
    pen.fillText('PEAK LEVEL METER', meter.left, meter.title);
    pen.fillText('L', places.meter.x, meter.one + meter.thick / 2);
    pen.fillText('R', places.meter.x, meter.two + meter.thick / 2);
    pen.fillText('dB', places.meter.x, meter.scale);
    pen.textAlign = 'center';
    for (const [index, label] of METER_MARKS) {
        pen.fillStyle = METER[index] >= 0 ? color('--hot') : ink;
        pen.fillText(label, meter.left + meter.step * (index + .42), meter.scale);
    }
    pen.fillStyle = dim;
    METER.forEach((_, index) => [meter.one, meter.two].forEach((y) => pen.fillRect(meter.left + meter.step * index, y, meter.step * .84, meter.thick)));
}

// Four dots side by side; the last bar, of the whole sound, is of solid pieces.
function toneRow(pen, {bottom, row: tall}, left, wide, row, solid) {
    const y = bottom - tall * (row + 1);
    if (solid) {
        pen.fillRect(left, y + tall * .18, wide, tall * .64);
        return;
    }
    for (let dot = 0; dot < 4; dot++) {
        pen.fillRect(left + wide / 4 * dot, y + tall * .18, wide / 4 * .74, tall * .64);
    }
}

const trackTime = () => state.options.timeLeft && player.duration ? '-' + clock(player.duration - position()).slice(-5) : clock(position()).slice(-5);

// A tap on the time of a song changes it to the time left, and back.
panelCanvas.addEventListener('click', (event) => {
    if (!panelPlaces || !player.playing || currentItem()?.kind !== 'track') {
        return;
    }
    const {right, y, tall} = panelPlaces.count;
    const sharp = panelCanvas.width / panelCanvas.clientWidth;
    const across = event.offsetX * sharp;
    const down = event.offsetY * sharp;
    const spare = Math.max(tall * .5, 16 * sharp); // a finger is bigger than these digits
    if (across > right - tall * 3.6 - spare && across < right + spare && down > y - spare * .5 && down < y + tall + spare) {
        event.stopPropagation(); // any other place closes the display
        state.options.timeLeft = !state.options.timeLeft;
        save();
    }
});

// A tap on the bars opens the equalizer.
panelCanvas.addEventListener('click', (event) => {
    const area = panelPlaces && (wideMeter() ? panelPlaces.both : panelPlaces.tones);
    const sharp = panelCanvas.width / panelCanvas.clientWidth;
    const [across, down] = [event.offsetX * sharp, event.offsetY * sharp];
    if (area && across > area.x && across < area.x + area.wide && down > area.y && down < area.y + area.tall) {
        event.stopPropagation();
        window.openEqualizer?.();
    }
});

// A tap on the kind of the sound (AAC, 96 k) lets one choose another, if the station has it.
panelCanvas.addEventListener('click', (event) => {
    const area = android?.format && panelPlaces?.format;
    const sharp = panelCanvas.width / panelCanvas.clientWidth;
    const [across, down] = [event.offsetX * sharp, event.offsetY * sharp];
    const spare = 10 * sharp;
    if (area && currentItem()?.kind === 'radio' && across > area.x && across < area.x + area.wide && down > area.y - spare && down < area.y + panelPlaces.print * 2.5 + spare) {
        event.stopPropagation();
        const station = freshStation(currentItem());
        if (station.kinds) {
            qualitySheet(station);
        } else {
            toast(t('Ta stacja ma jedną jakość'));
        }
    }
});

// A message in the line of the song; a long one goes by once.
let telled = {until: 0};
function displayTells(text) {
    const from = performance.now();
    telled = {text, from, until: from + Math.max(3500, text.length > 18 ? (text.length + 5) * 300 : 0)};
}

// ---- the needles, also in the player ----

const SMALL = 34; // px: over the bar of what is playing
const VU = [[-20, '20'], [-10, '10'], [-7, '7'], [-5, '5'], [-3, '3'], [-1, ''], [0, '0'], [1, ''], [2, ''], [3, '3']];
const swing = (level) => 10 ** ((level - 3) / 20); // the scale is even in volts, not in decibels

function drawNeedles(pen, width, whole, sharp, color, stacked, night) {
    const [ink, red, hand] = night ? [color('--lit'), color('--hot'), '#fff'] : ['#33261a', '#b3261e', '#1b120b'];
    const small = whole < SMALL * sharp;
    const height = small ? whole : Math.min(stacked ? (whole - 10 * sharp) / 2 : whole, (stacked ? width : (width - 10 * sharp) / 2) / 1.35); // a meter is never higher than wide
    needles.forEach(({at}, side) => {
        if (small) {
            const tall = height * .3;
            const top = height * (side ? .58 : .12);
            pen.fillStyle = color('--unlit');
            pen.fillRect(0, top, width, tall);
            pen.fillStyle = color('--lit');
            pen.fillRect(0, top, width * Math.min(at, swing(0)), tall);
            pen.fillStyle = color('--hot');
            pen.fillRect(width * swing(0), top, width * Math.max(0, Math.min(1, at) - swing(0)), tall);
            return;
        }
        const gap = 10 * sharp;
        const wide = Math.min(stacked ? width : (width - gap) / 2, height * (android ? 2.35 : 3));
        const left = stacked ? (width - wide) / 2 : width / 2 + (side ? gap / 2 : -gap / 2 - wide);
        pen.save();
        pen.translate(0, (whole - (stacked ? 2 * height + gap : height)) / 2 + (stacked && side ? height + gap : 0));
        pen.beginPath();
        pen.roundRect(left, 0, wide, height, 5 * sharp);
        pen.clip();
        const light = pen.createRadialGradient(left + wide / 2, height, height * .1, left + wide / 2, height, wide * .75);
        (night ? [`color-mix(in srgb, ${ink} 38%, #000)`, `color-mix(in srgb, ${ink} 15%, #000)`, '#040506'] : ['#fff3cf', '#f7d48a', '#c98d3f']).forEach((shade, index) => light.addColorStop([0, .55, 1][index], shade));
        pen.fillStyle = light;
        pen.fillRect(left, 0, wide, height);
        // The needle turns around a point under the glass.
        const x = left + wide / 2;
        const y = height * 1.35;
        const reach = height * 1.05;
        const half = Math.min(.85, Math.asin(Math.min(1, wide * .37 / reach)));
        const angle = (part) => -Math.PI / 2 - half + 2 * half * part;
        const point = (part, far) => [x + Math.cos(angle(part)) * far, y + Math.sin(angle(part)) * far];
        pen.lineWidth = 1.3 * sharp;
        pen.strokeStyle = ink;
        pen.beginPath();
        pen.arc(x, y, reach, angle(0), angle(swing(0)));
        pen.stroke();
        pen.strokeStyle = red;
        pen.lineWidth = 3.2 * sharp;
        pen.beginPath();
        pen.arc(x, y, reach, angle(swing(0)), angle(1));
        pen.stroke();
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        const size = Math.max(7 * sharp, height * .095);
        pen.font = `600 ${size}px system-ui, sans-serif`;
        let before = -Infinity; // where the last number ends: on a small meter some give way
        for (const [level, label] of VU) {
            pen.strokeStyle = pen.fillStyle = level >= 0 ? red : ink;
            pen.lineWidth = 1.3 * sharp;
            pen.beginPath();
            pen.moveTo(...point(swing(level), reach));
            pen.lineTo(...point(swing(level), reach + height * (label ? .07 : .045)));
            pen.stroke();
            const [middle, high] = point(swing(level), reach + height * .145);
            const across = pen.measureText(label).width / 2;
            if (label && (middle - across > before + size * .15 || label === '0' || label === '3' && level > 0)) {
                pen.fillText(label, middle, high);
                before = middle + across;
            }
        }
        pen.fillStyle = ink;
        pen.font = `700 ${height * .17}px system-ui, sans-serif`;
        pen.fillText('VU', x, height * .64);
        pen.font = `600 ${height * .1}px system-ui, sans-serif`;
        pen.fillText(side ? 'RIGHT' : 'LEFT', x, height * .82);
        pen.strokeStyle = hand;
        pen.lineWidth = 1.8 * sharp;
        pen.shadowColor = '#0006';
        pen.shadowBlur = 3 * sharp;
        pen.shadowOffsetY = 2 * sharp;
        pen.beginPath();
        pen.moveTo(...point(at, height * .3));
        pen.lineTo(...point(at, reach + height * .05));
        pen.stroke();
        pen.restore();
    });
}

// What goes out glows on for a moment, and the highest row of each tone stays and then falls: in all analysers but the needles.
const embers = new Map(); // place -> how bright
const toneTops = [];
function fading(place, shines, passed) {
    const left = shines ? 1 : (embers.get(place) || 0) * Math.exp(-passed / AFTERGLOW);
    embers.set(place, left);
    return shines ? 1 : left > .06 ? left * .55 : 0;
}
function toneTop(index, time, passed) {
    const top = toneTops[index] ||= {level: 0, since: 0};
    if (tones[index] >= top.level) {
        Object.assign(top, {level: tones[index], since: time});
    } else if (time - top.since > 600) {
        top.level = Math.max(tones[index], top.level - passed * .7);
    }
    return top.level;
}

// Thin columns growing up and down from the middle, the bass in the middle and the ends red.
function drawMirror(pen, width, height, color, time, passed) {
    const [lit, hot, dim] = ['--lit', '--hot', 'dim'].map(color);
    const rows = 9;
    const across = width / (2 * TONES);
    const down = height / (2 * rows);
    for (let column = 0; column < 2 * TONES; column++) {
        const index = column < TONES ? TONES - 1 - column : column - TONES;
        const on = Math.round(tones[index] * rows);
        const top = Math.round((column < TONES ? toneTop(index, time, passed) : toneTops[index].level) * rows) - 1;
        for (let row = 0; row < rows; row++) {
            const light = fading('mirror' + column + ',' + row, row < on || row === top, passed);
            for (const [shade, alpha] of [[dim, 1], [row >= rows - 2 ? hot : lit, light]]) {
                if (alpha && (light < 1 || shade !== dim)) {
                    pen.globalAlpha = alpha;
                    pen.fillStyle = shade;
                    pen.fillRect(across * (column + .12), height / 2 - down * (row + .88), across * .76, down * .7);
                    pen.fillRect(across * (column + .12), height / 2 + down * (row + .18), across * .76, down * .7);
                }
            }
        }
    }
    pen.globalAlpha = 1;
}

// The mirror of the seventies: a row of diodes for each side, from the middle outwards, with the highest one left lit for a moment.
const diodeTops = [{level: -40, since: 0}, {level: -40, since: 0}];

function drawDiodes(pen, width, height, color, print, time, passed, upright) {
    if (upright) { // too narrow for both side by side
        const row = height / 2;
        [0, 1].forEach((side) => {
            pen.save();
            pen.translate(0, row * side);
            diodeRow(pen, side, 0, 1, width, row, color, print, time, passed, side ? 'RIGHT' : 'LEFT');
            pen.restore();
        });
        return;
    }
    const middle = print * 1.4;
    [0, 1].forEach((side) => diodeRow(pen, side, width / 2 + (side ? middle : -middle), side ? 1 : -1, width / 2 - middle, height, color, print, time, passed, side ? 'RIGHT' : 'LEFT'));
}

// From the given place to the left (way -1) or to the right.
function diodeRow(pen, side, from, way, wide, height, color, print, time, passed, name) {
    const [lit, hot, dim, ink] = ['--lit', '--hot', 'dim', 'print'].map(color);
    const step = wide / METER.length;
    const tall = Math.min(height * .42, step * 1.9);
    const top = (height - tall) / 2;
    const level = 3 + 20 * Math.log10(needles[side].at + 1e-3);
    const highest = diodeTops[side];
    if (level >= highest.level) {
        Object.assign(highest, {level, since: time});
    } else if (time - highest.since > 900) {
        highest.level = Math.max(level, highest.level - passed * 25);
    }
    const last = METER.findLastIndex((mark) => highest.level >= mark);
    METER.forEach((mark, index) => {
        const light = fading('diode' + side + ',' + index, level >= mark || index === last, passed);
        pen.beginPath();
        pen.roundRect(from + way * step * (index + .5) - step * .36, top, step * .72, tall, step * .16);
        pen.fillStyle = dim;
        pen.fill();
        pen.globalAlpha = light;
        pen.fillStyle = mark >= 0 ? hot : lit;
        pen.fill();
        pen.globalAlpha = 1;
    });
    pen.font = `${print * .82}px Case, sans-serif`;
    pen.textBaseline = 'middle';
    pen.textAlign = 'center';
    pen.fillStyle = ink;
    pen.fillText(name, from + way * wide / 2, top - print * 1.1);
    for (const [index, label] of METER_MARKS) {
        if (step > print * 1.3 || ['20', '10', '5', '0', '+3'].includes(label)) {
            pen.fillText(label, from + way * step * (index + .5), top + tall + print * 1.2);
        }
    }
}

// Rounded bars or dots, the bass at the left.
function drawPlain(pen, width, height, lit, pale, rows, dots, time, passed) {
    const across = width / TONES;
    const down = height / rows;
    tones.forEach((tone, index) => {
        const middle = across * (index + .5);
        if (dots) {
            const on = Math.round(tone * rows);
            const top = Math.round(toneTop(index, time, passed) * rows) - 1;
            const size = Math.min(across, down) * .33;
            for (let row = 0; row < rows; row++) {
                pen.beginPath();
                pen.arc(middle, height - down * (row + .5), size, 0, 2 * Math.PI);
                pen.fillStyle = pale;
                pen.fill();
                pen.globalAlpha = fading('dot' + index + ',' + row, row < on || row === top, passed);
                pen.fillStyle = lit;
                pen.fill();
                pen.globalAlpha = 1;
            }
        } else {
            const thick = across * .55;
            // A smooth bar has no rows to go out one by one: its shade falls after it.
            for (const [level, alpha] of [[toneTop(index, time, passed), .35], [tone, 1]]) {
                const tall = Math.max(thick, level * height);
                pen.globalAlpha = level > .02 ? alpha : 1;
                pen.fillStyle = level > .02 ? lit : pale;
                pen.beginPath();
                pen.roundRect(middle - thick / 2, height - tall, thick, tall, thick / 2);
                pen.fill();
            }
            pen.globalAlpha = 1;
        }
    });
}

// One choice for the player and for the display.
// How far the camera and Android's keys reach into the display, told by the app.
// The eye is the camera: its middle, its top and its size. It gets the sign of a remote's sensor.
// Lying, it is on a side of the display; upright, in the strip over it, as high as top.
function setSides(left, right, eyeX = 0, eyeTop = 0, eyeSize = 0, top = 0) {
    const above = top >= 24, seen = eyeSize > 0 && eyeTop >= 0 && eyeTop + eyeSize <= top;
    const beside = above ? seen && eyeX > 40 : eyeTop > 0 && (eyeX < left || eyeX > innerWidth - right);
    const far = seen && eyeX > innerWidth * .6; // the camera is in the right corner, so the badge goes to the left
    document.documentElement.classList.toggle('topped', above);
    document.documentElement.style.setProperty('--side-top', top + 'px');
    document.documentElement.style.setProperty('--badge-left', seen && !far ? eyeX + eyeSize / 2 + 'px' : '0px');
    document.documentElement.style.setProperty('--badge-right', far ? innerWidth - eyeX + eyeSize / 2 + 36 + 'px' : '0px');
    document.documentElement.style.setProperty('--eye-x', beside ? eyeX + 'px' : '-9rem');
    document.documentElement.style.setProperty('--eye-top', eyeTop + 'px');
    document.documentElement.style.setProperty('--eye-size', eyeSize + 'px');
    document.documentElement.style.setProperty('--side-left', left + 'px');
    document.documentElement.style.setProperty('--side-right', right + 'px');
}

const METERS = [['', t('Jak w stylu')], ['bars', t('Segmenty')], ['lines', t('Paski')], ['dots', t('Kropki')], ['mirror', t('Lustro')], ['needles', t('Wskazówki')], ['needles-night', t('Wskazówki nocne')], ['off', t('Tylko na LCD')]];
const meterOf = (style) => style === 'amp' ? 'needles' : 'bars';
const meterNow = () => METERS.some(([name]) => name === state.options.meter) && state.options.meter || meterOf(state.options.theme);
// What stands across the display in place of the segments and the level meter, or ''.
function wideMeter() {
    const chosen = meterNow() === 'off' ? meterOf(state.options.theme) : meterNow();
    return chosen === 'bars' ? '' : chosen;
}

function drawPanel(time) {
    if (screenName !== 'zegar' || !panelCanvas.isConnected) {
        panelRuns = false;
        return;
    }
    requestAnimationFrame(drawPanel);
    const calmNow = !player.playing && panelBars.every(({level}) => level < .01) && needles.every(({at}) => at < .01);
    if (time - panelAt < (calmNow ? 500 : 30)) {
        return;
    }
    const passed = Math.min(.1, (time - panelAt) / 1000);
    panelAt = time;
    const told = hear(passed);
    readLoudness(time);
    const sharp = Math.min(2, window.devicePixelRatio || 1); // sharper costs battery and is not seen
    const width = Math.round(panelCanvas.clientWidth * sharp);
    const height = Math.round(panelCanvas.clientHeight * sharp);
    if (!width || !height) {
        return;
    }
    const colors = getComputedStyle(panelCanvas);
    const color = (name) => name === 'dim' ? '#ffffff12' : name === 'print' ? inPieces() ? '#e2cfc0b0' : '#c9d3dcb0' : colors.getPropertyValue(name).trim();
    const amp = wideMeter();
    const look = [width, height, Boolean(battery), stocked < 0, Boolean(loudness), Math.floor(Math.max(0, calendarNow().at) / DAYS / DAYS), tapeSeen(), amp, inPieces(), color('--lit'), document.fonts.check('10px Case')].join();
    if (look !== panelLook) {
        panelLook = look;
        for (const canvas of [panelCanvas, panelPlate]) {
            canvas.width = width;
            canvas.height = height;
        }
        panelGlow.width = Math.ceil(width / 8);
        panelGlow.height = Math.ceil(height / 8);
        panelPlaces = placesOf(width, height, amp);
        drawPlate(panelPlaces, color, amp);
    }
    const places = panelPlaces;
    const {print} = places;
    const pen = panelCanvas.getContext('2d');
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = 1;
    pen.drawImage(panelPlate, 0, 0);
    drawLamps(pen, places.lamps, print, color, lampsNow(), false);

    const item = player.playing ? currentItem() : null;
    const day = new Date();
    const date = day.toLocaleDateString(LOCALE, {weekday: 'long', day: 'numeric', month: 'long'});
    const chosen = !android && currentItem()?.name; // the page shows the station of a link before it plays
    dotText(pen, item?.name || chosen || 'Tuneport', places.name, color('--lit'), time);
    const telling = time < telled.until;
    dotText(pen, telling ? telled.text : time - loudnessTold < 1500 ? t('Głośność') + ' ' + loudness?.step : item && underTitle(item) || date, places.song, color('--song'), telling ? time - telled.from : time);
    // The colon beats the seconds.
    const clockText = day.toLocaleTimeString(LOCALE, {hour: '2-digit', minute: '2-digit'});
    segments(pen, day.getMilliseconds() < 500 || calmNow ? clockText : clockText.replace(':', '_'), places.clock.right, places.clock.y, places.clock.tall, color('--lit'), '');
    drawOutputs(pen, places.outputs, color('--lit'), outputNow(time));
    drawFormat(pen, places.format, print, color, false);
    (tapeSeen() ? drawTape : drawCalendar)(pen, places.calendar, print, color, false, passed);
    drawLoudness(pen, places.volume, print, color, false);
    const recording = taped?.time >= 0;
    const counted = recording ? clock(taped.time).slice(-5) : item?.kind === 'track' ? trackTime() : shifted?.[0] && state.options.lag ? '-' + clock(shifted[0]) : '';
    if (counted) {
        segments(pen, counted, places.count.right, places.count.y, places.count.tall, color(recording ? '--hot' : '--song'), '');
    }

    if (amp) {
        const {x, y, wide, tall} = places.both;
        pen.save();
        pen.translate(x, y);
        if (amp.startsWith('needles')) {
            drawNeedles(pen, wide, tall, sharp, color, places.upright, amp === 'needles-night');
        } else if (amp === 'lines' || amp === 'dots') {
            drawPlain(pen, wide, tall, color('--lit'), color('dim'), 9, amp === 'dots', time, passed);
        } else if (inPieces()) {
            drawDiodes(pen, wide, tall, color, print, time, passed, places.upright);
        } else {
            drawMirror(pen, wide, tall, color, time, passed);
        }
        pen.restore();
    } else {
        drawTones(pen, tonePlaces(places.tones, print), color, time, passed);
        drawMeter(pen, meterPlaces(places.meter, print), color, told, time, passed);
    }

    // The glow: the picture made very small and laid over itself.
    const small = panelGlow.getContext('2d');
    small.globalCompositeOperation = 'copy';
    small.drawImage(panelCanvas, 0, 0, panelGlow.width, panelGlow.height);
    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = amp.startsWith('needles') || state.options.glow === 'ice' ? .15 : .4; // more of it would turn the grey of the ice back to white
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(panelGlow, 0, 0, width, height);
}

function drawTones(pen, tones_, color, time, passed) {
    const [lit, hot] = [color('--lit'), color('--hot')];
    panelBars.forEach((bar, index) => {
        const all = index === TONE_BARS.length;
        const place = all ? 0 : Math.round(Math.log(TONE_BARS[index][1] / 50) / Math.log(300) * TONES);
        const level = all ? Math.max(...tones) * .6 + needles.reduce((sum, {at}) => sum + at, 0) * .2 : Math.max(...tones.slice(Math.max(0, Math.min(TONES - 2, place - 1)), place + 2));
        if (level >= bar.level) {
            bar.level = level;
            bar.since = time;
        } else if (time - bar.since > 700) {
            bar.level = Math.max(level, bar.level - passed * .6);
        }
        const on = Math.round(level * TONE_ROWS);
        const top = Math.round(bar.level * TONE_ROWS) - 1;
        const wide = all ? tones_.bar * 1.3 : tones_.bar;
        const left = tones_.left + index * tones_.step + (all ? tones_.step * .15 : 0);
        for (let row = 0; row < TONE_ROWS; row++) {
            const shines = row < on || row === top;
            // What goes out glows on for a moment, as the phosphor of the old displays did.
            bar.after[row] = shines ? 1 : bar.after[row] * Math.exp(-passed / AFTERGLOW);
            if (bar.after[row] > .06) {
                pen.globalAlpha = shines ? 1 : bar.after[row] * .55;
                pen.fillStyle = row === top && row >= TONE_ROWS - 2 ? hot : lit;
                toneRow(pen, tones_, left, wide, row, all);
            }
        }
        pen.globalAlpha = 1;
    });
}

function drawMeter(pen, meter, color, told, time, passed) {
    panelLevels.forEach((one, side) => {
        const level = told.length > TONES + side ? (told.charCodeAt(TONES + side) - 32) / 90 * 33 - 30 : -31;
        one.now = Math.max(level, one.now - passed * 45);
        if (one.now >= one.top) {
            one.top = one.now;
            one.since = time;
        } else if (time - one.since > 900) {
            one.top = Math.max(one.now, one.top - passed * 25);
        }
        const last = METER.findLastIndex((mark) => one.top >= mark);
        METER.forEach((mark, index) => {
            const shines = one.now >= mark || index === last;
            one.after[index] = shines ? 1 : one.after[index] * Math.exp(-passed / AFTERGLOW);
            if (one.after[index] > .06) {
                pen.globalAlpha = shines ? 1 : one.after[index] * .55;
                pen.fillStyle = mark >= 0 ? color('--hot') : color('--lit');
                pen.fillRect(meter.left + meter.step * index, side ? meter.two : meter.one, meter.step * .84, meter.thick);
            }
        });
    });
    pen.globalAlpha = 1;
}

// Two groups: side by side on a phone lying on its side, one over the other on an upright one.
function drawKeys() {
    if (screenName !== 'zegar') {
        return;
    }
    const item = currentItem();
    panelKeys.parentNode.dataset.source = sourceOf(item);
    if (alarmOn) {
        panelKeys.replaceChildren(make('div', {class: 'answers'}, answerKey('player-stop', t('Wyłącz'), false), answerKey('clock', t('Za 10 minut'), true)));
        panelKeys.dataset.look = keysLook();
        return;
    }
    const second = item?.kind === 'radio' ? [turnKey(true), turnKey(false), tapeButton(), guideKeyButton(item)].filter(Boolean) : item ? [modeButton('shuffle'), modeButton('repeat')] : [];
    panelKeys.replaceChildren(...item ? [make('div', {}, skipButton(-1), playButton(), skipButton(1)), second.length ? make('div', {}, second) : ''].filter(Boolean) : []);
    panelKeys.dataset.look = keysLook();
}

const keysLook = () => [alarmOn, guide.by.size, state.options.timeShift, state.options.recording, taped?.can, shifted && [shifted[1] < 5000, !shifted[0]]].join();

// The radio 30 seconds back and forth, when turning back is switched on; dead until something is remembered.
function turnKey(back) {
    if (shifted) {
        return jumpButton(back);
    }
    if (!taped?.can || !state.options.timeShift) {
        return '';
    }
    const node = iconButton(back ? 'rewind-backward-30' : 'rewind-forward-30', back ? t('Cofnij o 30 sekund') : t('Do przodu o 30 sekund'), () => {}, back ? 'mode back' : 'mode ahead');
    node.disabled = true;
    return node;
}

// Round and at the bottom left, as POWER on the tower. It only closes the display; the music plays on.
const powerKey = () => make('button', {class: 'power', 'aria-label': t('Zamknij wyświetlacz'), onclick: () => closeDisplay()}, make('i', {}, make('b', {class: 'led on'}), 'ON/OFF'));

// The tuner, the changer of records, and what else is needed in a car.
function sourceKeys() {
    const key = (name, label, does, image) => make('button', {class: name, 'aria-label': label, onclick: does}, image ? icon(image) : make('span', {}, make('b', {class: 'led'}), name.toUpperCase()));
    const discs = [key('before', t('Poprzednia płyta'), () => skipDisc(-1), 'player-track-prev'), key('cd', t('Płyta'), () => switchSource('track')), key('after', t('Następna płyta'), () => skipDisc(1), 'player-track-next')];
    const {phoneKey, map, tapeKey} = state.options;
    const others = [phoneKey && key('phone', t('Telefon'), () => android?.phone?.(), 'phone'), map && key('map', t('Mapa'), () => { state.options.wayBack && android?.wayBack?.(state.options.wayBack === 'car', state.options.wayBackLook, state.options.wayBackSong, state.options.wayBackKey); android?.map?.(map); }, 'map-2')].filter(Boolean);
    return make('div', {class: state.options.badge ? 'sources named' : 'sources'}, badge(), key('tuner', t('Stacje radiowe'), () => switchSource('radio')), make('div', {class: 'changer'}, discs),
        tapeKey ? make('button', {class: 'deck', 'aria-label': t('Nagrania z radia'), onclick: () => switchSource('tape')}, make('span', {}, make('b', {class: 'led'}), 'TAPE')) : '',
        others.length ? make('div', {class: 'pair'}, others) : '');
}

// The name of the maker in chrome, as on the front of a tower, over the keys of the sources.
const BADGES = [['', t('Szeroki')], ['classic', t('Klasyczny')], ['plain', t('Prosty')], ['thin', t('Cienki')]];
const badgeOf = (look) => make('span', {class: 'badge', 'data-badge': look, 'aria-hidden': 'true'}, make('b'));
const badge = () => state.options.badge && badgeOf(state.options.badgeLook || '');

// The pane over the display.
const PANES = [['', t('Bez')], ['light', t('Delikatne')], ['wine', t('Bordowe')], ['gleam', t('Z odblaskiem')]];
function setPane(node, name) {
    if (name && PANES.some(([one]) => one === name)) {
        node.dataset.pane = name;
    } else {
        delete node.dataset.pane;
    }
    return node;
}

// The amplifier is made of steel, the tower of plastic, and the plain looks have the colours and the keys of the app; the last two can be black.
function shellNow() {
    const {theme, shell, plainShell} = state.options;
    if (!['tower', 'amp'].includes(theme) && plainShell !== 'black') {
        return document.documentElement.dataset.theme === 'dark' ? 'whole plain' : 'whole plain pale';
    }
    return theme === 'amp' ? 'whole metal' : shell === 'plastic' ? 'whole plastic' : 'whole';
}

function drawFullScreen(node) {
    panelCanvas.dataset.accent = knownAccent(state.options.accent);
    add(node, make('div', {class: shellNow()}, setPane(make('div', {class: 'glass', 'data-theme': 'dark', onclick: () => closeDisplay()}, panelCanvas), state.options.pane), powerKey(), panelKeys, sourceKeys(), state.options.badge && make('i', {class: 'sensor', 'aria-hidden': 'true'}, make('b', {}, icon('sensor')))));
    document.fonts.load('10px Case').catch(() => {});
    if (!panelRuns) {
        panelRuns = true;
        requestAnimationFrame(drawPanel);
    }
}

// Opened by the connection with the car: the display at once.
window.carCame = () => go('#/zegar');

// It moves a little each minute, so the screen does not wear out in one place.

// ---- it comes by itself, when something plays and nobody touches the phone ----

const WAITS = [[0, t('Nigdy')], [10, t('Po 10 sekundach')], [30, t('Po 30 sekundach')], [60, t('Po minucie')], [120, t('Po 2 minutach')]];
const WHOLES = [['zegar', t('LCD, wyświetlacz wieży z zegarem')], ['gra', t('Odtwarzacz z okładką')]];
let touchedAt = Date.now();
let quietSince = 0; // when the sound stopped
let cameItself = false;
let awakeTold = '';

for (const name of ['touchstart', 'touchmove', 'pointerdown', 'keydown']) {
    document.addEventListener(name, () => { touchedAt = Date.now(); }, {capture: true, passive: true});
}
document.addEventListener('visibilitychange', () => { touchedAt = Date.now(); });
// Going back with the phone's own gesture touches nothing on the page.
window.addEventListener('popstate', () => { touchedAt = Date.now(); });

function watchOver() {
    const now = Date.now();
    const {wholeAfter: wait, whole} = state.options;
    const target = whole === 'gra' ? 'gra' : 'zegar';
    const display = screenName === 'zegar';
    const shown = display || screenName === target;
    quietSince = player.playing ? 0 : quietSince || now;
    const watched = wait > 0 && player.playing && !document.hidden;
    const may = watched && sheet.hidden && !drag && !lyricsShown && !seeking && !['szukaj', 'znajdz', 'ustawienia'].includes(screenName);
    if (!shown) {
        cameItself = false;
        if (may && now - touchedAt > wait * 1000) {
            cameItself = true;
            go('#/' + target);
        }
    } else if (cameItself && quietSince && now - quietSince > 60000) {
        cameItself = false;
        goBack(); // it came with the music and goes with it, so the phone may sleep
        return;
    }
    // The phone must not turn its screen off before the time comes, nor on the chosen screen while it plays.
    const awake = display || (shown ? watched : may);
    const {androidKeys} = state.options;
    const pale = display && /metal$|pale/.test(shellNow());
    const told = [awake, display, androidKeys, pale].join();
    if (told !== awakeTold) {
        awakeTold = told;
        android?.awake(awake, display, androidKeys, pale);
    }
}
setInterval(watchOver, 1000);
