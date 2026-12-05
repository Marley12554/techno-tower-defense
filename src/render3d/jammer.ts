/**
 * Jammer (round 43; it replaces the Throttler and its hourglass): equipment built to jam. It makes everything near it
 * lag (throttling is what an ISP does when it slows your connection; a jammer does it to every signal nearby, the
 * player's own traffic included). Cyan.
 *
 * Personality (user): none, on purpose. It's a passive sentry running its program: always on, the same tempo whether
 * malware is near or not, never turning toward anything. The lag shows on the malware, not in the machine.
 *
 * Look (user): field-deployed radio kit, assembled and added to over time by someone who never did cable management.
 * Every cable connects two real things and sags under its own weight; add-ons are bolted where there was room. Not
 * the Inspector: no sealed processing hardware, no beams; it acts through fields. It can be tall, but its height is a
 * mast with gear clamped up it, not a smooth spire.
 *
 * Each tier is better equipment, not just more (user): parts are replaced by better versions.
 *   I    improvised kit: a stamped-metal case on feet with bare screws, a crown of stub whips, a loose power brick
 *        with a taped lead
 *   II   pro field kit: a rugged armored case on shock mounts (rubber bumpers, latches), a short telescoping mast
 *        carrying two shielded paddles, heavier whips with ferrules, a mounted power supply and a finned amplifier,
 *        braided cable
 *   III  military grade: a machined armored housing with light inlaid in its seams, the mast extended with four
 *        sector panels clamped up it (they cast the field), blade antennas on a hub, two amplifiers, a fan unit and a
 *        junction box, zip-tied bundles
 *   IV   top tier (Deadlock): an armored skirt, the mast's third section carrying a heavy Yagi array that steps round
 *        on a fixed schedule, armored panels, stacked amplifiers, a cooling rig, heavy armored cable and a cable reel.
 *        Grind shows as load: the amplifiers' heat glow builds and the fans run faster.
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint, prism, ring, strut } from './kit';
import { Tower3D } from './core';
import { FALL_FS, FALL_VS, FIELD_FS, FIELD_VS } from './throttler';

const D = Math.PI / 180;
export const JAMMER_COL = new THREE.Color('#00e4ff'); // aqua, the user's pick (round 44): bluer than the target swatch on purpose, so it reads as aqua on the navy board
const COL = JAMMER_COL;
/** The octagon is this tower's shape: a slab of apothem w/2, flats square to the camera. Origin at bottom center. */
const oct = (w: number, h: number, mat: THREE.Material) => prism(8, w / 2 / Math.cos(Math.PI / 8), h, mat);
/** Cable sheath: a lighter slate than the machine, so the slack reads against the dark metal. */
const SHEATH = new THREE.MeshStandardMaterial({ color: '#5d6878', metalness: 0.15, roughness: 0.55 });
const ring8 = (r: number, tube: number, mat: THREE.Material) => { const m = ring(r, tube, mat, 8); m.rotation.y = Math.PI / 8; return m; };

/** A cable from a to b that sags under its own weight by `droop`; its ends are recorded for the floating check. */
function cable(a: THREE.Vector3, b: THREE.Vector3, droop: number, r: number, mat: THREE.Material, push?: THREE.Vector3): THREE.Mesh {
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= droop;
  if (push) mid.add(push); // keeps the slack clear of whatever it hangs in front of
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, r, 6), mat);
  m.castShadow = true; m.userData.joint = true; m.userData.ends = [a.clone(), b.clone()];
  return m;
}

export class Jammer extends Tower3D {
  readonly amplifies: boolean;
  private rings: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  private ringY = 0;
  private fans: THREE.Object3D[] = [];
  private heat: THREE.MeshStandardMaterial;
  private yagi: THREE.Object3D | null = null;
  private stepT = 0;
  private stepFrom = 0;
  private stepTo = 0;
  private grind = 0;
  private meter = 0;
  private ping = 14;
  private pingShown = -1;
  private pingTex!: THREE.CanvasTexture;
  private pingCtx!: CanvasRenderingContext2D;
  private lenses: THREE.Object3D[] = [];
  private falls: { u: Record<string, { value: unknown }>; lens: THREE.Object3D }[] = [];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.03 }, uColor: { value: COL.clone() } };
  private drift = 0;

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, r = this.root;
    this.amplifies = T >= 3;
    // always on, so its lights hold one level (they don't react to hostiles), bright enough to bloom like the
    // Inspector's lit strips; only the amplifiers' heat glow rises, with load
    const inlay = this.addGlow(COL, 1.25, 1.25);
    const lit = this.addGlow(COL, 1.6, 1.6);
    this.heat = this.addGlow(COL, 0.6, 0.9);
    this.base(COL, [0.45, 0.6, 0.7, 0.8][T - 1], [0.32, 0.4, 0.44, 0.46][T - 1]);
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
    const lowDeck = T === 1 ? 0.045 : 0.075; // the top plinth layer, and the one below it

    /* ------------------------------------------------------------- the case */
    // I: a stamped-metal case on four feet with bare screws. II: a rugged armored case on a shock-mounted sled
    // (rubber isolators, corner bumpers, latches). III: a machined armored housing with light inlaid in its seams
    // and heat sinks on its back. IV: the same with an armored skirt.
    let caseR: number, caseH: number;
    if (T === 1) {
      for (let k = 0; k < 4; k++) { const a = (45 + k * 90) * D; at(box(0.03, 0.03, 0.03, SHEATH, 0.006), Math.sin(a) * 0.1, y, Math.cos(a) * 0.1, r); }
      y += 0.03; caseR = 0.15; caseH = 0.12;
      at(prism(8, caseR, caseH, GEN.gunmetal), 0, y, 0, r);
      for (const yy of [y + 0.004, y + caseH - 0.004]) joint(at(ring8(caseR + 0.001, 0.003, GEN.trim), 0, yy, 0, r));
      for (let k = 0; k < 8; k++) { // bare screw heads on every corner
        const a = (22.5 + k * 45) * D;
        for (const yy of [y + 0.02, y + caseH - 0.02]) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8).rotateX(Math.PI / 2), GEN.trim), Math.sin(a) * (caseR - 0.006), yy, Math.cos(a) * (caseR - 0.006), r)).rotation.y = a;
      }
    } else {
      at(prism(8, 0.19, 0.025, GEN.armor), 0, y, 0, r); // the sled
      joint(at(ring8(0.191, 0.004, GEN.trim), 0, y + 0.022, 0, r));
      y += 0.025;
      for (let k = 0; k < 4; k++) { const a = (45 + k * 90) * D; at(cyl(0.02, 0.022, SHEATH, 12), Math.sin(a) * 0.13, y, Math.cos(a) * 0.13, r); } // isolators
      y += 0.022;
      caseR = T === 2 ? 0.17 : 0.18; caseH = T === 2 ? 0.14 : 0.16;
      if (T === 4) { at(prism(8, 0.2, 0.05, GEN.gunmetalDark), 0, y, 0, r); joint(at(ring8(0.201, 0.004, lit), 0, y + 0.046, 0, r)); y += 0.05; } // armored skirt
      at(prism(8, caseR, caseH, T === 2 ? GEN.armor : GEN.gunmetalDark), 0, y, 0, r);
      for (const yy of [y + 0.005, y + caseH - 0.005]) joint(at(ring8(caseR + 0.002, 0.004, GEN.trim), 0, yy, 0, r));
      for (let k = 0; k < 8; k++) { // corner bumpers (II) / machined corner armor (III-IV)
        const a = (22.5 + k * 45) * D;
        joint(at(box(0.026, caseH - 0.02, 0.02, T === 2 ? GEN.rubber : GEN.armor, 0.006), Math.sin(a) * (caseR - 0.004), y + 0.01, Math.cos(a) * (caseR - 0.004), r)).rotation.y = a;
      }
      if (T === 2) for (const sx of [-1, 1]) { // latches on the front
        const ap = caseR * Math.cos(Math.PI / 8);
        joint(at(box(0.02, 0.03, 0.012, GEN.trim, 0.003), sx * 0.045, y + caseH - 0.045, ap + 0.004, r));
      }
      if (T >= 3) { // light inlaid in the housing's seams, machined panel insets, heat sinks on the back faces
        joint(at(ring8(caseR + 0.003, 0.0035, lit), 0, y + caseH * 0.5, 0, r));
        for (let f = 0; f < 8; f++) {
          const a = f * 45 * D, ap = caseR * Math.cos(Math.PI / 8);
          if (f === 0) continue;
          joint(at(box(0.075, caseH * 0.32, 0.004, GEN.armor, 0.002), Math.sin(a) * (ap + 0.001), y + caseH * 0.12, Math.cos(a) * (ap + 0.001), r)).rotation.y = a;
          if (f >= 3 && f <= 5) for (let k = 0; k < 6; k++) // fins on the back three faces
            joint(at(box(0.004, caseH * 0.3, 0.018, GEN.trim, 0.001), Math.sin(a) * (ap + 0.009) + Math.cos(a) * (k - 2.5) * 0.012, y + caseH * 0.6, Math.cos(a) * (ap + 0.009) - Math.sin(a) * (k - 2.5) * 0.012, r)).rotation.y = a;
        }
      }
    }
    const caseY = y, caseTop = y + caseH, ap0 = caseR * Math.cos(Math.PI / 8);
    // the ping readout on the front: the latency it's inflicting
    {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
      this.pingCtx = cv.getContext('2d')!;
      this.pingTex = new THREE.CanvasTexture(cv);
      const w = T === 1 ? 0.07 : 0.1, h = T === 1 ? 0.03 : 0.042, py = caseY + caseH * (T === 1 ? 0.55 : 0.6);
      joint(at(box(w + 0.012, h + 0.012, 0.006, GEN.gunmetalDark, 0.002), 0, py - (h + 0.012) / 2, ap0 - 0.001, r));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.pingTex, toneMapped: false }));
      at(scr, 0, py, ap0 + 0.0035, r);
      this.drawPing();
    }
    // vent grille (I) on the front-right face
    if (T === 1) {
      const a = 45 * D;
      for (let k = 0; k < 4; k++) joint(at(box(0.06, 0.005, 0.004, GEN.gunmetalDark, 0.001), Math.sin(a) * (ap0 + 0.001), caseY + 0.025 + k * 0.014, Math.cos(a) * (ap0 + 0.001), r)).rotation.y = a;
    }

    /* ----------------------------------------------- the top plate and crown */
    const plateR = caseR * 0.82;
    at(prism(8, plateR, 0.014, GEN.gunmetal), 0, caseTop, 0, r);
    const crownY = caseTop + 0.014;
    // whips: stub antennas of mixed lengths on screw-on bases (I, slim and one bent); heavier with ferrule bases and
    // lit tips (II); from III they become flat blade antennas on a hub
    const whip = (x: number, z: number, len: number, rad: number, bend: number, ferrule: boolean) => {
      const g = at(new THREE.Group(), x, crownY, z, r);
      at(cyl(rad + 0.004, 0.016, GEN.trim, 10), 0, 0, 0, g);
      if (ferrule) joint(at(cyl(rad + 0.002, 0.03, GEN.gunmetalDark, 10), 0, 0.016, 0, g)); // sleeves the shaft's foot
      const shaft = at(new THREE.Group(), 0, 0.016, 0, g); shaft.rotation.z = bend;
      at(cyl(rad, len, GEN.gunmetalDark, 8), 0, 0, 0, shaft);
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(rad + 0.004, 10, 8), lit), 0, len, 0, shaft));
    };
    if (T === 1) {
      ([[-0.07, 0.03, 0.1, 0], [-0.02, -0.06, 0.15, 0], [0.055, -0.035, 0.12, 0.28], [0.075, 0.04, 0.16, 0], [0.0, 0.065, 0.085, 0]] as [number, number, number, number][])
        .forEach(([x, z, len, bend]) => whip(x, z, len, 0.008, bend, false));
    } else if (T === 2) {
      ([[-0.09, 0.05, 0.15], [0.09, 0.05, 0.17], [-0.08, -0.07, 0.19], [0.085, -0.065, 0.14]] as [number, number, number][])
        .forEach(([x, z, len]) => whip(x, z, len, 0.01, 0, true));
    } else {
      // blade antennas on a hub ring round the mast foot
      at(prism(8, 0.07, 0.02, GEN.armor), 0, crownY, 0, r);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3, rr = 0.095;
        const g = at(new THREE.Group(), Math.sin(a) * rr, crownY, Math.cos(a) * rr, r); g.rotation.y = a;
        at(cyl(0.012, 0.014, GEN.trim, 10), 0, 0, 0, g);
        joint(at(box(0.026, 0.11 + (k % 3) * 0.025, 0.007, GEN.gunmetalDark, 0.004), 0, 0.012, 0, g));
        joint(at(box(0.004, 0.05, 0.002, lit, 0.001), 0, 0.06, 0.0045, g));
      }
    }

    /* ------------------------------------------------------------- the mast */
    // II on: a telescoping mast rises from the plate; each tier adds a section, with clamp collars at the joints
    let mastTop = crownY;
    if (T >= 2) {
      const secs = T === 2 ? [[0.022, 0.24]] : T === 3 ? [[0.026, 0.2], [0.02, 0.2]] : [[0.03, 0.2], [0.024, 0.2], [0.018, 0.16]];
      let my = crownY + (T >= 3 ? 0.02 : 0);
      for (const [rad, h] of secs) {
        at(prism(8, rad, h, GEN.gunmetal), 0, my, 0, r);
        joint(at(prism(8, rad + 0.007, 0.018, GEN.trim), 0, my + h - 0.018, 0, r)); // clamp collar
        my += h;
      }
      mastTop = my;
    }
    const mastAt = (yy: number) => (T === 2 ? 0.022 : T === 3 ? (yy < crownY + 0.22 ? 0.026 : 0.02) : yy < crownY + 0.22 ? 0.03 : yy < crownY + 0.42 ? 0.024 : 0.018);
    // II: two shielded paddles clamped on the mast, facing out to the sides
    if (T === 2) {
      for (const [sx, yy] of [[-1, 0.12], [1, 0.18]] as [number, number][]) {
        const cy = crownY + yy, mr = mastAt(cy);
        const g = at(new THREE.Group(), 0, cy, 0, r); g.rotation.y = sx * 90 * D;
        joint(at(box(0.03, 0.03, mr * 2 + 0.014, GEN.trim, 0.004), 0, -0.015, 0, g)); // the clamp
        joint(at(box(0.014, 0.014, 0.03, GEN.gunmetal, 0.003), 0, -0.007, mr + 0.02, g)); // the arm
        joint(at(box(0.04, 0.17, 0.014, GEN.gunmetal, 0.007), 0, -0.04, mr + 0.04, g)); // the paddle
        joint(at(box(0.005, 0.12, 0.003, lit, 0.001), 0, -0.01, mr + 0.048, g));
      }
    }
    // III on: four sector panels clamped up the mast at different heights (assembled, not designed); each faces out
    // on a diagonal, tilted down over the field, and casts one sector of the amplifier curtain
    if (T >= 3) {
      const hs = T === 3 ? [0.17, 0.25, 0.21, 0.29] : [0.2, 0.3, 0.25, 0.35];
      for (let k = 0; k < 4; k++) {
        const a = (45 + k * 90) * D, cy = crownY + hs[k], mr = mastAt(cy);
        const g = at(new THREE.Group(), 0, cy, 0, r); g.rotation.y = a;
        joint(at(box(0.034, 0.03, mr * 2 + 0.016, GEN.trim, 0.004), 0, -0.015, 0, g));
        joint(at(box(0.016, 0.016, 0.05, GEN.gunmetal, 0.003), 0, -0.008, mr + 0.03, g)); // bracket
        const tilt = at(new THREE.Group(), 0, 0, mr + 0.058, g); tilt.rotation.x = 0.3;
        const pw = T === 4 ? 0.085 : 0.07, ph = T === 4 ? 0.17 : 0.15;
        joint(at(box(pw, ph, 0.024, T === 4 ? GEN.gunmetalDark : GEN.gunmetal, 0.006), 0, -ph * 0.55, 0, tilt));
        joint(at(box(pw * 0.72, ph * 0.72, 0.003, lit, 0.001), 0, -ph * 0.47, 0.0135, tilt));
        if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.012, ph + 0.012, 0.032, GEN.armor, 0.003), sx * (pw / 2 + 0.004), -ph * 0.57, 0, tilt));
        this.lenses.push(at(new THREE.Object3D(), 0, -ph * 0.2, 0.03, tilt));
      }
    }
    // IV: the heavy Yagi array on a stepper head at the mast top; it steps round on a fixed schedule
    if (T === 4) {
      at(prism(8, 0.04, 0.05, GEN.armor), 0, mastTop, 0, r); // the rotator
      joint(at(ring8(0.041, 0.004, lit), 0, mastTop + 0.03, 0, r));
      const head = at(new THREE.Group(), 0, mastTop + 0.05, 0, r);
      joint(at(box(0.05, 0.03, 0.05, GEN.gunmetalDark, 0.005), 0, 0, 0, head));
      joint(at(box(0.02, 0.02, 0.36, GEN.gunmetal, 0.004), 0, 0.03, 0.06, head)); // the boom
      for (let e = 0; e < 7; e++) { // the elements, longest at the back (reflector) to shortest at the front
        const ez = -0.1 + e * 0.05, len = 0.2 - e * 0.016;
        joint(at(box(len, 0.008, 0.008, GEN.trim, 0.002), 0, 0.036, ez, head));
        for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), lit), sx * len / 2, 0.04, ez, head));
      }
      this.yagi = head;
    }

    /* ------------------------------------------------------ power and amps */
    // I: a loose power brick on the plinth with a taped lead. II: a mounted power supply (left) and a finned amplifier
    // (right). III: an integrated power unit, two amplifiers of different sizes, a fan unit and a junction box.
    // IV: amplifiers stacked two high and a cooling rig.
    const side = (a: number) => ({ x: Math.sin(a) * ap0, z: Math.cos(a) * ap0 });
    const amp = (a: number, yy: number, w: number, h: number) => { // bolted to the case face at angle a
      const s = side(a), g = at(new THREE.Group(), s.x, yy, s.z, r); g.rotation.y = a;
      joint(at(box(w, h, 0.05, GEN.armor, 0.006), 0, 0, 0.025, g)); // bolted flush to the face
      for (let k = 0; k < 6; k++) joint(at(box(0.004, h - 0.012, 0.02, GEN.trim, 0.001), (k - 2.5) * (w / 7), 0.006, 0.058, g));
      joint(at(box(w * 0.7, 0.005, 0.003, this.heat, 0.001), 0, h - 0.014, 0.051, g)); // heat glow
      return g;
    };
    if (T === 1) {
      const bx = -0.25, bz = 0.13;
      at(box(0.08, 0.045, 0.055, GEN.gunmetalDark, 0.008), bx, lowDeck, bz, r);
      joint(at(box(0.012, 0.006, 0.004, lit, 0.001), bx + 0.02, lowDeck + 0.03, bz + 0.0285, r));
      const a = new THREE.Vector3(bx + 0.03, lowDeck + 0.04, bz - 0.01), s = side(-60 * D);
      const b = new THREE.Vector3(s.x * 0.99, caseY + 0.04, s.z * 0.99);
      r.add(cable(a, b, 0.05, 0.005, SHEATH));
      joint(at(cyl(0.008, 0.012, GEN.gunmetal, 8), b.x, b.y - 0.006, b.z, r)); // the tape where it's stuck on
    } else {
      // the power supply bolted to the left face, cable up into the crown
      const ps = side(-90 * D), pg = at(new THREE.Group(), ps.x, caseY + 0.02, ps.z, r); pg.rotation.y = -90 * D;
      const pw = T === 2 ? 0.08 : 0.1, ph = T === 2 ? 0.09 : 0.11;
      at(box(pw, ph, 0.05, GEN.gunmetalDark, 0.007), 0, 0, 0.025, pg);
      joint(at(box(pw * 0.5, 0.006, 0.003, lit, 0.001), 0, ph - 0.02, 0.051, pg));
      joint(at(cyl(0.01, 0.014, GEN.trim, 10), 0, ph, 0.025, pg)); // cable gland
      const pTop = new THREE.Vector3(-(ap0 + 0.025), caseY + 0.02 + ph + 0.012, 0);
      const crownP = new THREE.Vector3(-plateR * 0.6, crownY + 0.002, 0.02);
      r.add(cable(pTop, crownP, 0.035, T === 2 ? 0.006 : 0.007, SHEATH));
      // amplifiers
      amp(90 * D, caseY + 0.02, 0.09, 0.1);
      const a1Top = new THREE.Vector3(ap0 + 0.03, caseY + 0.12, 0);
      r.add(cable(a1Top, new THREE.Vector3(plateR * 0.55, crownY + 0.002, -0.03), 0.03, 0.006, SHEATH));
      if (T >= 3) {
        amp(135 * D, caseY + 0.03, 0.07, 0.08); // a second, smaller amp on the back-right face
        // the fan unit on the first amp
        const fanG = at(new THREE.Group(), ap0 + 0.03, caseY + 0.12, 0, r);
        at(box(0.06, 0.03, 0.06, GEN.gunmetalDark, 0.005), 0, 0, 0, fanG);
        const rotor = at(new THREE.Group(), 0, 0.031, 0, fanG);
        for (let k = 0; k < 4; k++) joint(at(box(0.046, 0.003, 0.01, GEN.trim, 0.001), 0, 0, 0, rotor)).rotation.y = (k * Math.PI) / 4;
        this.fans.push(rotor);
        // the junction box on the back, cabled up to the panels
        const jb = side(180 * D), jg = at(new THREE.Group(), jb.x, caseY + caseH * 0.35, jb.z, r); jg.rotation.y = Math.PI;
        at(box(0.08, 0.06, 0.03, GEN.armor, 0.005), 0, 0, 0.015, jg);
        joint(at(box(0.05, 0.005, 0.003, lit, 0.001), 0, 0.045, 0.031, jg));
        this.lenses.forEach((lens, k) => {
          lens.parent!.parent!.updateWorldMatrix(true, true);
          const tgt = lens.parent!.parent!.localToWorld(new THREE.Vector3(0, -0.03, 0.02)).sub(r.getWorldPosition(new THREE.Vector3()));
          const src = new THREE.Vector3(-0.03 + k * 0.02, caseY + caseH * 0.35 + 0.06, -(ap0 + 0.03));
          r.add(cable(src, tgt, 0.04, 0.005, SHEATH));
        });
        for (let k = 0; k < 3; k++) joint(at(box(0.016, 0.008, 0.016, GEN.trim, 0.002), -(ap0 + 0.006), caseY + 0.03 + k * 0.03, 0.03, r)); // zip ties
      }
      if (T === 4) {
        amp(90 * D, caseY + 0.02 + 0.1 + 0.035, 0.08, 0.06); // stacked above the first amp, its fan unit between them
        // the cooling rig behind, cabled to the case
        const cr = at(new THREE.Group(), 0, lowDeck, -0.27, r);
        at(oct(0.13, 0.12, GEN.gunmetalDark), 0, 0, 0, cr);
        const rotor = at(new THREE.Group(), 0, 0.122, 0, cr);
        for (let k = 0; k < 4; k++) joint(at(box(0.1, 0.004, 0.016, GEN.trim, 0.001), 0, 0, 0, rotor)).rotation.y = (k * Math.PI) / 4;
        joint(at(ring8(0.06, 0.004, lit), 0, 0.122, 0, cr));
        this.fans.push(rotor);
        r.add(cable(new THREE.Vector3(0.03, lowDeck + 0.1, -0.215), new THREE.Vector3(0.03, caseY + 0.05, -(ap0 + 0.001)), 0.02, 0.009, SHEATH));
        // the cable reel on the deck, front right
        const rl = at(new THREE.Group(), 0.27, lowDeck, 0.17, r);
        for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.006, 16).rotateZ(Math.PI / 2), GEN.gunmetal), sx * 0.022, 0.05, 0, rl));
        joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 14).rotateZ(Math.PI / 2), GEN.rubber), 0, 0.05, 0, rl));
        for (const sx of [-1, 1]) joint(at(box(0.006, 0.05, 0.02, GEN.trim, 0.002), sx * 0.028, 0, 0, rl));
        r.add(cable(new THREE.Vector3(0.25, lowDeck + 0.08, 0.15), new THREE.Vector3(ap0 * 0.72, caseY + 0.03, ap0 * 0.72), 0.03, 0.007, SHEATH));
      }
    }

    /* ------------------------------------------- cable management: none */
    // slack leads nobody tidied: they hang where you can see them, each connecting two real things
    const cab = T === 4 ? 0.014 : T === 1 ? 0.009 : T === 2 ? 0.011 : 0.012;
    const onCase = (a: number, yy: number) => new THREE.Vector3(Math.sin(a) * (ap0 + 0.001), yy, Math.cos(a) * (ap0 + 0.001));
    const onMast = (yy: number, a: number) => new THREE.Vector3(Math.sin(a) * (mastAt(yy) + 0.001), yy, Math.cos(a) * (mastAt(yy) + 0.001));
    const lead = SHEATH;
    if (T >= 2) // a data lead swagged across the front, under the readout
      r.add(cable(onCase(45 * D, caseY + 0.04), onCase(-45 * D, caseY + 0.03), 0.07, cab, lead, new THREE.Vector3(0, 0, ap0 * 0.72)));
    if (T === 2) { // a lead from the lower paddle's clamp looping down to the plate
      r.add(cable(onMast(crownY + 0.1, 0), new THREE.Vector3(0.03, crownY + 0.001, plateR * 0.7), 0.04, cab, lead, new THREE.Vector3(0, 0, 0.03)));
    }
    if (T >= 3) {
      // the front panels' feeds drop to the plate, and a service loop hangs off the mast
      for (const k of [0, 3]) {
        const a = (45 + k * 90) * D, top = crownY + (T === 3 ? [0.17, 0.25, 0.21, 0.29] : [0.2, 0.3, 0.25, 0.35])[k] - 0.035;
        r.add(cable(onMast(top, a), new THREE.Vector3(Math.sin(a) * plateR * 0.62, crownY + 0.001, Math.cos(a) * plateR * 0.62), 0.05, cab, lead, new THREE.Vector3(Math.sin(a) * 0.045, 0, Math.cos(a) * 0.045)));
      }
      const ly = crownY + 0.12;
      r.add(cable(onMast(ly, 0), onMast(ly + 0.07, 0), 0.08, cab, lead, new THREE.Vector3(0, 0, 0.06)));
      for (const yy of [ly - 0.02, ly + 0.09]) joint(at(box(0.02, 0.008, 0.02, GEN.trim, 0.002), 0, yy, mastAt(yy) + 0.006, r)); // zip ties
    }
    if (T === 4) { // the array's heavy feed comes down the front from the rotator to the case
      r.add(cable(new THREE.Vector3(0, mastTop + 0.025, 0.041), onCase(0, caseTop - 0.012), 0.12, cab, lead, new THREE.Vector3(0, 0, 0.1)));
    }

    /* ------------------------------------------------- interference rings */
    // soft rings roll out from the crown at a fixed tempo, always: it's simply running
    this.ringY = (T === 1 ? crownY + 0.08 : mastTop - 0.06);
    const rg = new THREE.RingGeometry(0.975, 1, 64); rg.rotateX(-Math.PI / 2); // a thin band: bright, not a wide wash
    for (let k = 0; k < 2; k++) {
      // drawn brighter than white so they pass the bloom threshold and glow like the lit parts
      const mat = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(1.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = at(new THREE.Mesh(rg, mat), 0, this.ringY, 0, r); m.renderOrder = 2;
      this.rings.push({ m, mat, t: k * 1.2 });
    }

    /* -------------------------------------- the amplifier curtains (III on) */
    if (this.lenses.length) {
      const geo = new THREE.BufferGeometry();
      const NU = 26, NV = 18, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, (j / NV) * 2 - 1, 0);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      this.lenses.forEach((lens, k) => {
        const u = { uEm: { value: new THREE.Vector3() }, uR: { value: this.range * 0.98 }, uA: { value: 45 * D + k * 90 * D }, uSpan: { value: 60 * D }, uT: { value: Math.random() * 5 }, uOpacity: { value: 0.03 }, uColor: { value: COL.clone().multiplyScalar(1.1) } };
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
    void strut;
  }

  /** Redraws the ping readout (only when the number changes). */
  private drawPing(): void {
    const v = Math.min(999, Math.round(this.ping));
    if (v === this.pingShown) return;
    this.pingShown = v;
    const c = this.pingCtx;
    c.fillStyle = '#071214'; c.fillRect(0, 0, 128, 48);
    c.fillStyle = '#5ff0ef'; c.font = 'bold 34px monospace'; c.textBaseline = 'middle';
    c.fillText(String(v).padStart(3, ' '), 6, 26);
    c.font = 'bold 16px monospace'; c.fillStyle = '#3fbdb5'; c.fillText('ms', 92, 30);
    this.pingTex.needsUpdate = true;
  }

  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;
    // it runs at one tempo: rings roll out on a fixed beat, fans spin; only load (Grind) changes anything
    for (const rg of this.rings) {
      rg.t = (rg.t + dt) % 2.4;
      const u = rg.t / 2.4, rad = 0.12 + u * this.range * 0.55;
      rg.m.scale.setScalar(rad);
      rg.mat.opacity = 0.75 * Math.pow(1 - u, 1.6) * (u < 0.08 ? u / 0.08 : 1); // glows bright near the crown, fades as it rolls out
    }
    for (const f of this.fans) f.rotation.y += dt * (6 + 10 * g);
    this.heat.emissiveIntensity += 1.6 * g;
    // the Yagi steps round on a fixed schedule: a short mechanical move every 1.6 s, never toward anything
    if (this.yagi) {
      this.stepT += dt;
      if (this.stepT >= 1.6) { this.stepT = 0; this.stepFrom = this.stepTo; this.stepTo += 30 * D; }
      const u = Math.min(1, this.stepT / 0.35), e = u * u * (3 - 2 * u);
      this.yagi.rotation.y = this.stepFrom + (this.stepTo - this.stepFrom) * e;
    }
    // the readout shows the latency it's inflicting on whatever is in the field
    const want = near ? 40 + 30 * this.tier + 700 * g : 12;
    this.ping += (want - this.ping) * Math.min(1, dt * 0.9);
    this.drawPing();
    this.drift += dt * 0.15;
    this.fieldU.uT.value = this.drift;
    this.fieldU.uOpacity.value = 0.03 + this.meter * 0.04;
    if (this.falls.length) {
      this.root.updateMatrixWorld();
      for (const f of this.falls) {
        this.root.worldToLocal(f.lens.getWorldPosition(f.u.uEm.value as THREE.Vector3));
        (f.u.uT as { value: number }).value += dt * 0.8;
        (f.u.uOpacity as { value: number }).value = 0.03 + this.meter * 0.035;
      }
    }
  }
}
