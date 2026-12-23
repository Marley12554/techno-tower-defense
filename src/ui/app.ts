/** Screens: title, map briefing, pause, results. The canvas behind them is always live. */
import type { Sim } from '../game/sim';
import { LEVELS } from '../game/levels';
import { HERO } from './hero';
import { MALWARE } from '../game/data';
import type { LevelData, MalwareKind } from '../game/types';
import { Renderer } from '../game3d/renderer';
import { showCompromised } from './compromised';
import { loadSave, writeSave, type SaveData } from '../meta/save';
import { update } from '../meta/update';
import { Play } from './play';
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
    window.addEventListener('pointerdown', () => snd.unlock(), { capture: true });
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
    const next = () => { if (this.renderer.warm()) setTimeout(next, 60); };
    setTimeout(next, 500);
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

  private soundToggle(): HTMLButtonElement {
    const label = () => `Sound ${this.save.sound ? 'on' : 'off'}`;
    const b = this.btn(label(), 'ghost small', () => {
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
    this.show(h('div', { class: 'screen title' },
      h('div', { class: 'logo', 'data-text': 'TECHNO' },
        h('span', { class: 'l1', 'data-text': 'TECHNO' }, 'TECHNO'),
        h('span', { class: 'l2' }, 'TOWER DEFENSE')),
      h('div', { class: 'row' },
        this.btn('Play', 'primary big', () => { this.goFullscreen(); this.wipe(() => this.brief(this.level)); })),
      this.soundToggle(),
    ));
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
            h('li', {}, 'Round blue packets are yours, so towers leave them alone: they pay bits when they reach the Core in time. Slow them too much and they time out.'),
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
    this.handshake(level);
    this.play = new Play(this.renderer, this.hud, level, {
      onEnd: (sim) => this.results(sim),
      onPause: () => this.pause(),
      persist: () => this.persist(),
    }, this.save);
  }

  private pause(): void {
    const p = this.play;
    if (!p) return;
    p.setPaused(true);
    this.show(h('div', { class: 'screen overlay' },
      h('div', { class: 'panel-card narrow' },
        h('div', { class: 'eyebrow' }, `Sector ${this.level.sector} · wave ${p.sim.waveIndex}/${p.sim.waveCount}`),
        h('h2', {}, 'Paused'),
        this.btn('Resume', 'primary', () => { this.show(); p.setPaused(false); }),
        this.btn('Restart', 'ghost', () => this.start(this.level)),
        this.soundToggle(),
        this.btn('Quit to menu', 'ghost', () => this.wipe(() => this.title())),
        h('small', { class: 'running' }, p.running),
      ),
    ));
  }

  private results(sim: Sim): void {
    const win = sim.result === 'win';
    if (!win) {
      const k = sim.lastLeak, vector = k ? `WAN-${k.port + 1} · ${MALWARE[k.kind].name.toUpperCase()}` : 'UNKNOWN';
      document.body.classList.add('overlay-open');
      showCompromised({ waves: Math.max(0, sim.waveIndex - 1), of: sim.waveCount, vector, kills: sim.kills, earned: sim.earned, onRetry: () => this.start(this.level), onMenu: () => this.title() });
      return;
    }
    const n = sim.stars();
    if (win && n > (this.save.stars[sim.level.id] ?? 0)) { this.save.stars[sim.level.id] = n; this.persist(); }
    const stat = (k: string, v: string) => h('div', { class: 'stat-cell' }, h('b', {}, v), h('span', {}, k));
    this.show(h('div', { class: 'screen overlay result win' },
      h('div', { class: 'panel-card narrow' },
        h('div', { class: 'eyebrow' }, `Sector ${sim.level.sector} · ${sim.level.name}`),
        h('h2', { class: 'big-title' }, 'Core secured'),
        stars(n),
        h('div', { class: 'stat-grid' },
          stat('integrity', `${sim.integrity}/${sim.maxIntegrity}`),
          stat('malware purged', String(sim.kills)),
          stat('packets delivered', `${sim.delivered}/${sim.delivered + sim.timedOut}`),
          stat('bits earned', String(sim.earned)),
        ),
        n < 3 ? h('div', { class: 'hint' }, `Finish with ${sim.level.stars[0]} integrity for 3 stars.`) : null,
        h('div', { class: 'row' },
          this.btn('Menu', 'ghost', () => this.wipe(() => this.title())),
          this.btn('Play again', 'primary', () => this.start(this.level))),
      ),
    ));
  }
}
