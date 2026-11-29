/**
 * Sandbox concept A (round 15): the octant capsule. A solid armored cube split
 * into eight corner blocks (2x2x2), tightly fitted on a machined base, with the
 * cell sealed inside; its light leaks only through the glowing seams. To fire,
 * the blocks slide apart along the diagonals (the top ones rise on telescoping
 * guide pins), the cell rises out, folds and launches, and the blocks slam shut.
 *
 * Mk I: the capsule on its socket; the cell is a cube.
 * Mk II: the cube becomes a tesseract, and the capsule gains the tesseract's own
 *   structure in armor: eight heavy corner brackets round it (a cube within a
 *   cube), each joined to an inner block by a diagonal piston, on a raised
 *   pedestal and a lower stage. Firing, the brackets push out first, then the
 *   blocks part.
 */
import * as THREE from 'three';
import { GEN, at, box, joint } from '../kit';
import { type Stage } from '../core';
import { SandboxRitual } from './r15-sandbox-ritual';

const SEAM = 0.008;
const UP = new THREE.Vector3(0, 1, 0);
const OCT = [
  new THREE.MeshStandardMaterial({ color: '#56616e', metalness: 0.6, roughness: 0.3 }),
  new THREE.MeshStandardMaterial({ color: '#4a5460', metalness: 0.6, roughness: 0.32 }),
];

export class SandboxR15A extends SandboxRitual {
  private octants: { g: THREE.Group; s: THREE.Vector3; home: THREE.Vector3 }[] = [];
  private brackets: { g: THREE.Group; s: THREE.Vector3; home: THREE.Vector3 }[] = [];
  private pins: { m: THREE.Mesh; sx: number; sz: number }[] = [];
  private pistons: { house: THREE.Mesh; rod: THREE.Mesh; b: number; o: number }[] = [];
  private seams: THREE.Object3D[] = [];
  private center = 0;
  private C: number;

  constructor(stage: Exclude<Stage, 'mk3'>) {
    super(stage);
    const T = this.tier, b = this.body;
    const inlay = this.addGlow(new THREE.Color('#35e0b2'), 0.35, 1.1);
    this.base(new THREE.Color('#35e0b2'), T === 1 ? 0.48 : 0.64, T === 1 ? 0.28 : 0.38);
    const C = (this.C = 0.22);

    /* ------------------------------------------------------------- base */
    let y = 0;
    if (T === 2) {
      at(box(0.52, 0.03, 0.52, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(0.52, 0.03);
      joint(at(box(0.523, 0.004, 0.523, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    const PW = T === 1 ? 0.36 : 0.4;
    at(box(PW, 0.035, PW, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(PW, y + 0.035);
    joint(at(box(PW + 0.003, 0.004, PW + 0.003, inlay, 0.0015), 0, y + 0.014, 0, b));
    y += 0.035;
    if (T === 2) { // a raised pedestal lifts the capsule into the middle of its brackets
      at(box(0.2, 0.07, 0.2, GEN.armor, 0.01), 0, y, 0, b);
      for (let k = 0; k < 4; k++) { const g = at(new THREE.Group(), 0, y, 0, b); g.rotation.y = (k * Math.PI) / 2; joint(at(box(0.12, 0.004, 0.004, inlay, 0.001), 0, 0.035, 0.1, g)); }
      y += 0.07;
    } else { // a socket plate the lower blocks slide out across
      at(box(0.33, 0.02, 0.33, GEN.armor, 0.006), 0, y, 0, b);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // guide rails for the lower blocks
        const r = joint(at(box(0.06, 0.004, 0.012, GEN.trim, 0.001), sx * 0.12, y + 0.019, sz * 0.12, b));
        r.rotation.y = Math.atan2(sx, sz) + Math.PI / 2;
      }
      y += 0.02;
    }
    const bottom = y;
    this.center = bottom + C / 2;

    /* ------------------------------------------------------- the capsule */
    const bs = C / 2 - SEAM / 2;
    let n = 0;
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const home = new THREE.Vector3(sx * (bs / 2 + SEAM / 2), this.center + sy * (bs / 2 + SEAM / 2), sz * (bs / 2 + SEAM / 2));
      const g = at(new THREE.Group(), home.x, home.y, home.z, b);
      at(box(bs, bs, bs, OCT[n++ % 2], 0.008), 0, -bs / 2, 0, g);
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
    // telescoping guide pins on the outer vertical edges carry the upper blocks when they rise
    const pg = new THREE.CylinderGeometry(0.006, 0.006, 1, 10);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const m = new THREE.Mesh(pg, GEN.fin);
      m.visible = false;
      b.add(m);
      this.pins.push({ m, sx, sz });
    }

    /* ------------------------------------------- Mk II: corner brackets */
    if (T === 2) {
      const O = 0.36, L = 0.08, t = 0.032;
      const litStud = this.addGlow(new THREE.Color('#35e0b2'), 0.5, 1.8);
      const hg = new THREE.CylinderGeometry(0.011, 0.011, 1, 12), rg = new THREE.CylinderGeometry(0.006, 0.006, 1, 10);
      for (const sy of [-1, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const home = new THREE.Vector3(sx * O / 2, this.center + sy * O / 2, sz * O / 2);
        const g = at(new THREE.Group(), home.x, home.y, home.z, b);
        // three heavy arms meeting in a node at the outer corner
        const arm = (w: number, h: number, d: number, cx: number, cy: number, cz: number) => joint(at(box(w, h, d, GEN.armor, 0.006), cx, cy - h / 2, cz, g));
        arm(L, t, t, -sx * L / 2, -sy * t / 2, -sz * t / 2);
        arm(t, L, t, -sx * t / 2, -sy * L / 2, -sz * t / 2);
        arm(t, t, L, -sx * t / 2, -sy * t / 2, -sz * L / 2);
        const nd = t + 0.008;
        joint(at(box(nd, nd, nd, GEN.gunmetal, 0.006), -sx * nd / 2 + sx * 0.002, -sy * nd / 2 + sy * 0.002 - nd / 2, -sz * nd / 2 + sz * 0.002, g));
        if (sy > 0) joint(at(box(0.014, 0.003, 0.014, litStud, 0.001), -sx * nd / 2, 0.002, -sz * nd / 2, g));
        this.brackets.push({ g, s: new THREE.Vector3(sx, sy, sz), home });
        // the diagonal piston to the inner block's outer corner
        const house = joint(new THREE.Mesh(hg, GEN.gunmetal)), rod = joint(new THREE.Mesh(rg, GEN.fin)); // the rod runs inside its housing
        house.castShadow = rod.castShadow = true;
        b.add(house, rod);
        this.pistons.push({ house, rod, b: this.brackets.length - 1, o: this.octants.findIndex((o) => o.s.x === sx && o.s.y === sy && o.s.z === sz) });
      }
    }

    this.coreY0 = this.center;
    this.coreY1 = this.center + (T === 1 ? C / 2 : 0.18) + 0.1;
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
    // Mk II: the brackets push out first, then the blocks part
    const ob = this.brackets.length ? ease(open * 2) : 0;
    const oo = this.brackets.length ? ease(open * 2 - 0.7) : open;
    const d = 0.06 * oo, lift = 0.055 * oo;
    for (const o of this.octants) o.g.position.set(o.home.x + o.s.x * d, o.home.y + (o.s.y > 0 ? lift : 0), o.home.z + o.s.z * d);
    for (const s of this.seams) s.visible = oo < 0.08;
    const half = this.C / 2;
    for (const p of this.pins) {
      p.m.visible = lift > 0.002;
      const x = p.sx * (half - 0.016 + d), z = p.sz * (half - 0.016 + d);
      const y0 = this.center - 0.02, y1 = this.center + 0.02 + lift;
      p.m.position.set(x, (y0 + y1) / 2, z);
      p.m.scale.set(1, y1 - y0, 1);
    }
    const eb = 0.05 * ob;
    for (const k of this.brackets) k.g.position.set(k.home.x + k.s.x * eb, k.home.y + (k.s.y > 0 ? k.s.y * eb : 0), k.home.z + k.s.z * eb);
    const a = new THREE.Vector3(), c = new THREE.Vector3(), dir = new THREE.Vector3();
    for (const p of this.pistons) {
      const bk = this.brackets[p.b], oc = this.octants[p.o];
      a.copy(bk.g.position).addScaledVector(bk.s, -0.034); // inside the bracket's node
      c.copy(oc.g.position).add(new THREE.Vector3(oc.s.x * 0.04, oc.s.y * 0.04 - 0.0, oc.s.z * 0.04)); // into the block's corner
      dir.subVectors(c, a);
      const len = dir.length();
      dir.normalize();
      const hl = Math.min(len, 0.05);
      p.house.position.copy(a).addScaledVector(dir, hl / 2);
      p.house.quaternion.setFromUnitVectors(UP, dir);
      p.house.scale.set(1, hl, 1);
      p.rod.position.copy(a).addScaledVector(dir, len / 2);
      p.rod.quaternion.setFromUnitVectors(UP, dir);
      p.rod.scale.set(1, len, 1);
    }
  }
}
