'use strict';
// The language of the app. Polish texts stand in the code and are the keys to the English ones in english.js; test/words.py finds what is missing.
// It never changes while the page is open: another choice loads the page again.

const english = (() => {
    let chosen = '';
    try {
        chosen = JSON.parse(localStorage.getItem('state'))?.options?.language ?? JSON.parse(localStorage.getItem('tuneport-web'))?.language; // the app, the page on GitHub
    } catch (error) {
        console.error(error);
    }
    return chosen ? chosen === 'en' : !navigator.language.toLowerCase().startsWith('pl');
})();
const LOCALE = english ? 'en-GB' : 'pl-PL';
document.documentElement.lang = english ? 'en' : 'pl';

// Each {} is the place of the next value.
function t(text, ...values) {
    let place = 0;
    return (english ? ENGLISH[text] ?? text : text).replace(/\{\}/g, () => values[place++]);
}
