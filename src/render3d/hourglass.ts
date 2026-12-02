/**
 * Throttler (round 41): the Hourglass Regulator, designed from the apex backwards. An hourglass is the
 * universal "wait" symbol, which is what a rate limiter tells traffic. It is sealed: it isn't a pipe the
 * traffic runs through, it is the rate window the throttle counts against. Real rate limiters allow so much
 * per window and start a new window when it runs out; here the window runs down row by row, and when the top
 * is empty a geared drive turns the whole hourglass over on its trunnions (the signature move: calm, heavy,
 * inevitable) and a new window begins. Throttling, the packets through the neck shorten and space out;
 * Deadlock (Grind): four hydraulic clamps squeeze the collar harder the longer hostiles stay, so each window
 * stretches longer and lets less through; the clamps release for the flip and re-engage after it.
 *
 * The glass is the payload, never the tower: faceted, straight-sided bulbs (the computer icon's hourglass,
 * not a flask) with a machined rib on every facet edge and heavy bolted end caps. The glass is a display
 * panel: a fine uniform grid of square cells on each facet, lit whole rows at a time as a level meter; packets
 * fall down the bottom bulb's front facet onto the pile. During the flip the sand obeys gravity.
 *
 * Growth (round 41: the hourglass itself matures, from plain and friendly to ribbed, armored and menacing; the
 * stands only carry it, and every tier changes the glass's own outline):
 *   I   a chubby, plain glass: smooth faceted bulbs, bolted caps, a thin collar; light plinth
 *   II  the neck becomes a solid waist block (the metering chamber, a lit window), and armored fins stand out from
 *       the four side facet edges, so the outline goes bulb, block, bulb with ridged sides
 *   III fins on all eight edges, and both caps become tall tapered emitter tips whose fan lenses cast the
 *       amplifier curtain from whichever end is on top
 *   IV  Deadlock: deep buttress fins with lit edges climbing into taller armored tips, and a vault ring round the
 *       waist, wider than the glass, whose deadbolts drive in and turn it down like a dial as it grinds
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
/**
 * Per tier, the hourglass itself matures (user, round 41): from a plain, friendly glass at I to a ribbed, armored,
 * menacing one at IV. Every tier changes the hourglass's own outline; the stands only carry it.
 *   H     bulb half-height (center to the cap face)      R      bulb radius at the shoulder (facet corners)
 *   Y0    where the bulbs start (half the neck or waist) capR   radius where a bulb meets its cap/head
 *   fin   how far the facet-edge ribs stand out (0: none) fins   which facet edges carry them
 *   head  height of the end cap / emitter head           ring   Deadlock's vault ring radius (0: none)
 */
const SPEC = {
  1: { H: 0.18, R: 0.15, Y0: 0.03, capR: 0.135, fin: 0, fins: [] as number[], head: 0.041, ring: 0 },
  2: { H: 0.24, R: 0.15, Y0: 0.065, capR: 0.135, fin: 0.04, fins: [1, 2, 5, 6], head: 0.041, ring: 0 },
  3: { H: 0.24, R: 0.15, Y0: 0.065, capR: 0.135, fin: 0.046, fins: [0, 1, 2, 3, 4, 5, 6, 7], head: 0.12, ring: 0 },
  4: { H: 0.24, R: 0.15, Y0: 0.065, capR: 0.135, fin: 0.058, fins: [0, 1, 2, 3, 4, 5, 6, 7], head: 0.15, ring: 0.215 },
} as const;
const NECK_R = 0.03, CAP_T = 0.035, WAIST_R = 0.108; // neck opening, end cap thickness, waist block radius (II on)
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
  /** Deadlock's vault ring round the waist: its deadbolts drive inward as it grinds and pull back for the flip. */
  private vault: { ring: THREE.Group; bolts: { m: THREE.Object3D; a: number }[] } | null = null;
  private vaultU = 0;
  private tierRing = 0;
  /** The emitter heads' lenses (III on), one set per end; whichever end is on top casts the curtain. */
  private lenses: { a: THREE.Object3D[]; b: THREE.Object3D[] } = { a: [], b: [] };
  private falls: { u: Record<string, { value: unknown }>; k: number }[] = [];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.035 }, uColor: { value: COL.clone() } };
  private drift = 0;
  private litMat: THREE.MeshStandardMaterial;
  private collarMat: THREE.MeshStandardMaterial;

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, P = SPEC[T], r = this.root;
    // the glass's full reach when it turns over (it must clear the plinth) and its reach along the axles
    const finR = P.R + P.fin, headR = T === 4 ? P.R + 0.03 : T === 3 ? P.R + 0.018 : P.capR;
    const sweepR = Math.max(Math.hypot(P.H + P.head, Math.max(finR, headR)), P.ring + 0.05);
    const xReach = Math.cos(Math.PI / 8) * Math.max(finR, headR, P.ring + 0.05);
    const y0p = T === 1 ? 0.085 : 0.115;
    const S = { ...P, neck: y0p + sweepR + 0.02, standX: xReach + 0.05, colR: T === 1 ? 0.085 : WAIST_R };
    this.amplifies = T >= 3;
    const inlay = this.addGlow(COL, 0.4, 1.3);
    this.litMat = this.addGlow(COL, 0.45, 1.8);
    this.collarMat = this.addGlow(COL, 0.5, 2.2);
    this.base(COL, [0.5, 0.65, 0.75, 0.85][T - 1], [0.34, 0.42, 0.46, 0.48][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* -------------------------------------------------------------- plinth */
    let y0: number;
    if (T === 1) {
      at(oct(0.62, 0.045, GEN.gunmetal), 0, 0, 0, r);
      joint(at(oct(0.624, 0.004, inlay), 0, 0.02, 0, r));
      at(oct(0.44, 0.04, GEN.armor), 0, 0.045, 0, r);
      y0 = 0.085;
    } else {
      at(oct(0.86, 0.03, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(oct(0.864, 0.004, inlay), 0, 0.012, 0, r));
      at(oct(0.68, 0.045, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(oct(0.684, 0.004, inlay), 0, 0.05, 0, r));
      at(oct(0.44, 0.04, GEN.armor), 0, 0.075, 0, r);
      y0 = 0.115;
    }

    /* ---------------------------------------------- trunnion stands (cradle) */
    // two stands on the X axis carry the hourglass on its trunnions; it turns over between them
    for (const sx of [-1, 1]) {
      const x = sx * S.standX, h = S.neck - y0 + 0.035;
      joint(at(oct(0.09, 0.025, GEN.gunmetal), x, y0, 0, r));
      at(box(0.05, h, 0.075, GEN.armor, 0.008), x, y0 + 0.02, 0, r);
      joint(at(box(0.004, h - 0.06, 0.004, this.litMat, 0.001), x, y0 + 0.04, 0.038, r));
      // the bearing: a pillow block on the stand with a bolted cap, the axle running through it
      const b = at(new THREE.Group(), x, S.neck, 0, r);
      joint(at(box(0.056, 0.05, 0.084, GEN.trim, 0.008), 0, -0.03, 0, b));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.056, 28, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), GEN.trim), 0, 0, 0, b));
      for (const z of [-0.031, 0.031]) joint(at(cyl(0.006, 0.006, GEN.gunmetal, 8), 0, 0.02, z, b));
      joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.003, 6, 24).rotateY(Math.PI / 2), this.collarMat), sx * 0.029, 0, 0, b)); // the seal round the axle
      if (T >= 2) { // a gusset bracing each stand to the plinth
        r.add(joint(strut(new THREE.Vector3(x - sx * 0.0, y0 + 0.02, 0.09), new THREE.Vector3(x, S.neck - 0.08, 0.035), 0.009, GEN.gunmetal)));
        r.add(joint(strut(new THREE.Vector3(x, y0 + 0.02, -0.09), new THREE.Vector3(x, S.neck - 0.08, -0.035), 0.009, GEN.gunmetal)));
      }
    }

    /* ------------------------------------------------------- the hourglass */
    at(this.hg, 0, S.neck, 0, r);
    const hg = this.hg;
    // the neck: at I a plain collar; from II a solid waist block, the metering chamber, a third of the glass's
    // height, with a lit window where the packets pass; Deadlock's vault ring locks round it
    const W = S.Y0;
    if (T === 1) {
      at(prism(8, S.colR, 0.05, GEN.armor), 0, -0.025, 0, hg);
      for (const sy of [1, -1]) joint(at(ring8(S.colR + 0.001, 0.005, GEN.trim), 0, sy * 0.025, 0, hg));
      joint(at(ring8(S.colR + 0.002, 0.004, this.collarMat), 0, 0, 0, hg));
    } else {
      at(prism(8, WAIST_R, 2 * W, GEN.armor), 0, -W, 0, hg);
      for (const sy of [1, -1]) {
        joint(at(prism(8, WAIST_R + 0.008, 0.014, GEN.gunmetal), 0, sy > 0 ? W - 0.014 : -W, 0, hg));
        joint(at(ring8(WAIST_R + 0.009, 0.004, GEN.trim), 0, sy * (W - 0.007), 0, hg));
      }
      // the metering window, front and back (the stream falls past it)
      const ap = WAIST_R * Math.cos(Math.PI / 8);
      for (const sz of [1, -1]) joint(at(box(0.034, 2 * W - 0.04, 0.004, this.collarMat, 0.001), 0, -W + 0.02, sz * (ap + 0.001), hg));
    }
    for (const sy of [1, -1]) joint(at(prism(8, NECK_R + 0.014, 0.012, GEN.trim), 0, sy > 0 ? W - 0.006 : -W - 0.006, 0, hg));
    const xCore = T === 4 ? S.ring * Math.cos(Math.PI / 8) : S.colR * Math.cos(Math.PI / 8);
    // the trunnions: a thick faceted axle each side, a bolted hub on the collar with a lit index mark (so you can
    // see it turn), running through the bearings; the right one carries the drive gear
    const AX = 0.021, axEnd = S.standX + 0.034;
    for (const sx of [-1, 1]) {
      const len = axEnd - xCore + 0.004;
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(AX, AX, len, 8).rotateZ(Math.PI / 2), GEN.gunmetal), sx * (xCore - 0.004 + len / 2), 0, 0, hg));
      const hub = at(new THREE.Group(), sx * (xCore + 0.006), 0, 0, hg);
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2), GEN.armor), 0, 0, 0, hub));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6).rotateZ(Math.PI / 2), GEN.trim), sx * 0.009, Math.sin(a) * 0.028, Math.cos(a) * 0.028, hub));
      }
      joint(at(box(0.004, 0.014, 0.005, this.collarMat, 0.001), sx * 0.008, 0.021, 0, hub)); // index mark
      if (sx < 0) { // the left axle ends in a bolted cap outside its bearing, with its own mark
        const cap = at(new THREE.Group(), -(axEnd + 0.004), 0, 0, hg);
        joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.01, 8).rotateZ(Math.PI / 2), GEN.armor), 0, 0, 0, cap));
        joint(at(box(0.004, 0.012, 0.005, this.collarMat, 0.001), -0.006, 0.014, 0, cap));
      }
    }
    // the drive: a gearbox bolted to the right stand turns a pinion that meshes the big gear on the axle's end
    const GR = 0.05 + 0.005 * (T - 1), PR = 0.018, gx = S.standX + 0.046;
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
    joint(at(box(0.03, 0.05, 0.06, GEN.armor, 0.006), S.standX + 0.025 + 0.015 - 0.016, py - 0.025, 0, r));
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 20).rotateZ(Math.PI / 2), GEN.gunmetalDark), gx + 0.034, py, 0, r));
    for (const dx of [0.02, 0.034, 0.048]) joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.0022, 6, 20).rotateY(Math.PI / 2), GEN.trim), gx + dx, py, 0, r));
    joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 16).rotateZ(Math.PI / 2), this.collarMat), gx + 0.061, py, 0, r));
    this.hole = 0.03;
    // the bulbs: faceted, straight-sided glass (the computer icon's hourglass, not a flask), and the glass is the
    // display: a uniform grid of square cells, lit from the shader
    const y1 = S.Y0 + (S.H - S.Y0) * 0.7;
    const prof = (sgn: number): [number, number][] => ([[NECK_R, S.Y0], [S.R, y1], [S.capR * 0.96, S.H]] as [number, number][]).map(([rr, yy]) => [rr, sgn * yy]);
    const N = (this.N = Math.floor((S.H - S.Y0) / CELL));
    const rAt = (y: number) => (y < y1 ? NECK_R + (S.R - NECK_R) * (y - S.Y0) / (y1 - S.Y0) : S.R + (S.capR * 0.96 - S.R) * (y - y1) / (S.H - y1));
    for (let k = 0; k < N; k++) this.rowW.push(rAt(S.Y0 + (k + 0.5) * CELL) / S.R);
    // whole rows from the cap, so at the flip nothing is half a row
    this.total = this.rowW.slice(N - Math.round(N * 0.85)).reduce((x, c) => x + c, 0);
    this.top = this.rowW.slice(0, Math.round(N * 0.62)).reduce((x, c) => x + c, 0); this.bot = this.total - this.top;
    const mkDisp = (): DispU => ({ uCS: { value: CELL }, uY0: { value: S.Y0 }, uN: { value: N }, uLo: { value: 0 }, uHi: { value: 0 }, uDrain: { value: 0 }, uFront: { value: 0 }, uT: { value: 0 }, uPk: { value: Array.from({ length: 8 }, () => new THREE.Vector2(-100, 0)) }, uGlow: { value: 1 }, uColor: { value: COL.clone() } });
    this.disp = { a: mkDisp(), b: mkDisp() };
    const finMat = T === 4 ? GEN.gunmetalDark : GEN.armor;
    for (const sgn of [1, -1]) {
      const p = prof(sgn);
      const pts = (sgn > 0 ? p : [...p].reverse()).map(([rr, yy]) => new THREE.Vector2(rr, yy));
      const dm = new THREE.ShaderMaterial({ uniforms: sgn > 0 ? this.disp.a : this.disp.b, vertexShader: DISP_VS, fragmentShader: DISP_FS });
      hg.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 8).rotateY(Math.PI / 8), dm)); // a facet faces front
      for (let k = 0; k < 8; k++) { // a slim machined rib on every facet edge
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        const v = p.map(([rr, yy]) => new THREE.Vector3(Math.sin(a) * (rr + 0.003), yy, Math.cos(a) * (rr + 0.003)));
        for (let i = 1; i < v.length; i++) hg.add(joint(strut(v[i - 1], v[i], 0.0045, GEN.trim)));
      }
      // Mk II on, the glass is ribbed: armored fins stand out from its facet edges (II has four on the side edges,
      // where they change the outline, III has all eight, Deadlock's are deep buttresses with lit edges), so its outline goes from
      // smooth slopes to a ridged, stepped silhouette
      for (const k of S.fins) {
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        const fin = this.fin(p, S.fin, T === 4 ? 0.016 : 0.012, finMat, T >= 3 && (T === 4 || k === 0 || k === 7));
        fin.rotation.y = a - Math.PI / 2;
        hg.add(fin);
      }
      joint(at(ring8(S.R + 0.006, 0.004, GEN.trim), 0, sgn * y1, 0, hg)); // the shoulder band, on the facet edges
      // the end: a bolted cap at I-II; from III a stepped octagonal emitter head whose four fan lenses cast the
      // amplifier curtain when that end is on top; Deadlock's heads are taller and armored
      const cy = sgn * S.H;
      joint(at(prism(8, S.capR * 0.98, 0.01, GEN.gunmetal), 0, sgn > 0 ? cy - 0.01 : cy, 0, hg)); // where the bulb seats
      if (T <= 2) {
        at(prism(8, S.capR, CAP_T, GEN.armor), 0, sgn > 0 ? cy : cy - CAP_T, 0, hg);
        const face = cy + sgn * CAP_T;
        joint(at(ring8(S.capR * 0.97, 0.005, GEN.trim), 0, face, 0, hg));
        joint(at(ring8(S.capR * 0.45, 0.004, this.litMat), 0, face + sgn * 0.001, 0, hg));
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          joint(at(cyl(0.007, 0.006, GEN.trim, 8), Math.sin(a) * S.capR * 0.78, sgn > 0 ? face : face - 0.006, Math.cos(a) * S.capR * 0.78, hg));
        }
      } else {
        // a short collar, then a tall tapering octagonal emitter tip (barely wider than the glass where it meets
        // it, rising to a narrow point) with the fan lenses on its sloped faces: a nozzle, never a lid or a brim
        const hc = 0.022, hs = S.head - hc, r1 = headR, r2 = T === 4 ? 0.05 : 0.06;
        at(prism(8, r1, hc, finMat), 0, sgn > 0 ? cy : cy - hc, 0, hg);
        joint(at(ring8(r1 + 0.002, 0.005, GEN.trim), 0, cy + sgn * hc, 0, hg));
        const fr = new THREE.CylinderGeometry(sgn > 0 ? r2 : r1, sgn > 0 ? r1 : r2, hs, 8).rotateY(Math.PI / 8);
        fr.translate(0, hs / 2, 0);
        at(new THREE.Mesh(fr, GEN.armor), 0, sgn > 0 ? cy + hc : cy - S.head, 0, hg);
        joint(at(ring8(r2 * 0.6, 0.005, T === 4 ? this.collarMat : this.litMat), 0, cy + sgn * (S.head + 0.001), 0, hg));
        const slope = Math.atan2(r1 - r2, hs);
        for (let k = 0; k < 4; k++) { // the fan lenses on the diagonal faces, looking out and back down the glass
          const a = 45 * D + k * 90 * D, ap = ((r1 + r2) / 2) * Math.cos(Math.PI / 8);
          const em = at(new THREE.Group(), Math.sin(a) * ap, cy + sgn * (hc + hs * 0.5), Math.cos(a) * ap, hg);
          em.rotation.y = a;
          const tilt = at(new THREE.Group(), 0, 0, 0, em); tilt.rotation.x = sgn * slope;
          joint(at(box(0.05, 0.026, 0.016, GEN.trim, 0.004), 0, -0.013, 0, tilt));
          joint(at(box(0.038, 0.006, 0.003, this.collarMat, 0.001), 0, -0.003, 0.0095, tilt));
          (sgn > 0 ? this.lenses.a : this.lenses.b).push(at(new THREE.Object3D(), 0, 0, 0.02, tilt));
        }
        const h1 = hc;
        if (T === 4) for (let k = 0; k < 8; k++) { // the head's buttresses carry the fins up its sides
          const a = ((k + 0.5) / 8) * Math.PI * 2, rr = r1;
          joint(at(box(0.016, h1, S.fin * 0.8, finMat, 0.003), Math.sin(a) * (rr + S.fin * 0.3), sgn > 0 ? cy : cy - h1, Math.cos(a) * (rr + S.fin * 0.3), hg)).rotation.y = a;
        }
      }
    }

    /* ------------------------------ Deadlock: the vault ring and its deadbolts */
    // a heavy octagonal ring locked round the waist, wider than the glass, with eight deadbolts; Grind: the longer
    // hostiles stay the further the bolts drive in and the ring turns down like a vault dial; it lets go for the flip
    if (T === 4) {
      const ringG = at(new THREE.Group(), 0, 0, 0, hg);
      joint(at(prism(8, S.ring, 0.06, GEN.gunmetalDark), 0, -0.03, 0, ringG)); // locked round the waist block
      for (const sy of [1, -1]) joint(at(ring8(S.ring + 0.002, 0.005, GEN.trim), 0, sy * 0.03, 0, ringG));
      joint(at(ring8(S.ring + 0.003, 0.004, this.collarMat), 0, 0, 0, ringG));
      const bolts: { m: THREE.Object3D; a: number }[] = [];
      for (let k = 0; k < 8; k++) {
        if (k === 2 || k === 6) continue; // the axles pass through here
        const a = ((k + 0.5) / 8) * Math.PI * 2 - Math.PI / 8; // on the ring's flats
        const bolt = at(new THREE.Group(), 0, 0, 0, ringG); bolt.rotation.y = a;
        const m = at(new THREE.Group(), 0, 0, 0, bolt);
        joint(at(box(0.034, 0.034, 0.07, GEN.armor, 0.005), 0, -0.017, 0, m));
        joint(at(box(0.024, 0.004, 0.004, this.collarMat, 0.001), 0, 0.017, 0.03, m));
        bolts.push({ m, a });
      }
      this.vault = { ring: ringG, bolts }; this.tierRing = S.ring;
    }

    /* -------------------------------------- the amplifier curtains (Mk III on) */
    if (this.lenses.a.length) {
      const geo = new THREE.BufferGeometry();
      const NU = 26, NV = 18, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, (j / NV) * 2 - 1, 0);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      this.lenses.a.forEach((_, k) => {
        const u = { uEm: { value: new THREE.Vector3() }, uR: { value: this.range * 0.98 }, uA: { value: 45 * D + k * 90 * D }, uSpan: { value: 60 * D }, uT: { value: Math.random() * 5 }, uOpacity: { value: 0.03 }, uColor: { value: COL.clone().multiplyScalar(1.2) } };
        const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: FALL_VS, fragmentShader: FALL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        m.frustumCulled = false; m.renderOrder = 2; r.add(m);
        this.falls.push({ u, k });
      });
    }
    /* ------------------------------------------------------ the ground field */
    const fg = new THREE.PlaneGeometry(2, 2); fg.rotateX(-Math.PI / 2);
    this.field = at(new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: this.fieldU, vertexShader: FIELD_VS, fragmentShader: FIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 0, 0.005, 0, r);
    this.field.scale.setScalar(this.range);
    this.field.renderOrder = 2;
  }

  /** An armored fin standing out from a facet edge along the glass's profile (in the fin's own x-y plane, x outward). */
  private fin(p: [number, number][], out: number, t: number, mat: THREE.Material, litEdge: boolean): THREE.Group {
    const g = new THREE.Group();
    const sh = new THREE.Shape();
    const inner = p.map(([rr, yy]) => [rr + 0.001, yy] as [number, number]); // the facet edges sit at the profile radius
    sh.moveTo(inner[0][0], inner[0][1]);
    for (const [x, y] of inner.slice(1)) sh.lineTo(x, y);
    for (const [x, y] of [...inner].reverse()) sh.lineTo(x + out, y);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); geo.translate(0, 0, -t / 2);
    g.add(joint(new THREE.Mesh(geo, mat)));
    if (litEdge) for (let i = 1; i < inner.length; i++) {
      const a = new THREE.Vector3(inner[i - 1][0] + out + 0.001, inner[i - 1][1], 0), b = new THREE.Vector3(inner[i][0] + out + 0.001, inner[i][1], 0);
      g.add(joint(strut(a, b, 0.003, this.litMat)));
    }
    return g;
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
      if (this.top <= 1e-6 && !this.packets.length) { this.state = this.vault ? 'release' : 'flip'; this.st = 0; }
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
          this.state = this.vault ? 'engage' : 'run'; this.st = 0;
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

    // Deadlock's vault: the bolts sit home at rest; with hostiles in the field they drive in, and further as it
    // grinds, while the ring turns down like a dial; they pull back for the flip and drive home after it
    if (this.vault) {
      const want = this.state === 'release' || this.state === 'flip' ? 0 : 1;
      this.vaultU += (want - this.vaultU) * Math.min(1, dt * 4);
      const reach = this.tierRing + 0.012 - 0.024 * g * this.vaultU + 0.03 * (1 - this.vaultU);
      for (const bt of this.vault.bolts) bt.m.position.z = reach;
      this.vault.ring.rotation.y = 0.35 * g * this.vaultU;
    }

    // the field drifts inward; the curtains pour while throttling; the collar's light builds as it grinds
    this.drift += dt * (0.12 + this.alert * 0.22);
    this.fieldU.uT.value = this.drift;
    this.fieldU.uOpacity.value = 0.035 + this.alert * 0.07 + b * 0.01;
    if (this.falls.length) {
      this.root.updateMatrixWorld();
      const c = Math.cos(this.hg.rotation.x), set = c >= 0 ? this.lenses.a : this.lenses.b, upright = Math.pow(Math.abs(c), 6);
      for (const f of this.falls) {
        this.root.worldToLocal(set[f.k].getWorldPosition(f.u.uEm.value as THREE.Vector3));
        (f.u.uT as { value: number }).value += dt * (0.8 + this.alert * 0.6);
        (f.u.uOpacity as { value: number }).value = (0.03 + this.alert * 0.04 + b * 0.006) * upright;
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
