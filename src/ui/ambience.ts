/**
 * The bed under the sound effects: slow chords, a short clean melody of single notes, and a pulse while an attack is on.
 * Everything is written on one grid of steps, so the chord, the melody and the pulse always agree on the beat and on which
 * chord is sounding. Chords cross-fade (sliding from one to the next sounded like a siren). No steady noise: a hiss of
 * "server room air" just sounded like a fan. A minor / C major, plain triads, between about 160 and 1050 Hz, since a
 * phone's speaker plays nothing much below that.
 */
export type Mood = 'title' | 'build' | 'wave' | 'lost' | 'won';

interface Scene {
  /** Chords as MIDI notes, low to high, one per bar of 16 steps, neighbors sharing notes. */
  chords: number[][];
  /** Seconds per step. */
  step: number;
  /** Level of the chord, and how bright it is (Hz). */
  pad: number; bright: number;
  /** Level of the melody, and the chance that a bar has one. */
  tune: number; often: number;
  /** Level of the pulse. 0 = none. */
  pulse: number;
}
const Am = [57, 60, 64, 69], F = [57, 60, 65, 69], C = [55, 60, 64, 67], G = [55, 59, 62, 67], Dm = [57, 62, 65, 69], E = [56, 59, 64, 68], Em = [55, 59, 64, 67], C2 = [60, 64, 67, 72], F2 = [60, 65, 69, 72], G2 = [59, 62, 67, 71];
const SCENES: Record<Mood, Scene> = {
  title: { chords: [Am, F, C, G], step: 0.5, pad: 0.075, bright: 950, tune: 0.06, often: 1, pulse: 0 },
  build: { chords: [F, C, Am, G], step: 0.6, pad: 0.052, bright: 760, tune: 0.045, often: 0.7, pulse: 0 },
  wave: { chords: [Am, F, Dm, E], step: 0.32, pad: 0.05, bright: 850, tune: 0, often: 0, pulse: 0.075 },
  lost: { chords: [Am, Em, Dm, Am], step: 0.55, pad: 0.066, bright: 560, tune: 0.035, often: 0.5, pulse: 0 },
  won: { chords: [C2, F2, C2, G2], step: 0.44, pad: 0.065, bright: 1300, tune: 0.06, often: 1, pulse: 0 },
};
/** Phrases: [step, which note of the chord (an octave up)]. A few notes each, on the beat, with room to ring. */
const PHRASES: [number, number][][] = [
  [[0, 3], [4, 2], [8, 1]],
  [[0, 1], [4, 2], [6, 3], [12, 2]],
  [[4, 2], [8, 3]],
  [[0, 2], [2, 3], [8, 1]],
  [[0, 3], [8, 2], [12, 1]],
];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Everything, against the effects. */
const LOUD = 2;
const BAR = 16, BEAT = [1, 0, 0, 0.7, 0, 0, 0.85, 0];
interface Bank { outs: GainNode[]; osc: OscillatorNode[][] }

export class Ambience {
  private bus: GainNode;
  private pad: GainNode; private low: BiquadFilterNode; private echo: DelayNode;
  /** Two sets of voices: one sounds the chord, the other takes the next. */
  private banks: Bank[] = [];
  private on = 0;
  private mood: Mood = 'title';
  private k = 0;
  private started = false;
  /** The next step to write, and when it falls. */
  private step = 0; private at = 0;
  private notes = Am; private changed = 0;
  private phrase: [number, number][] = []; private said = -1;

  constructor(private ctx: BaseAudioContext, out: AudioNode) {
    const c = ctx, now = c.currentTime, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const lfo = (rate: number, depth: number, p: AudioParam) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(p); o.start(now); };
    this.bus = gain(0, out);
    this.pad = gain(0, this.bus);
    this.low = filter('lowpass', 700, 0.6, this.pad); lfo(0.07, 150, this.low.frequency);
    const swell = [0, 1, 2, 3].map((v) => { const g = gain(0.25, this.low); lfo(0.05 + v * 0.023, 0.13, g.gain); return g; }); // voices swell in and out against each other
    for (let b = 0; b < 2; b++) {
      const osc: OscillatorNode[][] = [], outs: GainNode[] = [];
      for (let v = 0; v < 4; v++) {
        const g = gain(0, swell[v]); outs.push(g);
        osc.push((['triangle', 'sawtooth'] as const).map((type, i) => { const o = c.createOscillator(); o.type = type; o.detune.value = i ? 1.5 : -1.5; o.connect(i ? gain(0.3, g) : g); o.start(now); return o; }));
      }
      this.banks.push({ outs, osc });
    }
    this.echo = c.createDelay(2);
    const back = filter('lowpass', 1300, 0.3, gain(0.2, this.echo)); this.echo.connect(back); this.echo.connect(gain(0.32, this.bus));
  }

  /** `k` 0 to 1: how far into the map it is. Later waves sound more urgent. */
  set(mood: Mood, k = 0): void {
    const t = this.ctx.currentTime, s = SCENES[mood], fresh = mood !== this.mood || !this.started;
    this.mood = mood; this.k = k;
    const slow = mood === 'wave' || !this.started ? 0.6 : 1.3;
    this.pad.gain.setTargetAtTime(s.pad, t, slow);
    this.low.frequency.setTargetAtTime(s.bright * (1 + 0.5 * k), t, slow);
    if (!fresh) return;
    if (this.changed > t) { // the old mood's next chord is written but hasn't sounded: take it back
      for (const b of this.banks) for (const g of b.outs) g.gain.cancelScheduledValues(this.changed);
      for (const o of this.banks[this.on].osc.flat()) o.frequency.cancelScheduledValues(this.changed);
      this.on ^= 1;
    }
    this.started = true; this.step = 0; this.at = t + 0.12;
    this.echo.delayTime.setValueAtTime(s.step * 2, t); // the echo lands on the beat too
  }

  /** Overall level: 1 playing, less while paused, 0 muted. */
  level(v: number): void { this.bus.gain.setTargetAtTime(v * LOUD, this.ctx.currentTime, v ? 0.5 : 0.06); }

  /** Writes everything due before `until` (context time). */
  advance(until: number): void {
    const s = SCENES[this.mood], now = this.ctx.currentTime;
    if (!this.started) return;
    if (this.at < now) this.at = now + 0.03; // it was muted or away: carry on from here instead of playing all it missed at once
    for (; this.at < until; this.at += s.step, this.step++) {
      const i = this.step % BAR, bar = Math.floor(this.step / BAR);
      if (i === 0) {
        this.change(s.chords[bar % s.chords.length], this.at);
        this.phrase = [];
        if (s.tune && (bar > 0 || this.mood === 'won' || this.mood === 'title') && Math.random() < s.often) { let n = Math.floor(Math.random() * (PHRASES.length - 1)); if (n >= this.said) n++; this.said = n; this.phrase = PHRASES[n]; }
      }
      for (const [at, n] of this.phrase) if (at === i) this.note(this.at, hz(this.notes[n] + 12), 1.1, s.tune * (i ? 0.85 : 1), true);
      const b = BEAT[i % BEAT.length] * s.pulse * (0.65 + 0.6 * this.k);
      if (b) this.note(this.at, hz(this.notes[0]), 0.26, b, false);
    }
  }

  /** The next chord fades in on the resting voices while the last one fades out. */
  private change(notes: number[], t: number): void {
    const old = this.banks[this.on], next = this.banks[(this.on ^= 1)];
    this.notes = notes; this.changed = t;
    next.osc.forEach((v, i) => v.forEach((o) => o.frequency.setValueAtTime(hz(notes[i]), t)));
    for (const g of next.outs) g.gain.setTargetAtTime(1, t, 0.3);
    for (const g of old.outs) g.gain.setTargetAtTime(0, t, 0.3);
  }

  /** A soft pluck (with a trace of its octave, so it isn't a bare beep) or, dry and short, the pulse. */
  private note(t: number, f: number, dur: number, vol: number, tune: boolean): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    g.connect(this.bus); if (tune) g.connect(this.echo);
    for (const [k, v] of tune ? [[1, 1], [2, 0.12]] : [[1, 1]]) {
      const o = this.ctx.createOscillator(), a = this.ctx.createGain(); o.type = tune ? 'sine' : 'triangle'; o.frequency.value = f * k; a.gain.value = v;
      o.connect(a); a.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
  }
}
