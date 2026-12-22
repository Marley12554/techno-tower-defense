import './ui/styles.css';
import { App } from './ui/app';
import { guardZoom } from './ui/zoom';
import { update } from './meta/update';

guardZoom();

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const hud = document.getElementById('hud') as HTMLElement;
// Wait briefly for the display font so canvas text doesn't flash in a fallback.
let started = false;
// If this copy is out of date it swaps itself before anything shows; a slow connection doesn't hold up the start.
const current = Promise.race([update(), new Promise<boolean>((r) => { setTimeout(r, 900, false); })]);
const start = () => { if (!started) { started = true; void current.then((leaving) => { if (!leaving) new App(canvas, ui, hud); }); } };
// Coming back to an app left open on the title: the same check. A map in progress is never interrupted.
document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.querySelector('.title')) void update(); });
if (document.fonts?.load) {
  Promise.all([document.fonts.load('600 16px "IBM Plex Sans Condensed"'), document.fonts.load('600 16px "IBM Plex Mono"')]).then(start, start);
  setTimeout(start, 1500);
} else start();
