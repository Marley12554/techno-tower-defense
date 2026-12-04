/**
 * Throttler (round 42): the lag machine. A hostile piece of network hardware (a jammer crossed with a rogue router)
 * that makes everything near it lag; "throttling" is what an ISP does when it slows your connection. The hourglass,
 * the computer's "please wait" cursor, rides on top as its timer and focal piece. It is sealed: the rate window
 * the throttle counts against; it runs down row by row and a geared drive turns it over when the top is empty.
 *
 * Every tier matures several systems at once (the Inspector's pattern: parts multiply, move and mature, each with a
 * job; the silhouette changes as a byproduct):
 *   the jammer core   an octagonal column generating the interference, with an 8-bit ping readout of the latency it
 *                     inflicts; I one stage, II + an armored vented lower stage, III + a telescoping stage, IV + a
 *                     heat-sinked top stage
 *   the antennas      flat hinged router paddles: I two on the core's front corners, II four on a collar that turns
 *                     them slowly toward hostiles, III they become sector panels on masts at the deck's corners that
 *                     cast the amplifier curtain, IV armored panels on heavier masts
 *   the buffer rack   (II on, left) an open octagonal tray stack where held traffic piles up (bufferbloat); IV
 *                     stacks a second rack
 *   the amplifier     (III on, right) a stepped power unit with cooling fins, cabled to the antenna junction; IV
 *                     stacks a second unit
 *   the hourglass     I plain; II armored caps with a lit tick scale; III machined edge ribs; IV dark armored caps
 *                     with lit inlays
 *   Deadlock          two heavy lock arms clamp the top cap between flips (the window can't reset) and bear down as
 *                     it grinds; the ping climbs and the trays back up; the arms swing back for the flip
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint, prism, ring, strut } from './kit';
import { Tower3D } from './core';
import { FALL_FS, FALL_VS, FIELD_FS, FIELD_VS } from './throttler';

const D = Math.PI / 180;
const COL = ROLE.sup;
/** The Throttler's shape is the octagon (a stop sign; the glass has eight facets): an octagonal slab of apothem
 *  w/2, flats square to the camera and aligned with the glass's facets. Origin at bottom center. */
const oct = (w: number, h: number, mat: THREE.Material) => prism(8, w / 2 / Math.cos(Math.PI / 8), h, mat);
/** A flat octagonal ring (circumradius r) whose corners line up with the glass's facet edges. */
const ring8 = (r: number, tube: number, mat: THREE.Material) => { const m = ring(r, tube, mat, 8); m.rotation.y = Math.PI / 8; return m; };
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** The hourglass on top (its size barely changes: the machine carries the tiers). */
const GLASS = { 1: { H: 0.13, R: 0.095 }, 2: { H: 0.14, R: 0.1 }, 3: { H: 0.14, R: 0.1 }, 4: { H: 0.14, R: 0.1 } } as const;
/** The jammer core's stages, bottom up: circumradius, height, and whether it's the armored, vented lower stage. */
const CORE: Record<1 | 2 | 3 | 4, { r: number; h: number; armor?: boolean }[]> = {
  1: [{ r: 0.15, h: 0.1 }],
  2: [{ r: 0.165, h: 0.08, armor: true }, { r: 0.15, h: 0.1 }],
  3: [{ r: 0.165, h: 0.08, armor: true }, { r: 0.15, h: 0.1 }, { r: 0.125, h: 0.08 }],
  4: [{ r: 0.165, h: 0.08, armor: true }, { r: 0.15, h: 0.1 }, { r: 0.125, h: 0.08 }, { r: 0.105, h: 0.07 }],
};
const NECK_R = 0.022, CAP_T = 0.03, COL_R = 0.058;
/** Display cell size; a stream packet's interval and fall speed (rows/s); an idle window's length (s); gravity on the sand after a flip (rows/s²). */
const CELL = 0.0065, PK_DT = 0.16, PK_SPEED = 25, WINDOW = 13, FALL_G = 260;

export class ThrottlerHourglass extends Tower3D {
  /** Mk III on: malware in the falling light is exposed (+25%); the lab shows the violet cracks. */
  readonly amplifies: boolean;
  private hg = new THREE.Group();
  private rot = 0;
  private gear!: THREE.Group;
  private pinion!: THREE.Group;
  private gearRatio = 1;
  private hole: number;
  /** The window, as a display: each bulb's glass is a fine, uniform grid of square cells laid flat on each facet.
   *  The amount is counted in row widths (a narrow row near the neck holds less), so it sits like sand. */
  private N: number;
  private rowW: number[] = [];
  private total: number;
  /** Amounts in the draining bulb (`src`) and the filling one. */
  private top = 0;
  private bot = 0;
  /** Which bulb is draining: 'a' is the +y half. It changes the moment the flip starts. */
  private src: 'a' | 'b' = 'a';
  /** The draining block's floor, in rows out from the neck, and its speed: gravity moves it. Against the cap
   *  after a flip, it starts to slide once the turn tips the cap above the neck and falls to the neck. */
  private fall = 0;
  private fallV = 0;
  private disp: { a: DispU; b: DispU };
  /** The stream through the neck: packets of lit cells falling down the bottom bulb's front facet. */
  private packets: { head: number; len: number; q: number; landed: boolean }[] = [];
  private emitT = 0;
  private srcAtRun: 'a' | 'b' = 'a';
  private scanT = 0;
  private state: 'run' | 'release' | 'flip' | 'engage' = 'run';
  private st = 0;
  private grind = 0;
  private meter = 0;
  private breath = Math.random() * 6;
  /** Deadlock's lock arms: they clamp the hourglass's top cap between flips and swing back for the flip. */
  private arms: THREE.Group[] = [];
  private armU = 1;
  /** The antenna collar (II): it turns its paddles slowly toward hostiles. III on, the panels' lenses cast the curtain. */
  private collar: THREE.Group | null = null;
  private lenses: THREE.Object3D[] = [];
  private falls: { u: Record<string, { value: unknown }>; lens: THREE.Object3D }[] = [];
  /** The ping readout on the core and the buffer rack's trays (lit as held traffic piles up). */
  private ping = 14;
  private pingShown = -1;
  private pingTex!: THREE.CanvasTexture;
  private pingCtx!: CanvasRenderingContext2D;
  private trays: THREE.MeshStandardMaterial[] = [];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.035 }, uColor: { value: COL.clone() } };
  private drift = 0;
  private litMat: THREE.MeshStandardMaterial;
  private collarMat: THREE.MeshStandardMaterial;

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, r = this.root, G = GLASS[T];
    this.amplifies = T >= 3;
    const inlay = this.addGlow(COL, 0.4, 1.3);
    this.litMat = this.addGlow(COL, 0.45, 1.8);
    this.collarMat = this.addGlow(COL, 0.5, 2.2);
    this.base(COL, [0.5, 0.65, 0.75, 0.85][T - 1], [0.34, 0.42, 0.46, 0.48][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* -------------------------------------------------------------- plinth */
    let y: number;
    if (T === 1) {
      at(oct(0.62, 0.045, GEN.gunmetal), 0, 0, 0, r);
      joint(at(oct(0.624, 0.004, inlay), 0, 0.02, 0, r));
      at(oct(0.44, 0.04, GEN.armor), 0, 0.045, 0, r);
      y = 0.085;
    } else {
      at(oct(0.86, 0.03, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(oct(0.864, 0.004, inlay), 0, 0.012, 0, r));
      at(oct(0.68, 0.045, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(oct(0.684, 0.004, inlay), 0, 0.05, 0, r));
      at(oct(0.44, 0.04, GEN.armor), 0, 0.075, 0, r);
      y = 0.115;
    }
    const deck = y;

    /* ------------------------------------------------------ the jammer core */
    // the octagonal column that generates the interference; it grows upward in stages (armored and vented at
    // the bottom from II, telescoping from III, a heat-sinked top stage on Deadlock)
    const stages = CORE[T];
    let mainY = y, mainR = stages[0].r;
    stages.forEach((st, k) => {
      at(prism(8, st.r, st.h, st.armor ? GEN.gunmetalDark : GEN.armor), 0, y, 0, r);
      joint(at(ring8(st.r + 0.002, 0.005, GEN.trim), 0, y + st.h - 0.004, 0, r));
      const ap = st.r * Math.cos(Math.PI / 8);
      if (st.armor) for (let f = 0; f < 8; f++) { // vents on every face of the armored stage
        const a = f * 45 * D;
        for (const dy of [0.022, 0.04, 0.058]) joint(at(box(0.07, 0.006, 0.004, f === 0 ? this.litMat : GEN.trim, 0.001), Math.sin(a) * (ap + 0.001), y + dy, Math.cos(a) * (ap + 0.001), r)).rotation.y = a;
      }
      if (!st.armor && k === (stages[0].armor ? 1 : 0)) { mainY = y; mainR = st.r; }
      if (T === 4 && k === stages.length - 1) for (let f = 0; f < 16; f++) { // heat-sink fins round the top stage
        const a = (f / 16) * Math.PI * 2;
        joint(at(box(0.004, st.h - 0.02, 0.03, GEN.trim, 0.001), Math.sin(a) * (ap + 0.013), y + 0.01, Math.cos(a) * (ap + 0.013), r)).rotation.y = a; // mounted on the stage
      }
      y += st.h;
    });
    const coreTop = y;
    // the ping readout on the main stage's front face: the latency it's inflicting, in 8-bit digits
    {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
      this.pingCtx = cv.getContext('2d')!;
      this.pingTex = new THREE.CanvasTexture(cv);
      const ap = mainR * Math.cos(Math.PI / 8);
      joint(at(box(0.11, 0.05, 0.006, GEN.gunmetalDark, 0.002), 0, mainY + 0.022, ap - 0.001, r));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.096, 0.036), new THREE.MeshBasicMaterial({ map: this.pingTex, transparent: true, toneMapped: false }));
      at(scr, 0, mainY + 0.047, ap + 0.0035, r);
      this.drawPing();
    }
    // the saddle the hourglass's cradle stands on
    at(prism(8, 0.17, 0.022, GEN.gunmetal), 0, coreTop, 0, r);
    joint(at(ring8(0.172, 0.004, GEN.trim), 0, coreTop + 0.018, 0, r));
    const saddle = coreTop + 0.022;

    /* ---------------------------------------- the hourglass and its cradle */
    const sweepR = Math.hypot(G.H + CAP_T + 0.008, G.R + 0.006);
    const S = { H: G.H, R: G.R, capR: G.R * 0.9, Y0: 0.03, neck: saddle + sweepR + 0.015, standX: G.R + 0.062, colR: COL_R };
    for (const sx of [-1, 1]) { // two stands on the saddle carry it on its trunnions; it turns over between them
      const x = sx * S.standX, h = S.neck - saddle + 0.03;
      at(box(0.04, h, 0.058, GEN.armor, 0.007), x, saddle, 0, r);
      joint(at(box(0.004, h - 0.05, 0.004, this.litMat, 0.001), x, saddle + 0.015, 0.03, r));
      const b = at(new THREE.Group(), x, S.neck, 0, r);
      joint(at(box(0.046, 0.04, 0.066, GEN.trim, 0.007), 0, -0.024, 0, b));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.046, 24, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), GEN.trim), 0, 0, 0, b));
      joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0025, 6, 24).rotateY(Math.PI / 2), this.collarMat), sx * 0.024, 0, 0, b));
      if (T >= 2) for (const sz of [1, -1]) // the stands become braced yokes
        r.add(joint(strut(new THREE.Vector3(x, saddle, sz * 0.09), new THREE.Vector3(x, S.neck - 0.06, sz * 0.028), 0.008, GEN.gunmetal)));
    }
    at(this.hg, 0, S.neck, 0, r);
    const hg = this.hg;
    at(prism(8, S.colR, 0.044, GEN.armor), 0, -0.022, 0, hg);
    for (const sy of [1, -1]) joint(at(ring8(S.colR + 0.001, 0.004, GEN.trim), 0, sy * 0.022, 0, hg));
    joint(at(ring8(S.colR + 0.002, 0.0035, this.collarMat), 0, 0, 0, hg));
    for (const sy of [1, -1]) joint(at(prism(8, NECK_R + 0.012, 0.01, GEN.trim), 0, sy > 0 ? S.Y0 - 0.006 : -S.Y0 - 0.004, 0, hg));
    const xCore = S.colR * Math.cos(Math.PI / 8);
    // the trunnions: a thick faceted axle each side, a bolted hub on the collar with a lit index mark (so you can
    // see it turn), running through the bearings; the right one carries the drive gear
    const AX = 0.017, axEnd = S.standX + 0.034;
    for (const sx of [-1, 1]) {
      const len = axEnd - xCore + 0.004;
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(AX, AX, len, 8).rotateZ(Math.PI / 2), GEN.gunmetal), sx * (xCore - 0.004 + len / 2), 0, 0, hg));
      const hub = at(new THREE.Group(), sx * (xCore + 0.006), 0, 0, hg);
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2), GEN.armor), 0, 0, 0, hub));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6).rotateZ(Math.PI / 2), GEN.trim), sx * 0.009, Math.sin(a) * 0.023, Math.cos(a) * 0.023, hub));
      }
      joint(at(box(0.004, 0.014, 0.005, this.collarMat, 0.001), sx * 0.008, 0.021, 0, hub)); // index mark
      if (sx < 0) { // the left axle ends in a bolted cap outside its bearing, with its own mark
        const cap = at(new THREE.Group(), -(axEnd + 0.004), 0, 0, hg);
        joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.01, 8).rotateZ(Math.PI / 2), GEN.armor), 0, 0, 0, cap));
        joint(at(box(0.004, 0.012, 0.005, this.collarMat, 0.001), -0.006, 0.014, 0, cap));
      }
    }
    // the drive: a gearbox bolted to the right stand turns a pinion that meshes the big gear on the axle's end
    const GR = 0.042 + 0.004 * (T - 1), PR = 0.016, gx = S.standX + 0.04;
    this.gearRatio = GR / PR;
    this.gear = at(new THREE.Group(), gx, S.neck, 0, r);
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(GR - 0.006, GR - 0.006, 0.012, 32).rotateZ(Math.PI / 2), GEN.gunmetal), 0, 0, 0, this.gear));
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 16).rotateZ(Math.PI / 2), GEN.armor), 0.002, 0, 0, this.gear));
    const nT = Math.round(GR * 520);
    for (let i = 0; i < nT; i++) {
      const a = (i / nT) * Math.PI * 2;
      joint(at(box(0.012, 0.009, 0.006, GEN.trim, 0.001), 0, Math.sin(a) * (GR - 0.002), Math.cos(a) * (GR - 0.002), this.gear)).rotation.x = -a;
    }
    for (let k = 0; k < 4; k++) { // spokes, so the turning reads
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      joint(at(box(0.004, 0.006, GR - 0.03, GEN.trim, 0.001), 0.007, Math.sin(a) * (GR / 2 + 0.006), Math.cos(a) * (GR / 2 + 0.006), this.gear)).rotation.x = -a;
    }
    joint(at(box(0.004, 0.006, 0.016, this.collarMat, 0.001), 0.008, 0, GR - 0.02, this.gear)); // index mark
    const py = S.neck - GR - PR + 0.002;
    this.pinion = at(new THREE.Group(), gx, py, 0, r);
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(PR - 0.004, PR - 0.004, 0.012, 16).rotateZ(Math.PI / 2), GEN.trim), 0, 0, 0, this.pinion));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      joint(at(box(0.012, 0.007, 0.005, GEN.trim, 0.001), 0, Math.sin(a) * (PR - 0.002), Math.cos(a) * (PR - 0.002), this.pinion)).rotation.x = -a;
    }
    // the gearbox on the stand's outer face and the motor can behind the pinion
    joint(at(box(0.026, 0.044, 0.05, GEN.armor, 0.006), S.standX + 0.024, py - 0.022, 0, r));
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 20).rotateZ(Math.PI / 2), GEN.gunmetalDark), gx + 0.034, py, 0, r));
    for (const dx of [0.02, 0.034, 0.048]) joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.0022, 6, 20).rotateY(Math.PI / 2), GEN.trim), gx + dx, py, 0, r));
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 16).rotateZ(Math.PI / 2), this.collarMat), gx + 0.061, py, 0, r));
    this.hole = 0.03;
    // the bulbs: faceted glass, and the glass is the display (a uniform grid of square cells, lit from the shader)
    const y1 = S.Y0 + (S.H - S.Y0) * 0.7;
    const prof = (sgn: number): [number, number][] => ([[NECK_R, S.Y0], [S.R, y1], [S.capR * 0.96, S.H]] as [number, number][]).map(([rr, yy]) => [rr, sgn * yy]);
    const N = (this.N = Math.floor((S.H - S.Y0) / CELL));
    const rAt = (yy: number) => (yy < y1 ? NECK_R + (S.R - NECK_R) * (yy - S.Y0) / (y1 - S.Y0) : S.R + (S.capR * 0.96 - S.R) * (yy - y1) / (S.H - y1));
    for (let k = 0; k < N; k++) this.rowW.push(rAt(S.Y0 + (k + 0.5) * CELL) / S.R);
    this.total = this.rowW.slice(N - Math.round(N * 0.85)).reduce((x, c) => x + c, 0);
    this.top = this.rowW.slice(0, Math.round(N * 0.62)).reduce((x, c) => x + c, 0); this.bot = this.total - this.top;
    const mkDisp = (): DispU => ({ uCS: { value: CELL }, uY0: { value: S.Y0 }, uN: { value: N }, uLo: { value: 0 }, uHi: { value: 0 }, uDrain: { value: 0 }, uFront: { value: 0 }, uT: { value: 0 }, uPk: { value: Array.from({ length: 8 }, () => new THREE.Vector2(-100, 0)) }, uGlow: { value: 1 }, uColor: { value: COL.clone() } });
    this.disp = { a: mkDisp(), b: mkDisp() };
    // the glass matures: plain at I; armored caps with a lit tick scale at II; machined edge ribs at III; dark
    // armored caps with lit inlays on Deadlock
    const capMat = T === 4 ? GEN.gunmetalDark : GEN.armor;
    for (const sgn of [1, -1]) {
      const p = prof(sgn);
      const pts = (sgn > 0 ? p : [...p].reverse()).map(([rr, yy]) => new THREE.Vector2(rr, yy));
      const dm = new THREE.ShaderMaterial({ uniforms: sgn > 0 ? this.disp.a : this.disp.b, vertexShader: DISP_VS, fragmentShader: DISP_FS });
      hg.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 8).rotateY(Math.PI / 8), dm)); // a facet faces front
      if (T >= 3) for (let k = 0; k < 8; k++) { // machined ribs on the facet edges
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        const v = p.map(([rr, yy]) => new THREE.Vector3(Math.sin(a) * (rr + 0.003), yy, Math.cos(a) * (rr + 0.003)));
        for (let i2 = 1; i2 < v.length; i2++) hg.add(joint(strut(v[i2 - 1], v[i2], T === 4 ? 0.0055 : 0.0045, T === 4 ? GEN.gunmetalDark : GEN.trim)));
      }
      const cy = sgn * S.H, capT = T === 1 ? CAP_T : CAP_T + 0.008, capR = T === 1 ? S.capR : S.capR + 0.008;
      joint(at(prism(8, S.capR * 0.98, 0.008, GEN.gunmetal), 0, sgn > 0 ? cy - 0.008 : cy, 0, hg));
      at(prism(8, capR, capT, capMat), 0, sgn > 0 ? cy : cy - capT, 0, hg);
      const face = cy + sgn * capT;
      joint(at(ring8(capR * 0.97, 0.004, GEN.trim), 0, face, 0, hg));
      joint(at(ring8(capR * 0.45, 0.0035, T === 4 ? this.collarMat : this.litMat), 0, face + sgn * 0.001, 0, hg));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        joint(at(cyl(0.006, 0.005, GEN.trim, 8), Math.sin(a) * capR * 0.78, sgn > 0 ? face : face - 0.005, Math.cos(a) * capR * 0.78, hg));
        if (T >= 2) // the tick scale round the cap's edge
          joint(at(box(0.004, capT * 0.6, 0.003, this.litMat, 0.001), Math.sin(a + Math.PI / 8) * capR * 0.93, cy + sgn * capT * 0.5 - capT * 0.3, Math.cos(a + Math.PI / 8) * capR * 0.93, hg)).rotation.y = a + Math.PI / 8;
      }
    }

    /* ------------------------------------------------------- the antennas */
    // flat, hinged router paddles put the lag out. I: two on the core's front corners. II: four, longer,
    // on a collar that turns them slowly toward hostiles. III on: they grow into sector panels on masts at the
    // deck's corners, each casting one sector of the amplifier curtain (Deadlock's are armored)
    const paddle = (len: number, parent: THREE.Object3D): void => {
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.03, 10).rotateZ(Math.PI / 2), GEN.trim), 0, 0, 0, parent));
      const blade = at(new THREE.Group(), 0, 0, 0, parent); blade.rotation.x = 0.32; // leaning out
      joint(at(box(0.032, len, 0.012, GEN.gunmetal, 0.006), 0, 0, 0, blade));
      joint(at(box(0.004, len * 0.7, 0.003, this.litMat, 0.001), 0, len * 0.15, 0.0065, blade));
    };
    if (T === 1) {
      const ap = mainR * Math.cos(Math.PI / 8);
      for (const deg of [45, 315]) { // on the front corners, either side of the ping readout
        const a = deg * D, g = at(new THREE.Group(), Math.sin(a) * (ap + 0.008), mainY + 0.03, Math.cos(a) * (ap + 0.008), r);
        g.rotation.y = a; paddle(0.16, g);
      }
    } else if (T === 2) {
      this.collar = at(new THREE.Group(), 0, mainY + 0.06, 0, r);
      joint(at(prism(8, mainR + 0.022, 0.026, GEN.gunmetal), 0, 0, 0, this.collar)); // rides round the core
      joint(at(ring8(mainR + 0.024, 0.004, GEN.trim), 0, 0.022, 0, this.collar));
      for (let k = 0; k < 4; k++) {
        const a = (45 + k * 90) * D, ap = (mainR + 0.022) * Math.cos(Math.PI / 8);
        const g = at(new THREE.Group(), Math.sin(a) * (ap + 0.008), 0.013, Math.cos(a) * (ap + 0.008), this.collar);
        g.rotation.y = a; paddle(0.2, g);
      }
    } else {
      // the collar stays as the antenna junction, cabled out to the masts
      joint(at(prism(8, mainR + 0.022, 0.026, GEN.gunmetal), 0, mainY + 0.06, 0, r)); // round the core
      joint(at(ring8(mainR + 0.024, 0.004, GEN.trim), 0, mainY + 0.082, 0, r));
      const mastH = (T === 4 ? 0.5 : 0.42), MR = 0.3;
      for (let k = 0; k < 4; k++) {
        const a = (45 + k * 90) * D, mx = Math.sin(a) * MR, mz = Math.cos(a) * MR;
        joint(at(oct(0.07, 0.02, GEN.gunmetal), mx, deck, mz, r));
        at(box(T === 4 ? 0.036 : 0.028, mastH, T === 4 ? 0.036 : 0.028, GEN.armor, 0.006), mx, deck + 0.02, mz, r);
        joint(at(box(0.004, mastH - 0.06, 0.004, this.litMat, 0.001), mx + Math.sin(a) * 0.016, deck + 0.05, mz + Math.cos(a) * 0.016, r)).rotation.y = a;
        // the cable from the collar out to the mast
        const ca = Math.sin(a) * (mainR + 0.03), cz = Math.cos(a) * (mainR + 0.03);
        r.add(joint(strut(new THREE.Vector3(ca, mainY + 0.07, cz), new THREE.Vector3(mx * 0.93, deck + mastH * 0.55, mz * 0.93), 0.006, GEN.rubber)));
        // the sector panel: a tall flat antenna facing out, tilted down over the field
        const head = at(new THREE.Group(), mx, deck + 0.02 + mastH, mz, r); head.rotation.y = a;
        const tilt = at(new THREE.Group(), 0, 0, 0.02, head); tilt.rotation.x = 0.35;
        const pw = T === 4 ? 0.09 : 0.075, ph = T === 4 ? 0.17 : 0.15;
        joint(at(box(pw, ph, 0.026, T === 4 ? GEN.gunmetalDark : GEN.gunmetal, 0.006), 0, -ph * 0.6, 0, tilt));
        joint(at(box(pw * 0.7, ph * 0.75, 0.003, this.collarMat, 0.001), 0, -ph * 0.52, 0.0145, tilt));
        if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.012, ph + 0.01, 0.034, GEN.armor, 0.003), sx * (pw / 2 + 0.004), -ph * 0.62, 0, tilt)); // armored housing
        joint(at(box(0.036, 0.03, 0.04, GEN.trim, 0.005), 0, -0.018, -0.02, head)); // the mount
        this.lenses.push(at(new THREE.Object3D(), 0, -ph * 0.3, 0.03, tilt));
      }
    }

    /* ------------------------------------------- the buffer rack (II on, left) */
    // an open octagonal stack of trays where held-back traffic piles up (bufferbloat); trays light from the
    // bottom as hostiles are held and go dark as they're released; Deadlock stacks a second rack on it
    if (T >= 2) {
      const bx = -0.3, bz = 0.05, nT = T === 4 ? 10 : 6, pitch = 0.042, h = nT * pitch + 0.03;
      joint(at(oct(0.15, 0.02, GEN.gunmetal), bx, deck, bz, r));
      for (let k = 0; k < 4; k++) {
        const a = (45 + k * 90) * D;
        at(box(0.012, h, 0.012, GEN.armor, 0.003), bx + Math.sin(a) * 0.06, deck + 0.02, bz + Math.cos(a) * 0.06, r);
      }
      for (let k = 0; k < nT; k++) {
        const m = new THREE.MeshStandardMaterial({ color: '#241c3a', emissive: COL.clone(), emissiveIntensity: 0.05, metalness: 0.3, roughness: 0.4 });
        this.trays.push(m);
        joint(at(prism(8, 0.058, 0.01, m), bx, deck + 0.04 + k * pitch, bz, r));
        joint(at(ring8(0.059, 0.0025, GEN.trim), bx, deck + 0.045 + k * pitch, bz, r));
      }
      at(prism(8, 0.07, 0.018, GEN.gunmetal), bx, deck + 0.02 + h, bz, r); // the cap
      if (T === 4) joint(at(oct(0.14, 0.012, GEN.trim), bx, deck + 0.02 + 6 * pitch + 0.02, bz, r)); // the second module's base plate
      r.add(joint(strut(new THREE.Vector3(bx + 0.05, deck + h * 0.6, bz), new THREE.Vector3(-mainR * 0.9, mainY + 0.05, 0.02), 0.007, GEN.rubber)));
    }

    /* ------------------------------------------ the amplifier (III on, right) */
    // the power unit that drives the field: stepped octagonal stack with cooling fins and a lit core band, cabled
    // to the antenna junction; Deadlock stacks a second unit on it
    if (T >= 3) {
      const ax = 0.3, az = -0.07;
      let ay = deck;
      const steps = T === 4 ? [[0.075, 0.1], [0.062, 0.08], [0.062, 0.08], [0.045, 0.06]] : [[0.075, 0.1], [0.062, 0.08], [0.045, 0.06]];
      for (const [rr, hh] of steps) {
        at(prism(8, rr, hh, GEN.armor), ax, ay, az, r);
        joint(at(ring8(rr + 0.002, 0.004, GEN.trim), ax, ay + hh - 0.004, az, r));
        joint(at(ring8(rr + 0.003, 0.003, this.collarMat), ax, ay + hh * 0.45, az, r));
        ay += hh;
      }
      for (let f = 0; f < 12; f++) { // cooling fins round the bottom unit
        const a = (f / 12) * Math.PI * 2;
        joint(at(box(0.004, 0.08, 0.022, GEN.trim, 0.001), ax + Math.sin(a) * 0.08, deck + 0.01, az + Math.cos(a) * 0.08, r)).rotation.y = a;
      }
      r.add(joint(strut(new THREE.Vector3(ax - 0.04, ay - 0.03, az), new THREE.Vector3(mainR * 0.9, mainY + 0.07, -0.03), 0.007, GEN.rubber)));
    }

    /* ------------------------------------------ Deadlock: the lock arms */
    // two heavy arms hinged on the saddle's back reach up and over and clamp the hourglass's top cap between
    // flips, so the window can't reset; they swing back for the flip and clamp again after it
    if (T === 4) {
      const capTop = S.neck + S.H + CAP_T + 0.008;
      for (const sx of [-1, 1]) {
        const hinge = at(new THREE.Group(), sx * 0.062, saddle + 0.01, -0.155, r);
        joint(at(box(0.05, 0.03, 0.04, GEN.trim, 0.005), 0, -0.01, 0, hinge));
        const arm = at(new THREE.Group(), 0, 0, 0, hinge);
        const L = capTop - (saddle + 0.01) + 0.035;
        at(box(0.032, L, 0.034, GEN.gunmetalDark, 0.006), 0, 0, 0, arm);
        joint(at(box(0.006, L - 0.06, 0.004, this.collarMat, 0.001), 0, 0.03, 0.018, arm));
        joint(at(box(0.04, 0.1, 0.04, GEN.armor, 0.006), 0, L * 0.3, 0, arm)); // the arm's hydraulic sleeve
        joint(at(box(0.03, 0.03, 0.17, GEN.gunmetalDark, 0.006), 0, L - 0.03, 0.07, arm)); // the forearm over the cap
        joint(at(box(0.034, 0.012, 0.05, GEN.trim, 0.003), 0, L - 0.042, 0.13, arm)); // the jaw pad, resting on the cap
        this.arms.push(arm);
      }
    }

    /* -------------------------------------- the amplifier curtains (Mk III on) */
    if (this.lenses.length) {
      const geo = new THREE.BufferGeometry();
      const NU = 26, NV = 18, pos: number[] = [], idx: number[] = [];
      for (let i2 = 0; i2 <= NU; i2++) for (let j2 = 0; j2 <= NV; j2++) pos.push(i2 / NU, (j2 / NV) * 2 - 1, 0);
      for (let i2 = 0; i2 < NU; i2++) for (let j2 = 0; j2 < NV; j2++) { const a = i2 * (NV + 1) + j2, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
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

  /** Redraws the ping readout (only when the number changes). */
  private drawPing(): void {
    const v = Math.min(999, Math.round(this.ping));
    if (v === this.pingShown) return;
    this.pingShown = v;
    const c = this.pingCtx;
    c.clearRect(0, 0, 128, 48);
    c.fillStyle = '#0c0a16'; c.fillRect(0, 0, 128, 48);
    c.fillStyle = '#c8b6ff'; c.font = 'bold 34px monospace'; c.textBaseline = 'middle';
    c.fillText(String(v).padStart(3, ' '), 6, 26);
    c.font = 'bold 16px monospace'; c.fillStyle = '#8f7ad6'; c.fillText('ms', 92, 30);
    this.pingTex.needsUpdate = true;
  }

  /**
   * Which rows are lit for `amount` in a bulb, whole rows only. The draining block rests on row `floor` (counted
   * out from the neck) and a row stays lit while any of it is left; the filling block rests on the cap and a row
   * lights once it is full.
   */
  private rows(amount: number, draining: boolean, floor = 0): { lo: number; hi: number } {
    const N = this.N, W = this.rowW;
    let a = amount;
    if (draining) {
      let r = floor;
      while (r < N && a > 1e-6) a -= W[r++];
      return { lo: floor, hi: r };
    }
    let r = N - 1;
    while (r >= 0 && a >= W[r] - 1e-6) a -= W[r--];
    return { lo: r + 1, hi: N };
  }

  /** Test hook: run the top out so it turns over now. */
  flipNow(): void { if (this.state === 'run' && !this.fall) { this.bot = this.total; this.top = 0; this.packets.length = 0; } }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    this.breath += dt * Math.PI * 2 * 0.14;
    const b = 0.5 + 0.5 * Math.sin(this.breath);
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;

    // the throttle: open at rest; throttling it tightens; grinding (Deadlock) on toward a pinhole, never shut
    const wantHole = near ? 0.02 - (this.tier - 1) * 0.002 - 0.009 * g : 0.032;
    this.hole += (wantHole - this.hole) * Math.min(1, dt * 1.6);
    const open = Math.max(0, this.hole / 0.04);

    // the window runs down: packets leave the draining block's surface row (it goes dark as a whole once it's
    // used up) and fall down the other bulb's front facet; a row there lights as a whole once it's full. Idle the
    // packets touch (a continuous stream); throttled they shorten and space out; grinding, further.
    let flipU = 0;
    if (this.state === 'flip') flipU = Math.min(1, this.st / 2.0);
    const pouring = !this.fall && (this.state === 'run' || this.state === 'engage' || (this.state === 'flip' && flipU > 0.85));
    if (pouring) {
      this.emitT -= dt;
      if (this.top > 1e-6 && this.emitT <= 0) {
        const q = Math.min(this.top, (this.total * PK_DT) / WINDOW);
        this.top -= q;
        const len = Math.max(2, Math.round(4 - 2 * this.meter - g));
        this.packets.push({ head: 0, len, q, landed: false });
        this.emitT = PK_DT * (1 + 2 * this.meter * (1 - open * 0.5)) * (1 + 2.2 * g);
      }
    }
    if (this.state === 'run') {
      if (this.top <= 1e-6 && !this.packets.length) { this.state = this.arms.length ? 'release' : 'flip'; this.st = 0; }
    } else {
      this.st += dt;
      if (this.state === 'release' && this.st > 0.6) { this.state = 'flip'; this.st = 0; }
      else if (this.state === 'flip') {
        if (this.src === this.srcAtRun) { // the turn begins: the full bulb becomes the source,
          this.src = this.src === 'a' ? 'b' : 'a'; //       its rows still resting against its cap
          this.top = this.total; this.bot = 0;
          this.fall = this.rows(this.total, false).lo; this.fallV = 0;
        }
        this.hg.rotation.x = this.rot + Math.PI * ease(flipU);
        if (flipU >= 1) {
          this.rot += Math.PI; this.hg.rotation.x = this.rot;
          this.state = this.arms.length ? 'engage' : 'run'; this.st = 0;
        }
      } else if (this.state === 'engage' && this.st > 0.5) { this.state = 'run'; this.st = 0; }
    }
    if (this.state === 'run') this.srcAtRun = this.src;
    // the drive turns the hourglass: the gear rides the axle, the pinion counter-turns faster
    this.gear.rotation.x = this.hg.rotation.x;
    this.pinion.rotation.x = -this.hg.rotation.x * this.gearRatio;
    // gravity on the sand: how far the cap is above the neck along the bulb's axis (sin of the tilt past level);
    // past the angle of repose the block slides toward the neck and lands there
    if (this.fall > 0) {
      const tilt = this.state === 'flip' ? Math.PI * ease(flipU) : Math.PI;
      const pull = Math.max(0, -Math.cos(tilt) - 0.3) / 0.7;
      this.fallV += FALL_G * pull * dt;
      this.fall = Math.max(0, this.fall - this.fallV * dt);
      if (this.fall === 0) this.fallV = 0;
    }
    let low = this.rows(this.bot, false);
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const k = this.packets[i], land = low.lo - 1; // the row being filled, just above the lit pile
      k.head += PK_SPEED * dt;
      if (!k.landed && k.head >= land) { k.landed = true; this.bot += k.q; low = this.rows(this.bot, false); }
      if (k.head - k.len >= land) this.packets.splice(i, 1);
    }
    const up = this.src === 'a' ? this.disp.a : this.disp.b, dn = this.src === 'a' ? this.disp.b : this.disp.a;
    const hi = this.rows(this.top, true, Math.floor(this.fall));
    up.uLo.value = hi.lo; up.uHi.value = hi.hi; up.uDrain.value = 1;
    dn.uLo.value = low.lo; dn.uHi.value = low.hi; dn.uDrain.value = 0;
    for (let i = 0; i < 8; i++) {
      const k = this.packets[i];
      up.uPk.value[i].set(-100, 0);
      dn.uPk.value[i].set(k ? k.head : -100, k ? k.len : 0);
    }
    this.scanT += dt * (1 + 0.6 * this.alert);
    const front = Math.cos(this.hg.rotation.x) >= 0 ? 0 : Math.PI;
    for (const u of [up, dn]) { u.uFront.value = front; u.uT.value = this.scanT; u.uGlow.value = 1 + 0.25 * this.alert; }

    // Deadlock's lock arms: clamped on the top cap while the window runs (bearing down harder as it grinds);
    // they swing back for the flip and clamp again after it
    if (this.arms.length) {
      const want = this.state === 'release' || this.state === 'flip' ? 0 : 1;
      this.armU += (want - this.armU) * Math.min(1, dt * 3.5);
      for (const a of this.arms) a.rotation.x = -1.05 * (1 - ease(this.armU)) + 0.01 * g;
    }
    // the antenna collar (II) turns its paddles slowly toward the nearest hostile: calm, never twitchy
    if (this.collar && targets[0]) {
      const lp = this.root.worldToLocal(targets[0].clone());
      const want = Math.atan2(lp.x, lp.z) - Math.PI / 4;
      let d = want - this.collar.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.collar.rotation.y += d * Math.min(1, dt * 0.8);
    }
    // the lag it inflicts: the ping climbs with hostiles in range (and keeps climbing as Deadlock grinds), the
    // buffer trays fill as traffic is held back
    const wantPing = near ? 40 + 30 * this.tier + 700 * g : 12 + 4 * b;
    this.ping += (wantPing - this.ping) * Math.min(1, dt * 0.9);
    this.drawPing();
    const fill = this.meter * (0.45 + 0.55 * g) + 0.08;
    this.trays.forEach((m, k) => { const lit = (k + 0.5) / this.trays.length < fill; m.emissiveIntensity += ((lit ? 1.1 : 0.05) - m.emissiveIntensity) * Math.min(1, dt * 3); });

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

type DispU = {
  uCS: { value: number }; uY0: { value: number }; uN: { value: number }; uLo: { value: number }; uHi: { value: number }; uDrain: { value: number }; uFront: { value: number }; uT: { value: number };
  uPk: { value: THREE.Vector2[] }; uGlow: { value: number }; uColor: { value: THREE.Color };
};

/**
 * The bulb display: a uniform grid of square cells laid flat on each facet (columns stay vertical and aligned;
 * the facet's slanted edges just clip them), rows counted out from the neck. Lit rows are a level meter that
 * builds toward the surface row, with a slow scan travelling toward the surface; the gaps glow inside the lit
 * block and fade out when a cell nears a pixel, so at game zoom it reads as a clean lit fill.
 */
const DISP_VS = /* glsl */ `
varying vec3 vP;
void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const DISP_FS = /* glsl */ `
uniform float uCS, uY0, uN, uLo, uHi, uDrain, uFront, uT, uGlow;
uniform vec2 uPk[8];
uniform vec3 uColor;
varying vec3 vP;
const float PI = 3.14159265, Q = 0.78539816;
void main() {
  float a = atan(vP.x, vP.z);
  float f = floor((a + Q * 0.5) / Q), ac = f * Q;
  float u = vP.x * cos(ac) - vP.z * sin(ac); // flat coordinate across this facet
  float fr = (abs(vP.y) - uY0) / uCS, row = floor(fr), fy = fract(fr);
  float fc = u / uCS, col = floor(fc), fx = fract(fc);
  // hairline gaps, faded out before they get thinner than a pixel (that's where a grid starts to shimmer)
  float w = max(fwidth(fr), fwidth(fc)), g = 0.1, aa = w * 0.75;
  float cell = smoothstep(g, g + aa, fy) * smoothstep(1.0 - g, 1.0 - g - aa, fy) * smoothstep(g, g + aa, fx) * smoothstep(1.0 - g, 1.0 - g - aa, fx);
  cell = mix(1.0, cell, smoothstep(0.4, 1.0, g / max(w, 1e-4)));
  bool inRows = row >= 0.0 && row < uN - 0.5;
  float lit = inRows ? step(uLo - 0.5, row) * step(row, uHi - 0.5) : 0.0;
  // the stream: packets falling down the front facet, two cells wide, above the pile; a packet slides smoothly,
  // lighting each cell by how much of it the packet covers
  float stream = 0.0;
  bool front = abs(abs(f) - (uFront > 1.0 ? 4.0 : 0.0)) < 0.5 && (col == 0.0 || col == -1.0);
  if (front && inRows && row < uLo - 0.5) for (int i = 0; i < 8; i++) stream = max(stream, clamp(min(row + 1.0, uPk[i].x) - max(row, uPk[i].x - uPk[i].y), 0.0, 1.0));
  // level meter: deep at the base, bright at the surface, a slow scan rising through it
  float span = max(1.0, uHi - uLo);
  float t = clamp(uDrain > 0.5 ? (row - uLo) / span : (uHi - 1.0 - row) / span, 0.0, 1.0);
  float dir = uDrain > 0.5 ? 1.0 : -1.0;
  float scan = pow(0.5 + 0.5 * sin(row * dir * 0.4 - uT * 2.2), 8.0); // whole rows, never part of a cell
  float lv = mix(0.4, 0.7, t) + 0.35 * scan;
  if (abs(row - (uDrain > 0.5 ? uHi - 1.0 : uLo)) < 0.5) { lv = 0.9; t = 1.0; }
  // saturated violet at the base of the block, the role color at its surface (never washed to white)
  vec3 hue = mix(vec3(0.2, 0.07, 0.85), uColor, t);
  vec3 c = lit > 0.5 ? hue * (lv * cell + 0.12 * (1.0 - cell)) : uColor * 0.013 * cell;
  c = mix(c, uColor * (0.95 * cell + 0.15 * (1.0 - cell)), stream);
  gl_FragColor = vec4(vec3(0.004, 0.003, 0.009) + c * uGlow, 1.0);
}
`;
