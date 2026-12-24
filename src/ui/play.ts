/** One map being played: fixed-step sim, rendering, placement input and the console. */
import { Runner } from '@engine/index';
import { DT, Sim, type Malware, type Tower } from '../game/sim';
import { TOWERS, TOWER_ORDER } from '../game/data';
import { HeroDirector } from './hero';
import type { LevelData, TowerKind } from '../game/types';
import { Renderer, type Ghost, type View } from '../game3d/renderer';
import { modelKey } from '../game3d/models';
import { Hud } from './hud';
import { AssetPanel } from './asset';
import { getSound } from './audio';
import type { SaveData } from '../meta/save';

export interface PlayHooks {
  onEnd(sim: Sim): void;
  onPause(): void;
  persist(): void;
}

interface Drag {
  kind: TowerKind;
  pointerId: number;
  sx: number;
  sy: number;
  moved: boolean;
  touch: boolean;
  /** Started on a build card (vs. on the board while armed). */
  fromCard: HTMLElement | null;
}

const TAP_SLOP = 8;

export class Play {
  readonly sim: Sim;
  private runner: Runner;
  private raf = 0;
  private last = 0;
  paused = false;
  private ended = false;
  /** Seconds left on the board after the last leak or kill, before the result comes up. */
  private endAt = 0;
  private speed = 1;
  private hud: Hud | null = null;
  private asset: AssetPanel | null = null;
  /** Everything on the page that was mid-animation when the game was paused. */
  private held: Animation[] = [];
  private view: View = { selected: null, preview: null, hoverTower: null, hoverCell: null, hoverPacket: null, ghost: null };
  private drag: Drag | null = null;
  private armed: TowerKind | null = null;
  private lastSnapCell = '';
  private bot: HeroDirector | null = null;
  private frames = 0;
  private canvasDown: { id: number; x: number; y: number; touch: boolean } | null = null;
  private disposers: (() => void)[] = [];

  constructor(
    private renderer: Renderer,
    private root: HTMLElement,
    level: LevelData,
    private hooks: PlayHooks | null,
    private save: SaveData | null,
    demo = false,
  ) {
    this.sim = new Sim(level, demo ? 7 : (Date.now() & 0xffff) + 1);
    this.runner = new Runner(() => this.tick(), { dt: DT, budgetMs: 12, maxStepsPerFrame: 8 });
    renderer.wide = demo;
    renderer.hero = demo ? { x: 11, z: 5.75, rows: 8, at: 0.7, elev: 0.66 } : null;
    renderer.resize(this.sim);
    renderer.sound = demo ? null : getSound();
    if (demo) {
      this.bot = new HeroDirector((k) => this.renderer.ready(k));
    } else {
      this.hud = new Hud(root, this.sim, {
        menu: () => this.requestPause(),
        speed: () => this.toggleSpeed(),
        startWave: () => this.startWave(),
        repair: () => { if (this.sim.repair()) this.flush(); else getSound().play('invalid'); },
        cardDown: (k, e, el) => this.cardDown(k, e, el),
        icon: (k) => renderer.icon(k),
        tab: (t) => { if (t !== 'asset') this.select(null, true); getSound().play('hover'); },
      });
      this.asset = new AssetPanel(this.hud.asset, {
        upgrade: (t, id) => { if (this.sim.upgrade(t, id)) this.flush(); },
        sell: (t) => { this.sim.sell(t); this.select(null); this.flush(); },
        target: (t, m) => this.sim.setTargeting(t, m),
        unfocus: (t) => this.sim.setFocus(t, null),
        close: () => this.select(null),
        preview: (q) => { this.view.preview = q; },
        sound: (n) => getSound().play(n),
        icon: (t) => renderer.icon(modelKey(t.kind, t.path)),
      });
      renderer.tokens.onArrive = () => { this.hud?.bump(); getSound().play('coin'); };
      renderer.enter();
      this.bindInput();
      this.coachStep();
    }
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) {
      // Test hook for the screenshot script: board geometry and the live sim.
      (window as unknown as { __ttd: () => unknown }).__ttd = () => ({ ...this.renderer.L, play: this });
      (window as unknown as { __sim: Sim }).__sim = this.sim;
      (window as unknown as { __r: Renderer }).__r = this.renderer;
    }
  }

  /* ---------------------------------------------------------------- input */

  private on<K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions): void {
    target.addEventListener(type, fn as EventListener, opts);
    this.disposers.push(() => target.removeEventListener(type, fn as EventListener, opts));
  }

  private bindInput(): void {
    const cv = this.renderer.canvas;
    this.on(window, 'pointermove', (e) => this.pointerMove(e));
    this.on(window, 'pointerup', (e) => this.pointerUp(e));
    this.on(window, 'pointercancel', (e) => this.pointerCancel(e));
    this.on(cv, 'pointerdown', (e) => this.canvasPointerDown(e));
    this.on(cv, 'contextmenu', (e) => { e.preventDefault(); this.disarm(); this.select(null); });
    this.on(cv, 'pointerleave', () => { this.view.hoverCell = null; this.view.hoverTower = null; if (!this.drag && this.armed) this.view.ghost = null; });
    this.on(window, 'keydown', (e) => this.key(e));
    const vis = () => { if (document.hidden && !this.ended) this.requestPause(); };
    document.addEventListener('visibilitychange', vis);
    this.disposers.push(() => document.removeEventListener('visibilitychange', vis));
  }

  /** Touch drags hold the ghost above the finger so it stays visible. */
  private ghostPoint(x: number, y: number, touch: boolean, moved: boolean): [number, number] {
    if (!touch || !moved) return [x, y];
    return [x, y - Math.max(22, this.renderer.L.cell * 0.7)];
  }

  private cardDown(kind: TowerKind, e: PointerEvent, el: HTMLElement): void {
    if (this.ended || e.button > 0) return;
    e.preventDefault();
    getSound().unlock();
    try { el.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
    this.select(null);
    this.drag = { kind, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, touch: e.pointerType === 'touch', fromCard: el };
    el.classList.add('press');
    getSound().play('hover');
  }

  private canvasPointerDown(e: PointerEvent): void {
    if (this.ended || e.button > 0) return;
    getSound().unlock();
    const touch = e.pointerType === 'touch';
    const cell = this.renderer.cellAt(e.clientX, e.clientY);
    if (this.armed && cell && this.sim.towerAtCell(cell[0], cell[1])) this.disarm();
    if (this.armed) {
      // Armed: the board behaves like a drag source too.
      this.drag = { kind: this.armed, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, touch, fromCard: null };
      this.updateGhost(e.clientX, e.clientY);
      return;
    }
    this.canvasDown = { id: e.pointerId, x: e.clientX, y: e.clientY, touch };
  }

  private pointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (d && e.pointerId === d.pointerId) {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > TAP_SLOP) {
        d.moved = true;
        if (d.fromCard) {
          document.body.classList.add('dragging');
          d.fromCard.classList.add('taken');
          this.view.carrying = d.kind;
          this.hud?.carry(d.kind, d.sx, d.sy);
          getSound().play('pickup');
          this.disarm();
        }
      }
      if (d.moved || !d.fromCard) this.updateGhost(e.clientX, e.clientY);
      return;
    }
    if (e.pointerType === 'mouse') {
      const cell = this.renderer.cellAt(e.clientX, e.clientY);
      this.view.hoverCell = cell;
      this.view.hoverTower = cell ? this.sim.towerAtCell(cell[0], cell[1]) : null;
      this.view.hoverPacket = this.view.selected ? this.focusable(e.clientX, e.clientY, false) : null;
      if (this.armed) this.updateGhost(e.clientX, e.clientY, this.armed);
      this.renderer.canvas.style.cursor = (this.view.hoverTower || this.view.hoverPacket) && !this.armed ? 'pointer' : 'default';
    }
  }

  private updateGhost(px: number, py: number, kind?: TowerKind): void {
    const d = this.drag;
    const k = kind ?? d?.kind;
    if (!k) return;
    const [x, y] = this.ghostPoint(px, py, d?.touch ?? false, d?.moved ?? false);
    const cell = this.renderer.cellAt(x, y);
    const check = cell ? this.sim.checkPlacement(k, cell[0], cell[1]) : null;
    const g: Ghost = { kind: k, x, y, cell, check };
    this.view.ghost = g;
    if (d?.fromCard && d.moved) this.hud?.carryTo(x, y, !!cell); // in hand until the board's own ghost takes over
    const key = cell ? `${cell[0]},${cell[1]}` : '';
    if (key && key !== this.lastSnapCell) getSound().play('snap');
    this.lastSnapCell = key;
  }

  private pointerUp(e: PointerEvent): void {
    const d = this.drag;
    if (d && e.pointerId === d.pointerId) {
      this.drag = null;
      this.letGo(d);
      if (d.fromCard && !d.moved) {
        // A tap on a card arms it for tap-to-place.
        if (this.armed === d.kind) this.disarm();
        else this.arm(d.kind);
        return;
      }
      this.drop(d, e.clientX, e.clientY);
      return;
    }
    const c = this.canvasDown;
    if (c && c.id === e.pointerId) {
      this.canvasDown = null;
      if (Math.hypot(e.clientX - c.x, e.clientY - c.y) > TAP_SLOP * 2) return;
      // With a tower selected, tapping a hostile makes it that tower's priority.
      const sel = this.view.selected, m = sel ? this.focusable(e.clientX, e.clientY, c.touch) : null;
      if (sel && m) { this.sim.setFocus(sel, sel.focus === m ? null : m); getSound().play('snap'); return; }
      // Tapping the selected tower keeps it open; tap empty board or × to close.
      this.select(this.towerNear(e.clientX, e.clientY));
    }
  }

  /** A packet near the pointer that the selected tower could be told to deal with first. */
  private focusable(px: number, py: number, touch: boolean): Malware | null {
    const t = this.view.selected; if (!t || !t.def.targets) return null;
    const m = this.renderer.packetAt(px, py, touch ? 30 : 20);
    return m && this.sim.inReach(t, m) ? m : null;
  }

  /** Tower under a tap, with some slack: fingers land off-center on small cells. */
  private towerNear(px: number, py: number): Tower | null {
    const cell = this.renderer.cellAt(px, py);
    const exact = cell ? this.sim.towerAtCell(cell[0], cell[1]) : null;
    if (exact) return exact;
    const reach = this.renderer.L.cell * 0.85;
    let best: Tower | null = null;
    let bestD = reach * reach;
    for (const t of this.sim.towers) {
      const [x, y] = this.renderer.cellCenter(t.cx, t.cy);
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  private pointerCancel(e: PointerEvent): void {
    const d = this.drag;
    if (d && e.pointerId === d.pointerId) {
      this.drag = null;
      this.letGo(d);
      this.view.ghost = null;
    }
    if (this.canvasDown?.id === e.pointerId) this.canvasDown = null;
  }

  private letGo(d: Drag): void {
    d.fromCard?.classList.remove('press', 'taken');
    document.body.classList.remove('dragging');
    this.view.carrying = null;
    this.hud?.carry(null);
  }

  private drop(d: Drag, px: number, py: number): void {
    const [x, y] = this.ghostPoint(px, py, d.touch, d.moved);
    const cell = this.renderer.cellAt(x, y);
    const back = this.cardCenter(d.kind);
    if (cell) {
      const tower = this.sim.place(d.kind, cell[0], cell[1]);
      if (tower) {
        this.flush();
        this.coachStep();
        if (this.armed && TOWERS[this.armed].cost > this.sim.bits) this.disarm();
        // A mouse keeps its ghost while armed (it follows hover); a finger lifts it.
        if (!this.armed || d.touch) this.view.ghost = null;
        return;
      }
      getSound().play('invalid');
      const [cx, cy] = this.renderer.cellCenter(cell[0], cell[1]);
      if (!this.armed) this.renderer.returnGhost(d.kind, cx, cy, back[0], back[1]);
      if (!this.armed || d.touch) this.view.ghost = null;
      return;
    }
    if (!this.armed) {
      getSound().play('cancel');
      this.renderer.returnGhost(d.kind, x, y, back[0], back[1]);
    }
    this.view.ghost = null;
  }

  private cardCenter(kind: TowerKind): [number, number] {
    const el = this.hud?.cards.get(kind);
    if (!el) return [0, 0];
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  private arm(kind: TowerKind): void {
    this.armed = kind;
    this.hud?.setArmed(kind);
    this.select(null);
    getSound().play('pickup');
  }

  private disarm(): void {
    if (!this.armed) return;
    this.armed = null;
    this.hud?.setArmed(null);
    if (!this.drag) this.view.ghost = null;
  }

  private key(e: KeyboardEvent): void {
    if (this.ended || e.repeat) return;
    if (this.paused) return;
    const n = Number(e.key);
    if (n >= 1 && n <= TOWER_ORDER.length) {
      const k = TOWER_ORDER[n - 1];
      if (this.armed === k) this.disarm(); else this.arm(k);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.startWave(); }
    else if (e.key === 'Escape') {
      if (this.armed || this.view.selected) { this.disarm(); this.select(null); }
      else this.requestPause();
    } else if (e.key === 'p' || e.key === 'P') this.requestPause();
    else if (e.key === 'f' || e.key === 'F') this.toggleSpeed();
    else if ((e.key === 'Delete' || e.key === 'Backspace') && this.view.selected) {
      this.sim.sell(this.view.selected);
      this.select(null);
      this.flush();
    }
  }

  /* -------------------------------------------------------------- actions */

  private select(t: Tower | null, keepTab = false): void {
    const prev = this.view.selected;
    this.view.selected = t;
    this.view.preview = null;
    if (t) {
      this.disarm();
      this.asset?.open(t, this.sim);
      this.hud?.setTab('asset');
      if (t !== prev) getSound().play('open');
    } else if (prev) {
      this.asset?.close();
      if (!keepTab) this.hud?.setTab('deploy');
      getSound().play('close');
    }
  }

  private startWave(): void {
    if (this.ended || !this.sim.canStartWave()) return;
    getSound().unlock();
    this.sim.startWave();
    this.flush();
  }

  private toggleSpeed(): void {
    this.speed = this.speed === 1 ? 2 : 1;
    this.runner.speed = this.speed;
    this.hud?.setSpeed(this.speed);
    getSound().play('click');
  }

  private requestPause(): void {
    if (this.ended || this.paused) return;
    this.setPaused(true);
    this.hooks?.onPause();
  }

  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = this.runner.paused = p;
    this.hud?.hold(p);
    if (p) { // the loop stops altogether: board, effects and UI
      cancelAnimationFrame(this.raf);
      if (this.drag) this.letGo(this.drag);
      this.drag = null; this.view.ghost = null; this.disarm();
      this.held = document.getAnimations().filter((a) => a.playState === 'running');
      for (const a of this.held) a.pause();
    } else {
      for (const a of this.held) a.play();
      this.held = [];
      this.last = performance.now();
      if (!this.stepDt) this.raf = requestAnimationFrame(this.frame);
    }
  }

  /** The paused game as a picture. Nothing in it advances. */
  still(): HTMLCanvasElement { this.renderer.draw(this.sim, this.view, 0, true, this.speed); return this.renderer.picture(); }

  /** Drains sim events into effects and UI right away (commands made between steps). */
  private flush(): void {
    const ev = this.sim.events;
    if (!ev.length) return;
    if (this.hud) this.renderer.tokens.to = this.hud.counterPos();
    this.renderer.consume(this.sim, ev);
    if (this.hud) this.uiEvents();
    this.sim.events = [];
  }

  private uiEvents(): void {
    const hud = this.hud!;
    for (const e of this.sim.events) {
      hud.record(e);
      if (e.type === 'waveStart') {
        const final = e.wave === this.sim.waveCount - 1;
        hud.banner(final ? 'Final wave' : `Wave ${e.wave + 1}`, e.early ? `Called early  +${e.early} bits` : 'Incoming', final ? 'bad' : 'wave');
        getSound().play('wave');
        getSound().scene('wave', e.wave / Math.max(1, this.sim.waveCount - 1));
        if (e.early) getSound().play('early');
        hud.hideBrief();
        this.coachStep();
      } else if (e.type === 'waveClear') {
        if (e.wave < this.sim.waveCount - 1) hud.banner(`Wave ${e.wave + 1} cleared`, `+${e.bonus} bits`, 'clear');
        if (e.wave < this.sim.waveCount - 1) getSound().play('clear');
        if (this.sim.buildPhase && e.wave < this.sim.waveCount - 1) getSound().scene('build');
        const b = this.sim.board, [x, y] = this.renderer.cellCenter(b.coreX, b.coreY);
        for (let k = 0; k < 6; k++) this.renderer.tokens.token(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30);
        this.maybeBrief();
        this.coachStep();
      } else if (e.type === 'end') {
        getSound().play(e.result === 'win' ? 'win' : 'lose');
        getSound().scene(e.result === 'win' ? 'won' : 'lost');
        if (e.result === 'win') this.renderer.victory();
      }
    }
  }

  /** Brief the player the first time a malware kind is about to show up. */
  private maybeBrief(): void {
    if (!this.hud || !this.save || !this.sim.buildPhase) return;
    for (const k of this.hud.newThreats(this.sim)) {
      if (this.save.seen[k] && this.sim.waveIndex > 0) continue;
      if (k === 'worm' && this.sim.waveIndex === 0) continue; // the tutorial covers the first wave
      this.save.seen[k] = true;
      this.hooks?.persist();
      this.hud.showBrief(k, true);
      return;
    }
  }

  private coachStep(): void {
    const hud = this.hud;
    const save = this.save;
    if (!hud || !save) return;
    const done = (k: string) => save.tips[k];
    const mark = (k: string) => { save.tips[k] = true; this.hooks?.persist(); };
    requestAnimationFrame(() => {
      if (!done('place')) {
        if (this.sim.towers.length) { mark('place'); }
        else if (!this.sim.buildPhase) { hud.coach(null); return; }
        else { hud.coach('Drag a defense onto the grid', hud.cards.get('inspector')!); return; }
      }
      if (!done('start')) {
        if (this.sim.waveIndex > 0) mark('start');
        else { hud.coach('Start the wave when ready', hud.goButton); return; }
      }
      if (!this.sim.board.fixed && !done('maze') && this.sim.buildPhase && this.sim.waveIndex >= 1) {
        mark('maze');
        hud.banner('Tip', 'Traffic paths around your defenses. Build walls to make the route longer.', 'tip');
      }
      hud.coach(null);
    });
  }

  /* ------------------------------------------------------------------ loop */

  private tick(): void {
    if (this.bot) {
      if (Math.round(this.sim.time / DT) % 15 === 0) this.bot.act(this.sim);
    }
    this.sim.step();
  }

  private frame = (now: number) => {
    if (!this.stepDt) this.raf = requestAnimationFrame(this.frame);
    const dt = this.stepDt || Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) this.runner.frame(dt);
    if (this.hud && this.frames++ % 30 === 0) this.renderer.tokens.to = this.hud.counterPos();
    if (this.sim.events.length) {
      this.renderer.consume(this.sim, this.sim.events);
      if (this.hud) this.uiEvents();
      this.sim.events = [];
    }
    // Keep the ghost's check fresh while malware moves under it.
    if (this.view.ghost?.cell && (this.drag || this.armed)) {
      const [cx, cy] = this.view.ghost.cell;
      this.view.ghost.check = this.sim.checkPlacement(this.view.ghost.kind, cx, cy);
    }
    if (this.view.hoverPacket && !this.view.hoverPacket.alive) this.view.hoverPacket = null;
    this.renderer.draw(this.sim, this.view, dt, this.paused, this.speed);
    if (!this.paused) this.renderer.watchPerf(dt);
    this.hud?.update(this.sim, dt);
    this.asset?.update(this.sim, this.renderer.now);
    if (this.sim.result && !this.ended) {
      if (!this.endAt) {
        this.endAt = this.bot ? 1.6 : this.sim.result === 'win' ? 2.7 : 1.1;
        if (this.drag) this.letGo(this.drag);
        this.drag = null;
        this.view.ghost = null;
        this.disarm();
        this.select(null);
      }
      if ((this.endAt -= dt) <= 0) {
        this.ended = true;
        this.hooks?.onEnd(this.sim);
      }
    }
    if (this.bot && this.ended) this.restartDemo();
  };

  /** Test hook: stops the clock and runs `n` frames of `dt` seconds, so a slow renderer can film real motion. */
  stepFrames(n: number, dt = 1 / 30): void { cancelAnimationFrame(this.raf); this.stepDt = dt; for (let i = 0; i < n; i++) { this.renderer.blind = i < n - 1; this.frame(performance.now()); } }
  private stepDt = 0;

  private restartDemo(): void {
    const s = new Sim(this.sim.level, ((Math.random() * 1e6) | 0) + 1);
    (this as { sim: Sim }).sim = s;
    this.bot = new HeroDirector((k) => this.renderer.ready(k));
    this.endAt = 0; this.ended = false;
    this.renderer.resize(s);
  }

  /** For the pause screen: how the picture is running on this device. */
  get running(): string { const r = this.renderer; return r.pace ? `${Math.round(1 / r.pace)} FPS · ${r.stats.ratio.toFixed(1)}x sharpness` : ''; }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    for (const d of this.disposers) d();
    this.disposers = [];
    this.hud?.dispose();
    if (this.hud) this.root.innerHTML = '';
    this.renderer.tokens.onArrive = null;
  }
}
