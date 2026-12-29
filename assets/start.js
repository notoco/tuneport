'use strict';
// Before anything is drawn: the look the app had the last time, or a slow device shows a pale page for a while. See applyOptions.
{
    const [dark, look] = (localStorage.getItem('look') || 'dark hifi').split(' ');
    document.documentElement.dataset.theme = dark;
    if (look) {
        document.documentElement.classList.add(look);
    }
}
