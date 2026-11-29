/**
 * Sandbox concept B (round 15): the split monolith. A heavy, solid vault block
 * with a glowing seam down its middle and lock bolts across it, the cell sealed
 * inside. To fire, the bolts retract, the block splits and the parts slide
 * apart on rails, the cell rises out of the gap, folds and launches, and the
 * block slams shut.
 *
 * Mk I: the block splits in two (a vertical seam).
 * Mk II: a bigger block split in four (a cross seam), four armor wings on
 *   standoffs round it that push out first, a lower stage; the cube becomes a
 *   tesseract.
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint } from '../kit';
import { type Stage } from '../core';
import { SandboxRitual } from './r15-sandbox-ritual';

const SEAM = 0.008;
const SLAB = [
  new THREE.MeshStandardMaterial({ color: '#56616e', metalness: 0.6, roughness: 0.3 }),
  new THREE.MeshStandardMaterial({ color: '#4a5460', metalness: 0.6, roughness: 0.32 }),
];

export class SandboxMonolith extends SandboxRitual {
  private parts: { g: THREE.Group; dir: THREE.Vector3 }[] = [];
  private bolts: { g: THREE.Object3D; dir: THREE.Vector3 }[] = [];
  private wings: { g: THREE.Group; dir: THREE.Vector3 }[] = [];
  private seams: THREE.Object3D[] = [];

  constructor(stage: Exclude<Stage, 'mk3'>) {
    super(stage);
    const T = this.tier, b = this.body;
    const col = new THREE.Color('#35e0b2');
    const inlay = this.addGlow(col, 0.35, 1.1);
    this.base(col, T === 1 ? 0.48 : 0.64, T === 1 ? 0.26 : 0.38);

    /* ------------------------------------------------------------- base */
    let y = 0;
    if (T === 2) {
      at(box(0.52, 0.03, 0.52, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(0.52, 0.03);
      joint(at(box(0.523, 0.004, 0.523, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    const PW = T === 1 ? 0.34 : 0.44;
    at(box(PW, 0.04, PW, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(PW, y + 0.04);
    joint(at(box(PW + 0.003, 0.004, PW + 0.003, inlay, 0.0015), 0, y + 0.016, 0, b));
    y += 0.04;
    const floor = y;

    /* --------------------------------------------------------- the block */
    const W = T === 1 ? 0.2 : 0.24, D = T === 1 ? 0.17 : 0.24, H = T === 1 ? 0.3 : 0.36;
    const splitZ = T === 2;
    // rails in the base the parts slide out along
    for (const sx of [-1, 1]) joint(at(box(0.07, 0.004, splitZ ? 0.012 : D * 0.6, GEN.trim, 0.001), sx * (W / 2 + 0.01), floor - 0.002, 0, b));
    const pw = W / 2 - SEAM / 2, pd = splitZ ? D / 2 - SEAM / 2 : D;
    let n = 0;
    for (const sx of [-1, 1]) for (const sz of splitZ ? [-1, 1] : [0]) {
      const cx = sx * (pw / 2 + SEAM / 2), cz = splitZ ? sz * (pd / 2 + SEAM / 2) : 0;
      const g = at(new THREE.Group(), 0, 0, 0, b);
      at(box(pw, H, pd, SLAB[n++ % 2], 0.012), cx, floor, cz, g);
      // machined inset panels on the outer faces, a lit line up the outer edge
      const ip = (w: number, d: number, x: number, z: number) => joint(at(box(w, H - 0.06, d, GEN.gunmetal, 0.002), x, floor + 0.03, z, g));
      ip(0.003, pd - 0.04, cx + sx * (pw / 2 + 0.001), cz);
      if (!splitZ || sz > 0) ip(pw - 0.04, 0.003, cx, cz + (splitZ ? pd / 2 : D / 2) + 0.001);
      if (!splitZ || sz < 0) ip(pw - 0.04, 0.003, cx, cz - (splitZ ? pd / 2 : D / 2) - 0.001);
      joint(at(box(0.004, H - 0.04, 0.004, inlay, 0.001), sx * (W / 2 + 0.001), floor + 0.02, cz + (splitZ ? sz * (pd / 2 - 0.004) : D / 2 - 0.006), g));
      joint(at(box(pw, 0.012, pd, GEN.trim, 0.003), cx, floor + H - 0.004, cz, g)); // capped with trim, set into the top
      this.parts.push({ g, dir: new THREE.Vector3(sx, 0, sz).normalize() });
    }
    // light inside, seen only through the seams
    this.seams.push(joint(at(box(SEAM / 2, H - 0.01, D - 0.01, this.seamMat, 0.001), 0, floor + 0.005, 0, b)));
    if (splitZ) this.seams.push(joint(at(box(W - 0.01, H - 0.01, SEAM / 2, this.seamMat, 0.001), 0, floor + 0.005, 0, b)));
    // lock bolts across the seam on the front (and top at Mk II); they retract before it opens
    // each bolt belongs to the part it retracts into, so it leaves with that part
    const partAt = (sx: number, sz: number) => this.parts[this.parts.findIndex((p) => Math.sign(p.dir.x) === sx && (splitZ ? Math.sign(p.dir.z) === sz : true))].g;
    const boltAt = (x: number, yy: number, z: number, rotX: number, dir: THREE.Vector3) => {
      const g = at(new THREE.Group(), x, yy, z, partAt(-1, 1));
      g.rotation.set(rotX, 0, Math.PI / 2);
      joint(at(cyl(0.008, 0.04, GEN.trim, 10), 0, -0.02, 0, g));
      this.bolts.push({ g, dir });
    };
    for (const fy of [0.25, 0.5, 0.75]) boltAt(0, floor + H * fy, D / 2 + 0.006, 0, new THREE.Vector3(-1, 0, 0));
    if (splitZ) for (const fy of [0.3, 0.7]) { const g = at(new THREE.Group(), W / 2 + 0.006, floor + H * fy, 0, partAt(1, -1)); g.rotation.x = Math.PI / 2; joint(at(cyl(0.008, 0.04, GEN.trim, 10), 0, -0.02, 0, g)); this.bolts.push({ g, dir: new THREE.Vector3(0, 0, -1) }); }

    /* ---------------------------------------------- Mk II: armor wings */
    if (T === 2) {
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        const g = at(new THREE.Group(), 0, 0, 0, b);
        g.rotation.y = a;
        const slab = at(new THREE.Group(), 0, 0, 0, g);
        at(box(0.14, H * 0.7, 0.024, SLAB[k % 2], 0.008), 0, floor + H * 0.15, D / 2 + 0.034, slab);
        joint(at(box(0.1, 0.004, 0.004, inlay, 0.001), 0, floor + H * 0.78, D / 2 + 0.047, slab));
        for (const fy of [0.3, 0.7]) joint(at(box(0.03, 0.02, 0.03, GEN.gunmetal, 0.004), 0, floor + H * fy, D / 2 + 0.012, slab)); // standoffs
        this.wings.push({ g: slab, dir: new THREE.Vector3(0, 0, 1) });
      }
    }

    this.coreY0 = floor + H / 2;
    this.coreY1 = floor + H + 0.1;
    this.makeCore();
    this.pose(0);
  }

  private rim(w: number, yTop: number): void {
    for (const [x, z, rw, rd] of [[0, w / 2 - 0.005, w - 0.01, 0.008], [0, -w / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, w - 0.01], [-w / 2 + 0.005, 0, 0.008, w - 0.01]]) {
      joint(at(box(rw, 0.004, rd, GEN.trim, 0.0015), x, yTop - 0.001, z, this.body));
    }
  }

  protected pose(open: number): void {
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    const ob = ease(open * 3); // bolts retract first
    const ow = this.wings.length ? ease(open * 2.2 - 0.4) : 0; // then the wings push out
    const op = ease(open * 1.6 - (this.wings.length ? 0.7 : 0.4)); // then the block parts
    this.bolts.forEach((bt) => { const base = bt.g.userData.home ?? (bt.g.userData.home = bt.g.position.clone()); bt.g.position.copy(base).addScaledVector(bt.dir, 0.03 * ob); });
    for (const w of this.wings) w.g.position.set(0, 0, 0.05 * ow);
    for (const p of this.parts) p.g.position.copy(p.dir).multiplyScalar(0.075 * op);
    for (const s of this.seams) s.visible = op < 0.06;
  }
}
