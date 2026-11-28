/**
 * Throttler (round 11): a heavy valve that pinches the link. Calm, heavy,
 * inevitable: it never looks at anything. Four-fold symmetry (the Inspector is
 * three-fold). Designed backwards from Mk IV DEADLOCK (deadbolts that run out
 * of the pylon heads along the clamp bands and lock the core, later).
 *
 * Growth, part by part (nothing that appears is ever removed):
 * - aperture: a real iris (pivoting blades under a housing). 9 long curved blades > 12
 *   > + a second, counter-rotating choke stage above the first (two-stage valve).
 * - actuator ring: the housing turns to drive the blades. Mk I a plain ring with
 *   index marks > Mk II a toothed ring driven by four pinions.
 * - bolts > drive units > pylons: 4 bolt heads > 4 drive units on a base ring
 *   (jaw gripping the drum, motor housing, pinion meshing with the ring) > the
 *   uprights continue into pylons that carry the upper choke stage and, on
 *   hydraulic rams, emitters whose energy bands converge on the core (the
 *   +25% amplifier).
 * - core: rests sunk in the throat, seen through the iris, which rests partly
 *   closed so its blades read > rises on a spindle when a hostile is near, the
 *   iris closing round it as it comes up and then onto the rod > Mk III rests in
 *   the lit chamber between the two stages (the lower iris closed on the rod) and
 *   rises through the upper iris; the rams lower the emitter heads and once the
 *   core is up their beams ignite and pin it (steady light flowing inward).
 * - footing: plinth > + base ring with inlaid light > + braced foundation with
 *   corner pads and lit side strips; the drum vents light up.
 */
import * as THREE from 'three';
import { GEN, MAT, ROLE, annulus, at, barrel, box, cyl, joint, ring, strut, wall } from '../kit';
import { Aperture } from '../aperture';
import { Tower3D } from '../core';

const D = Math.PI / 180;
const DRUM_R = 0.17, DRUM_H = 0.12, PLINTH_R = 0.22, PLINTH_H = 0.04, BASE_H = 0.03, FOUND_H = 0.025, ARM_R = 0.255;
const THROAT_R = 0.15, THROAT_D = 0.06;
const BEZ_R = DRUM_R + 0.004, BEZ_H = 0.02, BEZ_IN = 0.11;
const CORE_R = 0.034;
/** Upper choke stage (Mk III). */
const UP_R = 0.145, UP_H = 0.026, UP_IN = 0.09, UP_GAP = 0.09;
const PYL_H = 0.11, RAM_IDLE = 0.05, RAM_ENG = 0.008;
const TURN = 0.6; // actuator ring travel, radians, open > closed
/** Irises rest partly closed so the blades read as an iris, not a plain hole. */
const REST = 0.4;

const BEAM_VS = `varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Steady beam with light flowing slowly inward along it (calm, not electric). */
const BEAM_FS = `
uniform float uT; uniform float uLen; uniform float uOpacity; uniform vec3 uColor; varying float vY;
void main() {
  float f = fract(vY * uLen * 12.0 - uT * 1.1);
  float flow = smoothstep(0.55, 1.0, f) * smoothstep(1.0, 0.92, f);
  gl_FragColor = vec4(uColor * uOpacity * (0.7 + 0.6 * flow), 1.0);
}`;

const FIELD_VS = `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Thin bands drifting inward toward the tower: traffic being compressed. */
const FIELD_FS = `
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

export class ThrottlerR11 extends Tower3D {
  private lower: Aperture;
  private upper: Aperture | null = null;
  private bezel = new THREE.Group();
  private pinions: THREE.Object3D[] = [];
  private rams: { ram: THREE.Object3D; head: THREE.Object3D; base: number }[] = [];
  private coreMat: THREE.MeshStandardMaterial;
  private coreG = new THREE.Group();
  private coreY0: number;
  private coreRise: number;
  private spindles: THREE.Object3D[] = [];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.035 }, uColor: { value: ROLE.sup.clone() } };
  private bands: { core: THREE.Mesh; soft: THREE.Mesh; anchor: THREE.Object3D }[] = [];
  private beamU = { core: { uT: { value: 0 }, uLen: { value: 0.2 }, uOpacity: { value: 0 }, uColor: { value: ROLE.sup.clone().multiplyScalar(1.9) } }, soft: { uT: { value: 0 }, uLen: { value: 0.2 }, uOpacity: { value: 0 }, uColor: { value: ROLE.sup.clone() } } };
  private ignite = 0;
  private holeL = 0;
  private holeU = 0;
  private planeL = 0;
  private planeU = 0;
  private padMat!: THREE.MeshStandardMaterial;
  private ringY0 = 0;
  private rise = 0;
  private drop = 0;
  private breath = Math.random() * 6;
  private drift = 0;

  constructor(readonly tier: 1 | 2 | 3) {
    super();
    const col = ROLE.sup, T = tier, r = this.root;
    this.coreMat = this.addGlow(col, 0.6, 2.0);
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
    if (T >= 2) {
      at(cyl(0.31, BASE_H, GEN.gunmetalDark, 48), 0, y, 0, r);
      joint(at(ring(0.31, 0.005, GEN.trim, 64), 0, y + BASE_H - 0.004, 0, r));
      joint(at(ring(0.311, 0.0035, trimMat, 64), 0, y + 0.012, 0, r)); // inlaid light
      for (let i = 0; i < 16; i++) { // bolted flange
        const a = (i + 0.5) * 22.5 * D;
        joint(at(cyl(0.011, 0.007, GEN.trim, 6), Math.sin(a) * 0.285, y + BASE_H, Math.cos(a) * 0.285, r));
      }
      y += BASE_H;
    }
    const y0 = y;
    at(cyl(PLINTH_R, PLINTH_H, GEN.gunmetal, 48), 0, y, 0, r);
    joint(at(ring(PLINTH_R, 0.005, GEN.trim, 64), 0, y + PLINTH_H - 0.004, 0, r));
    joint(at(ring(PLINTH_R + 0.001, 0.004, trimMat, 64), 0, y + 0.014, 0, r)); // inlaid light
    y += PLINTH_H;
    // Mk I's bolt heads: from Mk II the drive units' jaws come down over them
    for (let k = 0; k < 4; k++) {
      const a = 45 * D + k * 90 * D;
      joint(at(cyl(0.016, 0.01, GEN.trim, 12), Math.sin(a) * 0.2, y, Math.cos(a) * 0.2, r));
    }

    /* --------------------------------------------- drum with a real throat */
    const drumY = y;
    at(wall(DRUM_R, DRUM_H, GEN.armor), 0, y, 0, r);
    joint(at(ring(DRUM_R + 0.002, 0.005, GEN.rubber, 64), 0, y + 0.03, 0, r));
    if (T >= 2) { // vents round the drum (lit at Mk III)
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
        const v = joint(at(box(0.014, 0.045, 0.006, ventMat, 0.002), Math.sin(a) * (DRUM_R + 0.001), y + 0.045, Math.cos(a) * (DRUM_R + 0.001), r));
        v.rotation.y = a;
      }
    }
    y += DRUM_H;
    const top = y;
    at(annulus(THROAT_R, DRUM_R, GEN.armor), 0, top, 0, r);
    at(wall(THROAT_R, THROAT_D, GEN.gunmetalDark, true), 0, top - THROAT_D, 0, r);
    at(annulus(0, THROAT_R, MAT.well), 0, top - THROAT_D, 0, r);

    /* ------------------------------------------------------- lower iris */
    this.lower = new Aperture({ n: T === 1 ? 9 : 12, span: T === 1 ? 150 : 130, open: 0.124, closed: 0.016, ro: 0.168, mat: bladeMat });
    at(this.lower.group, 0, top + 0.002, 0, r);
    this.planeL = top + 0.007;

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

    /* -------------------------------------------------- core on a spindle */
    // the core rests sunk in the throat (Mk III: in the lit chamber between the two stages)
    this.coreY0 = T === 3 ? top + BEZ_H + (UP_GAP - BEZ_H) / 2 : top - CORE_R - 0.003;
    at(this.coreG, 0, this.coreY0, 0, r);
    at(new THREE.Mesh(new THREE.SphereGeometry(CORE_R, 24, 16), this.coreMat), 0, 0, 0, this.coreG);
    joint(at(ring(CORE_R, 0.005, GEN.trim), 0, 0, 0, this.coreG));
    for (let i = 0; i < T; i++) { // telescoping spindle, one segment per tier
      const s = joint(at(cyl(0.011 - i * 0.0018, 0.11, i % 2 ? GEN.trim : GEN.gunmetal, 12), 0, -0.11, 0, this.coreG));
      this.spindles.push(s);
    }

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
          // beam emitter facing the core: a short barrel with a lit lens
          const em = at(new THREE.Group(), 0, 0.018, -0.027, head);
          em.rotation.y = Math.PI; // barrels run along +Z; this one faces the core
          joint(at(barrel(0.012, 0.011, GEN.trim), 0, 0, 0, em));
          joint(at(barrel(0.0085, 0.002, padMat), 0, 0, 0.011, em));
          this.bands.push({ core: null!, soft: null!, anchor: at(new THREE.Object3D(), 0, 0.018, -0.041, head) });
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
      this.upper = new Aperture({ n: 12, span: 130, open: 0.102, closed: 0.016, ro: 0.138, rise: 0.0075, mat: bladeMat, dir: -1 });
      at(this.upper.group, 0, 0.008, 0, u);
      this.planeU = upY + 0.012;
    }

    /* ------------------------------------------- converging clamp (Mk III) */
    // the pylon heads' emitters each project a tapering band of energy that reaches in and pins the
    // risen core: the +25% amplifier. (Mk IV's deadbolts will run along these bands.)
    if (T === 3) {
      const headLocal = this.rams[0].base + RAM_IDLE + 0.018; // emitter height above y0
      this.ringY0 = y0 + headLocal;
      const mk = (u: typeof this.beamU.core) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const g1 = new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8, 1, true); g1.translate(0, 0.5, 0);
      const g2 = new THREE.CylinderGeometry(0.009, 0.009, 1, 10, 1, true); g2.translate(0, 0.5, 0);
      const m1 = mk(this.beamU.core), m2 = mk(this.beamU.soft);
      for (const bd of this.bands) {
        bd.core = new THREE.Mesh(g1, m1); bd.soft = new THREE.Mesh(g2, m2);
        for (const m of [bd.core, bd.soft]) { m.renderOrder = 3; m.visible = false; r.add(m); }
      }
      // engaged, the core rises to meet the lowered emitters
      this.coreRise = this.ringY0 - (RAM_IDLE - RAM_ENG) - this.coreY0;
      this.holeL = this.lower.closedR; // below the resting core, the lower iris stays closed on the rod
    } else {
      // high enough that the closed iris (and its housing) sits under the core
      this.coreRise = [0.096, 0.116][T - 1];
    }

    /* ------------------------------------------------------ ground field */
    const fg = new THREE.PlaneGeometry(2, 2); fg.rotateX(-Math.PI / 2);
    this.field = at(new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: this.fieldU, vertexShader: FIELD_VS, fragmentShader: FIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 0, 0.005, 0, r);
    this.field.scale.setScalar(this.range);
    this.field.renderOrder = 2;
    if (T < 3) this.holeL = this.restHole(this.lower);
    if (this.upper) this.holeU = this.restHole(this.upper);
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
      const c = a + 45 * D, pr = 0.4;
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

    // Irises close round the core as it comes up: while the core is below an iris the opening stays
    // core-sized, as it passes through the opening follows its cross-section, and once it is past the
    // iris closes onto the rod. Disengaging, the iris the core must pass reopens before the core sinks.
    const R = CORE_R + 0.004;
    const coreY = this.coreG.position.y;
    const need = (plane: number) => { const dy = coreY - plane; return dy < 0 ? R : dy < R ? Math.sqrt(R * R - dy * dy) : 0; };
    const k = Math.min(1, dt * 2.2);
    const breathe = 0.004 * (b - 0.5);
    const lowerIdle = this.tier === 3 ? this.lower.closedR : this.restHole(this.lower) + breathe;
    this.holeL += ((near ? this.lower.closedR : lowerIdle) - this.holeL) * k;
    this.holeL = Math.max(this.holeL, need(this.planeL));
    this.lower.setHole(this.holeL);
    if (this.upper) {
      this.holeU += ((near ? this.upper.closedR : this.restHole(this.upper) + breathe) - this.holeU) * k;
      this.holeU = Math.max(this.holeU, need(this.planeU));
      this.upper.setHole(this.holeU);
    }
    const cL = (this.lower.openR - this.holeL) / (this.lower.openR - this.lower.closedR);
    this.bezel.rotation.y = cL * TURN;
    for (const p of this.pinions) p.rotation.y = -cL * TURN * ((BEZ_R + 0.003) / 0.013);
    const gate = this.upper ? this.holeU : this.holeL; // the iris the core has to pass on the way down
    this.rise += ((near || gate < R + 0.01 ? 1 : 0) - this.rise) * Math.min(1, dt * 1.3);

    const e = this.rise * this.rise * (3 - 2 * this.rise);
    this.coreG.position.y = this.coreY0 + this.coreRise * e;
    this.spindles.forEach((s, i) => { s.position.y = -0.11 - (this.coreRise * e * i) / this.spindles.length; });
    this.coreMat.emissiveIntensity += b * 0.5 * (1 - this.alert);

    // Mk III: the rams lower the emitter heads to the risen core
    this.drop += ((near ? 1 : 0) - this.drop) * Math.min(1, dt * 1.1);
    const ed = this.drop * this.drop * (3 - 2 * this.drop);
    const ramLen = RAM_IDLE + (RAM_ENG - RAM_IDLE) * ed;
    for (const { ram, head, base } of this.rams) { ram.scale.y = ramLen; head.position.y = base + ramLen; }

    // field: drifts inward slowly; faster and brighter while throttling
    this.drift += dt * (0.12 + this.alert * 0.22);
    this.fieldU.uT.value = this.drift;
    this.fieldU.uOpacity.value = 0.035 + this.alert * 0.07 + b * 0.01;

    // clamp beams: off while idle; once the core is up and the heads are down they ignite, running
    // from each emitter to the core in a fraction of a second, and hold steady while it throttles
    if (this.bands.length) {
      const set = near && this.rise > 0.97 && this.drop > 0.95;
      this.ignite = Math.max(0, Math.min(1, this.ignite + (set ? dt / 0.2 : -dt / 0.25)));
      const coreW = this.coreG.position, from = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      this.root.updateMatrixWorld();
      let len = 0;
      for (const bd of this.bands) {
        this.root.worldToLocal(bd.anchor.getWorldPosition(from));
        d.subVectors(coreW, from);
        len = Math.max(0.001, d.length() - CORE_R * 0.8);
        d.normalize();
        for (const m of [bd.core, bd.soft]) { m.visible = this.ignite > 0.001; m.position.copy(from); m.quaternion.setFromUnitVectors(up, d); m.scale.set(1, len * this.ignite, 1); }
      }
      for (const u of [this.beamU.core, this.beamU.soft]) { u.uT.value += dt; u.uLen.value = len * this.ignite; }
      this.beamU.core.uOpacity.value = 0.9 * Math.min(1, this.ignite * 1.5);
      this.beamU.soft.uOpacity.value = (0.16 + b * 0.03) * Math.min(1, this.ignite * 1.5);
      this.padMat.emissiveIntensity += this.ignite * 0.8;
    }
    void t;
  }
}
