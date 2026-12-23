/** The low electrical buzz of an old TV, for the paused tape: mains hum and its harmonics (a phone only plays the upper ones), wavering slightly. */
export class Hum {
  private bus: GainNode;
  constructor(private ctx: BaseAudioContext, out: AudioNode) {
    const c = ctx, t = c.currentTime;
    this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.connect(out);
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 620; low.Q.value = 0.5; low.connect(this.bus);
    for (const [type, f, v] of [['sine', 60, 0.5], ['sawtooth', 120, 0.55], ['square', 240.4, 0.1]] as const) {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(low); o.start(t);
    }
    const w = c.createOscillator(), d = c.createGain(); w.frequency.value = 0.37; d.gain.value = 90; w.connect(d); d.connect(low.frequency); w.start(t);
  }
  level(v: number): void { this.bus.gain.setTargetAtTime(v * 0.055, this.ctx.currentTime, v ? 0.12 : 0.03); }
}
