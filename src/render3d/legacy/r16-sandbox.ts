/**
 * Sandbox (round 16): the octant capsule. Not a "tower": a solid armored cube.
 * Firing ritual shared in sandbox-ritual.ts (sealed with a heartbeat in the seams
 * > opens > the cell rises and spins up > folds and launches, homing > slams shut,
 * a new cell grows).
 *
 * Mk I: a cube split into eight corner blocks (2x2x2) on a machined socket, the
 *   cell's light leaking only through the cross seams. Firing, the blocks slide
 *   apart along the diagonals (the top ones rise on telescoping guide pins).
 * Mk II: the cube becomes a tesseract, and the capsule is enclosed in a bigger
 *   armored shell split into four quarters by a cross seam, locked by bolts
 *   across the seams: a cube within a cube, in solid armor. Firing, the bolts
 *   retract, the quarters slide apart, then the inner blocks part and the
 *   tesseract rises out: layers within layers.
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint } from '../kit';
import { type Stage } from '../core';
import { SandboxRitual } from './r15-sandbox-ritual';

const SEAM = 0.008;
const C = 0.22; // inner capsule
const O = 0.32, ST = 0.028; // Mk II shell and its wall thickness
const ARMOR = [
  new THREE.MeshStandardMaterial({ color: '#56616e', metalness: 0.6, roughness: 0.3 }),
  new THREE.MeshStandardMaterial({ color: '#4a5460', metalness: 0.6, roughness: 0.32 }),
];

export class SandboxR16 extends SandboxRitual {
  private octants: { g: THREE.Group; s: THREE.Vector3; home: THREE.Vector3 }[] = [];
  private pins: { m: THREE.Mesh; sx: number; sz: number }[] = [];
  private quarters: { g: THREE.Group; dir: THREE.Vector3 }[] = [];
  private bolts: { g: THREE.Group; home: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  private seams: THREE.Object3D[] = [];
  private shellSeams: THREE.Object3D[] = [];
  private center = 0;

  constructor(stage: Exclude<Stage, 'mk3'>) {
    super(stage);
    const T = this.tier, b = this.body;
    const col = new THREE.Color('#35e0b2');
    const inlay = this.addGlow(col, 0.35, 1.1);
    this.base(col, T === 1 ? 0.48 : 0.68, T === 1 ? 0.28 : 0.4);

    /* ------------------------------------------------------------- base */
    let y = 0;
    if (T === 2) {
      at(box(0.58, 0.03, 0.58, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(0.58, 0.03);
      joint(at(box(0.583, 0.004, 0.583, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    const PW = T === 1 ? 0.36 : 0.5;
    at(box(PW, 0.035, PW, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(PW, y + 0.035);
    joint(at(box(PW + 0.003, 0.004, PW + 0.003, inlay, 0.0015), 0, y + 0.014, 0, b));
    y += 0.035;
    const shellBottom = y;
    if (T === 2) { // inside the shell, a socket lifts the capsule to its middle
      at(box(0.24, 0.05, 0.24, GEN.armor, 0.008), 0, y, 0, b);
      y += 0.05;
    } else { // a socket plate the lower blocks slide out across, with guide rails
      at(box(0.33, 0.02, 0.33, GEN.armor, 0.006), 0, y, 0, b);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const r = joint(at(box(0.06, 0.004, 0.012, GEN.trim, 0.001), sx * 0.12, y + 0.019, sz * 0.12, b));
        r.rotation.y = Math.atan2(sx, sz) + Math.PI / 2;
      }
      y += 0.02;
    }
    this.center = y + C / 2;

    /* ------------------------------------------------------- the capsule */
    const bs = C / 2 - SEAM / 2;
    let n = 0;
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const home = new THREE.Vector3(sx * (bs / 2 + SEAM / 2), this.center + sy * (bs / 2 + SEAM / 2), sz * (bs / 2 + SEAM / 2));
      const g = at(new THREE.Group(), home.x, home.y, home.z, b);
      at(box(bs, bs, bs, ARMOR[n++ % 2], 0.008), 0, -bs / 2, 0, g);
      // machined inset plates on the outer faces, and a trim cap on the outer corner
      const p = bs - 0.034;
      joint(at(box(0.003, p, p, GEN.gunmetal, 0.001), sx * (bs / 2 + 0.001), -p / 2, 0, g));
      joint(at(box(p, p, 0.003, GEN.gunmetal, 0.001), 0, -p / 2, sz * (bs / 2 + 0.001), g));
      if (sy > 0) joint(at(box(p, 0.003, p, GEN.gunmetal, 0.001), 0, bs / 2 - 0.001, 0, g));
      const cc = 0.028;
      joint(at(box(cc, cc, cc, GEN.trim, 0.004), sx * (bs / 2 - cc / 2 + 0.002), sy * (bs / 2 - cc / 2 + 0.002) - cc / 2, sz * (bs / 2 - cc / 2 + 0.002), g));
      this.octants.push({ g, s: new THREE.Vector3(sx, sy, sz), home });
    }
    // light inside, seen only through the seams between the blocks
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
        const tone = ARMOR[(sx + sz + 2) / 2 % 2];
        const qc = (v: number) => v * (SEAM / 2 + q / 2); // center of a quarter-span
        // two outer walls and a top plate per quarter
        at(box(ST, O - ST, q, tone, 0.008), sx * (half - ST / 2), shellBottom, qc(sz), g);
        at(box(q - ST, O - ST, ST, tone, 0.008), sx * (SEAM / 2 + (q - ST) / 2), shellBottom, sz * (half - ST / 2), g);
        at(box(q, ST, q, tone, 0.008), qc(sx), top - ST, qc(sz), g);
        // machined inset panels on the outer faces and the top
        const ip = q - 0.05;
        joint(at(box(0.003, O - 0.08, ip, GEN.gunmetal, 0.001), sx * (half + 0.001), shellBottom + 0.03, qc(sz), g));
        joint(at(box(ip, O - 0.08, 0.003, GEN.gunmetal, 0.001), qc(sx), shellBottom + 0.03, sz * (half + 0.001), g));
        joint(at(box(ip, 0.003, ip, GEN.gunmetal, 0.001), qc(sx), top - 0.001, qc(sz), g));
        // a lit line down the outer corner, capped with trim
        joint(at(box(0.004, O - 0.05, 0.004, inlay, 0.001), sx * (half - 0.002), shellBottom + 0.02, sz * (half - 0.002), g));
        joint(at(box(0.03, 0.03, 0.03, GEN.trim, 0.004), sx * (half - 0.013), top - 0.028, sz * (half - 0.013), g));
        this.quarters.push({ g, dir: new THREE.Vector3(sx, 0, sz) });
      }
      // light in the cross seams (down the four faces and across the top)
      for (const [w, h, d, x, yy, z] of [
        [SEAM / 2, O - 0.02, ST - 0.004, 0, shellBottom + 0.01, half - ST / 2], [SEAM / 2, O - 0.02, ST - 0.004, 0, shellBottom + 0.01, -half + ST / 2],
        [ST - 0.004, O - 0.02, SEAM / 2, half - ST / 2, shellBottom + 0.01, 0], [ST - 0.004, O - 0.02, SEAM / 2, -half + ST / 2, shellBottom + 0.01, 0],
        [O - 0.02, ST - 0.006, SEAM / 2, 0, top - ST + 0.002, 0], [SEAM / 2, ST - 0.006, O - 0.02, 0, top - ST + 0.002, 0],
      ]) this.shellSeams.push(joint(at(box(w, h, d, this.seamMat, 0.001), x, yy, z, b)));
      // lock bolts across the seams; each retracts into the quarter that owns it, then leaves with it
      const owner = (sx: number, sz: number) => this.quarters.find((qq) => qq.dir.x === sx && qq.dir.z === sz)!.g;
      const bolt = (x: number, yy: number, z: number, alongX: boolean, sx: number, sz: number) => {
        const g = at(new THREE.Group(), x, yy, z, owner(sx, sz));
        const m = joint(at(cyl(0.008, 0.044, GEN.trim, 10), 0, -0.022, 0, new THREE.Group()));
        const r = at(new THREE.Group(), 0, 0, 0, g);
        r.add(m.parent!);
        if (alongX) r.rotation.z = Math.PI / 2; else r.rotation.x = Math.PI / 2;
        this.bolts.push({ g, home: g.position.clone(), dir: alongX ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1) });
      };
      for (const sx of [-1, 1]) bolt(sx * O / 4, top + 0.006, 0, false, sx, 1);
      for (const sz of [-1, 1]) bolt(0, top + 0.006, sz * O / 4, true, 1, sz);
      for (const fy of [0.3, 0.7]) {
        bolt(0, shellBottom + O * fy, half + 0.006, true, 1, 1);
        bolt(0, shellBottom + O * fy, -half - 0.006, true, 1, -1);
        bolt(half + 0.006, shellBottom + O * fy, 0, false, 1, 1);
        bolt(-half - 0.006, shellBottom + O * fy, 0, false, -1, 1);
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

  protected pose(open: number): void {
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    const mk2 = this.quarters.length > 0;
    // Mk II: bolts retract, then the shell's quarters slide apart, then the inner blocks part
    const ob = mk2 ? ease(open * 4) : 0;
    const oq = mk2 ? ease(open * 2.2 - 0.3) : 0;
    const oo = mk2 ? ease(open * 2.2 - 1.2) : open;
    for (const bt of this.bolts) bt.g.position.copy(bt.home).addScaledVector(bt.dir, 0.026 * ob);
    for (const q of this.quarters) q.g.position.set(q.dir.x * 0.09 * oq, 0, q.dir.z * 0.09 * oq);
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
  }
}
