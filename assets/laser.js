'use strict';
// The sound of a CD player looking for a song: a small motor moves the laser on its rail, then the lens finds the track in short steps.

const RATE = 22050;
let laserSound = null;
let laserNext = null; // {timer, action}: what waits for the end of the sound

const laserBusy = () => Boolean(laserNext);

// far: 0…1 of the way across the disc.
function laserWave(far) {
    const way = .22 + .5 * far; // s of the long move
    const steps = [[way + .05, .045, 1], [way + .13, .035, -1], [way + .2, .025, 1]];
    const length = way + .3;
    const wave = new Float32Array(Math.ceil(length * RATE));
    // One move of the motor: it speeds up, runs and brakes; teeth of the gears over its hum.
    const move = (from, lasts, top, loud) => {
        let turn = 0;
        let rub = 0;
        for (let index = 0, count = Math.floor(lasts * RATE); index < count; index++) {
            const at = index / count;
            const speed = Math.min(1, at / .22, (1 - at) / .16);
            turn += (70 + top * speed) / RATE;
            rub += (Math.random() * 2 - 1 - rub) * .45;
            const teeth = Math.sin(2 * Math.PI * turn * 7) * .3 + Math.sin(2 * Math.PI * turn * 11.03) * .16;
            const hum = Math.sin(2 * Math.PI * turn) * .35 + Math.sign(Math.sin(2 * Math.PI * turn * 2)) * .14;
            const rough = .75 + .25 * Math.sin(2 * Math.PI * turn / 3);
            wave[Math.floor(from * RATE) + index] += (hum + teeth + rub * .4) * rough * loud * Math.sqrt(speed);
        }
    };
    // The carriage starts and stops.
    const knock = (from, tone, loud) => {
        for (let index = 0; index < RATE * .02; index++) {
            const at = Math.floor(from * RATE) + index;
            if (at < wave.length) {
                wave[at] += Math.sin(2 * Math.PI * tone * index / RATE) * Math.exp(-index / (RATE * .004)) * loud;
            }
        }
    };
    knock(0, 900, .35);
    move(.01, way, 150 + 90 * far, .55);
    knock(way, 620, .4);
    for (const [from, lasts, side] of steps) {
        move(from, lasts, side > 0 ? 210 : 170, .4);
        knock(from + lasts, 1300, .16);
    }
    return wave;
}

// Plays the sound and only then does the action; a second choice in the meantime does not lose the first one.
function withLaser(far, action) {
    if (laserNext) {
        clearTimeout(laserNext.timer);
        const {action: before} = laserNext;
        laserNext = null;
        before();
    }
    if (!state.options.laser || player.muted) {
        action();
        return;
    }
    laserSound ??= new AudioContext({sampleRate: RATE});
    laserSound.resume();
    const wave = laserWave(Math.min(1, Math.max(0, far)));
    const buffer = laserSound.createBuffer(1, wave.length, RATE);
    buffer.copyToChannel(wave, 0);
    const source = laserSound.createBufferSource();
    source.buffer = buffer;
    source.connect(laserSound.destination);
    source.onended = () => laserNext || laserSound.suspend(); // a waiting sound output costs battery
    source.start();
    android?.hush();
    laserNext = {action, timer: setTimeout(() => {
        laserNext = null;
        action();
    }, wave.length / RATE * 1000)};
}
