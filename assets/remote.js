'use strict';
// The lit frame on the chosen key. On Android TV (or with a keyboard) the arrows of a remote move it; under a finger a key only lights up and goes out.

const ARROWS = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
const HELD = 550; // ms: as a finger held on a tile
document.documentElement.classList.toggle('tv', onTv);
const showFrame = (on) => document.documentElement.classList.toggle('framed', on);
showFrame(onTv);
document.addEventListener('pointerdown', () => showFrame(onTv), true);
// Nothing on the screen shows that a tile can be held, so it is said at each opening until somebody does it.
let heldTold = false;
function tellHeld(node) {
    if (!heldTold && !state.held && node.closest('.tile[data-id]')) {
        toast(t('Przytrzymaj OK na stacji: program, ulubione i kolejność'));
        heldTold = true;
    }
}
const focusOf = new Map(); // address of a screen -> what was chosen there
let chosen = null; // {node, label, at}
let pressed = 0;
let down = false; // a TV does not tell which key events are repeated

const reachable = () => [...(sheet.hidden ? document : sheet).querySelectorAll('button:not(:disabled), input')].filter((node) => {
    if (node.matches('.tile[data-id] > .icon')) {
        return false; // too small to aim at with arrows: all of it is in the menu of a held tile
    }
    const {width, height} = node.getBoundingClientRect();
    return width && height && getComputedStyle(node).visibility !== 'hidden';
});
const labelOf = (node) => node.closest('[data-id]')?.dataset.id + '|' + (node.getAttribute('aria-label') || node.textContent).slice(0, 60);
const barOf = (node) => node.closest('#tabs, #now, #toast');

function choosePlace(node, calmly) {
    node.focus({preventScroll: true});
    if (!barOf(node)) {
        node.scrollIntoView({block: 'center', inline: 'center', behavior: calmly || calm.matches ? 'auto' : 'smooth'});
    }
}

// The nearest in this direction; what lies aside counts double, and what overlaps goes first.
function nearest(from, [right, down]) {
    const here = from.getBoundingClientRect();
    let best = null;
    let least = Infinity;
    for (const node of reachable()) {
        if (node === from || from.contains(node) || node.contains(from)) {
            continue;
        }
        const there = node.getBoundingClientRect();
        const ahead = right ? (right > 0 ? there.left - here.right : here.left - there.right) : down > 0 ? there.top - here.bottom : here.top - there.bottom;
        const past = right ? right * (there.left + there.right - here.left - here.right) : down * (there.top + there.bottom - here.top - here.bottom);
        if (ahead < -8 || past <= 0) {
            continue;
        }
        const aside = right ? Math.max(0, there.top - here.bottom, here.top - there.bottom) : Math.max(0, there.left - here.right, here.left - there.right);
        const shift = right ? Math.abs(there.top + there.bottom - here.top - here.bottom) : Math.abs(there.left + there.right - here.left - here.right);
        // Up and down stay in the page: the bars at the sides are reached by left and right.
        const leaves = !right && barOf(node) !== barOf(from) ? 5000 : 0;
        const far = Math.max(0, ahead) + aside * 3 + shift * .15 + leaves;
        if (far < least) {
            least = far;
            best = node;
        }
    }
    return best;
}

function firstPlace() {
    const all = reachable();
    const label = focusOf.get(sheet.hidden ? address : 'sheet');
    return label && all.find((node) => labelOf(node) === label)
        || (sheet.hidden ? null : all.find((node) => node.matches('.choice.on')) || all.find((node) => !node.closest('.top')))
        || (screenName === 'gra' || screenName === 'zegar' ? all.find((node) => node.matches('.play')) : null)
        || (screenName === 'ustawienia' ? null : all.find((node) => node.closest('.tiles, .list, .ticks') && !barOf(node))) || all.find((node) => view.contains(node) && !node.closest('.head')) || all[0];
}

// A part of the page drawn again loses the frame: it goes to the same button, or the nearest one.
function keepPlace() {
    if (document.activeElement !== document.body && document.activeElement?.isConnected && reachable().includes(document.activeElement)) {
        return;
    }
    if (!document.documentElement.classList.contains('framed')) {
        return;
    }
    const all = reachable();
    const same = chosen && address === chosen.address && sheet.hidden === chosen.page && (all.find((node) => labelOf(node) === chosen.label)
        || all.map((node) => [node, node.getBoundingClientRect()]).sort(([, a], [, b]) => Math.hypot(a.x - chosen.at.x, a.y - chosen.at.y) - Math.hypot(b.x - chosen.at.x, b.y - chosen.at.y))[0]?.[0]);
    const node = same || firstPlace();
    if (node) {
        choosePlace(node, true);
    }
}

document.addEventListener('focusin', ({target}) => {
    if (target.matches('button, input')) {
        chosen = {label: labelOf(target), at: target.getBoundingClientRect(), address, page: sheet.hidden};
        if (sheet.hidden && view.contains(target) && !target.closest('.head')) {
            focusOf.set(address, chosen.label);
        }
    }
});

let placing = 0;
new MutationObserver(() => { placing ||= requestAnimationFrame(() => { placing = 0; keepPlace(); }); }).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled']});

document.addEventListener('keydown', (event) => {
    const node = document.activeElement;
    const way = ARROWS[event.key];
    if (way) {
        showFrame(true);
        const typed = node.matches('input:not([type=checkbox]):not([type=range])');
        const slides = node.matches('input[type=range]') && (node.closest('.bands') ? way[1] : way[0]);
        if ((typed && way[0]) || slides) {
            return; // moves in the text or on the scale
        }
        event.preventDefault();
        const next = node === document.body || !node.isConnected ? firstPlace() : nearest(node, way);
        if (next) {
            choosePlace(next, event.repeat);
            tellHeld(next);
        } else if (way[1]) {
            (sheet.hidden ? window : sheet).scrollBy({top: way[1] * 200, behavior: 'smooth'});
        }
    } else if (event.key === 'Enter' && byRemote() && node.matches('button, input[type=checkbox]')) {
        event.preventDefault();
        const held = () => {
            clearTimeout(pressed);
            pressed = 0;
            node.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
        };
        if (!down) {
            down = true;
            clearTimeout(pressed);
            pressed = setTimeout(held, HELD);
        } else if (pressed) {
            held();
        }
    }
});
document.addEventListener('keyup', (event) => {
    down = down && event.key !== 'Enter';
    if (event.key === 'Enter' && pressed) {
        event.preventDefault();
        clearTimeout(pressed);
        pressed = 0;
        document.activeElement.click();
    }
});
