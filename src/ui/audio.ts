/**
 * Synth sound effects: short envelopes on oscillators and filtered noise, no
 * audio files. Every sound has a minimum gap so a swarm doesn't become static.
 */
import { Ambience, type Mood } from './ambience';
import { Hum } from './hum';

type Fn = (a: AudioContext, out: AudioNode, t: number, v: number) => void;
type Spec = { gap: number; fn: Fn };

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  /** Everything passes through here, so the whole sound can fade out before it's stopped: cutting it mid-wave pops. */
  private master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  private last = new Map<string, number>();
  private on = true;
  private amb: Ambience | null = null;
  private hum: Hum | null = null;
  private mood: Mood = 'title';
  private depth = 0;
  private hushed = false;

  get enabled(): boolean { return this.on; }
  set enabled(v: boolean) { this.on = v; this.level(); }

  /** What the ambience should sound like, and how far into the map it is (0 to 1). Kept until audio is allowed to start. */
  scene(mood: Mood, depth = 0): void { this.mood = mood; this.depth = depth; this.hushed = false; this.amb?.set(mood, depth); this.level(); }
  /** Paused: the ambience stops and the tape's buzz takes over, unless `buzz` is off. */
  hush(v: boolean, buzz = true): void { this.hushed = v; this.buzz = buzz; this.level(); }
  private buzz = true;
  /** Whether anything can be heard yet: nothing can before the first tap. */
  get live(): boolean { return this.ctx?.state === 'running'; }
  private level(): void { this.amb?.level(this.on && !this.hushed ? 1 : 0); this.hum?.level(this.on && this.hushed && this.buzz ? 1 : 0); }

  /** The app was away since this context was made: iOS may never let it sound again, even if it says it's running. */
  private stale = false;
  private born = 0;

  /** Listens for taps (the only time iOS lets audio start) and for the app going away and coming back. */
  watch(): void {
    for (const k of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(k, (e) => this.unlock(e), { capture: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.sleep() : this.wake()));
    window.addEventListener('pageshow', () => this.wake());
    window.addEventListener('pagehide', () => this.sleep());
    // iOS can stop the audio before the page hears it's hidden, and what was playing then gets stuck as a buzz. So on
    // touch screens go quiet at the first hint: losing focus, or the system taking over a swipe that began at an edge.
    let edge = false;
    window.addEventListener('pointerdown', (e) => { const m = 44; edge = e.pointerType === 'touch' && (e.clientY > window.innerHeight - m || e.clientY < m || e.clientX < m || e.clientX > window.innerWidth - m); }, { capture: true });
    window.addEventListener('pointercancel', () => { if (edge) this.duck(); }, { capture: true });
    window.addEventListener('blur', () => { if (matchMedia('(pointer: coarse)').matches) this.duck(); });
    window.addEventListener('focus', () => this.wake());
    setInterval(() => { if (this.amb && this.on && !this.hushed && this.ctx?.state === 'running') this.amb.advance(this.ctx.currentTime + 0.9); }, 300);
  }

  /** Must run inside a user gesture on iOS. Pass the event, so a context that didn't survive the background can be replaced. */
  unlock(e?: Event): void {
    // a finger landing doesn't count as a gesture on iOS, lifting it does
    const counts = !!e && (e.type !== 'pointerdown' || (e as PointerEvent).pointerType === 'mouse');
    if (this.ctx && this.stale && counts) { const old = this.ctx; this.fade(0, 0.02); this.ctx = null; old.onstatechange = null; setTimeout(() => void old.close().catch(() => {}), 60); }
    if (!this.ctx) this.build(); else this.wake();
  }

  private sleep(): void {
    if (!this.ctx) return;
    this.stale = true;
    this.fade(0, 0.02);
    setTimeout(() => { if (document.hidden && this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {}); }, 80);
  }
  /** Quiet at once, in case the app is about to leave; back if it didn't. */
  private duck(): void { this.fade(0, 0.02); clearTimeout(this.back); this.back = setTimeout(() => this.wake(), 1500); }
  private back: ReturnType<typeof setTimeout> | undefined;
  private fade(to: number, over: number): void {
    const g = this.master?.gain, t = this.ctx?.currentTime ?? 0; if (!g) return;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + over);
  }

  /** Any state but running: iOS has its own, "interrupted", besides "suspended". */
  private wake(): void {
    if (!this.ctx || document.hidden) return;
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    if (this.master && this.master.gain.value < 1) this.fade(1, 0.15);
  }

  private build(): void {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.stale = false;
    this.born = performance.now();
    this.last.clear(); // its clock starts over
    ctx.onstatechange = () => { if ((ctx.state as string) === 'interrupted') this.stale = true; }; // a call, Siri, another app's audio
    const master = this.master = ctx.createGain(); master.connect(ctx.destination);
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 6;
    this.out = ctx.createGain();
    this.out.gain.value = 0.55;
    this.out.connect(this.comp).connect(master);
    const len = Math.floor(ctx.sampleRate * 0.6);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.amb = new Ambience(ctx, master); // past the compressor, so effects don't make it pump
    this.amb.set(this.mood, this.depth);
    this.hum = new Hum(ctx, master);
    this.level();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  }

  /** `pan` -1 to 1 across the board, `rate` shifts the pitch. */
  play(name: string, o: { pan?: number; rate?: number; vol?: number } = {}): void {
    if (!this.enabled || !this.ctx || !this.out) return;
    // while it's stopped, sounds would pile up and all go off at once when it starts again
    if (this.ctx.state !== 'running' && performance.now() - this.born > 800) return;
    const spec = SOUNDS[name];
    if (!spec) return;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < spec.gap) return;
    this.last.set(name, now);
    let out: AudioNode = this.out;
    if (o.pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); p.connect(this.out); out = p; setTimeout(() => p.disconnect(), 2500); }
    RATE = o.rate ?? 1;
    spec.fn(this.ctx, out, now + 0.005, o.vol ?? 1);
    RATE = 1;
  }
}

/** Pitch multiplier for the sound being built. */
let RATE = 1;
let shared: Sound | null = null;
export function getSound(): Sound {
  if (!shared) shared = new Sound();
  return shared;
}

function tone(a: AudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, attack = 0.004): void {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0 * RATE, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * RATE), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function noise(a: AudioContext, out: AudioNode, t: number, dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', f1?: number): void {
  const buf = shared?.noise;
  if (!buf) return;
  const s = a.createBufferSource();
  s.buffer = buf; s.loop = true;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq * RATE, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1 * RATE, t + dur);
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.1);
  s.stop(t + dur + 0.03);
}

const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

const SOUNDS: Record<string, Spec> = {
  // UI
  click: { gap: 0.03, fn: (a, o, t) => tone(a, o, t, 'sine', 900, 600, 0.05, 0.12) },
  hover: { gap: 0.05, fn: (a, o, t) => tone(a, o, t, 'sine', 1800, 1700, 0.025, 0.03) },
  open: { gap: 0.05, fn: (a, o, t) => { tone(a, o, t, 'triangle', 500, 900, 0.09, 0.1); tone(a, o, t + 0.04, 'sine', 1400, 1500, 0.06, 0.05); } },
  close: { gap: 0.05, fn: (a, o, t) => tone(a, o, t, 'triangle', 800, 420, 0.08, 0.08) },
  // The tape: a key going down and the reels stopping, then letting go and spinning up
  pause: { gap: 0.1, fn: (a, o, t) => { noise(a, o, t, 0.03, 0.24, 2600, 1.2); tone(a, o, t, 'triangle', 190, 70, 0.1, 0.32); tone(a, o, t + 0.02, 'sawtooth', 520, 70, 0.28, 0.06); noise(a, o, t + 0.14, 0.04, 0.16, 1400, 1); tone(a, o, t + 0.14, 'triangle', 130, 60, 0.1, 0.26); } },
  unpause: { gap: 0.1, fn: (a, o, t) => { noise(a, o, t, 0.03, 0.2, 2200, 1.2); tone(a, o, t, 'triangle', 160, 80, 0.08, 0.26); tone(a, o, t + 0.03, 'sawtooth', 80, 460, 0.2, 0.05, 0.05); noise(a, o, t + 0.17, 0.025, 0.12, 3200, 1.4); } },
  // Placement
  pickup: { gap: 0.05, fn: (a, o, t) => { tone(a, o, t, 'triangle', 300, 700, 0.1, 0.12); noise(a, o, t, 0.06, 0.05, 3000, 2); } },
  snap: { gap: 0.04, fn: (a, o, t) => tone(a, o, t, 'square', 2200, 1800, 0.018, 0.025) },
  invalid: { gap: 0.15, fn: (a, o, t) => { tone(a, o, t, 'square', 140, 110, 0.16, 0.08); tone(a, o, t + 0.08, 'square', 120, 95, 0.14, 0.07); } },
  cancel: { gap: 0.08, fn: (a, o, t) => tone(a, o, t, 'sine', 600, 250, 0.12, 0.09) },
  place: {
    gap: 0.05,
    fn: (a, o, t) => {
      // Click-in, then a rising power-up chime.
      noise(a, o, t, 0.05, 0.35, 2500, 1.5);
      tone(a, o, t, 'square', 180, 90, 0.07, 0.15);
      tone(a, o, t + 0.05, 'triangle', 660, 990, 0.16, 0.12);
      tone(a, o, t + 0.12, 'sine', 1320, 1980, 0.22, 0.08);
      noise(a, o, t + 0.04, 0.18, 0.06, 6000, 3, 'highpass');
    },
  },
  sell: { gap: 0.08, fn: (a, o, t) => [1200, 900, 1500].forEach((f, k) => tone(a, o, t + k * 0.05, 'triangle', f, f * 1.02, 0.1, 0.1)) },
  upgrade: {
    gap: 0.1,
    fn: (a, o, t) => {
      [523, 784, 1046, 1568].forEach((f, k) => tone(a, o, t + k * 0.05, 'triangle', f, f, 0.18, 0.11));
      noise(a, o, t, 0.35, 0.05, 5000, 1, 'highpass');
    },
  },
  reroute: { gap: 0.2, fn: (a, o, t) => { tone(a, o, t, 'sawtooth', 220, 440, 0.22, 0.035); noise(a, o, t, 0.25, 0.04, 1200, 4, 'bandpass', 3000); } },
  coin: { gap: 0.035, fn: (a, o, t) => tone(a, o, t, 'sine', r(1900, 2300), 2600, 0.05, 0.035) },
  // Combat
  read: { gap: 0.06, fn: (a, o, t) => { tone(a, o, t, 'sine', r(1700, 2100), 1300, 0.035, 0.022); tone(a, o, t + 0.012, 'square', r(2600, 3200), 2400, 0.012, 0.006); } },
  thump: { gap: 0.1, fn: (a, o, t) => { tone(a, o, t, 'sine', 160, 60, 0.18, 0.28); noise(a, o, t, 0.1, 0.12, 600, 1); } },
  boom: { gap: 0.07, fn: (a, o, t) => { noise(a, o, t, 0.4, 0.32, 900, 0.8, 'lowpass', 150); tone(a, o, t, 'sine', 110, 40, 0.3, 0.25); } },
  // the cell: walls clap shut, it draws in, then it goes off
  seal: { gap: 0.06, fn: (a, o, t) => { noise(a, o, t, 0.05, 0.2, 3200, 2.5); tone(a, o, t, 'triangle', 520, 1500, 0.14, 0.07); noise(a, o, t + 0.17, 0.45, 0.4, 1000, 0.8, 'lowpass', 120); tone(a, o, t + 0.17, 'sine', 120, 38, 0.36, 0.34); } },
  sealSmall: { gap: 0.05, fn: (a, o, t) => { noise(a, o, t, 0.03, 0.1, 3800, 3); noise(a, o, t + 0.1, 0.18, 0.2, 1300, 0.9, 'lowpass', 220); tone(a, o, t + 0.1, 'sine', r(170, 210), 60, 0.16, 0.14); } },
  // the railgun: the barrel's whole charge leaving at once
  rail: { gap: 0.08, fn: (a, o, t) => { noise(a, o, t, 0.07, 0.6, 5200, 0.7, 'bandpass', 1400); tone(a, o, t, 'sawtooth', 1900, 90, 0.2, 0.16); tone(a, o, t, 'sine', 150, 32, 0.55, 0.5); noise(a, o, t + 0.03, 0.8, 0.26, 1600, 0.6, 'lowpass', 90); } },
  rupture: { gap: 0.1, fn: (a, o, t) => { noise(a, o, t, 0.12, 0.35, 4200, 1.6); for (let k = 0; k < 4; k++) noise(a, o, t + 0.03 * k, 0.05, 0.16, r(2400, 6000), 5); noise(a, o, t + 0.05, 0.9, 0.42, 900, 0.7, 'lowpass', 70); tone(a, o, t + 0.05, 'sine', 95, 28, 0.7, 0.45); } },
  link: { gap: 0.3, fn: (a, o, t) => { [330, 440, 660, 880].forEach((f, k) => tone(a, o, t + k * 0.22, 'triangle', f, f, 0.12, 0.05)); noise(a, o, t, 1.1, 0.035, 700, 2, 'bandpass', 4200); } },
  pop: { gap: 0.04, fn: (a, o, t) => noise(a, o, t, 0.08, 0.12, 1800, 1.5) },
  kill: { gap: 0.04, fn: (a, o, t) => { tone(a, o, t, 'square', r(700, 1100), 120, 0.08, 0.05); noise(a, o, t, 0.05, 0.06, 4000, 3); } },
  crack: { gap: 0.1, fn: (a, o, t) => { noise(a, o, t, 0.3, 0.3, 2500, 0.8, 'bandpass', 400); tone(a, o, t, 'sawtooth', 300, 60, 0.3, 0.12); } },
  burst: { gap: 0.15, fn: (a, o, t) => { for (let k = 0; k < 5; k++) tone(a, o, t + k * 0.025, 'square', r(500, 1400), 200, 0.06, 0.04); } },
  alarm: {
    gap: 0.25,
    fn: (a, o, t) => {
      tone(a, o, t, 'sawtooth', 880, 660, 0.14, 0.12);
      tone(a, o, t + 0.15, 'sawtooth', 880, 660, 0.14, 0.1);
      noise(a, o, t, 0.2, 0.18, 300, 0.6, 'lowpass');
    },
  },
  steal: { gap: 0.2, fn: (a, o, t) => [1500, 1100, 800].forEach((f, k) => tone(a, o, t + 0.1 + k * 0.06, 'square', f, f * 0.9, 0.06, 0.05)) },
  // Waves
  wave: {
    gap: 0.5,
    fn: (a, o, t) => {
      tone(a, o, t, 'sawtooth', 110, 220, 0.5, 0.1, 0.08);
      tone(a, o, t, 'sawtooth', 165, 330, 0.5, 0.06, 0.08);
      noise(a, o, t, 0.5, 0.06, 400, 2, 'bandpass', 2500);
    },
  },
  early: { gap: 0.3, fn: (a, o, t) => [660, 880, 1320].forEach((f, k) => tone(a, o, t + k * 0.04, 'square', f, f, 0.07, 0.05)) },
  clear: { gap: 0.5, fn: (a, o, t) => [523, 659, 784, 1046].forEach((f, k) => tone(a, o, t + k * 0.07, 'triangle', f, f, 0.25, 0.12)) },
  win: {
    gap: 1,
    fn: (a, o, t) => {
      // timed to the board: slow motion, everything drawn into the Core, and the release at 1.15 s
      tone(a, o, t, 'sine', 320, 90, 0.55, 0.22);
      tone(a, o, t + 0.5, 'sawtooth', 98, 392, 0.65, 0.09, 0.55); tone(a, o, t + 0.5, 'triangle', 196, 784, 0.65, 0.12, 0.55); noise(a, o, t + 0.55, 0.6, 0.12, 500, 1.4, 'bandpass', 5200);
      const T = t + 1.15;
      tone(a, o, T, 'sine', 170, 44, 0.9, 0.55); tone(a, o, T, 'triangle', 240, 90, 0.35, 0.3); noise(a, o, T, 1.1, 0.24, 3200, 0.5, 'lowpass', 120);
      [131, 262, 392, 523, 659, 784].forEach((f, k) => tone(a, o, T + k * 0.012, k ? 'triangle' : 'sawtooth', f, f, 1.7 - k * 0.1, k ? 0.1 : 0.06, 0.01));
    },
  },
  rise: { gap: 0.05, fn: (a, o, t) => { tone(a, o, t, 'triangle', 523, 523, 0.4, 0.12); tone(a, o, t, 'sine', 1046, 1046, 0.55, 0.06); } },
  secured: { gap: 0.5, fn: (a, o, t) => { noise(a, o, t, 0.35, 0.08, 900, 1, 'bandpass', 6000); [349, 440, 523, 698].forEach((f) => tone(a, o, t + 0.1, 'triangle', f, f, 0.7, 0.07, 0.03)); [262, 392, 523, 659, 1046].forEach((f) => tone(a, o, t + 0.62, 'triangle', f, f, 1.3, 0.08, 0.02)); [1318, 1568, 2093, 2637].forEach((f, k) => tone(a, o, t + 0.66 + k * 0.06, 'sine', f, f, 0.5, 0.045)); } },
  star: { gap: 0.1, fn: (a, o, t) => { tone(a, o, t, 'sine', 180, 60, 0.16, 0.36); noise(a, o, t, 0.05, 0.16, 3800, 1); tone(a, o, t, 'triangle', 784, 784, 0.6, 0.16); tone(a, o, t, 'sine', 1568, 1568, 0.8, 0.08); tone(a, o, t + 0.05, 'sine', 2352, 2352, 0.5, 0.035); } },
  flawless: { gap: 0.5, fn: (a, o, t) => { [523, 659, 784, 1046, 1318, 1568].forEach((f, k) => tone(a, o, t + 0.08 + k * 0.05, 'triangle', f, f, 1.5 - k * 0.1, 0.09, 0.01)); tone(a, o, t + 0.08, 'sawtooth', 131, 131, 1.4, 0.05, 0.02); [2093, 2637, 3136, 4186].forEach((f, k) => tone(a, o, t + 0.45 + k * 0.08, 'sine', f, f, 0.6, 0.035)); } },
  tally: { gap: 0.03, fn: (a, o, t) => tone(a, o, t, 'square', 1500, 1300, 0.02, 0.022) },
  lose: {
    gap: 1,
    fn: (a, o, t) => {
      [392, 311, 262, 196].forEach((f, k) => tone(a, o, t + k * 0.16, 'sawtooth', f, f * 0.97, 0.35, 0.08));
      noise(a, o, t, 1.2, 0.12, 2000, 0.5, 'lowpass', 100);
    },
  },
};
