/**
 * Throttler (round 12): a heavy valve on the link. Calm, heavy, inevitable: it
 * never looks at anything. Four-fold symmetry (the Inspector is three-fold).
 * Designed backwards from Mk IV DEADLOCK (deadbolts run out of the pylon heads
 * along the clamp beams and the stream stops dead for a moment, later).
 *
 * The traffic is visible: a stream of light streaks (data, not matter) rises
 * from the glowing throat and out through the iris. Idle, the iris rests partly
 * open and the stream flows wide and continuous. Throttling, the iris closes
 * smoothly, squeezing the stream into a thin jet, and the flow breaks into slow,
 * evenly spaced packets: rate limiting you can see. The stream is the eye.
 *
 * Growth, part by part (nothing that appears is ever removed):
 * - aperture: a real iris (pivoting blades under a housing). 9 long curved
 *   blades > 12 > + a second, counter-rotating choke stage above the first
 *   (two-stage valve: the stream is squeezed twice and the jet is thinner).
 * - actuator ring: the housing turns to drive the blades. Mk I a plain ring with
 *   index marks > Mk II a toothed ring driven by four pinions.
 * - bolts > drive units > pylons: 4 bolt heads > 4 drive units on a base ring
 *   (jaw gripping the drum, gearbox, finned motor can over a pinion meshing with
 *   the ring) > the uprights continue into pylons that carry the upper choke
 *   stage and, on hydraulic rams, lens emitters facing out and down: throttling,
 *   the rams lift the heads and each lens casts a faint curtain of light that
 *   flows outward over the range and pours down at its edge (a waterfall over
 *   the slow zone). Malware inside it is exposed: the +25% amplifier.
 * - footing: plinth > + base ring with inlaid light > + braced foundation with
 *   corner pads and lit side strips; the drum vents light up.
 */
import * as THREE from 'three';
import { GEN, MAT, ROLE, annulus, at, box, cyl, joint, ring, strut, wall } from './kit';
import { Aperture } from './aperture';
import { DataStream } from './datastream';
import { Tower3D } from './core';

const D = Math.PI / 180;
export const DRUM_R = 0.17, DRUM_H = 0.15, PLINTH_R = 0.22, PLINTH_H = 0.04, BASE_H = 0.04, FOUND_H = 0.025, ARM_R = 0.255;
/** Mk I's lower plinth layer: a rounded square (half-size), kept at every tier. */
const DECK_S = 0.3, DECK_C = 0.08;
/** Mk II: the lens barrel telescopes up a stage. */
const EXT_R = 0.158, EXT_H = 0.075;
/** Mk II: the chopper, a slotted shutter wheel over the iris on a spindle off-center. */
export const CHOP_X = 0.11, CHOP_R = 0.115;
const THROAT_R = 0.15, THROAT_D = 0.06;
const BEZ_R = DRUM_R + 0.004, BEZ_H = 0.02, BEZ_IN = 0.11;
/** Upper choke stage (Mk III). */
const UP_R = 0.145, UP_H = 0.026, UP_IN = 0.09, UP_GAP = 0.17;
const PYL_H = 0.2, RAM_LOW = 0.008, RAM_HIGH = 0.05;
const TURN = 0.6; // actuator ring travel, radians, open > closed
/** Irises rest partly closed so the blades read as an iris, not a plain hole. */
const REST = 0.4;

export const FALL_VS = `
uniform vec3 uEm; uniform float uR; uniform float uA; uniform float uSpan; varying vec2 vUv;
void main() {
  float u = position.x, v = position.y;
  float ang = uA + v * uSpan;
  vec2 g = vec2(sin(ang), cos(ang)) * uR;
  vec3 p = vec3(mix(uEm.x, g.x, u), mix(0.012, uEm.y, 1.0 - u * u * u), mix(uEm.z, g.y, u));
  vUv = vec2(u, v);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
/** A curtain of light flowing outward from a lens and pouring down at the edge of the range. */
export const FALL_FS = `
uniform float uT; uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
void main() {
  float u = vUv.x;
  float c = (vUv.y * 0.5 + 0.5) * 16.0, ci = floor(c), cx = abs(fract(c) - 0.5);
  float line = 1.0 - smoothstep(0.04, 0.3, cx);
  float r1 = hash(ci);
  float f = fract(u * (2.2 + r1 * 1.2) - uT * (0.3 + r1 * 0.2) + r1 * 7.0);
  float streak = smoothstep(0.25, 1.0, f) * smoothstep(1.0, 0.95, f);
  float fade = smoothstep(0.0, 0.12, u) * (0.35 + 0.65 * smoothstep(0.6, 0.95, u)) * smoothstep(1.0, 0.97, u);
  fade *= smoothstep(0.95, 0.55, abs(vUv.y)); // soft sides: neighbouring sprays overlap and blend
  gl_FragColor = vec4(uColor * (0.3 + streak * line * 0.9) * fade * uOpacity, 1.0);
}`;

export const FIELD_VS = `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Thin bands drifting inward toward the tower: traffic being compressed. */
export const FIELD_FS = `
uniform float uT; uniform float uOpacity; uniform vec3 uColor; varying vec2 vP;
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float f = fract(r * 3.0 + uT);
  float band = smoothstep(0.9, 0.97, f) * smoothstep(1.0, 0.97, f);
  float fade = smoothstep(0.15, 0.5, r) * smoothstep(1.0, 0.75, r);
  float rim = smoothstep(0.975, 0.99, r) * smoothstep(1.0, 0.99, r);
  gl_FragColor = vec4(uColor * (band * fade + rim * 0.5) * uOpacity, 1.0);
}`;

export class Throttler extends Tower3D {
  private lower: Aperture;
  private upper: Aperture | null = null;
  private bezel = new THREE.Group();
  private pinions: THREE.Object3D[] = [];
  private rams: { ram: THREE.Object3D; head: THREE.Object3D; base: number }[] = [];
  private coreMat: THREE.MeshStandardMaterial;
  private source: DataStream;
  private chamber: DataStream | null = null;
  protected plume: DataStream;
  private plumeY = 0;
  protected meter = 0;
  private throttled: [number, number] = [0.03, 0.02];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.035 }, uColor: { value: ROLE.sup.clone() } };
  private lenses: THREE.Object3D[] = [];
  private falls: { u: Record<string, { value: unknown }>; lens: THREE.Object3D }[] = [];
  /** Mk III: malware inside the falling light is exposed (takes +25%); the lab shows it on its packets. */
  readonly amplifies: boolean;
  private holeL = 0;
  private holeU = 0;
  private padMat!: THREE.MeshStandardMaterial;
  private drop = 0;
  private breath = Math.random() * 6;
  private drift = 0;
  /** Mk II's chopper: it slices the squeezed jet into the evenly spaced packets. */
  private chopper: THREE.Group | null = null;
  /** How much the packets are slowed beyond the tier's throttle (Deadlock's grind). */
  protected slow = 0;
  /** Top of the upper choke stage (Mk III), where Deadlock's shutter masts stand. */
  protected upperTop = 0;
  /** Top of the deck the drive units stand on, and the drum's top (for the apex). */
  protected deckTop = 0;
  protected drumTop = 0;

  constructor(readonly tier: 1 | 2 | 3) {
    super();
    const col = ROLE.sup, T = tier, r = this.root;
    this.amplifies = T === 3;
    this.coreMat = this.addGlow(col, 0.45, 1.6);
    const trimMat = this.addGlow(col, 0.35, 1.8);
    const padMat = (this.padMat = this.addGlow(col, 0.5, 2.6));
    const ventMat = T === 3 ? this.addGlow(col, 0.3, 1.4) : MAT.well;
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#8a86a3', metalness: 0.45, roughness: 0.38 });
    this.base(col, [0.45, 0.6, 0.75][T - 1], [0.26, 0.34, 0.42][T - 1]);
    this.range = [1.7, 2.0, 2.3][T - 1];

    /* ------------------------------------------------------------ footing */
    let y = 0;
    if (T === 3) this.foundation(trimMat);
    if (T === 3) y = FOUND_H;
    // Mk I: a rounded-square deck under the round plinth (the drive units stand on it from Mk II)
    at(this.roundedSquare(DECK_S, DECK_C, BASE_H, GEN.gunmetalDark), 0, y, 0, r);
    for (let k = 0; k < 4; k++) {
      const a = k * 90 * D;
      joint(at(box(0.2, 0.005, 0.004, trimMat, 0.0015), Math.sin(a) * (DECK_S + 0.003), y + 0.016, Math.cos(a) * (DECK_S + 0.003), r)).rotation.y = a;
    }
    if (T >= 2) for (let k = 0; k < 4; k++) { // Mk II: bolted foot plates for the drive units
      const a = 45 * D + k * 90 * D, fx = Math.sin(a) * ARM_R, fz = Math.cos(a) * ARM_R;
      joint(at(box(0.09, 0.008, 0.09, GEN.armor, 0.002), fx, y + BASE_H, fz, r)).rotation.y = a;
      for (const [bx, bz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) joint(at(cyl(0.007, 0.006, GEN.trim, 8), fx + (bx * Math.cos(a) + bz * Math.sin(a)) * 0.034, y + BASE_H + 0.008, fz + (-bx * Math.sin(a) + bz * Math.cos(a)) * 0.034, r));
    }
    y += BASE_H;
    const y0 = y;
    this.deckTop = y0;
    at(cyl(PLINTH_R, PLINTH_H, GEN.gunmetal, 48), 0, y, 0, r);
    joint(at(ring(PLINTH_R, 0.005, GEN.trim, 64), 0, y + PLINTH_H - 0.004, 0, r));
    joint(at(ring(PLINTH_R + 0.001, 0.004, trimMat, 64), 0, y + 0.014, 0, r)); // inlaid light
    y += PLINTH_H;
    // Mk I's bolt heads: from Mk II the drive units' jaws come down over them
    for (let k = 0; k < 4; k++) {
      const a = 45 * D + k * 90 * D;
      joint(at(cyl(0.016, 0.01, GEN.trim, 12), Math.sin(a) * 0.2, y, Math.cos(a) * 0.2, r));
    }

    /* ---------------------------------------- the lens barrel and its throat */
    // Mk I: a machined barrel with a knurled focus ring and a lit index scale.
    // Mk II: it telescopes up a stage (the iris rises); the lower stage gets vents and bayonet lugs.
    // Mk III: the lower stage opens into tall lit windows: the stream glowing inside the body.
    const drumY = y;
    at(wall(DRUM_R, DRUM_H, GEN.armor), 0, y, 0, r);
    joint(at(ring(DRUM_R + 0.002, 0.005, GEN.rubber, 64), 0, y + 0.012, 0, r));
    for (let i = 0; i < 48; i++) { // the knurled focus ring
      const a = (i / 48) * Math.PI * 2;
      joint(at(box(0.005, 0.032, 0.006, GEN.gunmetal, 0.001), Math.sin(a) * (DRUM_R + 0.002), y + 0.022, Math.cos(a) * (DRUM_R + 0.002), r)).rotation.y = a;
    }
    joint(at(ring(DRUM_R + 0.002, 0.003, trimMat, 64), 0, y + DRUM_H - 0.022, 0, r)); // the index scale
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      joint(at(box(0.003, i % 4 ? 0.008 : 0.014, 0.004, GEN.trim, 0.0008), Math.sin(a) * (DRUM_R + 0.002), y + DRUM_H - 0.038, Math.cos(a) * (DRUM_R + 0.002), r)).rotation.y = a;
    }
    if (T === 2) { // vents round the lower stage
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
        joint(at(box(0.014, 0.05, 0.006, MAT.well, 0.002), Math.sin(a) * (DRUM_R + 0.001), y + 0.062, Math.cos(a) * (DRUM_R + 0.001), r)).rotation.y = a;
      }
    }
    if (T === 3) { // the vents open into tall windows: the stream glows inside the body
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const w = at(new THREE.Group(), Math.sin(a) * (DRUM_R + 0.001), y + 0.06, Math.cos(a) * (DRUM_R + 0.001), r);
        w.rotation.y = a;
        joint(at(box(0.036, 0.062, 0.004, ventMat, 0.002), 0, 0, 0, w));
        joint(at(box(0.044, 0.006, 0.008, GEN.trim, 0.002), 0, -0.004, 0, w));
        joint(at(box(0.044, 0.006, 0.008, GEN.trim, 0.002), 0, 0.06, 0, w));
        joint(at(box(0.004, 0.062, 0.006, GEN.gunmetal, 0.001), 0, 0, 0.002, w)); // mullion
      }
    }
    if (T >= 2) for (let k = 0; k < 4; k++) { // bayonet lugs at the foot of the barrel
      const a = k * 90 * D;
      joint(at(box(0.05, 0.02, 0.02, GEN.trim, 0.003), Math.sin(a) * (DRUM_R + 0.008), y, Math.cos(a) * (DRUM_R + 0.008), r)).rotation.y = a;
    }
    y += DRUM_H;
    if (T >= 2) { // the telescoped stage
      at(annulus(EXT_R, DRUM_R, GEN.armor), 0, y, 0, r);
      joint(at(ring(DRUM_R, 0.004, GEN.trim, 64), 0, y, 0, r));
      at(wall(EXT_R, EXT_H, GEN.gunmetal), 0, y, 0, r);
      for (let i = 0; i < 40; i++) { // its own knurled ring
        const a = (i / 40) * Math.PI * 2;
        joint(at(box(0.005, 0.024, 0.006, GEN.gunmetalDark, 0.001), Math.sin(a) * (EXT_R + 0.002), y + 0.02, Math.cos(a) * (EXT_R + 0.002), r)).rotation.y = a;
      }
      joint(at(ring(EXT_R + 0.002, 0.003, trimMat, 64), 0, y + EXT_H - 0.014, 0, r));
      y += EXT_H;
    }
    const top = y;
    this.drumTop = top;
    const outerR = T >= 2 ? EXT_R : DRUM_R;
    at(annulus(THROAT_R, outerR, GEN.armor), 0, top, 0, r);
    at(wall(THROAT_R, THROAT_D, GEN.gunmetalDark, true), 0, top - THROAT_D, 0, r);
    at(annulus(0, THROAT_R, this.coreMat), 0, top - THROAT_D, 0, r); // the throat glows: where the traffic comes from

    /* ------------------------------------------------------- lower iris */
    this.lower = new Aperture({ n: T === 1 ? 9 : 12, span: T === 1 ? 150 : 130, open: 0.124, closed: 0.016, ro: 0.168, mat: bladeMat });
    at(this.lower.group, 0, top + 0.002, 0, r);

    /* ------------------------------------- actuator ring (turns the blades) */
    at(this.bezel, 0, top, 0, r);
    at(wall(BEZ_R, BEZ_H, GEN.armor), 0, -0.002, 0, this.bezel);
    at(annulus(BEZ_IN, BEZ_R, GEN.armor), 0, BEZ_H - 0.002, 0, this.bezel);
    at(wall(BEZ_IN, 0.002, GEN.gunmetalDark, true), 0, BEZ_H - 0.004, 0, this.bezel);
    joint(at(ring(BEZ_R, 0.004, GEN.trim, 64), 0, BEZ_H - 0.003, 0, this.bezel));
    joint(at(ring(BEZ_IN + 0.003, 0.0025, GEN.trim, 64), 0, BEZ_H - 0.002, 0, this.bezel));
    for (let k = 0; k < 4; k++) { // index marks show the ring turning
      const a = k * 90 * D;
      const m = joint(at(box(0.006, 0.003, 0.03, trimMat, 0.001), Math.sin(a) * 0.145, BEZ_H - 0.003, Math.cos(a) * 0.145, this.bezel));
      m.rotation.y = a;
    }
    if (T >= 2) { // teeth for the drive pinions
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        const m = joint(at(box(0.007, BEZ_H - 0.006, 0.008, GEN.trim, 0.0015), Math.sin(a) * (BEZ_R + 0.003), 0.001, Math.cos(a) * (BEZ_R + 0.003), this.bezel));
        m.rotation.y = a;
      }
    }

    /* ------------------------------------------------ the chopper (Mk II) */
    // a slotted shutter wheel just above the iris, on a spindle off-center: throttling, it spins and slices the
    // squeezed jet into evenly spaced packets (rate limiting you can watch). Its motor rides a bridge between
    // the two right-hand drive units. Idle, it parks with a slot over the stream.
    if (T >= 2) {
      const uTop = top + 0.036, bx = Math.sin(45 * D) * ARM_R;
      joint(at(box(0.032, 0.022, 2 * bx + 0.05, GEN.armor, 0.005), bx, uTop, 0, r)); // the bridge
      joint(at(box(0.004, 0.006, 2 * bx - 0.04, trimMat, 0.001), bx + 0.0165, uTop + 0.008, 0, r));
      joint(at(box(bx - CHOP_X + 0.03, 0.018, 0.036, GEN.armor, 0.004), (bx + CHOP_X) / 2, uTop + 0.004, 0, r)); // arm out to the spindle
      const mc = at(new THREE.Group(), CHOP_X, uTop + 0.022, 0, r); // the motor
      at(cyl(0.02, 0.04, GEN.gunmetal, 20), 0, 0, 0, mc);
      for (const fy of [0.01, 0.02, 0.03]) joint(at(ring(0.0205, 0.003, GEN.trim, 24), 0, fy, 0, mc));
      joint(at(ring(0.0207, 0.0024, padMat, 24), 0, 0.036, 0, mc));
      const dY = top + BEZ_H + 0.009;
      joint(at(cyl(0.006, uTop - dY + 0.004, GEN.trim, 10), CHOP_X, dY, 0, r)); // spindle
      this.chopper = at(new THREE.Group(), CHOP_X, dY, 0, r);
      for (let k = 0; k < 6; k++) {
        const g = new THREE.CylinderGeometry(CHOP_R, CHOP_R, 0.005, 6, 1, false, (k * 60) * D, 30 * D);
        joint(at(new THREE.Mesh(g, GEN.gunmetal), 0, 0.0025, 0, this.chopper)).castShadow = true;
      }
      joint(at(cyl(0.022, 0.009, GEN.armor, 20), 0, 0, 0, this.chopper));
      joint(at(ring(0.022, 0.003, padMat, 24), 0, 0.008, 0, this.chopper));
    }

    /* ------------------------------------------------------- the data stream */
    // rising out of the depths of the throat (only seen through the iris) ...
    this.source = new DataStream(col, THROAT_D + 0.004, 1);
    this.source.u.uRadius.value = THROAT_R - 0.012;
    this.source.u.uOpacity.value = 0.55;
    this.source.u.uFadeIn.value = 0.2;
    at(this.source.mesh, 0, top - THROAT_D, 0, r);
    // ... and out through the iris (at Mk III, out through the upper stage)
    this.plumeY = T === 3 ? top + UP_GAP + 0.01 : top + 0.004;
    this.plume = new DataStream(col, [0.22, 0.26, 0.3][T - 1], 0.75);
    at(this.plume.mesh, 0, this.plumeY, 0, r);
    // how far each iris closes while throttling: a stronger slow is a thinner jet
    this.throttled = [[0.046, 0], [0.04, 0], [0.06, 0.034]][T - 1] as [number, number];

    /* ------------------------------------------- drive units and pylons */
    const uTop = top + 0.036; // top of the drive upright (world)
    const upY = top + UP_GAP; // bottom of the upper choke stage (world)
    if (T >= 2) {
      for (let k = 0; k < 4; k++) {
        const a = 45 * D + k * 90 * D;
        const g = at(new THREE.Group(), Math.sin(a) * ARM_R, y0, Math.cos(a) * ARM_R, r);
        g.rotation.y = a; // local -Z points at the drum
        const uH = uTop - y0;
        joint(at(box(0.056, uH, 0.056, GEN.armor, 0.008), 0, 0, 0, g)); // joint: on the diagonal the round plinth's bounding box falsely overlaps it
        joint(at(box(0.062, 0.008, 0.062, GEN.trim, 0.002), 0, uH - 0.004, 0, g));
        // jaw gripping the drum, over Mk I's bolt head
        const jawY = drumY - y0 + DRUM_H * 0.5 - 0.02;
        const reach = ARM_R - DRUM_R - 0.028;
        joint(at(box(0.042, 0.04, reach + 0.004, MAT.heavy, 0.005), 0, jawY, -0.028 - reach / 2, g));
        joint(at(box(0.046, 0.046, 0.006, GEN.rubber, 0.002), 0, jawY - 0.003, -(ARM_R - DRUM_R) + 0.001, g));
        joint(at(box(0.012, uH * 0.5, 0.004, trimMat, 0.002), 0, uH * 0.22, 0.0285, g)); // status strip
        // motor housing reaching in over the actuator ring, with a pinion meshing its teeth
        const pz = -(ARM_R - (BEZ_R + 0.003 + 0.016));
        const hy = top + BEZ_H + 0.003 - y0;
        joint(at(box(0.05, 0.02, -pz + 0.046, GEN.armor, 0.006), 0, hy, (pz - 0.018 + 0.028) / 2, g));
        joint(at(box(0.026, 0.004, 0.03, padMat, 0.0015), 0, hy + 0.019, 0.0, g)); // drive light
        // motor can standing over the pinion it turns: finned, with a lit band
        const mc = at(new THREE.Group(), 0, hy + 0.02, pz, g);
        at(cyl(0.018, 0.036, GEN.gunmetal, 20), 0, 0, 0, mc);
        for (const fy of [0.008, 0.016, 0.024]) joint(at(ring(0.0185, 0.0028, GEN.trim, 24), 0, fy, 0, mc));
        joint(at(ring(0.0186, 0.0022, padMat, 24), 0, 0.031, 0, mc));
        joint(at(cyl(0.013, 0.006, GEN.trim, 16), 0, 0.036, 0, mc));
        const pin = at(new THREE.Group(), 0, 0.001 + top - y0, pz, g);
        joint(at(cyl(0.011, BEZ_H + 0.002, GEN.gunmetal, 16), 0, 0, 0, pin));
        for (let i = 0; i < 8; i++) {
          const pa = (i / 8) * Math.PI * 2;
          const m = joint(at(box(0.005, BEZ_H - 0.004, 0.006, GEN.trim, 0.0012), Math.sin(pa) * 0.013, 0.002, Math.cos(pa) * 0.013, pin));
          m.rotation.y = pa;
        }
        this.pinions.push(pin);
        if (T === 3) {
          // the upright continues into a pylon; a hydraulic ram lifts the head that holds the ring
          joint(at(box(0.05, 0.01, 0.05, GEN.trim, 0.003), 0, uH, 0, g));
          at(box(0.042, PYL_H, 0.042, GEN.gunmetal, 0.006), 0, uH + 0.01, 0, g);
          joint(at(box(0.008, PYL_H - 0.03, 0.004, trimMat, 0.002), 0, uH + 0.025, 0.0205, g)); // conduit
          const pTop = uH + 0.01 + PYL_H;
          joint(at(box(0.034, 0.006, 0.034, GEN.trim, 0.002), 0, pTop - 0.003, 0, g)); // ram gland
          const ram = joint(at(cyl(0.011, 1, GEN.fin, 16), 0, pTop, 0, g));
          const head = at(new THREE.Group(), 0, pTop, 0, g);
          joint(at(box(0.054, 0.036, 0.054, GEN.armor, 0.007), 0, 0, 0, head));
          joint(at(box(0.058, 0.006, 0.058, GEN.trim, 0.002), 0, 0.033, 0, head));
          // fan lens facing out and down over the range: a wide slot nozzle, as wide as its spray
          const em = at(new THREE.Group(), 0, 0.018, 0.027, head);
          em.rotation.x = 0.55; // +Z points outward here; tipped down toward the board
          joint(at(box(0.044, 0.016, 0.012, GEN.trim, 0.003), 0, -0.008, 0.0, em));
          joint(at(box(0.036, 0.005, 0.003, padMat, 0.001), 0, -0.0025, 0.0115, em));
          this.lenses.push(at(new THREE.Object3D(), 0, 0, 0.014, em));
          this.rams.push({ ram, head, base: pTop });
          // arm carrying the upper choke stage
          const az0 = -0.021, az1 = -(ARM_R - UP_R) - 0.004;
          joint(at(box(0.03, 0.016, az0 - az1, GEN.armor, 0.004), 0, upY + 0.005 - y0, (az0 + az1) / 2, g));
        }
      }
    }

    /* --------------------------------------------- upper choke stage (Mk III) */
    if (T === 3) {
      const u = at(new THREE.Group(), 0, upY, 0, r);
      at(wall(UP_R, UP_H, GEN.armor), 0, 0, 0, u);
      at(annulus(0.1, UP_R, GEN.gunmetalDark, true), 0, 0, 0, u);
      at(wall(0.1, 0.005, GEN.gunmetalDark, true), 0, 0, 0, u);
      at(annulus(UP_IN, UP_R, GEN.armor), 0, UP_H, 0, u);
      at(wall(UP_IN, 0.005, GEN.gunmetalDark, true), 0, UP_H - 0.005, 0, u);
      joint(at(ring(UP_R, 0.004, GEN.trim, 64), 0, UP_H - 0.001, 0, u));
      joint(at(ring(UP_IN + 0.003, 0.0025, GEN.trim, 64), 0, UP_H, 0, u));
      joint(at(ring(UP_R + 0.001, 0.003, trimMat, 64), 0, UP_H * 0.45, 0, u)); // inlaid light
      this.upperTop = upY + UP_H;
      this.upper = new Aperture({ n: 12, span: 130, open: 0.102, closed: 0.016, ro: 0.138, rise: 0.0075, mat: bladeMat, dir: -1 });
      at(this.upper.group, 0, 0.008, 0, u);
      // between the stages the stream crosses the lit chamber
      this.chamber = new DataStream(col, UP_GAP - 0.004, 1);
      this.chamber.u.uFadeIn.value = 0.15;
      at(this.chamber.mesh, 0, top + 0.004, 0, r);
    }

    /* ------------------------------------- falling light over the range (Mk III) */
    if (T === 3) {
      const geo = new THREE.BufferGeometry();
      const NU = 26, NV = 18, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, (j / NV) * 2 - 1, 0);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      this.lenses.forEach((lens, k) => {
        const u = { uEm: { value: new THREE.Vector3() }, uR: { value: this.range * 0.98 }, uA: { value: 45 * D + k * 90 * D }, uSpan: { value: 60 * D }, uT: { value: Math.random() * 5 }, uOpacity: { value: 0.03 }, uColor: { value: col.clone().multiplyScalar(1.2) } };
        const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: FALL_VS, fragmentShader: FALL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        m.frustumCulled = false;
        m.renderOrder = 2;
        r.add(m);
        this.falls.push({ u, lens });
      });
    }

    /* ------------------------------------------------------ ground field */
    const fg = new THREE.PlaneGeometry(2, 2); fg.rotateX(-Math.PI / 2);
    this.field = at(new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: this.fieldU, vertexShader: FIELD_VS, fragmentShader: FIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 0, 0.005, 0, r);
    this.field.scale.setScalar(this.range);
    this.field.renderOrder = 2;
    this.holeL = this.restHole(this.lower);
    if (this.upper) this.holeU = this.restHole(this.upper);
  }

  private roundedSquare(S: number, C: number, h: number, mat: THREE.Material): THREE.Mesh {
    const sh = new THREE.Shape();
    sh.moveTo(-S + C, -S); sh.lineTo(S - C, -S); sh.quadraticCurveTo(S, -S, S, -S + C); sh.lineTo(S, S - C); sh.quadraticCurveTo(S, S, S - C, S);
    sh.lineTo(-S + C, S); sh.quadraticCurveTo(-S, S, -S, S - C); sh.lineTo(-S, -S + C); sh.quadraticCurveTo(-S, -S, -S + C, -S);
    const g = new THREE.ExtrudeGeometry(sh, { depth: h - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(0, 0.002, 0);
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  private restHole(a: Aperture): number { return a.openR - (a.openR - a.closedR) * REST; }

  /** Mk III: a rounded-square foundation, corner pads braced up to the drive units, lit side strips. */
  private foundation(lit: THREE.Material): void {
    const r = this.root, S = 0.36, C = 0.1;
    const sh = new THREE.Shape();
    sh.moveTo(-S + C, -S); sh.lineTo(S - C, -S); sh.quadraticCurveTo(S, -S, S, -S + C); sh.lineTo(S, S - C); sh.quadraticCurveTo(S, S, S - C, S);
    sh.lineTo(-S + C, S); sh.quadraticCurveTo(-S, S, -S, S - C); sh.lineTo(-S, -S + C); sh.quadraticCurveTo(-S, -S, -S + C, -S);
    const g = new THREE.ExtrudeGeometry(sh, { depth: FOUND_H - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(0, 0.002, 0);
    const m = at(new THREE.Mesh(g, GEN.gunmetalDark), 0, 0, 0, r);
    m.castShadow = true; m.receiveShadow = true;
    for (let k = 0; k < 4; k++) {
      const a = k * 90 * D;
      // lit strip inlaid in each side
      const s = joint(at(box(0.16, 0.005, 0.004, lit, 0.0015), Math.sin(a) * (S + 0.003), 0.01, Math.cos(a) * (S + 0.003), r));
      s.rotation.y = a;
      // corner pad with a light stud, braced up to the drive unit
      const c = a + 45 * D, pr = 0.435;
      const px = Math.sin(c) * pr, pz = Math.cos(c) * pr;
      joint(at(box(0.07, 0.022, 0.07, GEN.armor, 0.006), px, FOUND_H, pz, r)).rotation.y = c; // joint: diagonal, the base ring's bounding box falsely overlaps it
      joint(at(cyl(0.011, 0.005, lit, 14), px, FOUND_H + 0.022, pz, r));
      const ur = ARM_R + 0.028; // outer face of the drive upright
      r.add(joint(strut(new THREE.Vector3(Math.sin(c) * (pr - 0.02), FOUND_H + 0.018, Math.cos(c) * (pr - 0.02)), new THREE.Vector3(Math.sin(c) * ur, 0.2, Math.cos(c) * ur), 0.011, GEN.armor)));
    }
  }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    this.breath += dt * Math.PI * 2 * 0.14;
    const b = 0.5 + 0.5 * Math.sin(this.breath);

    // Throttling, the irises close smoothly and squeeze the stream; idle they rest partly open and breathe
    const k = Math.min(1, dt * 1.6);
    const breathe = 0.004 * (b - 0.5);
    this.holeL += ((near ? this.throttled[0] : this.restHole(this.lower) + breathe) - this.holeL) * k;
    this.lower.setHole(this.holeL);
    if (this.upper) {
      this.holeU += ((near ? this.throttled[1] : this.restHole(this.upper) + breathe) - this.holeU) * k;
      this.upper.setHole(this.holeU);
    }
    const cL = (this.lower.openR - this.holeL) / (this.lower.openR - this.lower.closedR);
    this.bezel.rotation.y = cL * TURN;
    for (const p of this.pinions) p.rotation.y = -cL * TURN * ((BEZ_R + 0.003) / 0.013);

    // the stream: wide and continuous when idle; throttled, a thin jet metered out in slow packets
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    const speed = (0.5 + ([0.26, 0.22, 0.18][this.tier - 1] - 0.5) * this.meter) * (1 - 0.65 * this.slow);
    const out = this.upper ? this.holeU : this.holeL;
    this.source.advance(dt, 0.5);
    this.plume.advance(dt, speed);
    this.plume.u.uRadius.value = out * 0.9;
    this.plume.u.uMeter.value = this.meter;
    this.plume.u.uOpacity.value = (1 + this.meter * 0.8) * (0.92 + 0.08 * b); // squeezed, it runs brighter
    if (this.chamber) {
      this.chamber.advance(dt, 0.5 + (0.32 - 0.5) * this.meter);
      this.chamber.u.uRadius.value = this.holeL * 0.9;
      this.chamber.u.uMeter.value = this.meter * 0.5;
    }
    this.coreMat.emissiveIntensity += b * 0.3 * (1 - this.alert);
    // the chopper: throttling, it spins and slices the jet into packets; idle, it parks with a slot over the stream
    if (this.chopper) {
      const c = this.chopper;
      if (near) c.rotation.y += dt * 6 * this.meter * (1 - 0.8 * this.slow);
      else { const park = -15 * D + Math.round((c.rotation.y + 15 * D) / (60 * D)) * 60 * D; c.rotation.y += (park - c.rotation.y) * Math.min(1, dt * 2); }
    }

    // Mk III: the rams lift the lens heads while throttling
    this.drop += ((near ? 1 : 0) - this.drop) * Math.min(1, dt * 1.1);
    const ed = this.drop * this.drop * (3 - 2 * this.drop);
    const ramLen = RAM_LOW + (RAM_HIGH - RAM_LOW) * ed;
    for (const { ram, head, base } of this.rams) { ram.scale.y = ramLen; head.position.y = base + ramLen; }

    // field: drifts inward slowly; faster and brighter while throttling
    this.drift += dt * (0.12 + this.alert * 0.22);
    this.fieldU.uT.value = this.drift;
    this.fieldU.uOpacity.value = 0.035 + this.alert * 0.07 + b * 0.01;

    // the falling light: faint while idle, stronger while throttling; it flows outward and pours over the edge
    if (this.falls.length) {
      this.root.updateMatrixWorld();
      for (const f of this.falls) {
        this.root.worldToLocal(f.lens.getWorldPosition(f.u.uEm.value as THREE.Vector3));
        (f.u.uT as { value: number }).value += dt * (0.8 + this.alert * 0.6);
        (f.u.uOpacity as { value: number }).value = 0.03 + this.alert * 0.04 + b * 0.006;
      }
      this.padMat.emissiveIntensity += this.alert * 0.6;
    }
    void t;
  }
}
