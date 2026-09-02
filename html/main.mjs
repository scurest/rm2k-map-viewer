import './polyfills.mjs';
import App from './app.mjs';

globalThis.app = new App();
globalThis.app.start();
