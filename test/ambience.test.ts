import { describe, expect, it } from 'vitest';
import { Ambience, type Mood } from '../src/ui/ambience';

/** Records when each oscillator is told to do what. */
function fake() {
  const plucks: { t: number; f: number }[] = [], chords: { t: number; f: number }[] = [];
  const param = (log?: (v: number, t: number) => void) => { const p = { value: 0, setValueAtTime: (v: number, t: number) => log?.(v, t), linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }; return p; };
  const node = () => ({ gain: param(), frequency: param(), Q: param(), delayTime: param(), connect: (x: unknown) => x });
  const ctx = { currentTime: 0, createGain: node, createBiquadFilter: node, createDelay: node, createOscillator: () => { const o = { type: '', detune: param(), frequency: param((f, t) => chords.push({ t, f })), connect: (x: unknown) => x, start: (t: number) => { if (t > 0) plucks.push({ t, f: o.frequency.value }); }, stop() {} }; return o; } };
  return { ctx, plucks, chords };
}
const pitch = (f: number) => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12;

describe('ambience', () => {
  it.each<[Mood, number]>([['title', 0.5], ['build', 0.6], ['wave', 0.32], ['lost', 0.55], ['won', 0.44]])('%s: every note is on the beat and in the chord that is sounding', (mood, step) => {
    const { ctx, plucks, chords } = fake(), a = new Ambience(ctx as unknown as BaseAudioContext, {} as AudioNode);
    a.set(mood); for (let t = 0; t < 120; t += 0.3) { ctx.currentTime = t; a.advance(t + 0.9); }
    expect(plucks.length).toBeGreaterThan(5);
    const t0 = chords[0].t;
    for (const n of plucks) {
      const k = (n.t - t0) / step; expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
      const at = Math.max(...chords.filter((c) => c.t <= n.t + 1e-9).map((c) => c.t)), now = new Set(chords.filter((c) => c.t === at).map((c) => pitch(c.f)));
      expect(now.has(pitch(n.f))).toBe(true);
    }
  });
});
