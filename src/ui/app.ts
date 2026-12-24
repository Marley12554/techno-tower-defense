/** Screens: title, map briefing, pause, results. The canvas behind them is always live. */
import type { Sim } from '../game/sim';
import { LEVELS } from '../game/levels';
import { HERO } from './hero';
import { MALWARE } from '../game/data';
import type { LevelData, MalwareKind } from '../game/types';
import { Renderer } from '../game3d/renderer';
import { showCompromised } from './compromised';
import { showVictory } from './victory';
import { loadSave, writeSave, type SaveData } from '../meta/save';
import { update } from '../meta/update';
import { Play } from './play';
import { showTape } from './tape';
import { getSound } from './audio';
import { h, isTouch } from './dom';

const stars = (n: number) => h('span', { class: 'stars' }, ...[0, 1, 2].map((k) => h('i', { class: k < n ? 'on' : '' })));

export class App {
  private save: SaveData;
  private renderer: Renderer;
  private play: Play | null = null;
  private level: LevelData = LEVELS[0];

  constructor(canvas: HTMLCanvasElement, private ui: HTMLElement, private hud: HTMLElement) {
    this.save = loadSave();
    this.renderer = new Renderer(canvas);
    const snd = getSound();
    snd.enabled = this.save.sound;
    snd.watch();
    // Pause when the phone is turned to portrait mid-game.
    matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
      if (e.matches && this.play && !this.play.paused && this.ui.classList.contains('hidden')) this.pause();
    });
    this.title();
    this.warm();
  }

  private persist(): void { writeSave(this.save); }
  private click(): void { getSound().play('click'); }

  private show(...nodes: HTMLElement[]): void {
    this.ui.innerHTML = '';
    this.ui.append(...nodes);
    this.ui.classList.toggle('hidden', nodes.length === 0);
    document.body.classList.toggle('overlay-open', nodes.length > 0);
  }

  /** A short dip to black over a screen change. */
  private wipe(then: () => void): void {
    const w = h('div', { class: 'wipe' });
    document.body.append(w);
    setTimeout(then, 190);
    setTimeout(() => w.remove(), 480);
  }

  /** Opening a secure session: a few lines of handshake while the view pulls back from the Core. */
  private handshake(level: LevelData): void {
    const line = (k: string, v: string, i: number) => h('div', { style: `animation-delay:${0.08 + i * 0.2}s` }, h('span', {}, k), h('i'), h('b', {}, v));
    const el = h('div', { class: 'shake' }, h('div', { class: 'sh-box' }, h('em', {}, `SECURE SESSION · SECTOR ${level.sector}`), line('Host', 'DC-01', 0), line('Key exchange', 'verified', 1), line('Route map', 'synced', 2), line('Defense grid', 'yours', 3), h('div', { class: 'sh-bar' }, h('i'))));
    document.body.append(el);
    getSound().play('link');
    setTimeout(() => el.remove(), 1700);
  }

  /** Works out the tower models one at a time while a menu is up, so the first placement doesn't hitch. */
  private warm(): void {
    const next = () => { if (this.renderer.warm()) setTimeout(next, 30); };
    setTimeout(next, 30); // the title's own towers come first
  }

  private stopPlay(): void {
    this.play?.dispose();
    this.play = null;
  }

  private demo(): void {
    this.stopPlay();
    this.play = new Play(this.renderer, this.hud, HERO, null, null, true);
  }

  private btn(label: string, cls: string, fn: () => void): HTMLButtonElement {
    const b = h('button', { class: `btn ${cls}`, onclick: () => { this.click(); fn(); } }, label);
    b.addEventListener('pointerenter', () => { if (!isTouch()) getSound().play('hover'); });
    return b;
  }

  private soundToggle(cls = 'ghost small'): HTMLButtonElement {
    const label = () => `Sound ${this.save.sound ? 'on' : 'off'}`;
    const b = this.btn(label(), cls, () => {
      this.save.sound = !this.save.sound;
      getSound().enabled = this.save.sound;
      b.textContent = label();
      this.persist();
    });
    return b;
  }

  /* ---------------------------------------------------------------- title */

  title(): void {
    void update(); // between maps is the safe moment to pick up a new version
    this.demo();
    getSound().scene('title');
    const row = h('div', { class: 'row' },
      this.btn('Play', 'primary big', () => { this.goFullscreen(); this.wipe(() => this.brief(this.level)); }));
    // No browser plays sound before the first tap. Asking for one here is what lets the title have music.
    const gate = this.save.sound && !getSound().live;
    const start = h('div', { class: 'taphint' }, `${isTouch() ? 'Tap' : 'Click'} to start`);
    const screen = h('div', { class: 'screen title' },
      h('div', { class: 'logo', 'data-text': 'TECHNO' },
        h('span', { class: 'l1', 'data-text': 'TECHNO' }, 'TECHNO'),
        h('span', { class: 'l2' }, 'TOWER DEFENSE')),
      gate ? start : row,
      this.soundToggle(),
    );
    if (gate) {
      const go = () => { window.removeEventListener('keydown', go); if (start.isConnected) { start.replaceWith(row); this.click(); } };
      screen.addEventListener('click', go); window.addEventListener('keydown', go);
    }
    this.show(screen);
  }

  /** Phones lose a lot of height to browser chrome in landscape; ask for fullscreen where allowed. */
  private goFullscreen(): void {
    if (!isTouch()) return;
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const p = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
      if (p && 'then' in p) {
        (p as Promise<void>).then(() => {
          const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          o?.lock?.('landscape').catch(() => {});
        }).catch(() => {});
      }
    } catch { /* not supported (iOS Safari) */ }
  }

  /* ---------------------------------------------------------------- brief */

  /** A map to pick, drawn as its route. */
  private mapTile(l: LevelData, on: boolean): HTMLElement {
    const cols = l.grid[0].length, rows = l.grid.length, core = l.paths?.[0][l.paths[0].length - 1];
    const el = this.btn('', `maptile${on ? ' on' : ''}`, () => { if (!on) this.brief(l); });
    el.setAttribute('aria-label', `Sector ${l.sector}, ${l.name}`);
    const cy = l.grid.findIndex((r) => r.includes('C')), cx = core ? l.grid[cy].indexOf('C') : 0;
    el.innerHTML = `<svg viewBox="0 0 ${cols} ${rows}">${(l.paths ?? []).map((p) => `<polyline points="${p.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(' ')}"/>`).join('')}<rect x="${cx + 0.1}" y="${cy + 0.1}" width="1.8" height="1.8" rx=".3"/></svg><span>${l.sector}</span>`;
    return el;
  }

  private brief(level: LevelData): void {
    this.level = level;
    const kinds = [...new Set(level.waves.flatMap((w) => w.groups.map((g) => g.type)))] as MalwareKind[];
    const best = this.save.stars[level.id] ?? 0;
    this.show(h('div', { class: 'screen overlay' },
      h('div', { class: 'panel-card brief-card' },
        h('div', { class: 'col' },
          h('div', { class: 'maps' }, ...LEVELS.map((l) => this.mapTile(l, l === level))),
          h('h2', {}, level.name),
          level.brief ? h('p', { class: 'about' }, level.brief) : null,
          h('div', { class: 'facts' },
            h('span', {}, h('b', {}, String(level.waves.length)), ' waves'),
            h('span', {}, h('b', {}, String(level.integrity)), ' integrity'),
            h('span', {}, h('b', {}, String(level.startBits)), ' bits')),
          h('div', { class: 'eyebrow' }, 'Known threats'),
          h('div', { class: 'threats' }, ...kinds.map((k) => h('div', { class: 'threat' }, h('img', { src: this.renderer.icon(k), width: 30, height: 30, alt: '' }), h('span', {}, MALWARE[k].name)))),
          h('div', { class: 'best' }, 'Best ', stars(best)),
        ),
        h('div', { class: 'col' },
          h('div', { class: 'eyebrow' }, 'Briefing'),
          h('ul', { class: 'howto' },
            h('li', {}, 'Drag defenses onto the grid. The number by the ghost is how much of the route that spot covers.'),
            h('li', {}, 'Traffic keeps to its route, and nothing can be built on it. A blocked spot shows red.'),
            h('li', {}, 'Every hostile has a tier. Maroon and armored is toughest. Hits strip it down through red and orange to a bare pale yellow, which is nearly dead.'),
            h('li', {}, 'Tap a defense to upgrade, retarget or sell it. Selling is a full refund until the next wave.'),
          ),
          h('div', { class: 'row end' },
            this.btn('Back', 'ghost', () => this.wipe(() => this.title())),
            this.btn('Connect', 'primary', () => this.start(level))),
        ),
      ),
    ));
  }

  /* ----------------------------------------------------------------- play */

  private start(level: LevelData): void {
    this.stopPlay();
    this.show();
    getSound().scene('build');
    this.handshake(level);
    this.play = new Play(this.renderer, this.hud, level, {
      onEnd: (sim) => this.results(sim),
      onPause: () => this.pause(),
      persist: () => this.persist(),
    }, this.save);
  }

  private pause(): void {
    const p = this.play, snd = getSound();
    if (!p || this.tape) return;
    p.setPaused(true);
    snd.hush(true, !document.hidden); // paused by leaving the app: no buzz, on the way out or on coming back
    if (!document.hidden) snd.play('pause');
    const end = () => { this.tape?.(); this.tape = null; };
    this.tape = showTape({
      still: () => p.still(), hud: this.hud, time: p.sim.time, running: p.running, sound: this.soundToggle(''),
      onResume: () => { end(); p.setPaused(false); snd.hush(false); snd.play('unpause'); },
      onRestart: () => { this.click(); end(); this.start(this.level); },
      onQuit: () => { this.click(); this.wipe(() => { end(); this.title(); }); },
      hover: () => snd.play('hover'),
    });
  }
  private tape: (() => void) | null = null;

  private results(sim: Sim): void {
    const win = sim.result === 'win';
    if (!win) {
      const k = sim.lastLeak, vector = k ? `WAN-${k.port + 1} · ${MALWARE[k.kind].name.toUpperCase()}` : 'UNKNOWN';
      document.body.classList.add('overlay-open');
      showCompromised({ waves: Math.max(0, sim.waveIndex - 1), of: sim.waveCount, vector, kills: sim.kills, earned: sim.earned, onRetry: () => this.start(this.level), onMenu: () => this.title() });
      return;
    }
    const n = sim.stars(), best = n > (this.save.stars[sim.level.id] ?? 0), next = LEVELS[LEVELS.indexOf(this.level) + 1];
    if (best) { this.save.stars[sim.level.id] = n; this.persist(); }
    const snd = getSound(), go = (fn: () => void) => () => { this.click(); this.wipe(() => { close(); fn(); }); };
    const close = showVictory({
      sector: sim.level.sector, name: sim.level.name, waves: sim.waveCount, stars: n, best, hint: `Finish with ${sim.level.stars[n === 1 ? 1 : 0]} integrity for ${n + 1} stars.`,
      integrity: sim.integrity, max: sim.maxIntegrity, kills: sim.kills, earned: sim.earned, next: next?.name ?? null,
      sound: (k, rate) => snd.play(k, { rate }),
      onNext: go(() => { this.demo(); snd.scene('title'); this.brief(next); }), onRetry: go(() => this.start(this.level)), onMenu: go(() => this.title()),
    });
  }
}
