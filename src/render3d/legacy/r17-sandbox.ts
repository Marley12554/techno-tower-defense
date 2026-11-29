/**
 * Sandbox (round 17): the octant capsule, mounted. An armored cube held up on a
 * machined pedestal by four cradle arms; the cell sits inside it. Firing ritual
 * shared in sandbox-ritual.ts (sealed with a heartbeat in the seams > opens > the
 * cell rises and spins up > folds and launches, homing > shuts, a new cell grows).
 *
 * The cell belongs to the cube: at Mk II it is a tesseract folded flat (inner and
 * outer cubes coincide, so it reads as a cube) that unfolds into 4D as the armor
 * opens round it, and folds back as it closes. It grows to its full size only as
 * it rises out, so it always fits the cavity it came from.
 *
 * Mk I: base, pedestal column, four cradle arms gripping the cube's lower
 *   corners; a cube of eight corner blocks with glowing cross seams and a lit seal
 *   where they meet on top. Firing, the blocks slide apart along the diagonals
 *   (the cradle arms follow the lower ones; the upper ones rise on guide pins).
 * Mk II: + lower stage and a raised pedestal; the capsule is enclosed in a
 *   cross-split armored shell locked by bolts; four hydraulic buttresses, anchored
 *   at the corners of the lower stage, hold the shell's quarters and push them
 *   open. Firing: bolts retract, the buttresses push the quarters out, the inner
 *   blocks part and the tesseract unfolds out of them.
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint } from '../kit';
import { type Stage } from '../core';
import { SandboxRitual } from './r15-sandbox-ritual';

const SEAM = 0.008;
const C = 0.2; // the capsule
const O = 0.32, ST = 0.028; // Mk II shell and its wall thickness
const UP = new THREE.Vector3(0, 1, 0);
const ARMOR = [
  new THREE.MeshStandardMaterial({ color: '#56616e', metalness: 0.6, roughness: 0.3 }),
  new THREE.MeshStandardMaterial({ color: '#4a5460', metalness: 0.6, roughness: 0.32 }),
];

export class SandboxR17 extends SandboxRitual {
  private octants: { g: THREE.Group; s: THREE.Vector3; home: THREE.Vector3 }[] = [];
  private pins: { m: THREE.Mesh; sx: number; sz: number }[] = [];
  private arms: { m: THREE.Mesh; from: THREE.Vector3; to: THREE.Object3D }[] = [];
  private quarters: { g: THREE.Group; dir: THREE.Vector3 }[] = [];
  private bolts: { g: THREE.Group; home: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  private rams: { house: THREE.Mesh; rod: THREE.Mesh; from: THREE.Vector3; to: THREE.Object3D }[] = [];
  private seams: THREE.Object3D[] = [];
  private shellSeams: THREE.Object3D[] = [];
  private center = 0;

  constructor(stage: Exclude<Stage, 'mk3'>) {
    super(stage);
    const T = this.tier, b = this.body;
    const col = new THREE.Color('#35e0b2');
    const inlay = this.addGlow(col, 0.35, 1.1);
    const seal = this.addGlow(col, 0.7, 2.0);
    this.base(col, T === 1 ? 0.48 : 0.7, T === 1 ? 0.28 : 0.42);

    /* --------------------------------------------------- base + pedestal */
    let y = 0;
    if (T === 2) {
      at(box(0.58, 0.03, 0.58, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(0.58, 0.03);
      joint(at(box(0.583, 0.004, 0.583, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    const PW = T === 1 ? 0.34 : 0.44;
    at(box(PW, 0.035, PW, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(PW, y + 0.035);
    joint(at(box(PW + 0.003, 0.004, PW + 0.003, inlay, 0.0015), 0, y + 0.014, 0, b));
    y += 0.035;
    if (T === 2) { // a raised pedestal for the shell, with a lit line round it
      at(box(0.34, 0.045, 0.34, GEN.armor, 0.01), 0, y, 0, b);
      joint(at(box(0.343, 0.004, 0.343, inlay, 0.0015), 0, y + 0.02, 0, b));
      y += 0.045;
    }
    const shellBottom = y;
    // the pedestal column and its hub (inside the shell at Mk II)
    at(box(0.11, 0.05, 0.11, GEN.gunmetal, 0.01), 0, y, 0, b);
    joint(at(box(0.12, 0.01, 0.12, GEN.trim, 0.003), 0, y + 0.03, 0, b)); // collar
    y += 0.05;
    at(box(0.14, 0.014, 0.14, GEN.armor, 0.005), 0, y, 0, b);
    y += 0.014;
    const hub = y;
    // Mk I: the cradle holds the cube up above the hub; Mk II: it rests on the hub inside the shell
    this.center = T === 1 ? hub + 0.07 + C / 2 : hub + C / 2 + 0.004;

    /* ------------------------------------------------------- the capsule */
    const bs = C / 2 - SEAM / 2;
    let n = 0;
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const home = new THREE.Vector3(sx * (bs / 2 + SEAM / 2), this.center + sy * (bs / 2 + SEAM / 2), sz * (bs / 2 + SEAM / 2));
      const g = at(new THREE.Group(), home.x, home.y, home.z, b);
      at(box(bs, bs, bs, ARMOR[n++ % 2], 0.008), 0, -bs / 2, 0, g);
      const p = bs - 0.032;
      joint(at(box(0.003, p, p, GEN.gunmetal, 0.001), sx * (bs / 2 + 0.001), -p / 2, 0, g));
      joint(at(box(p, p, 0.003, GEN.gunmetal, 0.001), 0, -p / 2, sz * (bs / 2 + 0.001), g));
      const cc = 0.026;
      joint(at(box(cc, cc, cc, GEN.trim, 0.004), sx * (bs / 2 - cc / 2 + 0.002), sy * (bs / 2 - cc / 2 + 0.002) - cc / 2, sz * (bs / 2 - cc / 2 + 0.002), g));
      if (sy > 0) {
        joint(at(box(p, 0.003, p, GEN.gunmetal, 0.001), 0, bs / 2 - 0.001, 0, g));
        // a quarter of the lit seal where the seams meet on top
        joint(at(box(0.022, 0.004, 0.022, seal, 0.001), -sx * (bs / 2 - 0.011), bs / 2 - 0.001, -sz * (bs / 2 - 0.011), g));
      } else if (T === 1) {
        // a claw cup under the outer corner, where the cradle arm grips it
        joint(at(box(0.034, 0.01, 0.034, GEN.trim, 0.003), sx * (bs / 2 - 0.013), -bs / 2 - 0.006, sz * (bs / 2 - 0.013), g));
        const grip = at(new THREE.Object3D(), sx * (bs / 2 - 0.013), -bs / 2 - 0.006, sz * (bs / 2 - 0.013), g);
        const m = joint(new THREE.Mesh(new THREE.BoxGeometry(0.022, 1, 0.022).translate(0, 0.5, 0), GEN.armor));
        m.castShadow = true;
        b.add(m);
        this.arms.push({ m, from: new THREE.Vector3(sx * 0.05, hub - 0.004, sz * 0.05), to: grip });
      }
      this.octants.push({ g, s: new THREE.Vector3(sx, sy, sz), home });
    }
    for (const [w, h, d] of [[C - 0.012, SEAM / 2, C - 0.012], [SEAM / 2, C - 0.012, C - 0.012], [C - 0.012, C - 0.012, SEAM / 2]]) {
      this.seams.push(joint(at(box(w, h, d, this.seamMat, 0.001), 0, this.center - h / 2, 0, b)));
    }
    if (T === 1) { // telescoping guide pins on the outer vertical edges carry the upper blocks when they rise
      const pg = new THREE.CylinderGeometry(0.006, 0.006, 1, 10);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const m = new THREE.Mesh(pg, GEN.fin);
        m.visible = false;
        b.add(m);
        this.pins.push({ m, sx, sz });
      }
    }

    /* ---------------------------------------- Mk II: the cross-split shell */
    if (T === 2) {
      const top = shellBottom + O, half = O / 2, q = half - SEAM / 2;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const g = at(new THREE.Group(), 0, 0, 0, b);
        const tone = ARMOR[((sx + sz + 2) / 2) % 2];
        const qc = (v: number) => v * (SEAM / 2 + q / 2);
        at(box(ST, O - ST, q, tone, 0.008), sx * (half - ST / 2), shellBottom, qc(sz), g);
        at(box(q - ST, O - ST, ST, tone, 0.008), sx * (SEAM / 2 + (q - ST) / 2), shellBottom, sz * (half - ST / 2), g);
        at(box(q, ST, q, tone, 0.008), qc(sx), top - ST, qc(sz), g);
        const ip = q - 0.05;
        joint(at(box(0.003, O - 0.08, ip, GEN.gunmetal, 0.001), sx * (half + 0.001), shellBottom + 0.03, qc(sz), g));
        joint(at(box(ip, O - 0.08, 0.003, GEN.gunmetal, 0.001), qc(sx), shellBottom + 0.03, sz * (half + 0.001), g));
        joint(at(box(ip, 0.003, ip, GEN.gunmetal, 0.001), qc(sx), top - 0.001, qc(sz), g));
        joint(at(box(0.03, 0.004, 0.03, seal, 0.001), sx * (SEAM / 2 + 0.015), top - 0.001, sz * (SEAM / 2 + 0.015), g)); // quarter of the seal
        // the lug the buttress grips, on the outer corner
        const lugY = shellBottom + O * 0.55;
        joint(at(box(0.036, 0.04, 0.036, GEN.trim, 0.005), sx * (half - 0.004), lugY - 0.02, sz * (half - 0.004), g));
        const grip = at(new THREE.Object3D(), sx * (half + 0.01), lugY, sz * (half + 0.01), g);
        this.quarters.push({ g, dir: new THREE.Vector3(sx, 0, sz) });
        // hydraulic buttress: anchored at the lower stage's corner, rod to the lug
        const ax = sx * 0.25, az = sz * 0.25;
        at(box(0.05, 0.026, 0.05, GEN.armor, 0.006), ax, 0.03, az, b);
        joint(at(box(0.03, 0.03, 0.03, GEN.trim, 0.004), ax, 0.05, az, b));
        const house = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 14), GEN.gunmetal));
        const rod = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12), GEN.fin));
        house.castShadow = rod.castShadow = true;
        b.add(house, rod);
        joint(at(box(0.006, 0.05, 0.004, inlay, 0.001), 0, 0, 0, house)); // a lit band on the housing
        this.rams.push({ house, rod, from: new THREE.Vector3(ax, 0.065, az), to: grip });
      }
      // light in the cross seams
      for (const [w, h, d, x, yy, z] of [
        [SEAM / 2, O - 0.02, ST - 0.004, 0, shellBottom + 0.01, half - ST / 2], [SEAM / 2, O - 0.02, ST - 0.004, 0, shellBottom + 0.01, -half + ST / 2],
        [ST - 0.004, O - 0.02, SEAM / 2, half - ST / 2, shellBottom + 0.01, 0], [ST - 0.004, O - 0.02, SEAM / 2, -half + ST / 2, shellBottom + 0.01, 0],
        [O - 0.02, ST - 0.006, SEAM / 2, 0, top - ST + 0.002, 0], [SEAM / 2, ST - 0.006, O - 0.02, 0, top - ST + 0.002, 0],
      ]) this.shellSeams.push(joint(at(box(w, h, d, this.seamMat, 0.001), x, yy, z, b)));
      // lock bolts across the seams; each retracts into the quarter that owns it, then leaves with it
      const owner = (sx: number, sz: number) => this.quarters.find((qq) => qq.dir.x === sx && qq.dir.z === sz)!.g;
      const bolt = (x: number, yy: number, z: number, alongX: boolean, sx: number, sz: number) => {
        const g = at(new THREE.Group(), x, yy, z, owner(sx, sz));
        const r = at(new THREE.Group(), 0, 0, 0, g);
        joint(at(cyl(0.01, 0.05, GEN.trim, 12), 0, -0.025, 0, r));
        if (alongX) r.rotation.z = Math.PI / 2; else r.rotation.x = Math.PI / 2;
        this.bolts.push({ g, home: g.position.clone(), dir: alongX ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1) });
      };
      for (const sx of [-1, 1]) bolt(sx * O / 4, top + 0.008, 0, false, sx, 1);
      for (const sz of [-1, 1]) bolt(0, top + 0.008, sz * O / 4, true, 1, sz);
      for (const fy of [0.3, 0.75]) {
        bolt(0, shellBottom + O * fy, half + 0.008, true, 1, 1);
        bolt(0, shellBottom + O * fy, -half - 0.008, true, 1, -1);
        bolt(half + 0.008, shellBottom + O * fy, 0, false, 1, 1);
        bolt(-half - 0.008, shellBottom + O * fy, 0, false, -1, 1);
      }
    }

    this.coreY0 = this.center;
    this.coreY1 = (T === 1 ? this.center + C / 2 : shellBottom + O) + 0.1;
    this.makeCore();
    this.pose(0);
  }

  /** Thin machined rim round the top edge of a square slab. */
  private rim(w: number, yTop: number): void {
    for (const [x, z, rw, rd] of [[0, w / 2 - 0.005, w - 0.01, 0.008], [0, -w / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, w - 0.01], [-w / 2 + 0.005, 0, 0.008, w - 0.01]]) {
      joint(at(box(rw, 0.004, rd, GEN.trim, 0.0015), x, yTop - 0.001, z, this.body));
    }
  }

  /** Points a unit-height mesh (origin at its base or center) from a to b. */
  private span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, centered: boolean, len?: number): void {
    const d = new THREE.Vector3().subVectors(b, a);
    const l = len ?? d.length();
    d.normalize();
    m.quaternion.setFromUnitVectors(UP, d);
    m.scale.set(1, Math.max(0.001, l), 1);
    m.position.copy(a);
    if (centered) m.position.addScaledVector(d, l / 2);
  }

  protected pose(open: number): void {
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    const mk2 = this.quarters.length > 0;
    const ob = mk2 ? ease(open * 4) : 0; // bolts retract
    const oq = mk2 ? ease(open * 2.2 - 0.3) : 0; // the buttresses push the quarters out
    const oo = mk2 ? ease(open * 2.2 - 1.0) : open; // the inner blocks part
    for (const bt of this.bolts) bt.g.position.copy(bt.home).addScaledVector(bt.dir, 0.03 * ob);
    for (const q of this.quarters) q.g.position.set(q.dir.x * 0.075 * oq, 0, q.dir.z * 0.075 * oq);
    for (const s of this.shellSeams) s.visible = oq < 0.06;
    const d = 0.06 * oo, lift = mk2 ? 0 : 0.055 * oo;
    for (const o of this.octants) o.g.position.set(o.home.x + o.s.x * d, o.home.y + (o.s.y > 0 ? lift : 0), o.home.z + o.s.z * d);
    for (const s of this.seams) s.visible = oo < 0.08;
    for (const p of this.pins) {
      p.m.visible = lift > 0.002;
      const y0 = this.center - 0.02, y1 = this.center + 0.02 + lift;
      p.m.position.set(p.sx * (C / 2 - 0.016 + d), (y0 + y1) / 2, p.sz * (C / 2 - 0.016 + d));
      p.m.scale.set(1, y1 - y0, 1);
    }
    // the cradle arms and buttresses follow what they hold
    const w = new THREE.Vector3();
    this.root.updateMatrixWorld(true);
    for (const a of this.arms) { this.root.worldToLocal(a.to.getWorldPosition(w)); this.span(a.m, a.from, w, false); }
    for (const r of this.rams) {
      this.root.worldToLocal(r.to.getWorldPosition(w));
      const len = r.from.distanceTo(w);
      this.span(r.house, r.from, w, true, Math.min(len, 0.11));
      this.span(r.rod, r.from, w, true);
    }
    // the cell: folded small inside the cavity; it grows and (Mk II) unfolds into the tesseract as the armor opens
    this.core.group.scale.setScalar(0.5 + 0.5 * oo);
    this.core.unfold = mk2 ? oo : 1;
  }
}
