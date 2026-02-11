import './polyfills.mjs';
import UI from './ui.mjs';

const ui = new UI();
globalThis.ui = ui;  // for browser console access, for debugging
ui.attach(document.body);
