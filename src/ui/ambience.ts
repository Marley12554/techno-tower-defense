/**
 * The bed under the sound effects: air moving through a server room, a slow chord, sparse data blips, and a pulse while
 * an attack is on. Synthesized, never looping the same way twice. Notes sit in A minor / C major, like the effects, and
 * between about 130 and 900 Hz, since a phone's speaker plays nothing much below that.
 */
export type Mood = 'title' | 'build' | 'wave' | 'lost' | 'won';

interface Scene {
  /** Chords as MIDI notes, held `hold` seconds each. */
  chords: number[][]; hold: number;
  /** Levels of the chord and the air, how bright the chord is (Hz), and the air's pitch (Hz). */
  pad: number; bright: number; air: number; airAt: number;
  /** Blips: level, and the longest gap between them in seconds. 0 = none. */
  blip: number; gap: number;
  /** Level of the pulse. 0 = none. */
  pulse: number;
}
const SCENES: Record<Mood, Scene> = {
  title: { chords: [[57, 60, 64, 71], [53, 60, 64, 69], [55, 60, 64, 67], [52, 59, 62, 67]], hold: 8, pad: 0.075, bright: 950, air: 0.03, airAt: 520, blip: 0.045, gap: 3.2, pulse: 0 },
  build: { chords: [[57, 64, 69, 71], [53, 60, 67, 69], [57, 62, 64, 69], [55, 59, 64, 69]], hold: 10, pad: 0.05, bright: 720, air: 0.032, airAt: 440, blip: 0.03, gap: 5, pulse: 0 },
  wave: { chords: [[57, 60, 64, 67], [58, 62, 65, 69], [57, 60, 64, 69], [56, 59, 64, 65]], hold: 5, pad: 0.048, bright: 850, air: 0.034, airAt: 700, blip: 0, gap: 4, pulse: 0.075 },
  lost: { chords: [[52, 57, 58, 63], [51, 57, 58, 64], [50, 56, 57, 63]], hold: 7, pad: 0.085, bright: 620, air: 0.05, airAt: 900, blip: 0, gap: 4, pulse: 0 },
  won: { chords: [[60, 64, 67, 74], [65, 69, 72, 76], [55, 62, 67, 71]], hold: 7, pad: 0.065, bright: 1300, air: 0.022, airAt: 520, blip: 0.045, gap: 2.4, pulse: 0 },
};
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12), rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Everything, against the effects. */
const LOUD = 2;
/** One pulse step, and which steps of a bar sound. */
const STEP = 0.32, BEAT = [1, 0, 0, 0.7, 0, 0, 0.85, 0];

export class Ambience {
  private bus: GainNode;
  private pad: GainNode; private low: BiquadFilterNode; private air: GainNode; private airF: BiquadFilterNode; private echo: DelayNode;
  private voices: OscillatorNode[][] = [];
  private mood: Mood = 'title';
  private k = 0;
  private chord = 0; private chordAt = 0; private blipAt = 0; private stepAt = 0; private step = 0;

  constructor(private ctx: BaseAudioContext, out: AudioNode) {
    const c = ctx, now = c.currentTime, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const lfo = (rate: number, depth: number, p: AudioParam) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(p); o.start(now); };
    this.bus = gain(0, out);
    this.pad = gain(0, this.bus);
    this.low = filter('lowpass', 700, 0.6, this.pad); lfo(0.07, 180, this.low.frequency);
    for (let v = 0; v < 4; v++) {
      const g = gain(0.25, this.low); lfo(0.05 + v * 0.023, 0.09, g.gain); // voices swell in and out against each other
      this.voices.push((['triangle', 'sawtooth'] as const).map((type, i) => { const o = c.createOscillator(); o.type = type; o.detune.value = (i ? 7 : -6) + v; o.connect(i ? gain(0.3, g) : g); o.start(now); return o; }));
    }
    // the air: a few seconds of soft noise whose end is blended into its start, so the loop has no seam
    const n = Math.floor(c.sampleRate * 5), f = Math.floor(c.sampleRate * 0.5), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0), raw = new Float32Array(n + f);
    for (let i = 0, y = 0; i < n + f; i++) raw[i] = y = y * 0.82 + (Math.random() * 2 - 1) * 0.4;
    for (let i = 0; i < n; i++) { const a = i < f ? i / f : 1; d[i] = raw[i] * Math.sqrt(a) + (i < f ? raw[n + i] * Math.sqrt(1 - a) : 0); }
    const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
    this.air = gain(0, this.bus); this.airF = filter('bandpass', 480, 0.5, this.air); lfo(0.11, 90, this.airF.frequency);
    s.connect(this.airF); s.start(now);
    this.echo = c.createDelay(1); this.echo.delayTime.value = 0.42;
    const back = filter('lowpass', 1500, 0.3, gain(0.45, this.echo)); this.echo.connect(back); this.echo.connect(gain(0.6, this.bus));
  }

  /** `k` 0 to 1: how far into the map it is. Later waves sound more urgent. */
  set(mood: Mood, k = 0): void {
    const t = this.ctx.currentTime, s = SCENES[mood], fresh = mood !== this.mood || !this.chordAt;
    this.mood = mood; this.k = k;
    const slow = mood === 'wave' ? 0.6 : 1.3;
    this.pad.gain.setTargetAtTime(s.pad, t, slow); this.air.gain.setTargetAtTime(s.air, t, slow);
    this.low.frequency.setTargetAtTime(s.bright * (1 + 0.5 * k), t, slow); this.airF.frequency.setTargetAtTime(s.airAt, t, slow);
    if (fresh) {
      for (const v of this.voices) for (const o of v) o.frequency.cancelScheduledValues(t); // the old mood's next chord may already be written
      this.chord = 0; this.chordAt = t + 0.05; this.blipAt = t + rnd(1.5, 3); this.stepAt = t + 0.6; this.step = 0;
    }
  }

  /** Overall level: 1 playing, less while paused, 0 muted. */
  level(v: number): void { this.bus.gain.setTargetAtTime(v * LOUD, this.ctx.currentTime, v ? 0.5 : 0.06); }

  /** Writes everything due before `until` (context time). */
  advance(until: number): void {
    const s = SCENES[this.mood], now = this.ctx.currentTime;
    if (!this.chordAt) return;
    // it was muted for a while: carry on from here instead of playing all it missed at once
    if (this.chordAt < now - s.hold) this.chordAt = now;
    if (this.blipAt < now) this.blipAt = now + rnd(0.3, 1.5);
    while (this.chordAt < until) {
      const c = s.chords[this.chord++ % s.chords.length], slide = this.mood === 'lost' ? 1.4 : 0.35;
      this.voices.forEach((v, i) => v.forEach((o) => o.frequency.setTargetAtTime(hz(c[i]), Math.max(now, this.chordAt), slide)));
      this.chordAt += s.hold;
    }
    const notes = s.chords[Math.max(0, this.chord - 1) % s.chords.length];
    while (this.blipAt < until) {
      if (s.blip) for (let i = 0, n = Math.random() < 0.35 ? 3 : 1; i < n; i++) this.note(this.blipAt + i * 0.14, 'sine', hz(notes[Math.floor(rnd(0, 4))] + 12), 0.5, s.blip * rnd(0.5, 1), true);
      this.blipAt += rnd(s.gap * 0.35, s.gap);
    }
    if (this.stepAt < now) this.stepAt = now + 0.05;
    while (this.stepAt < until) {
      const b = BEAT[this.step++ % BEAT.length] * s.pulse * (0.65 + 0.6 * this.k);
      if (b) this.note(this.stepAt, 'triangle', hz(notes[0]), 0.26, b, false);
      this.stepAt += STEP;
    }
  }

  private note(t: number, type: OscillatorType, f: number, dur: number, vol: number, echo: boolean): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.bus); if (echo) g.connect(this.echo);
    o.start(t); o.stop(t + dur + 0.05);
  }
}
