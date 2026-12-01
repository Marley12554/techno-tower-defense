/**
 * Throttler (round 35): the Hourglass Regulator, designed from the apex backwards. An hourglass is the
 * universal "wait" symbol, which is what a rate limiter tells traffic. It is sealed: it isn't a pipe the
 * traffic runs through, it is the rate window the throttle counts against. Real rate limiters allow so much
 * per window and start a new window when it runs out; here the window runs down as bars of light step
 * through the neck, and when the top is empty the whole hourglass turns over on its trunnions (the
 * signature move: calm, heavy, inevitable) and a new window begins. The iris in the neck collar is what
 * lets traffic through at that pace. Throttling, it tightens and the steps come slower; Deadlock (Grind):
 * four hydraulic clamps squeeze the collar harder the longer hostiles stay, so each window stretches longer
 * and lets less through; the clamps release for the flip and re-engage after it.
 *
 * The glass is the payload, never the tower: faceted, straight-sided bulbs (the computer icon's hourglass,
 * not a flask) with a machined rib on every facet edge, heavy bolted end caps, and inside, a stack of crisp
 * octagonal bars of light with dark gaps (a loading bar, never liquid, never loose blocks). The top bar thins
 * in steps; each step drops through the neck as a compact pulse and builds a bar up from the bottom cap.
 *
 * Growth (the bright part, the upper bulb and the neck, climbs every tier):
 *   I   a small hourglass on trunnions in a two-stand cradle, on the light plinth; a plain collar, 9 blades
 *   II  full plinth; taller hourglass; four corner posts with status strips, joined by the crown arms and
 *       hub over the top; a toothed collar with a drive unit; braced stands
 *   III taller again; the posts rise into masts whose lens heads cast the amplifier curtain (+25% in the field)
 *   IV  Deadlock: taller still; the four clamps on armored post sleeves; lit crown bands
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint, ring, strut } from './kit';
import { Tower3D } from './core';
import { Aperture } from './aperture';
import { Ram, chamfered } from './blockouts';
import { FALL_FS, FALL_VS, FIELD_FS, FIELD_VS } from './throttler';

const D = Math.PI / 180;
const COL = ROLE.sup;
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Per tier: bulb half-height, bulb radius, cap radius, neck height, collar radius, trunnion stand x, post top. */
const SPEC = {
  1: { H: 0.15, R: 0.085, capR: 0.075, neck: 0.31, colR: 0.066, standX: 0.15, post: 0 },
  2: { H: 0.19, R: 0.1, capR: 0.09, neck: 0.4, colR: 0.076, standX: 0.18, post: 0.69 },
  3: { H: 0.23, R: 0.11, capR: 0.1, neck: 0.43, colR: 0.083, standX: 0.2, post: 0.76 },
  4: { H: 0.26, R: 0.12, capR: 0.11, neck: 0.46, colR: 0.09, standX: 0.21, post: 0.82 },
} as const;
const NECK_R = 0.026, CAP_T = 0.035, PY = 0.25; // neck opening, end cap thickness, corner post offset

export class ThrottlerHourglass extends Tower3D {
  /** Mk III on: malware in the falling light is exposed (+25%); the lab shows the violet cracks. */
  readonly amplifies: boolean;
  private hg = new THREE.Group();
  private rot = 0;
  private iris: Aperture;
  private hole: number;
  /** The window: bars of light in each bulb (slot k counts out from the neck), and the amount on top and below, in steps. */
  private barsA: THREE.Mesh[] = [];
  private barsB: THREE.Mesh[] = [];
  private barY: number[] = [];
  private barT = 0;
  private topQ = 0;
  private botQ = 0;
  private drops: { m: THREE.Mesh; y: number; v: number; u: number }[] = [];
  private dropT = 0;
  private state: 'run' | 'release' | 'flip' | 'engage' = 'run';
  private st = 0;
  private grind = 0;
  private meter = 0;
  private breath = Math.random() * 6;
  private clamps: { ram: Ram; anchor: THREE.Vector3; jaw: THREE.Group; d: THREE.Vector3 }[] = [];
  private clampU = 1;
  private lenses: THREE.Object3D[] = [];
  private falls: { u: Record<string, { value: unknown }>; lens: THREE.Object3D }[] = [];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.035 }, uColor: { value: COL.clone() } };
  private drift = 0;
  private litMat: THREE.MeshStandardMaterial;
  private collarMat: THREE.MeshStandardMaterial;
  private readonly S: (typeof SPEC)[1 | 2 | 3 | 4];

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, S = (this.S = SPEC[T]), r = this.root;
    this.amplifies = T >= 3;
    const inlay = this.addGlow(COL, 0.4, 1.3);
    this.litMat = this.addGlow(COL, 0.45, 1.8);
    this.collarMat = this.addGlow(COL, 0.5, 2.2);
    this.base(COL, [0.5, 0.65, 0.75, 0.85][T - 1], [0.34, 0.42, 0.46, 0.48][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* -------------------------------------------------------------- plinth */
    let y0: number;
    if (T === 1) {
      at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0, 0, r);
      joint(at(chamfered(0.624, 0.004, 0.1, inlay), 0, 0.02, 0, r));
      at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.045, 0, r);
      y0 = 0.085;
    } else {
      at(chamfered(0.86, 0.03, 0.14, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(chamfered(0.864, 0.004, 0.14, inlay), 0, 0.012, 0, r));
      at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(chamfered(0.624, 0.004, 0.1, inlay), 0, 0.05, 0, r));
      at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.075, 0, r);
      y0 = 0.115;
    }

    /* ---------------------------------------------- trunnion stands (cradle) */
    // two stands on the X axis carry the hourglass on its trunnions; it turns over between them
    for (const sx of [-1, 1]) {
      const x = sx * S.standX, h = S.neck - y0 + 0.035;
      joint(at(chamfered(0.09, 0.025, 0.02, GEN.gunmetal), x, y0, 0, r));
      at(box(0.05, h, 0.075, GEN.armor, 0.008), x, y0 + 0.02, 0, r);
      joint(at(box(0.004, h - 0.06, 0.004, this.litMat, 0.001), x, y0 + 0.04, 0.038, r));
      // the bearing block and its lit race
      const b = at(new THREE.Group(), x, S.neck, 0, r);
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.06, 24).rotateZ(Math.PI / 2), GEN.trim), 0, 0, 0, b));
      joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 24).rotateY(Math.PI / 2), this.collarMat), sx * 0.031, 0, 0, b));
      if (T >= 2) { // a gusset bracing each stand to the plinth
        r.add(joint(strut(new THREE.Vector3(x - sx * 0.0, y0 + 0.02, 0.09), new THREE.Vector3(x, S.neck - 0.08, 0.035), 0.009, GEN.gunmetal)));
        r.add(joint(strut(new THREE.Vector3(x, y0 + 0.02, -0.09), new THREE.Vector3(x, S.neck - 0.08, -0.035), 0.009, GEN.gunmetal)));
      }
    }

    /* ------------------------------------------------------- the hourglass */
    at(this.hg, 0, S.neck, 0, r);
    const hg = this.hg;
    // the neck collar, with the real iris on top of it
    at(cyl(S.colR, 0.05, GEN.armor, 40), 0, -0.025, 0, hg);
    joint(at(ring(S.colR + 0.001, 0.005, GEN.trim, 48), 0, 0.025, 0, hg));
    joint(at(ring(S.colR + 0.001, 0.005, GEN.trim, 48), 0, -0.025, 0, hg));
    joint(at(ring(S.colR + 0.002, 0.004, this.collarMat, 48), 0, 0, 0, hg));
    if (T >= 2) { // a toothed drive ring and the drive unit that turns the iris
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        joint(at(box(0.006, 0.014, 0.008, GEN.trim, 0.001), Math.sin(a) * (S.colR + 0.003), 0.008, Math.cos(a) * (S.colR + 0.003), hg)).rotation.y = a;
      }
      const du = at(new THREE.Group(), 0, 0, S.colR + 0.012, hg);
      joint(at(box(0.05, 0.034, 0.03, GEN.armor, 0.005), 0, -0.012, 0.004, du));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 16).rotateX(Math.PI / 2), GEN.gunmetal), 0, 0.004, 0.03, du));
      for (const z of [0.022, 0.032]) joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0025, 6, 16), GEN.trim), 0, 0.004, z, du));
      joint(at(box(0.026, 0.004, 0.003, this.collarMat, 0.001), 0, 0.006, 0.02, du));
    }
    for (const sx of [-1, 1]) { // trunnion pins out to the bearings
      const len = S.standX - S.colR - 0.03;
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 16).rotateZ(Math.PI / 2), GEN.gunmetal), sx * (S.colR + len / 2), 0, 0, hg));
    }
    this.hole = 0.03;
    this.iris = new Aperture({ n: T === 1 ? 9 : 12, span: T === 1 ? 150 : 130, open: 0.04, closed: 0.005, ro: S.colR - 0.012, mat: new THREE.MeshStandardMaterial({ color: '#8a86a3', metalness: 0.45, roughness: 0.38 }) });
    at(this.iris.group, 0, 0.026, 0, hg);
    // the bulbs: faceted, straight-sided glass (the computer icon's hourglass, not a flask), a machined rib on
    // every facet edge and a band at the shoulder, ending in heavy bolted caps
    const y1 = S.H * 0.72;
    const prof = (sgn: number): [number, number][] => ([[NECK_R, 0.03], [S.R, y1], [S.capR * 0.96, S.H]] as [number, number][]).map(([rr, yy]) => [rr, sgn * yy]);
    const shell = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(0.8), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const sgn of [1, -1]) {
      const p = prof(sgn);
      const pts = (sgn > 0 ? p : [...p].reverse()).map(([rr, yy]) => new THREE.Vector2(rr, yy));
      hg.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 8), shell));
      for (let k = 0; k < 8; k++) { // a rib on each facet edge, two of them lit
        const a = (k / 8) * Math.PI * 2, lit = k % 4 === 0;
        const v = p.map(([rr, yy]) => new THREE.Vector3(Math.sin(a) * (rr + 0.003), yy, Math.cos(a) * (rr + 0.003)));
        for (let i = 1; i < v.length; i++) hg.add(joint(strut(v[i - 1], v[i], lit ? 0.0035 : 0.0045, lit ? this.litMat : GEN.trim)));
      }
      joint(at(ring(S.R + 0.006, 0.004, GEN.trim, 8), 0, sgn * y1, 0, hg)).rotation.y = Math.PI / 8; // the shoulder band
      // the end cap: a heavy bolted disc with an inlet ring 
      const cy = sgn * S.H;
      at(cyl(S.capR, CAP_T, GEN.armor, 40), 0, sgn > 0 ? cy : cy - CAP_T, 0, hg);
      joint(at(ring(S.capR + 0.001, 0.005, GEN.trim, 48), 0, sgn > 0 ? cy + CAP_T : cy - CAP_T, 0, hg));
      joint(at(ring(S.capR * 0.45, 0.004, this.litMat, 32), 0, sgn > 0 ? cy + CAP_T + 0.001 : cy - CAP_T - 0.001, 0, hg));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        joint(at(cyl(0.007, 0.006, GEN.trim, 8), Math.sin(a) * S.capR * 0.78, sgn > 0 ? cy + CAP_T : cy - CAP_T - 0.006, Math.cos(a) * S.capR * 0.78, hg));
      }
      joint(at(cyl(S.capR * 0.98, 0.01, GEN.gunmetal, 40), 0, sgn > 0 ? cy - 0.01 : cy, 0, hg)); // where the bulb seats in the cap
    }
    // the window: octagonal bars of light shaped to the glass, with dark gaps between them
    const K = [6, 7, 8, 9][T - 1], pitch = (S.H - 0.04) / K;
    this.barT = pitch * 0.5;
    const rAt = (y: number) => (y < y1 ? NECK_R + (S.R - NECK_R) * (y - 0.03) / (y1 - 0.03) : S.R + (S.capR * 0.96 - S.R) * (y - y1) / (S.H - y1));
    const barMat = new THREE.MeshStandardMaterial({ color: '#1c1534', emissive: COL.clone(), emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.35 });
    const edgeMat = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(1.9) });
    for (let k = 0; k < K; k++) {
      const yc = 0.035 + (k + 0.5) * pitch, rr = Math.max(0.008, Math.min(rAt(yc - pitch * 0.31), rAt(yc + pitch * 0.31)) * 0.84);
      this.barY.push(yc);
      const g = new THREE.CylinderGeometry(rr, rr, this.barT, 8);
      for (const [list, sgn] of [[this.barsA, 1], [this.barsB, -1]] as [THREE.Mesh[], number][]) {
        const m = new THREE.Mesh(g, barMat); m.position.y = sgn * yc; hg.add(m); list.push(m);
        for (const ey of [1, -1]) { // a bright octagonal edge at each rim, so the stack reads as separate segments
          const e = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0028, 4, 8).rotateX(Math.PI / 2), edgeMat);
          e.position.y = ey * this.barT * 0.5; m.add(e);
        }
      }
    }
    const steps = 4, total = Math.round(K * 0.62) * steps; // each bar steps down in quarters
    this.topQ = Math.round(total * 0.8); this.botQ = total - this.topQ;
    // pulses dropping through the neck, one per step (world-fixed: they always fall down)
    const pulseGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 8), pulseMat = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(1.8) });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(pulseGeo, pulseMat); m.visible = false; r.add(m);
      this.drops.push({ m, y: 0, v: 0, u: -1 });
    }

    /* -------------------------------------- Mk II on: corner posts and the crown */
    if (T >= 2) {
      const top = S.post;
      for (let k = 0; k < 4; k++) {
        const a = 45 * D + k * 90 * D, px = Math.sin(a) * PY * Math.SQRT2, pz = Math.cos(a) * PY * Math.SQRT2;
        const g = at(new THREE.Group(), px, 0.075, pz, r); g.rotation.y = a; // local +Z outward
        joint(at(chamfered(0.085, 0.025, 0.02, GEN.gunmetal), 0, 0, 0, g));
        at(box(0.055, top - 0.075, 0.055, GEN.armor, 0.008), 0, 0.02, 0, g);
        joint(at(box(0.007, top - 0.2, 0.004, this.litMat, 0.001), 0, 0.06, -0.0285, g)); // status strip (inner face)
        joint(at(box(0.062, 0.012, 0.062, GEN.trim, 0.003), 0, top - 0.075 - 0.004, 0, g));
        // crown arm from the post top to the hub over the hourglass
        const a0 = new THREE.Vector3(px, top - 0.012, pz), a1 = new THREE.Vector3(Math.sin(a) * 0.05, top - 0.012, Math.cos(a) * 0.05);
        r.add(joint(strut(a0, a1, 0.014, GEN.armor)));
        r.add(joint(strut(a0.clone().setY(top + 0.004), a1.clone().setY(top + 0.004), 0.003, this.litMat)));
        if (T >= 3) { // the post rises above the crown into a mast; its lens head faces out and down (the amplifier curtain)
          const mast = T === 4 ? 0.12 : 0.1;
          joint(at(box(0.04, mast, 0.04, GEN.gunmetal, 0.006), 0, top - 0.075, 0, g));
          joint(at(box(0.006, mast - 0.03, 0.004, this.litMat, 0.001), 0, top - 0.06, 0.0205, g));
          const head = at(new THREE.Group(), 0, top - 0.075 + mast, 0, g);
          joint(at(box(0.064, 0.04, 0.064, GEN.armor, 0.007), 0, 0, 0.018, head));
          const em = at(new THREE.Group(), 0, 0.016, 0.052, head); em.rotation.x = 0.55;
          joint(at(box(0.046, 0.016, 0.012, GEN.trim, 0.003), 0, -0.008, 0, em));
          joint(at(box(0.036, 0.005, 0.003, this.collarMat, 0.001), 0, -0.0025, 0.0065, em));
          this.lenses.push(at(new THREE.Object3D(), 0, 0, 0.012, em));
        }
        if (T === 4) { // Deadlock's clamp: a hydraulic ram from the post to a jaw on the collar
          const d = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a));
          const anchor = new THREE.Vector3(px, S.neck, pz).addScaledVector(d, 0.03);
          joint(at(box(0.08, 0.08, 0.05, GEN.gunmetal, 0.006), 0, S.neck - 0.075 - 0.04, -0.045, g)); // the clamp's ram mount
          joint(at(box(0.07, 0.006, 0.004, this.collarMat, 0.001), 0, S.neck - 0.075 + 0.03, -0.0705, g));
          // armored sleeve round the lower post: it takes the clamp's load
          joint(at(box(0.075, 0.2, 0.075, GEN.armor, 0.008), 0, 0.02, 0, g));
          joint(at(box(0.078, 0.008, 0.078, GEN.trim, 0.002), 0, 0.216, 0, g));
          const jaw = at(new THREE.Group(), 0, S.neck, 0, r); jaw.rotation.y = a;
          joint(at(box(0.07, 0.062, 0.036, GEN.trim, 0.006), 0, -0.031, 0, jaw));
          joint(at(box(0.058, 0.008, 0.004, this.collarMat, 0.001), 0, 0.012, 0.0185, jaw));
          this.clamps.push({ ram: new Ram(r, 0.1, 0.023), anchor, jaw, d });
        }
      }
      // the hub where the crown arms meet over the hourglass
      at(cyl(0.055, 0.03, GEN.armor, 32), 0, top - 0.028, 0, r);
      joint(at(ring(0.056, 0.004, GEN.trim, 40), 0, top + 0.002, 0, r));
      joint(at(ring(0.04, 0.004, T === 4 ? this.collarMat : this.litMat, 32), 0, top + 0.003, 0, r));
      if (T === 4) for (let k = 0; k < 4; k++) { // lit bands round the post tops
        const a = 45 * D + k * 90 * D;
        joint(at(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.006, 0.06), this.collarMat), Math.sin(a) * PY * Math.SQRT2, top - 0.05, Math.cos(a) * PY * Math.SQRT2, r)).rotation.y = a;
      }
    }

    /* -------------------------------------- the amplifier curtains (Mk III on) */
    if (this.lenses.length) {
      const geo = new THREE.BufferGeometry();
      const NU = 26, NV = 18, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, (j / NV) * 2 - 1, 0);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      this.lenses.forEach((lens, k) => {
        const u = { uEm: { value: new THREE.Vector3() }, uR: { value: this.range * 0.98 }, uA: { value: 45 * D + k * 90 * D }, uSpan: { value: 60 * D }, uT: { value: Math.random() * 5 }, uOpacity: { value: 0.03 }, uColor: { value: COL.clone().multiplyScalar(1.2) } };
        const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: FALL_VS, fragmentShader: FALL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        m.frustumCulled = false; m.renderOrder = 2; r.add(m);
        this.falls.push({ u, lens });
      });
    }
    /* ------------------------------------------------------ the ground field */
    const fg = new THREE.PlaneGeometry(2, 2); fg.rotateX(-Math.PI / 2);
    this.field = at(new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: this.fieldU, vertexShader: FIELD_VS, fragmentShader: FIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 0, 0.005, 0, r);
    this.field.scale.setScalar(this.range);
    this.field.renderOrder = 2;
  }

  /**
   * Shows `q` steps of bars in one bulb. `sgn` is which side of the hourglass the bulb is on (+1 = its +y half);
   * the top bulb stacks from the neck out, the bottom one from the cap in; the bar at the surface is partial.
   */
  private showBars(bars: THREE.Mesh[], sgn: number, q: number, top: boolean): void {
    const K = bars.length, full = Math.floor(q / 4), part = (q % 4) / 4;
    for (let k = 0; k < K; k++) {
      const n = top ? k : K - 1 - k; // how many bars down the stack this slot is
      const f = n < full ? 1 : n === full ? part : 0, m = bars[k];
      m.visible = f > 0.01;
      if (!m.visible) continue;
      m.scale.y = f;
      // a partial bar keeps its base against the stack: toward the neck in the top bulb, toward the cap in the bottom
      const base = top ? this.barY[k] - this.barT / 2 : this.barY[k] + this.barT / 2;
      m.position.y = sgn * (top ? base + (this.barT * f) / 2 : base - (this.barT * f) / 2);
    }
  }

  /** Test hook: run the top out so it turns over now. */
  flipNow(): void { if (this.state === 'run') { this.botQ += this.topQ; this.topQ = 0; } }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0, S = this.S;
    this.locks.length = 0;
    this.breath += dt * Math.PI * 2 * 0.14;
    const b = 0.5 + 0.5 * Math.sin(this.breath);
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;

    // the iris: rests open; throttling it tightens; grinding (Deadlock) it squeezes on toward a pinhole, never shut
    const wantHole = near ? 0.02 - (this.tier - 1) * 0.002 - 0.009 * g : 0.032;
    this.hole += (wantHole - this.hole) * Math.min(1, dt * 1.6);
    this.iris.setHole(this.hole);
    const open = Math.max(0, this.hole / 0.04);

    // the window runs down: the top bar thins in steps, each step a pulse through the neck that builds the bottom
    // stack; throttled the steps come slower; grinding, slower still. When the top is empty, it turns over.
    const inFlight = this.drops.some((d) => d.u >= 0);
    if (this.state === 'run') {
      this.dropT -= dt;
      if (this.topQ > 0 && this.dropT <= 0) {
        this.dropT = (0.35 / Math.max(0.05, open * open)) * (1 + 1.6 * g);
        const d = this.drops.find((q) => q.u < 0);
        if (d) { this.topQ--; d.u = 0; d.y = S.neck - 0.03; d.v = 0.05; d.m.visible = true; d.m.position.set(0, d.y, 0); }
      }
      if (this.topQ === 0 && !inFlight) { this.state = this.clamps.length ? 'release' : 'flip'; this.st = 0; }
    } else {
      this.st += dt;
      if (this.state === 'release' && this.st > 0.6) { this.state = 'flip'; this.st = 0; }
      else if (this.state === 'flip') {
        const u = Math.min(1, this.st / 2.0);
        this.hg.rotation.x = this.rot + Math.PI * ease(u);
        if (u >= 1) {
          this.rot += Math.PI; this.hg.rotation.x = this.rot;
          [this.topQ, this.botQ] = [this.botQ, this.topQ];
          this.state = this.clamps.length ? 'engage' : 'run'; this.st = 0;
        }
      } else if (this.state === 'engage' && this.st > 0.5) { this.state = 'run'; this.st = 0; }
    }
    const aUp = Math.round(this.rot / Math.PI) % 2 === 0;
    this.showBars(aUp ? this.barsA : this.barsB, aUp ? 1 : -1, this.topQ, true);
    this.showBars(aUp ? this.barsB : this.barsA, aUp ? -1 : 1, this.botQ, false);
    const K = this.barY.length, nb = Math.floor(this.botQ / 4), landY = S.neck - (this.barY[Math.max(0, K - 1 - Math.min(nb, K - 1))] + this.barT * 0.5);
    for (const d of this.drops) {
      if (d.u < 0) continue;
      d.v += 1.6 * dt; d.y -= d.v * dt; d.u += dt;
      d.m.position.y = d.y;
      if (d.y <= landY) { d.u = -1; d.m.visible = false; this.botQ++; }
    }

    // Deadlock's clamps: they grip the collar, squeeze harder as it grinds, and let go for the flip
    const want = this.state === 'release' || this.state === 'flip' ? 0 : 1;
    this.clampU += (want - this.clampU) * Math.min(1, dt * 4);
    for (const c of this.clamps) {
      const rr = S.colR + 0.019 + (1 - this.clampU) * 0.13 - 0.006 * g * this.clampU;
      c.jaw.children.forEach((m) => (m.position.z = rr));
      const end = new THREE.Vector3(0, S.neck, 0).addScaledVector(c.d, -(rr + 0.019));
      c.ram.set(c.anchor, end);
    }

    // the field drifts inward; the curtains pour while throttling; the collar's light builds as it grinds
    this.drift += dt * (0.12 + this.alert * 0.22);
    this.fieldU.uT.value = this.drift;
    this.fieldU.uOpacity.value = 0.035 + this.alert * 0.07 + b * 0.01;
    if (this.falls.length) {
      this.root.updateMatrixWorld();
      for (const f of this.falls) {
        this.root.worldToLocal(f.lens.getWorldPosition(f.u.uEm.value as THREE.Vector3));
        (f.u.uT as { value: number }).value += dt * (0.8 + this.alert * 0.6);
        (f.u.uOpacity as { value: number }).value = 0.03 + this.alert * 0.04 + b * 0.006;
      }
    }
    this.collarMat.emissiveIntensity += 0.25 * b + 1.4 * g;
  }


}
