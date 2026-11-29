/**
 * Sandbox (round 18): the octant capsule, mounted, with its cell held by energy.
 * Ritual and held cell in sandbox-ritual.ts: beams from emitters on the machine
 * hold the cell's corners; as the machine opens they pull it open (at Mk II they
 * unfold the folded tesseract into 4D), then let go; the cell rises, spins up,
 * folds and launches.
 *
 * Mk I: base, pedestal column, four cradle arms gripping a cube of eight corner
 *   blocks (glowing cross seams, a lit seal on top); emitters on the blocks' inner
 *   corners hold the cube cell. Firing, the blocks slide apart along the diagonals.
 * Mk II: + lower stage and raised pedestal; the capsule inside a cross-split shell
 *   locked by bolts; four hydraulic buttresses hold the shell's quarters and push
 *   them open. The inner blocks hold the tesseract's inner cube, the shell's
 *   quarters hold its outer cube, so opening the machine unfolds the tesseract.
 * Cluster I / II (swarms): satellite capsules (miniatures of the Mk I cube, each
 *   with a mini cell) docked round it, four on pedestals at the lower stage's edge
 *   midpoints, plus four on the shell's top corners at Cluster II (Hive: 8). They
 *   open with the shell and their mini cells launch as bomblets with the main shot.
 * Remote I / II (one tough target, a sniper): a rear mast braced to the back
 *   buttresses carries a breech head that turns to aim; the freed cell is carried
 *   up to the breech, the bolt latches forward and it fires in a straight line.
 *   Remote II: the mast becomes a four-rail tower with lit conduits and the breech
 *   jackets the cell in an armored casing before it fires (Breach).
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint } from '../kit';
import { type Stage, wrap } from '../core';
import { SandboxRitual } from '../sandbox-ritual';
import { Tesseract } from '../tesseract';

const SEAM = 0.008;
const C = 0.2; // the capsule
const O = 0.32, ST = 0.028; // Mk II shell and its wall thickness
const UP = new THREE.Vector3(0, 1, 0);
const TEAL = new THREE.Color('#35e0b2');
const ARMOR = [
  new THREE.MeshStandardMaterial({ color: '#56616e', metalness: 0.6, roughness: 0.3 }),
  new THREE.MeshStandardMaterial({ color: '#4a5460', metalness: 0.6, roughness: 0.32 }),
];
const bit = (i: number, b: number) => (i & (1 << b) ? 1 : -1);

interface Satellite { g: THREE.Group; blocks: { g: THREE.Group; s: THREE.Vector3; home: THREE.Vector3 }[]; mini: Tesseract; at: THREE.Object3D }

export class SandboxR18 extends SandboxRitual {
  private octants: { g: THREE.Group; s: THREE.Vector3; home: THREE.Vector3 }[] = [];
  private pins: { m: THREE.Mesh; sx: number; sz: number }[] = [];
  private arms: { m: THREE.Mesh; from: THREE.Vector3; to: THREE.Object3D }[] = [];
  private quarters: { g: THREE.Group; dir: THREE.Vector3 }[] = [];
  private bolts: { g: THREE.Group; home: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  private rams: { house: THREE.Mesh; rod: THREE.Mesh; from: THREE.Vector3; to: THREE.Object3D }[] = [];
  private seams: THREE.Object3D[] = [];
  private shellSeams: THREE.Object3D[] = [];
  private sats: Satellite[] = [];
  private satsEmpty = false;
  private satGrow = 1;
  private head: THREE.Group | null = null;
  private muzzle = new THREE.Object3D();
  private bolt: THREE.Object3D | null = null;
  private jaws: THREE.Object3D[] = [];
  private kick = 0;
  private center = 0;
  private shellBottom = 0;
  private oq = 0;

  constructor(stage: Exclude<Stage, 'mk3'>) {
    super(stage);
    const T = this.tier, b = this.body;
    const inlay = this.addGlow(TEAL, 0.35, 1.1);
    const seal = this.addGlow(TEAL, 0.7, 2.0);
    const wide = this.branch === 'cluster';
    this.base(TEAL, T === 1 ? 0.48 : 0.72, T === 1 ? 0.28 : 0.44);

    /* --------------------------------------------------- base + pedestal */
    let y = 0;
    if (T === 2) {
      const LW = wide ? 0.66 : 0.58;
      at(box(LW, 0.03, LW, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(LW, 0.03);
      joint(at(box(LW + 0.003, 0.004, LW + 0.003, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    const PW = T === 1 ? 0.34 : 0.44;
    at(box(PW, 0.035, PW, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(PW, y + 0.035);
    joint(at(box(PW + 0.003, 0.004, PW + 0.003, inlay, 0.0015), 0, y + 0.014, 0, b));
    y += 0.035;
    if (T === 2) {
      at(box(0.34, 0.045, 0.34, GEN.armor, 0.01), 0, y, 0, b);
      joint(at(box(0.343, 0.004, 0.343, inlay, 0.0015), 0, y + 0.02, 0, b));
      y += 0.045;
    }
    const shellBottom = (this.shellBottom = y);
    at(box(0.11, 0.05, 0.11, GEN.gunmetal, 0.01), 0, y, 0, b);
    joint(at(box(0.12, 0.01, 0.12, GEN.trim, 0.003), 0, y + 0.03, 0, b));
    y += 0.05;
    at(box(0.14, 0.014, 0.14, GEN.armor, 0.005), 0, y, 0, b);
    y += 0.014;
    const hub = y;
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
      // the emitter on the inner corner that holds a corner of the cell
      joint(at(box(0.012, 0.012, 0.012, seal, 0.002), -sx * (bs / 2 - 0.007), -sy * (bs / 2 - 0.007) - 0.006, -sz * (bs / 2 - 0.007), g));
      if (sy > 0) {
        joint(at(box(p, 0.003, p, GEN.gunmetal, 0.001), 0, bs / 2 - 0.001, 0, g));
        joint(at(box(0.022, 0.004, 0.022, seal, 0.001), -sx * (bs / 2 - 0.011), bs / 2 - 0.001, -sz * (bs / 2 - 0.011), g));
      } else if (T === 1) {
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
    if (T === 1) {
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
        joint(at(box(0.03, 0.004, 0.03, seal, 0.001), sx * (SEAM / 2 + 0.015), top - 0.001, sz * (SEAM / 2 + 0.015), g));
        // emitters on the inner corners of the quarter (top and bottom) that hold the tesseract's outer cube
        for (const yy of [shellBottom + 0.004, top - ST - 0.016]) joint(at(box(0.014, 0.012, 0.014, seal, 0.002), sx * (half - ST - 0.007), yy, sz * (half - ST - 0.007), g));
        const lugY = shellBottom + O * 0.55;
        joint(at(box(0.036, 0.04, 0.036, GEN.trim, 0.005), sx * (half - 0.004), lugY - 0.02, sz * (half - 0.004), g));
        const grip = at(new THREE.Object3D(), sx * (half + 0.01), lugY, sz * (half + 0.01), g);
        this.quarters.push({ g, dir: new THREE.Vector3(sx, 0, sz) });
        const ax = sx * 0.25, az = sz * 0.25;
        at(box(0.05, 0.026, 0.05, GEN.armor, 0.006), ax, 0.03, az, b);
        joint(at(box(0.03, 0.03, 0.03, GEN.trim, 0.004), ax, 0.05, az, b));
        const house = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 14), GEN.gunmetal));
        const rod = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12), GEN.fin));
        house.castShadow = rod.castShadow = true;
        b.add(house, rod);
        this.rams.push({ house, rod, from: new THREE.Vector3(ax, 0.065, az), to: grip });
      }
      for (const [w, h, d, x, yy, z] of [
        [SEAM / 2, O - 0.02, ST - 0.004, 0, shellBottom + 0.01, half - ST / 2], [SEAM / 2, O - 0.02, ST - 0.004, 0, shellBottom + 0.01, -half + ST / 2],
        [ST - 0.004, O - 0.02, SEAM / 2, half - ST / 2, shellBottom + 0.01, 0], [ST - 0.004, O - 0.02, SEAM / 2, -half + ST / 2, shellBottom + 0.01, 0],
        [O - 0.02, ST - 0.006, SEAM / 2, 0, top - ST + 0.002, 0], [SEAM / 2, ST - 0.006, O - 0.02, 0, top - ST + 0.002, 0],
      ]) this.shellSeams.push(joint(at(box(w, h, d, this.seamMat, 0.001), x, yy, z, b)));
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

      if (this.branch === 'cluster') this.buildCluster(inlay, seal);
      if (this.branch === 'remote') this.buildRemote(inlay, seal);
    }

    this.coreY0 = this.center;
    this.coreY1 = (T === 1 ? this.center + C / 2 : shellBottom + O) + 0.1;
    this.makeCore();
    this.pose(0);
  }

  /** A satellite capsule: a miniature of the Mk I cube with its own mini cell, on a short mount. */
  private satellite(parent: THREE.Object3D, x: number, y: number, z: number, seal: THREE.Material): void {
    const g = at(new THREE.Group(), x, y, z, parent);
    const m = 0.1, mb = m / 2 - 0.003;
    at(box(0.07, 0.022, 0.07, GEN.armor, 0.005), 0, 0, 0, g); // its cradle
    const cy = 0.022 + m / 2 + 0.004;
    const blocks: Satellite['blocks'] = [];
    let n = 0;
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const home = new THREE.Vector3(sx * (mb / 2 + 0.003), cy + sy * (mb / 2 + 0.003), sz * (mb / 2 + 0.003));
      const bg = at(new THREE.Group(), home.x, home.y, home.z, g);
      at(box(mb, mb, mb, ARMOR[n++ % 2], 0.005), 0, -mb / 2, 0, bg);
      joint(at(box(0.016, 0.016, 0.016, GEN.trim, 0.003), sx * (mb / 2 - 0.007), sy * (mb / 2 - 0.007) - 0.008, sz * (mb / 2 - 0.007), bg));
      if (sy > 0) joint(at(box(0.014, 0.003, 0.014, seal, 0.001), -sx * (mb / 2 - 0.007), mb / 2 - 0.001, -sz * (mb / 2 - 0.007), bg));
      blocks.push({ g: bg, s: new THREE.Vector3(sx, sy, sz), home });
    }
    joint(at(box(m - 0.01, 0.003, m - 0.01, this.seamMat, 0.001), 0, cy - 0.0015, 0, g));
    const atG = at(new THREE.Object3D(), 0, cy, 0, g);
    const mini = new Tesseract(TEAL, 0.028, 3, 1.3);
    atG.add(mini.group);
    this.sats.push({ g, blocks, mini, at: atG });
  }

  /** Cluster: satellites on pedestals at the lower stage's edge midpoints; Hive adds four on the shell's top corners. */
  private buildCluster(inlay: THREE.Material, seal: THREE.Material): void {
    const b = this.body;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2, r = 0.27;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      at(box(0.08, 0.05, 0.08, GEN.gunmetal, 0.006), x, 0.03, z, b);
      joint(at(box(0.084, 0.004, 0.084, inlay, 0.001), x, 0.055, z, b));
      this.satellite(b, x, 0.08, z, seal);
    }
    if (this.apex) { // Hive: four more, docked on the shell's top corners (they ride with the quarters)
      for (const q of this.quarters) {
        const x = q.dir.x * (O / 2 - 0.05), z = q.dir.z * (O / 2 - 0.05);
        this.satellite(q.g, x, this.shellBottom + O, z, seal);
      }
    }
  }

  /** Remote: a rear mast braced to the back buttresses, carrying a breech head that turns to aim. */
  private buildRemote(inlay: THREE.Material, seal: THREE.Material): void {
    const b = this.body, mz = -0.27, MH = this.apex ? 0.56 : 0.5;
    joint(at(box(0.13, 0.035, 0.13, GEN.armor, 0.008), 0, 0.03, mz, b)); // the mast's foot, tucked against the plinth
    at(box(0.085, MH, 0.085, GEN.armor, 0.01), 0, 0.065, mz, b);
    joint(at(box(0.006, MH - 0.06, 0.004, inlay, 0.001), 0, 0.095, mz + 0.0435, b)); // conduit up the front
    for (const sx of [-1, 1]) joint(at(box(0.012, MH - 0.02, 0.014, GEN.trim, 0.002), sx * 0.03, 0.075, mz + 0.047, b)); // the rails the cell climbs
    if (this.apex) { // Remote II: a four-rail tower round the mast, with lit conduits
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        at(box(0.02, MH, 0.02, GEN.gunmetal, 0.004), sx * 0.065, 0.065, mz + sz * 0.065, b);
        joint(at(box(0.004, MH - 0.08, 0.004, inlay, 0.001), sx * 0.076, 0.1, mz + sz * 0.065, b));
      }
      for (const fy of [0.3, 0.65]) joint(at(box(0.15, 0.016, 0.15, GEN.trim, 0.003), 0, 0.065 + MH * fy, mz, b)); // collars tying the rails
    }
    // braces from the back buttress anchors up to the mast
    for (const sx of [-1, 1]) {
      const a = new THREE.Vector3(sx * 0.23, 0.07, -0.25), c = new THREE.Vector3(sx * 0.03, 0.06 + MH * 0.55, mz);
      const s = joint(new THREE.Mesh(new THREE.BoxGeometry(0.016, 1, 0.016), GEN.armor));
      s.castShadow = true;
      s.position.copy(a).add(c).multiplyScalar(0.5);
      s.quaternion.setFromUnitVectors(UP, c.clone().sub(a).normalize());
      s.scale.y = a.distanceTo(c);
      b.add(s);
    }
    // the breech head on a turntable: it turns to aim; the bolt latches forward to fire
    const tt = 0.065 + MH;
    at(cyl(0.065, 0.018, GEN.trim, 24), 0, tt, mz, b);
    this.head = at(new THREE.Group(), 0, tt + 0.018, mz, b);
    const hw = this.apex ? 0.13 : 0.11;
    at(box(hw, 0.075, 0.14, GEN.armor, 0.01), 0, 0, 0, this.head);
    joint(at(box(hw - 0.03, 0.004, 0.1, inlay, 0.001), 0, 0.072, 0, this.head));
    const barrel = at(new THREE.Group(), 0, 0.038, 0.07, this.head);
    barrel.rotation.x = 0.12; // tipped slightly down toward the board
    const bm = joint(at(cyl(0.024, 0.13, GEN.gunmetal, 16), 0, 0, 0, barrel));
    bm.rotation.x = Math.PI / 2; bm.position.set(0, 0, 0.065);
    const ring = joint(at(cyl(0.029, 0.014, GEN.trim, 16), 0, 0, 0, barrel));
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 0, 0.13);
    at(this.muzzle, 0, 0, 0.15, barrel);
    this.bolt = at(new THREE.Group(), 0, 0.038, -0.08, this.head);
    at(box(0.05, 0.036, 0.034, GEN.trim, 0.005), 0, -0.018, 0, this.bolt);
    joint(at(box(0.016, 0.006, 0.004, seal, 0.001), 0, 0.004, -0.016, this.bolt));
    if (this.apex) { // Breach: jaws that close an armored casing round the cell before it fires
      for (const sx of [-1, 1]) {
        const j = at(new THREE.Group(), sx * (hw / 2 + 0.012), 0.038, 0.05, this.head);
        at(box(0.02, 0.06, 0.06, GEN.armor, 0.005), 0, -0.03, 0, j);
        this.jaws.push(j);
      }
    }
  }

  protected override breech(): THREE.Vector3 | null {
    if (!this.head) return null;
    return this.body.worldToLocal(this.muzzle.getWorldPosition(new THREE.Vector3()));
  }

  protected override aim(target: THREE.Vector3 | null, dt: number): void {
    if (!this.head || !target) return;
    const want = this.yawTo(this.head, target);
    this.head.rotation.y += wrap(want - this.head.rotation.y) * Math.min(1, dt * 4);
  }

  protected override bomblets(): { from: THREE.Vector3; off: THREE.Vector3 }[] {
    return this.sats.map((s, i) => {
      const a = (i / this.sats.length) * Math.PI * 2 + Math.PI / 4, r = i < 4 ? 0.3 : 0.48;
      return { from: s.at.getWorldPosition(new THREE.Vector3()), off: new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r) };
    });
  }

  protected override fired(): void {
    if (this.sats.length) { this.satsEmpty = true; this.satGrow = 0; }
    if (this.head) this.kick = 1;
  }

  /** Thin machined rim round the top edge of a square slab. */
  private rim(w: number, yTop: number): void {
    for (const [x, z, rw, rd] of [[0, w / 2 - 0.005, w - 0.01, 0.008], [0, -w / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, w - 0.01], [-w / 2 + 0.005, 0, 0.008, w - 0.01]]) {
      joint(at(box(rw, 0.004, rd, GEN.trim, 0.0015), x, yTop - 0.001, z, this.body));
    }
  }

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
    const ob = mk2 ? ease(open * 4) : 0;
    const oq = (this.oq = mk2 ? ease(open * 2.2 - 0.3) : 0);
    const oo = mk2 ? ease(open * 2.2 - 1.0) : open;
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
    const w = new THREE.Vector3();
    this.root.updateMatrixWorld(true);
    for (const a of this.arms) { this.root.worldToLocal(a.to.getWorldPosition(w)); this.span(a.m, a.from, w, false); }
    for (const r of this.rams) {
      this.root.worldToLocal(r.to.getWorldPosition(w));
      this.span(r.house, r.from, w, true, Math.min(r.from.distanceTo(w), 0.11));
      this.span(r.rod, r.from, w, true);
    }
    // satellites open with the shell; their mini cells launch and regrow after the reseal
    this.satGrow = Math.min(1, this.satGrow + 0.016);
    if (open < 0.02 && this.satsEmpty) this.satsEmpty = false;
    for (const s of this.sats) {
      for (const bk of s.blocks) bk.g.position.set(bk.home.x + bk.s.x * 0.016 * oq, bk.home.y + (bk.s.y > 0 ? 0.014 * oq : 0), bk.home.z + bk.s.z * 0.016 * oq);
      s.mini.group.scale.setScalar(this.satsEmpty ? 0.001 : Math.max(0.001, ease(this.satGrow)));
      s.mini.tumble += 0.02 + oq * 0.08;
      s.mini.update();
    }
    // Remote: the bolt draws back while the cell is carried up, slams forward as it fires; the barrel kicks
    if (this.bolt) {
      const back = this.loose ? ease(this.carried) : 0;
      this.kick = Math.max(0, this.kick - 0.05);
      this.bolt.position.z = -0.08 - 0.035 * back * (1 - this.folding);
      this.bolt.position.y = 0.038;
      if (this.head) this.head.children[0].position.z = -0.012 * Math.sin(this.kick * Math.PI);
    }
    this.jaws.forEach((j, i) => { j.position.x = (i ? 1 : -1) * ((this.apex ? 0.13 : 0.11) / 2 + 0.012 - 0.012 * ease(this.folding * 2)); });
  }

  protected cell(open: number, emit: THREE.Vector3[], verts: THREE.Vector3[]): void {
    void open;
    const c = new THREE.Vector3(0, this.center, 0);
    const bs = C / 2 - SEAM / 2;
    const w = new THREE.Vector3();
    for (let i = 0; i < 16; i++) {
      const sx = bit(i, 0), sy = bit(i, 1), sz = bit(i, 2), outer = i & 8;
      const oc = this.octants.find((o) => o.s.x === sx && o.s.y === sy && o.s.z === sz)!;
      // inner corner of the matching block: its emitter
      const inner = new THREE.Vector3(oc.g.position.x - sx * (bs / 2 - 0.007), oc.g.position.y - sy * (bs / 2 - 0.007), oc.g.position.z - sz * (bs / 2 - 0.007));
      const innerV = c.clone().lerp(inner, 0.55);
      if (this.tier === 1 || !outer) {
        // Mk I: the cube's corners (bit 3 set); Mk II: the tesseract's inner cube (bit 3 clear)
        emit[i].copy(inner); verts[i].copy(innerV);
      } else {
        // Mk II outer cube: held by the shell's quarters, unfolding from the inner cube as the shell opens
        const q = this.quarters.find((qq) => qq.dir.x === sx && qq.dir.z === sz)!;
        const yy = sy > 0 ? this.shellBottom + O - ST - 0.01 : this.shellBottom + 0.01;
        emit[i].set(q.g.position.x + sx * (O / 2 - ST - 0.007), yy, q.g.position.z + sz * (O / 2 - ST - 0.007));
        w.copy(c).lerp(emit[i], 0.5);
        verts[i].copy(innerV).lerp(w, this.oq);
      }
    }
  }
}
