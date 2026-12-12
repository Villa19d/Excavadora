import './api.js';
import { TwinPage } from './twin-page.js';
new TwinPage();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
