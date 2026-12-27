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

const forDots = (text) => [...text.toUpperCase().replace(/[–—]/g, '-').replace(/[’‘`]/g, "'").replace(/[„”“]/g, '"').replace(/…/g, '...')]
    .map((sign) => GLYPHS[sign] || MARKED[sign] ? sign : sign.normalize('NFD')[0]).join('');

const SEGMENTS = {0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': ''};
const TONE_BARS = [['63', 63], ['125', 125], ['250', 250], ['500', 500], ['1k', 1000], ['2k', 2000], ['4k', 4000], ['8k', 8000], ['16k', 15000]];
const TONE_ROWS = 14;
const METER = [-30, -25, -20, -17, -15, -12, -10, -8, -7, -5, -3, -1, 0, 1, 2, 3]; // dB of each piece
const METER_MARKS = [[0, '−∞'], [2, '20'], [4, '15'], [6, '10'], [8, '7'], [9, '5'], [10, '3'], [11, '1'], [12, '0'], [13, '+1'], [15, '+3']];

const panelCanvas = document.createElement('canvas');
panelCanvas.className = 'panel';
const panelKeys = document.createElement('div');
panelKeys.className = 'keys';
panelKeys.addEventListener('click', (event) => event.stopPropagation());
const panelPlate = document.createElement('canvas'); // what does not move: print and unlit pieces
const panelGlow = document.createElement('canvas');
const panelBars = Array.from({length: TONE_BARS.length + 1}, () => ({level: 0, since: 0}));
const panelLevels = [0, 1].map(() => ({now: -30, top: -30, since: 0}));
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
    let x = right - height * lean;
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

// Text longer than its window goes on by whole letters, as it did.
function dotText(pen, text, {x, y, pitch, signs}, color, time) {
    let shown = forDots(text);
    if (shown.length > signs) {
        const round = shown + '    ';
        const from = Math.max(0, Math.floor(time / 300) % (round.length + 5) - 5);
        shown = (round + round).slice(from, from + signs);
    } else {
        shown = shown.padStart(shown.length + Math.floor((signs - shown.length) / 2));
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
function placesOf(width, height) {
    const upright = height > width;
    const edge = Math.min(width, height) * (upright ? .05 : .07);
    const wide = width - 2 * edge;
    const tall = height - 2 * edge;
    const print = upright ? wide * .027 : Math.min(wide * .0135, tall * .032);
    const matrix = (x, y, room, signs) => ({x, y, signs, pitch: room / (signs * 6 - 1)});
    if (upright) {
        const clockTall = Math.min(wide * .235, tall * .17);
        const name = matrix(edge, 0, wide, 11);
        const song = matrix(edge, 0, wide, 18);
        const parts = [print * 7.5, clockTall, name.pitch * DOT_ROWS, song.pitch * DOT_ROWS, tall * .27, tall * .12];
        const gap = (tall - parts.reduce((sum, part) => sum + part, 0)) / (parts.length - 1);
        const tops = [edge];
        parts.forEach((part) => tops.push(tops.at(-1) + part + gap));
        name.y = tops[2];
        song.y = tops[3];
        return {upright, edge, wide, tall, print, name, song, lamps: {x: edge, y: tops[0], wide, rows: 2}, clock: {right: edge + wide, y: tops[1], tall: clockTall}, count: {right: edge + wide * .235, y: tops[1] + clockTall - wide * .072, tall: wide * .072}, outputs: {x: edge, y: tops[1], size: wide * .062, step: wide * .08},
            tones: {x: edge, y: tops[4], wide, tall: parts[4]}, meter: {x: edge, y: tops[5], wide, tall: parts[5]}, both: {x: edge, y: tops[4], wide, tall: edge + tall - tops[4]}};
    }
    const side = wide * .27;
    const lampsTall = print * 3.2;
    const name = matrix(edge, edge + lampsTall + tall * .035, wide - side - edge * .6, 13);
    const song = matrix(edge, name.y + name.pitch * DOT_ROWS + tall * .03, wide, 28);
    const under = song.y + song.pitch * DOT_ROWS + tall * .06;
    const rest = edge + tall - under;
    const clockTall = Math.min(side / 3.2, tall * .23);
    return {upright, edge, wide, tall, print, name, song, lamps: {x: edge, y: edge, wide: wide - side - edge * .6, rows: 1}, clock: {right: edge + wide, y: edge, tall: clockTall}, count: {right: edge + wide, y: edge + clockTall + tall * .05, tall: clockTall * .46}, outputs: {x: edge + wide - side, y: edge + clockTall + tall * .05, size: clockTall * .46, step: side * .19},
        tones: {x: edge, y: under, wide: wide * .56, tall: rest}, meter: {x: edge + wide * .61, y: under + rest * .1, wide: wide * .39, tall: rest * .72}, both: {x: edge, y: under, wide, tall: rest}};
}

const lampsNow = () => {
    const radio = currentItem()?.kind === 'radio';
    const {level, shuffle, repeat} = state.options;
    return [['TUNER', Boolean(player.playing && radio), 'box'], ['MUSIC', Boolean(player.playing && !radio), 'box'], ['PLAY', player.playing], ['EQ', soundNow().some(Boolean)], ['LEVEL', level],
        ['SHUF', !radio && shuffle], ['REP', !radio && Boolean(repeat)], ['SHIFT', Boolean(shifted?.[0])], ['MUTING', player.muted, 'hot'], ['REC', taped?.time >= 0, 'hot']];
};

function drawLamps(pen, {x, y, wide, rows}, print, color, lamps, plate) {
    const perRow = Math.ceil(lamps.length / rows);
    const step = wide / perRow;
    pen.font = `${print}px Case, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineWidth = Math.max(1, print * .09);
    lamps.forEach(([label, lit, kind], index) => {
        if (!plate && !lit) {
            return;
        }
        const left = x + index % perRow * step;
        const top = y + Math.floor(index / perRow) * print * 3.9;
        const room = step - print * .7;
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

// Where the sound goes: a loudspeaker, headphones or bluetooth, the one in use lit.
const OUTPUTS = [['speaker', 'device-speaker'], ['headphones', 'headphones'], ['bluetooth', 'bluetooth']];
let output = '';
let outputAt = -Infinity;

function outputNow(time) {
    if (time - outputAt > 1500) {
        outputAt = time;
        output = android?.output?.() || '';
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
    const scale = print * 2.2;
    const step = (wide - scale * 1.2) / (TONE_BARS.length + 1.35);
    const foot = print * 2;
    return {left: x + scale, step, bar: step * .74, row: (tall - foot) / TONE_ROWS, bottom: y + tall - foot, top: y};
}

function meterPlaces({x, y, wide, tall}, print) {
    const label = print * 1.8;
    const title = print * 2.2;
    const step = (wide - label) / METER.length;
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
        pen.fillText(label, left + wide / 2, tones.bottom + print * 1.35);
    });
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
    const sharp = Math.min(2, window.devicePixelRatio || 1); // sharper costs battery and is not seen
    const width = Math.round(panelCanvas.clientWidth * sharp);
    const height = Math.round(panelCanvas.clientHeight * sharp);
    if (!width || !height) {
        return;
    }
    const colors = getComputedStyle(document.documentElement);
    const color = (name) => name === 'dim' ? '#ffffff12' : name === 'print' ? '#c9d3dcb0' : colors.getPropertyValue(name).trim();
    const amp = state.options.theme === 'amp';
    const look = [width, height, amp, color('--lit'), document.fonts.check('10px Case')].join();
    if (look !== panelLook) {
        panelLook = look;
        for (const canvas of [panelCanvas, panelPlate]) {
            canvas.width = width;
            canvas.height = height;
        }
        panelGlow.width = Math.ceil(width / 8);
        panelGlow.height = Math.ceil(height / 8);
        panelPlaces = placesOf(width, height);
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
    dotText(pen, item?.name || 'Tuneport', places.name, color('--lit'), time);
    dotText(pen, item && underTitle(item) || date, places.song, color('--song'), time);
    // The colon beats the seconds.
    const clockText = day.toLocaleTimeString(LOCALE, {hour: '2-digit', minute: '2-digit'});
    segments(pen, day.getMilliseconds() < 500 || calmNow ? clockText : clockText.replace(':', '_'), places.clock.right, places.clock.y, places.clock.tall, color('--lit'), '');
    drawOutputs(pen, places.outputs, color('--lit'), outputNow(time));
    const recording = taped?.time >= 0;
    const counted = recording ? clock(taped.time).slice(-5) : item?.kind === 'track' ? trackTime() : shifted?.[0] ? '-' + clock(shifted[0]) : '';
    if (counted) {
        segments(pen, counted, places.count.right, places.count.y, places.count.tall, color(recording ? '--hot' : '--song'), '');
    }

    if (amp) {
        const {x, y, wide, tall} = places.both;
        pen.save();
        pen.translate(x, y);
        drawNeedles(pen, wide, tall, sharp, color, places.upright);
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
    pen.globalAlpha = amp || state.options.glow === 'ice' ? .15 : .4; // more of it would turn the grey of the ice back to white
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
            if (row < on || row === top) {
                pen.fillStyle = row === top && row >= TONE_ROWS - 2 ? hot : lit;
                toneRow(pen, tones_, left, wide, row, all);
            }
        }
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
            if (one.now >= mark || index === last) {
                pen.fillStyle = mark >= 0 ? color('--hot') : color('--lit');
                pen.fillRect(meter.left + meter.step * index, side ? meter.two : meter.one, meter.step * .84, meter.thick);
            }
        });
    });
}

// Two groups: side by side on a phone lying on its side, one over the other on an upright one.
function drawKeys() {
    if (screenName !== 'zegar') {
        return;
    }
    const item = currentItem();
    if (alarmOn) {
        panelKeys.replaceChildren(make('div', {class: 'answers'}, answerKey('player-stop', t('Wyłącz'), false), answerKey('clock', t('Za 10 minut'), true)));
        panelKeys.dataset.look = keysLook();
        return;
    }
    const second = item?.kind === 'radio' ? [turnKey(true), turnKey(false), tapeButton(), guideKeyButton(item)].filter(Boolean) : [];
    panelKeys.replaceChildren(...item ? [make('div', {}, skipButton(-1), playButton(), skipButton(1)), second.length ? make('div', {}, second) : ''].filter(Boolean) : []);
    panelKeys.dataset.look = keysLook();
}

const keysLook = () => [alarmOn, guide.by.size, state.options.timeShift, taped?.can, shifted && [shifted[1] < 5000, !shifted[0]]].join();

// The radio 30 seconds back and forth. When turning back is switched off, the first press switches it on.
function turnKey(back) {
    if (shifted) {
        return jumpButton(back);
    }
    if (!taped?.can) {
        return '';
    }
    const node = iconButton(back ? 'rewind-backward-30' : 'rewind-forward-30', back ? t('Cofnij o 30 sekund') : t('Do przodu o 30 sekund'), () => {
        state.options.timeShift = true;
        save();
        tellOptions();
        resume(0); // it is remembered from a new connection on
        toast(t('Cofanie włączone. Od teraz pamiętam ostatnie 3 minuty.'));
    }, back ? 'mode back' : 'mode ahead');
    node.disabled = !back || state.options.timeShift;
    return node;
}

function drawFullScreen(node) {
    add(node, make('div', {class: 'whole', onclick: () => alarmOn || goBack()}, panelCanvas, panelKeys));
    document.fonts.load('10px Case').catch(() => {});
    if (!panelRuns) {
        panelRuns = true;
        requestAnimationFrame(drawPanel);
    }
}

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
    const told = [awake, display].join();
    if (told !== awakeTold) {
        awakeTold = told;
        android?.awake(awake, display);
    }
}
setInterval(watchOver, 1000);
