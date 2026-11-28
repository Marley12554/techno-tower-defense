/**
 * Sandbox (round 13): a containment rig. The star is the cell it holds: a cube
 * of light at Mk I that matures into a tesseract at Mk II (3D to 4D), floating
 * in an open chamber where you can see it, held by slim emitter posts. The
 * machine around it is precise lab equipment for handling something dangerous:
 * machined base, dark glass and gunmetal, light inlaid in thin lines, and
 * tetromino-shaped armor plates that unlock and slide like a Tetris stack.
 *
 * Ritual per shot: the plates unlock and shift out, the emitters flare, the core
 * lifts out of the chamber and spins up (the tesseract turning inside out), then
 * folds into a compact cell and launches; the plates lock back and a new core
 * grows on the chamber floor. Guarded, ritualistic, heavy weapon.
 *
 * Mk I: base, a tetromino-clad containment housing with the floor emitter on top,
 *   four slim emitter posts holding the cube.
 * Mk II: + a lower stage under the base, + an outer ring of four taller emitter
 *   posts (a tesseract needs stronger containment), + a crown ring of tetromino
 *   plates tying the inner posts together; the cube becomes a tesseract.
 * Branches (Cluster: side bays growing seed cubes that launch as bomblets;
 * Remote: a tall launch rail) come next, once Mk I and Mk II are approved.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, joint, strut } from '../kit';
import { Tower3D, type Stage } from '../core';
import { Tesseract } from '../tesseract';

const GAP = 0.006; // groove between plates (light shows through)
const W = 0.28; // housing width
const CELL = W / 4; // crown cell
const ROW = 0.06; // plate row height
const PLATE_T = 0.012;
const PLATE = [
  new THREE.MeshStandardMaterial({ color: '#46505d', metalness: 0.65, roughness: 0.3 }),
  new THREE.MeshStandardMaterial({ color: '#363e49', metalness: 0.6, roughness: 0.34 }),
];
/** A 4x2 face tiled by two L pieces. */
const FACE_PIECES: [number, number][][] = [[[0, 0], [1, 0], [2, 0], [0, 1]], [[3, 0], [1, 1], [2, 1], [3, 1]]];
/** The 4x4 perimeter, clockwise from the back-left corner; three L pieces make the crown ring. */
const RING: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];

type Phase = 'sealed' | 'unseal' | 'charge' | 'hold' | 'reseal';

export class SandboxR13 extends Tower3D {
  private seamMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;
  private padMats: THREE.MeshStandardMaterial[] = [];
  private plates: { g: THREE.Group; out: THREE.Vector3 }[] = [];
  private coreG = new THREE.Group();
  private core: Tesseract;
  private coreY0 = 0;
  private coreY1 = 0;
  private ritual: Phase = 'sealed';
  private pt = 0;
  private unlock = 0;
  private liftP = 0;
  private fold = 0;
  private grow = 1;
  private spin = 0.6;
  private recoil = 0;
  private shots: { m: Tesseract; from: THREE.Vector3; to: THREE.Vector3; t: number; T: number; arc: number }[] = [];
  private body = new THREE.Group();

  constructor(readonly stage: Exclude<Stage, 'mk3'>) {
    super();
    const col = ROLE.area, r = this.root;
    const T = stage === 'mk1' ? 1 : 2;
    this.seamMat = this.addGlow(col, 0.5, 1.4);
    this.floorMat = this.addGlow(col, 0.5, 2.0);
    const inlay = this.addGlow(col, 0.35, 1.1);
    this.base(col, T === 1 ? 0.5 : 0.66, T === 1 ? 0.3 : 0.38);
    this.range = stage.startsWith('remote') ? 5.5 : 4.5;
    r.add(this.body);
    const b = this.body;

    /* -------------------------------------------------------------- base */
    let y = 0;
    if (T === 2) { // Mk II: a lower stage with an inlaid line
      at(box(0.52, 0.03, 0.52, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(0.52, 0.03, GEN.trim);
      joint(at(box(0.523, 0.004, 0.523, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    at(box(0.38, 0.035, 0.38, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(0.38, y + 0.035, GEN.trim);
    for (let k = 0; k < 4; k++) { // dark glass inset in each side of the base, with a lit line
      const g = at(new THREE.Group(), 0, y, 0, b);
      g.rotation.y = (k * Math.PI) / 2;
      joint(at(box(0.22, 0.016, 0.004, GEN.darkGlass, 0.002), 0, 0.01, 0.19, g));
      joint(at(box(0.18, 0.003, 0.005, inlay, 0.001), 0, 0.016, 0.19, g));
    }
    y += 0.035;

    /* ------------------------------------------------ containment housing */
    // a glowing core box clad in tetromino plates: light shows only in the grooves between plates
    const hy = y, H = 2 * ROW;
    joint(at(box(W - 2 * PLATE_T + 0.004, H - 0.004, W - 2 * PLATE_T + 0.004, this.seamMat, 0.002), 0, hy + 0.002, 0, b));
    const cw = (W - 2 * PLATE_T) / 4; // plates sit between the corner trims
    for (let k = 0; k < 4; k++) {
      const g = at(new THREE.Group(), 0, 0, 0, b);
      g.rotation.y = (k * Math.PI) / 2; // local +Z = this face's outward normal
      FACE_PIECES.forEach((cells, p) => {
        const pg = at(new THREE.Group(), 0, 0, 0, g);
        const flip = (i: number) => (k % 2 ? 3 - i : i); // mirror on alternate faces
        const own = new Set(cells.map(([i, j]) => `${flip(i)},${j}`));
        for (const [i0, j] of cells) {
          const i = flip(i0);
          const same = (di: number, dj: number) => own.has(`${i + di},${j + dj}`);
          const gx0 = same(-1, 0) ? 0 : GAP / 2, gx1 = same(1, 0) ? 0 : GAP / 2, gy0 = same(0, -1) ? 0 : GAP / 2, gy1 = same(0, 1) ? 0 : GAP / 2;
          at(box(cw - gx0 - gx1, ROW - gy0 - gy1, PLATE_T, PLATE[(p + k) % 2], 0.002), -W / 2 + PLATE_T + (i + 0.5) * cw + (gx0 - gx1) / 2, hy + j * ROW + gy0, W / 2 - PLATE_T / 2, pg);
        }
        this.plates.push({ g: pg, out: new THREE.Vector3(0, 0, 0.007) }); // outward, in the face's own frame
      });
    }
    // corner trims and the top plate with the floor emitter
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) at(box(PLATE_T + 0.006, H, PLATE_T + 0.006, GEN.trim, 0.003), sx * (W / 2 - PLATE_T / 2), hy, sz * (W / 2 - PLATE_T / 2), b);
    y = hy + H;
    at(box(W, 0.012, W, GEN.armor, 0.004), 0, y, 0, b);
    y += 0.012;
    const top = y;
    joint(at(box(0.13, 0.004, 0.13, GEN.trim, 0.001), 0, top - 0.002, 0, b));
    joint(at(box(0.11, 0.004, 0.11, this.floorMat, 0.001), 0, top - 0.001, 0, b)); // the floor emitter grows the core

    /* ---------------------------------------------------- emitter posts */
    const PH = 0.17, pr = W / 2 - 0.025;
    this.coreY0 = top + 0.085;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      at(box(0.026, PH, 0.026, GEN.gunmetal, 0.004), sx * pr, top, sz * pr, b);
      joint(at(box(0.03, 0.008, 0.03, GEN.trim, 0.002), sx * pr, top + PH - 0.004, sz * pr, b));
      // a lit line up the inner edge and an emitter pad facing the core
      const face = Math.atan2(-sx, -sz);
      const ln = joint(at(box(0.004, PH - 0.04, 0.004, inlay, 0.001), sx * (pr - 0.013), top + 0.02, sz * (pr - 0.013), b));
      ln.rotation.y = face;
      const pad = this.addGlow(col, 0.5, 2.2);
      this.padMats.push(pad);
      const pd = joint(at(box(0.018, 0.024, 0.004, pad, 0.0015), sx * (pr - 0.016), this.coreY0 - 0.012, sz * (pr - 0.016), b));
      pd.rotation.y = face;
    }
    let ceiling = top + PH;

    if (T === 2) {
      // a crown ring of tetromino plates tying the inner posts together
      for (let p = 0; p < 3; p++) {
        const pg = at(new THREE.Group(), 0, 0, 0, b);
        const cells = [0, 1, 2, 3].map((k) => RING[(p * 4 + k) % 12]);
        const own = new Set(cells.map(([i, j]) => `${i},${j}`));
        for (const [i, j] of cells) {
          const same = (di: number, dj: number) => own.has(`${i + di},${j + dj}`);
          const gx0 = same(-1, 0) ? 0 : GAP / 2, gx1 = same(1, 0) ? 0 : GAP / 2, gz0 = same(0, -1) ? 0 : GAP / 2, gz1 = same(0, 1) ? 0 : GAP / 2;
          at(box(CELL - gx0 - gx1, 0.026, CELL - gz0 - gz1, PLATE[p % 2], 0.002), -W / 2 + (i + 0.5) * CELL + (gx0 - gx1) / 2, ceiling, -W / 2 + (j + 0.5) * CELL + (gz0 - gz1) / 2, pg);
        }
        const c = cells.reduce((a, [i, j]) => a.add(new THREE.Vector3(-W / 2 + (i + 0.5) * CELL, 0, -W / 2 + (j + 0.5) * CELL)), new THREE.Vector3()).multiplyScalar(0.25);
        this.plates.push({ g: pg, out: c.normalize().multiplyScalar(0.02) });
      }
      ceiling += 0.026;
      // an outer ring of emitter posts on the lower stage, bridged to the crown's corners; their
      // emitters sit under the bridges, tipped in at the tesseract
      const OR = 0.215, OH = ceiling - 0.03;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        at(box(0.034, OH + 0.026, 0.034, GEN.gunmetal, 0.005), sx * OR, 0.03, sz * OR, b);
        joint(at(box(0.038, 0.008, 0.038, GEN.trim, 0.002), sx * OR, 0.03 + OH + 0.022, sz * OR, b));
        const face = Math.atan2(-sx, -sz);
        const ln = joint(at(box(0.004, OH - 0.07, 0.004, inlay, 0.001), sx * (OR - 0.017), 0.06, sz * (OR - 0.017), b));
        ln.rotation.y = face;
        // the bridge: post top to the crown corner
        const g = at(new THREE.Group(), sx * OR, 0.03 + OH, sz * OR, b);
        g.rotation.y = face; // local +Z points at the core
        const len = (OR - (W / 2 - 0.004)) * Math.SQRT2;
        joint(at(box(0.026, 0.02, len, GEN.armor, 0.004), 0, 0.004, len / 2, g));
        const head = at(new THREE.Group(), 0, -0.008, 0.026, g);
        head.rotation.x = 0.55; // tipped down toward the core
        joint(at(box(0.03, 0.024, 0.022, GEN.armor, 0.005), 0, -0.012, 0, head));
        const pad = this.addGlow(col, 0.5, 2.2);
        this.padMats.push(pad);
        joint(at(box(0.02, 0.012, 0.004, pad, 0.0015), 0, -0.006, 0.0115, head));
        // braced to the base
        b.add(joint(strut(new THREE.Vector3(sx * (OR - 0.01), 0.11, sz * (OR - 0.01)), new THREE.Vector3(sx * 0.188, 0.066, sz * 0.188), 0.007, GEN.armor)));
      }
    }

    /* ------------------------------------------------------------ core */
    this.coreY1 = ceiling + 0.06;
    at(this.coreG, 0, this.coreY0, 0, b);
    this.core = new Tesseract(col, T === 1 ? 0.06 : 0.064, T === 1 ? 3 : 4);
    this.coreG.add(this.core.group);
  }

  /** Thin machined rim round the top edge of a square slab. */
  private rim(w: number, yTop: number, mat: THREE.Material): void {
    for (const [x, z, rw, rd] of [[0, w / 2 - 0.005, w - 0.01, 0.008], [0, -w / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, w - 0.01], [-w / 2 + 0.005, 0, 0.008, w - 0.01]]) {
      joint(at(box(rw, 0.004, rd, mat, 0.0015), x, yTop - 0.001, z, this.body));
    }
  }

  private go(p: Phase): void { this.ritual = p; this.pt = 0; }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const target = targets[0] ?? null;
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    const k = (rate: number) => Math.min(1, dt * rate);
    this.locks.length = 0;
    if (target) this.locks.push(target);
    this.pt += dt;

    switch (this.ritual) {
      case 'sealed':
        this.unlock = Math.max(0, this.unlock - dt * 3);
        this.liftP = Math.max(0, this.liftP - dt * 3);
        this.spin += (0.6 - this.spin) * k(2);
        if (target && this.cooldown <= 0 && this.grow >= 1) this.go('unseal');
        break;
      case 'unseal': // the plates unlock and shift out like a Tetris stack; the emitters flare
        this.unlock = Math.min(1, this.pt / 0.4);
        if (this.pt >= 0.45) this.go('charge');
        break;
      case 'charge': // the core lifts out of the chamber and spins up: the tesseract turning inside out
        this.liftP = Math.min(1, this.pt / 0.45);
        this.spin += (6 - this.spin) * k(3);
        if (this.pt >= 0.6) { this.fold = 0.001; this.go('hold'); }
        break;
      case 'hold': // it folds into a compact cell and launches
        if (this.fold > 0) {
          this.fold = Math.min(1, this.fold + dt / 0.15);
          if (this.fold >= 1) { if (target) this.launch(target); else this.cooldown = 0.5; this.fold = 0; this.grow = 0; }
        }
        if (this.pt >= 0.45) this.go('reseal');
        break;
      case 'reseal': // the plates lock back; a new core grows on the chamber floor
        this.unlock = Math.max(0, 1 - this.pt / 0.4);
        this.liftP = 0;
        if (this.pt >= 0.45) this.go('sealed');
        break;
    }
    this.grow = Math.min(1, this.grow + dt / 0.9);

    // heartbeat (a soft double beat, under three per second) in the grooves while sealed
    const hbx = (t * 0.75) % 1;
    const hb = Math.exp(-(((hbx - 0.05) / 0.07) ** 2)) + 0.55 * Math.exp(-(((hbx - 0.27) / 0.07) ** 2));
    this.seamMat.emissiveIntensity += hb * 0.35 * (1 - this.unlock) + this.unlock * 0.6;
    this.floorMat.emissiveIntensity += (1 - this.grow) * 0.6;
    for (const m of this.padMats) m.emissiveIntensity += this.unlock * 1.0 + this.liftP * 0.6;

    for (const p of this.plates) p.g.position.copy(p.out).multiplyScalar(ease(this.unlock));
    this.coreG.position.y = this.coreY0 + (this.coreY1 - this.coreY0) * ease(this.liftP);
    const s = this.grow < 1 ? ease(this.grow) : this.fold > 0 ? 1 - 0.65 * ease(this.fold) : 1 + 0.12 * this.liftP;
    this.coreG.scale.setScalar(Math.max(0.001, s));
    this.recoil = Math.max(0, this.recoil - dt * 3);
    this.body.position.y = -0.008 * Math.sin(Math.min(1, this.recoil) * Math.PI);

    this.core.xw += dt * this.spin;
    this.core.zw += dt * this.spin * 0.62;
    this.core.tumble += dt * (0.35 + this.liftP * 1.5);
    this.core.update();
    this.core.setOpacity(0.7 + 0.3 * this.alert);

    // the cell in flight homes onto its target
    for (const sh of this.shots) {
      sh.t += dt;
      if (target) sh.to.lerp(target, Math.min(1, dt * 4));
      const u = Math.min(1, sh.t / sh.T);
      const p = sh.from.clone().lerp(sh.to, u);
      p.y += Math.sin(u * Math.PI) * sh.arc;
      sh.m.group.position.copy(this.root.worldToLocal(p));
      sh.m.xw += dt * 6; sh.m.zw += dt * 4; sh.m.tumble += dt * 3; sh.m.update();
      if (u >= 1) {
        this.root.remove(sh.m.group); sh.m.dispose();
        this.onFire?.({ from: sh.from, to: sh.to.clone(), kind: 'isolate', color: ROLE.area, tier: this.stage === 'mk1' ? 1 : 2, bomblets: 0 });
      }
    }
    this.shots = this.shots.filter((sh) => sh.t < sh.T);
  }

  private launch(target: THREE.Vector3): void {
    const m = new Tesseract(ROLE.area, 0.03, this.stage === 'mk1' ? 3 : 4, 1.2);
    this.root.add(m.group);
    const from = this.coreG.getWorldPosition(new THREE.Vector3());
    this.shots.push({ m, from, to: target.clone(), t: 0, T: 0.85, arc: 0.5 + from.distanceTo(target) * 0.12 });
    this.cooldown = 2.2;
    this.recoil = 1;
    this.flash = 0.2;
  }
}
