import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/ui/audio';

/** Enough of a browser to put the app in the background and bring it back. */
class Ctx {
  static made: Ctx[] = [];
  /** iOS: the context comes back interrupted, or claims to run. */
  state = 'running'; currentTime = 0; sampleRate = 100; destination = {}; onstatechange: (() => void) | null = null; resumed = 0; started = 0;
  constructor() { Ctx.made.push(this); }
  private node(): unknown { const p = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }; const n = { threshold: p, ratio: p, gain: p, frequency: p, Q: p, pan: p, detune: p, delayTime: p, connect: (x: unknown) => x, start: () => { this.started++; }, stop() {} }; return n; }
  createDynamicsCompressor = () => this.node(); createGain = () => this.node(); createOscillator = () => this.node(); createBiquadFilter = () => this.node(); createDelay = () => this.node(); createBufferSource = () => this.node();
  createBuffer = (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) });
  resume = async () => { this.resumed++; }; suspend = async () => { this.state = 'suspended'; }; close = async () => { this.state = 'closed'; };
}
const on: Record<string, ((e: unknown) => void)[]> = {};
const fire = (type: string, e: object = {}) => (on[type] ?? []).forEach((f) => f({ type, ...e }));
const doc = { hidden: false, addEventListener: (k: string, f: () => void) => { (on[k] ??= []).push(f); } };
const hide = (h: boolean) => { doc.hidden = h; fire('visibilitychange'); };
const tap = () => { fire('pointerdown', { pointerType: 'touch' }); fire('pointerup', { pointerType: 'touch' }); fire('click'); };

describe('sound after the app was in the background', () => {
  let s: Sound;
  beforeEach(() => {
    for (const k in on) delete on[k];
    Ctx.made = []; doc.hidden = false;
    vi.stubGlobal('window', { AudioContext: Ctx, addEventListener: doc.addEventListener }); vi.stubGlobal('document', doc);
    vi.useFakeTimers();
    s = new Sound(); s.watch(); tap();
  });

  it('tries to resume on return, and the first tap starts a fresh context that plays', () => {
    const a = Ctx.made[0];
    a.currentTime = 500; const n = a.started; s.play('click'); expect(a.started).toBe(n + 1);
    hide(true); a.state = 'interrupted'; hide(false);
    expect(a.resumed).toBe(1);
    tap();
    expect(Ctx.made.length).toBe(2);
    vi.advanceTimersByTime(100); // it fades out first, so it doesn't pop
    expect(a.state).toBe('closed');
    const n2 = Ctx.made[1].started; expect(n2).toBeGreaterThan(5); // the ambience came back with it
    s.play('click'); // its clock starts at 0 again: the old one's times must not mute it
    expect(Ctx.made[1].started).toBe(n2 + 1);
    tap(); expect(Ctx.made.length).toBe(2);
  });

  it('replaces one that says it is running after an interruption', () => {
    const a = Ctx.made[0];
    a.state = 'interrupted'; a.onstatechange!(); a.state = 'running';
    fire('pointerdown', { pointerType: 'touch' }); expect(Ctx.made.length).toBe(1); // a finger landing can't start audio on iOS
    fire('pointerup', { pointerType: 'touch' }); expect(Ctx.made.length).toBe(2);
  });
});
