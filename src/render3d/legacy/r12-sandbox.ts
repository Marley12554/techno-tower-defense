/**
 * Sandbox (round 12): a golem. A monolith of big interlocked tetromino blocks,
 * bottom-heavy and bound with steel straps, around a containment chamber that
 * holds the core (a cube at Mk I, a tesseract from Mk II). Mass and
 * construction, no limbs and no head. Light lives only in the grooves between
 * pieces: tight seams with a heartbeat glowing at the bottom of each, not gaps.
 * Guarded and ritualistic: to fire, the capstone lifts and slides aside, the
 * top ring of blocks shifts out, the core lifts and spins up, the charge
 * launches, and the golem settles back and reseals.
 *
 * Mechanics it shows (CLAUDE.md, Sandbox mechanics): the charge lands, a cell
 * seals round whatever is there and detonates. Cluster = the cell splits into
 * more cells (swarms). Remote = full isolation of one target (it can't miss).
 *
 * Four tiers per path, designed backwards from Cluster II HIVE (each shoulder
 * gains a second row of magazine pods: 8 cells) and Remote II (Breach):
 * - Mk I: a 4x4 footing layer and a 3x3 ring layer round the chamber, a capstone
 *   block flush in the middle. The core is a plain cube.
 * - Mk II: + a heavy plinth, + a second ring layer (a deeper chamber: a bigger
 *   payload), + steel straps binding the layers, the capstone splits in two, the
 *   cube becomes a tesseract (3D to 4D).
 * - Cluster I (wide): two massive shoulder stacks lean on the body, strapped to
 *   it, each carrying two magazine pods with a mini cube that launch as
 *   bomblets beside the main charge and refill as the golem reseals.
 * - Remote I (tall): the body stays sealed as the power base; a strapped column
 *   of blocks rises from it, carrying a cradle with the tesseract up in the open.
 *   To fire, four small blocks close round it into a sealed cell, which homes
 *   onto its one target and can't miss; new blocks regrow on the cradle posts.
 */
import * as THREE from 'three';
import { GEN, MAT, ROLE, at, box, cyl, joint } from '../kit';
import { Tower3D, type Stage } from '../core';
import { Tesseract } from '../tesseract';

const U = 0.08; // one block
const GAP = 0.007; // groove between pieces
const BEV = 0.0015; // tiny: cells of one piece merge into one shape, so the pieces (not the cells) read
const TONES = [
  new THREE.MeshStandardMaterial({ color: '#4c5663', metalness: 0.5, roughness: 0.4 }),
  new THREE.MeshStandardMaterial({ color: '#3e4752', metalness: 0.5, roughness: 0.42 }),
  new THREE.MeshStandardMaterial({ color: '#58626e', metalness: 0.52, roughness: 0.38 }),
];
/** Footing: four L pieces in a pinwheel tile the 4x4 layer. */
const FOOTING: [number, number][][] = [
  [[0, 0], [1, 0], [2, 0], [2, 1]], [[3, 0], [3, 1], [3, 2], [2, 2]],
  [[3, 3], [2, 3], [1, 3], [1, 2]], [[0, 3], [0, 2], [0, 1], [1, 1]],
];
/** The 3x3 ring round the chamber, clockwise; each ring layer is two L pieces, staggered between layers. */
const RING3: [number, number][] = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];

type Phase = 'sealed' | 'unseal' | 'charge' | 'hold' | 'reseal';
type Cell = [number, number, number]; // i, layer, j

export class SandboxR12 extends Tower3D {
  private branch: 'none' | 'cluster' | 'remote';
  private seamMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;
  private body = new THREE.Group();
  private topPieces: { g: THREE.Group; out: THREE.Vector3 }[] = [];
  private lids: { g: THREE.Group; slide: THREE.Vector3 }[] = [];
  private coreG = new THREE.Group();
  private core: Tesseract;
  private coreY0 = 0;
  private coreY1 = 0;
  private pods: { lid: THREE.Group; mini: Tesseract; at: THREE.Object3D; mat: THREE.MeshStandardMaterial }[] = [];
  private podsEmpty = false;
  private refill = 1;
  private clamps: { g: THREE.Group; home: THREE.Vector3; shut: THREE.Vector3 }[] = [];
  private clampP = 0;
  private regrow = 1;
  private padMats: THREE.MeshStandardMaterial[] = [];
  private ritual: Phase = 'sealed';
  private pt = 0;
  private lidP = 0;
  private slideP = 0;
  private liftP = 0;
  private spin = 0.6;
  private recoil = 0;
  private shots: { g: THREE.Object3D; m: Tesseract | null; from: THREE.Vector3; to: THREE.Vector3; off: THREE.Vector3; t: number; T: number; main: boolean; arc: number }[] = [];
  private top = 0;

  constructor(readonly stage: Exclude<Stage, 'mk3'>) {
    super();
    const col = ROLE.area, r = this.root;
    const T = stage === 'mk1' ? 1 : 2;
    this.branch = stage.startsWith('cluster') ? 'cluster' : stage.startsWith('remote') ? 'remote' : 'none';
    this.seamMat = this.addGlow(col, 0.5, 1.4);
    this.floorMat = this.addGlow(col, 0.4, 1.6);
    const inlay = this.addGlow(col, 0.3, 1.0);
    this.base(col, T === 1 ? 0.5 : 0.68, T === 1 ? 0.3 : this.branch === 'cluster' ? 0.44 : 0.38);
    this.range = this.branch === 'remote' ? 5.5 : 4.5;
    r.add(this.body);
    const b = this.body;

    /* ------------------------------------------------------------- plinth */
    let y = 0;
    if (T === 2) { // Mk II: a heavy plinth (wider under the Cluster's shoulders)
      const w = this.branch === 'cluster' ? 0.62 : 0.46;
      at(box(w, 0.035, 0.46, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rimRect(w, 0.46, 0.035, GEN.trim);
      joint(at(box(w + 0.003, 0.005, 0.463, inlay, 0.002), 0, 0.012, 0, b)); // inlaid light
      y = 0.035;
    }
    at(box(0.36, 0.02, 0.36, GEN.gunmetal, 0.006), 0, y, 0, b); // Mk I's base slab
    this.rimRect(0.36, 0.36, y + 0.02, GEN.trim);
    y += 0.02;
    const y0 = y;
    const layers = T === 1 ? 2 : 3; // footing + ring layers
    this.top = y0 + layers * U;

    /* -------------------------------------------------------- the golem */
    // footing: 4x4, solid
    FOOTING.forEach((p, k) => this.piece(p.map(([i, j]) => [i, 0, j] as Cell), -1.5 * U, y0, -1.5 * U, TONES[k % 3]));
    joint(at(box(4 * U - 0.014, U - 0.012, 4 * U - 0.014, this.seamMat, 0.002), 0, y0 + 0.006, 0, b)); // glow inside, seen only in the grooves
    // ring layers round the chamber
    for (let L = 1; L < layers; L++) {
      const off = L === 1 ? 0 : 2;
      for (let p = 0; p < 2; p++) {
        const cells = [0, 1, 2, 3].map((k) => { const [i, j] = RING3[(off + p * 4 + k) % 8]; return [i, L, j] as Cell; });
        const g = this.piece(cells, -U, y0, -U, TONES[(L + p) % 3]);
        if (L === layers - 1) {
          const c = cells.reduce((a, [i, , j]) => a.add(new THREE.Vector3((i - 1) * U, 0, (j - 1) * U)), new THREE.Vector3()).multiplyScalar(0.25);
          this.topPieces.push({ g, out: c.setY(0).normalize().multiplyScalar(0.022) });
        }
      }
      // glow walls along the ring's midline (inside the blocks, seen only through the grooves)
      for (const [sx, sz, w, d] of [[0, -1, 2, 0], [0, 1, 2, 0], [-1, 0, 0, 2], [1, 0, 0, 2]] as const) {
        joint(at(box(w ? w * U + 0.004 : 0.004, U - 0.012, d ? d * U + 0.004 : 0.004, this.seamMat, 0.001), sx * U, y0 + L * U + 0.006, sz * U, b));
      }
    }
    // the chamber floor glows; the capstone sits flush in the top of the chamber
    joint(at(box(U - 0.012, 0.003, U - 0.012, this.floorMat, 0.001), 0, y0 + U, 0, b));
    const lidH = U * 0.45, lidY = this.top - lidH;
    if (T === 1) {
      const g = at(new THREE.Group(), 0, 0, 0, b);
      at(box(U - GAP * 2, lidH, U - GAP * 2, TONES[2], BEV), 0, lidY, 0, g);
      this.lids.push({ g, slide: new THREE.Vector3(0, 0, -U) });
    } else {
      for (const sx of [-1, 1]) {
        const g = at(new THREE.Group(), 0, 0, 0, b);
        at(box(U / 2 - GAP * 1.5, lidH, U - GAP * 2, TONES[sx > 0 ? 2 : 0], BEV * 0.8), sx * U / 4, lidY, 0, g);
        this.lids.push({ g, slide: new THREE.Vector3(sx * U * 0.78, 0, 0) });
      }
    }

    /* --------------------------------------------------- straps (Mk II+) */
    if (T === 2) {
      for (let L = 1; L < layers; L++) this.strap(3 * U, 3 * U, y0 + L * U + U * 0.5);
      // angle-iron brackets down the footing's corners
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        joint(at(box(0.026, U - 0.012, 0.007, GEN.trim, 0.002), sx * (2 * U - 0.013), y0 + 0.006, sz * (2 * U + 0.002), b));
        joint(at(box(0.007, U - 0.012, 0.026, GEN.trim, 0.002), sx * (2 * U + 0.002), y0 + 0.006, sz * (2 * U - 0.013), b));
      }
    }

    /* ---------------------------------------------------------- the core */
    const chamber = T === 1 ? 1 : 2;
    this.coreY0 = y0 + U + (chamber * U) / 2 - 0.004;
    this.coreY1 = this.top + 0.07;
    at(this.coreG, 0, this.coreY0, 0, b);
    this.core = new Tesseract(col, T === 1 ? 0.05 : 0.04, T === 1 ? 3 : 4);
    this.coreG.add(this.core.group);

    if (this.branch === 'cluster') this.shoulders(y0, col);
    if (this.branch === 'remote') this.column(y0, col);
  }

  /** One tetromino piece: cells of one piece merge (no groove between them); grooves only between pieces. */
  private piece(cells: Cell[], ox: number, oy: number, oz: number, tone: THREE.Material, s = U, parent: THREE.Object3D = this.body): THREE.Group {
    const g = at(new THREE.Group(), 0, 0, 0, parent);
    const key = (i: number, L: number, j: number) => `${i},${L},${j}`;
    const own = new Set(cells.map(([i, L, j]) => key(i, L, j)));
    for (const [i, L, j] of cells) {
      const same = (di: number, dl: number, dj: number) => own.has(key(i + di, L + dl, j + dj));
      const ix0 = same(-1, 0, 0) ? 0 : GAP / 2, ix1 = same(1, 0, 0) ? 0 : GAP / 2;
      const iz0 = same(0, 0, -1) ? 0 : GAP / 2, iz1 = same(0, 0, 1) ? 0 : GAP / 2;
      const iy0 = same(0, -1, 0) ? 0 : GAP / 2, iy1 = same(0, 1, 0) ? 0 : GAP / 2;
      const cx = ox + i * s + (ix0 - ix1) / 2, cz = oz + j * s + (iz0 - iz1) / 2;
      at(box(s - ix0 - ix1, s - iy0 - iy1, s - iz0 - iz1, tone, BEV), cx, oy + L * s + iy0, cz, g);
    }
    return g;
  }

  /** A steel strap round a w x d block at height y, bolted at the corners. */
  private strap(w: number, d: number, y: number, cx = 0, parent: THREE.Object3D = this.body): void {
    const h = 0.014, t = 0.006;
    for (const [x, z, sw, sd] of [[0, d / 2 + t / 2, w + 2 * t, t], [0, -d / 2 - t / 2, w + 2 * t, t], [w / 2 + t / 2, 0, t, d], [-w / 2 - t / 2, 0, t, d]]) {
      joint(at(box(sw, h, sd, GEN.trim, 0.002), cx + x, y - h / 2, z, parent));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const bolt = joint(at(cyl(0.006, 0.004, MAT.heavy, 6), cx + sx * (w / 2 + t), y, sz * (d / 2 + t), parent));
      bolt.rotation.z = Math.PI / 2;
    }
  }

  /** Thin machined rim round the top edge of a slab. */
  private rimRect(w: number, d: number, yTop: number, mat: THREE.Material): void {
    for (const [x, z, rw, rd] of [[0, d / 2 - 0.005, w - 0.01, 0.008], [0, -d / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, d - 0.01], [-w / 2 + 0.005, 0, 0.008, d - 0.01]]) {
      joint(at(box(rw, 0.004, rd, mat, 0.0015), x, yTop - 0.001, z, this.body));
    }
  }

  /**
   * Cluster I: a shoulder stack leans on each side of the body. A domino beside the footing, a
   * domino stepped in onto the footing's ledge, then two magazine pods, each with a mini cube that
   * launches as a bomblet. Strapped round and clamped to the body. (Hive adds a second row of pods.)
   */
  private shoulders(y0: number, col: THREE.Color): void {
    const b = this.body;
    for (const sx of [-1, 1]) {
      // layer 0 beside the footing (x 2U..3U), layer 1 stepped in over the footing's ledge (x 1.5U..2.5U)
      this.piece([[0, 0, 0], [0, 0, 1]], sx * 2.5 * U, y0, -0.5 * U, TONES[sx > 0 ? 1 : 2]);
      this.piece([[0, 1, 0], [0, 1, 1]], sx * 2 * U, y0, -0.5 * U, TONES[sx > 0 ? 0 : 1]);
      joint(at(box(0.004, 2 * U - 0.012, 2 * U - 0.014, this.seamMat, 0.001), sx * 2.5 * U, y0 + 0.006, 0, b));
      this.strap(U, 2 * U, y0 + 1.5 * U, sx * 2 * U);
      // magazine pods on top (layer 2)
      for (const sz of [-1, 1]) {
        const pg = at(new THREE.Group(), sx * 2 * U, y0 + 2 * U, sz * 0.5 * U, b);
        const S = U - GAP;
        at(box(S, 0.012, S, GEN.armor, 0.004), 0, GAP / 2, 0, pg);
        for (const ax of [-1, 1]) for (const az of [-1, 1]) joint(at(box(0.016, S - 0.024, 0.016, GEN.trim, 0.003), ax * (S / 2 - 0.008), 0.012 + GAP / 2, az * (S / 2 - 0.008), pg));
        const pm = this.addGlow(col, 0.45, 1.6);
        joint(at(box(S - 0.03, 0.003, S - 0.03, pm, 0.001), 0, 0.012 + GAP / 2, 0, pg));
        const lid = at(new THREE.Group(), 0, S - 0.012 + GAP / 2, 0, pg);
        at(box(S, 0.012, S, GEN.armor, 0.004), 0, 0, 0, lid);
        joint(at(box(S - 0.034, 0.003, S - 0.034, GEN.trim, 0.001), 0, 0.011, 0, lid));
        const atG = at(new THREE.Group(), 0, S / 2, 0, pg);
        const mini = new Tesseract(col, 0.024, 3, 1.3);
        atG.add(mini.group);
        this.pods.push({ lid, mini, at: atG, mat: pm });
      }
      // a heavy clamp plate ties the shoulder to the body across the top
      joint(at(box(0.05, 0.012, 1.2 * U, GEN.trim, 0.003), sx * 1.5 * U, y0 + 3 * U - 0.002, 0, b));
      for (const sz of [-1, 1]) joint(at(cyl(0.007, 0.005, MAT.heavy, 6), sx * 1.5 * U, y0 + 3 * U + 0.009, sz * 0.45 * U, b));
    }
  }

  /**
   * Remote I: a strapped 2x2 column rises from the sealed body (two layers of dominoes, crossed),
   * topped by a cradle: four posts round the tesseract, each carrying a small block that closes
   * in to seal the charge into a cell.
   */
  private column(y0: number, col: THREE.Color): void {
    const b = this.body;
    const cy = this.top;
    this.piece([[0, 0, 0], [1, 0, 0]], -0.5 * U, cy, -0.5 * U, TONES[1]);
    this.piece([[0, 0, 1], [1, 0, 1]], -0.5 * U, cy, -0.5 * U, TONES[2]);
    this.piece([[0, 1, 0], [0, 1, 1]], -0.5 * U, cy, -0.5 * U, TONES[0]);
    this.piece([[1, 1, 0], [1, 1, 1]], -0.5 * U, cy, -0.5 * U, TONES[1]);
    joint(at(box(2 * U - 0.014, 2 * U - 0.012, 0.004, this.seamMat, 0.001), 0, cy + 0.006, 0, b));
    joint(at(box(0.004, 2 * U - 0.012, 2 * U - 0.014, this.seamMat, 0.001), 0, cy + 0.006, 0, b));
    this.strap(2 * U, 2 * U, cy + 0.5 * U);
    this.strap(2 * U, 2 * U, cy + 1.5 * U);
    const ct = cy + 2 * U;
    // cradle: four posts, each a stack of two small blocks, with a lit pad facing the middle
    const q = 0.032, pr = U - q / 2 - 0.004;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      at(box(q, q - 0.002, q, TONES[(sx + sz + 4) % 3], 0.004), sx * pr, ct, sz * pr, b);
      at(box(q, q - 0.002, q, TONES[(sx + 3) % 3], 0.004), sx * pr, ct + q, sz * pr, b);
      const pad = this.addGlow(col, 0.4, 1.8);
      this.padMats.push(pad);
      const p = joint(at(box(0.014, 0.014, 0.003, pad, 0.001), sx * (pr - q / 2) , ct + q * 1.5 - 0.007, sz * pr, b));
      p.rotation.y = Math.PI / 2;
      // the clamp block that rides on top and closes in round the charge
      const home = new THREE.Vector3(sx * pr, ct + 2 * q, sz * pr);
      const shut = new THREE.Vector3(sx * q / 2, ct + 2 * q, sz * q / 2);
      const g = at(new THREE.Group(), home.x, home.y, home.z, b);
      at(box(q - GAP, q - GAP, q - GAP, TONES[2], 0.004), 0, 0, 0, g);
      this.clamps.push({ g, home, shut });
    }
    // the tesseract leaves the vault and sits in the cradle, up in the open
    this.coreY0 = this.coreY1 = ct + 2 * q + q / 2;
    this.coreG.position.set(0, this.coreY0, 0);
    this.core.group.scale.setScalar(0.8);
    void y0;
  }

  private go(p: Phase): void { this.ritual = p; this.pt = 0; }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const target = targets[0] ?? null;
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    this.locks.length = 0;
    if (target) this.locks.push(target);
    this.pt += dt;

    // heartbeat (a soft double beat, well under three per second) while sealed
    const hbx = (t * 0.75) % 1;
    const hb = Math.exp(-(((hbx - 0.05) / 0.07) ** 2)) + 0.55 * Math.exp(-(((hbx - 0.27) / 0.07) ** 2));
    const sealed = 1 - this.lidP;
    this.seamMat.emissiveIntensity += hb * 0.35 * sealed;
    this.floorMat.emissiveIntensity += hb * 0.25 * sealed + this.liftP * 0.8;

    if (this.branch === 'remote') this.animateRemote(dt, target);
    else this.animateRitual(dt, target);

    // the pieces follow the ritual: capstone lifts and slides, the top ring shifts out, the core lifts
    for (const l of this.lids) l.g.position.set(0, U * 0.5 * ease(this.lidP * 2), 0).addScaledVector(l.slide, ease(this.lidP * 2 - 1));
    for (const p of this.topPieces) p.g.position.copy(p.out).multiplyScalar(ease(this.slideP));
    this.coreG.position.y = this.coreY0 + (this.coreY1 - this.coreY0) * ease(this.liftP);
    // a heavy settle after each shot
    this.recoil = Math.max(0, this.recoil - dt * 2.5);
    this.body.position.y = -0.01 * Math.sin(Math.min(1, this.recoil) * Math.PI);

    this.core.xw += dt * this.spin;
    this.core.zw += dt * this.spin * 0.62;
    this.core.tumble += dt * 0.35;
    this.core.update();
    this.core.setOpacity(0.65 + 0.35 * this.alert);

    // Cluster: pod lids lift with the capstone; mini cubes spin up, launch, and regrow after the reseal
    this.refill = Math.min(1, this.refill + dt / 0.8);
    for (const p of this.pods) {
      p.lid.position.y = U - GAP - 0.012 + GAP / 2 + 0.03 * ease(this.lidP * 2);
      p.mini.tumble += dt * (0.8 + this.liftP * 3);
      p.mini.group.scale.setScalar(this.podsEmpty ? 0.001 : ease(this.refill));
      p.mini.update();
      p.mat.emissiveIntensity += this.liftP * 0.8;
    }

    // charges in flight: the main one (and Remote's cell) homes onto the target; bomblets keep their spread
    for (const sh of this.shots) {
      sh.t += dt;
      if (target) sh.to.lerp(target, Math.min(1, dt * 6));
      const u = Math.min(1, sh.t / sh.T);
      const p = sh.from.clone().lerp(sh.to.clone().add(sh.off), u);
      p.y += Math.sin(u * Math.PI) * sh.arc;
      sh.g.position.copy(this.root.worldToLocal(p));
      if (sh.m) { sh.m.xw += dt * 6; sh.m.zw += dt * 4; sh.m.tumble += dt * 3; sh.m.update(); }
      if (!sh.m) sh.g.rotation.y += dt * 3;
      if (u >= 1) {
        this.root.remove(sh.g);
        sh.m?.dispose();
        if (sh.main) this.onFire?.({ from: sh.from, to: sh.to.clone(), kind: 'isolate', color: ROLE.area, tier: this.stage === 'mk1' ? 1 : 2, bomblets: this.branch === 'cluster' ? this.pods.length : 0 });
      }
    }
    this.shots = this.shots.filter((sh) => sh.t < sh.T);
  }

  /** Mk I, Mk II, Cluster: unseal in stages, charge, launch, reseal. */
  private animateRitual(dt: number, target: THREE.Vector3 | null): void {
    const k = (rate: number) => Math.min(1, dt * rate);
    switch (this.ritual) {
      case 'sealed':
        this.lidP = Math.max(0, this.lidP - dt * 3); this.slideP = Math.max(0, this.slideP - dt * 3); this.liftP = Math.max(0, this.liftP - dt * 3);
        this.spin += (0.6 - this.spin) * k(2);
        if (target && this.cooldown <= 0) this.go('unseal');
        break;
      case 'unseal':
        this.lidP = Math.min(1, this.pt / 0.32);
        this.slideP = Math.min(1, Math.max(0, (this.pt - 0.2) / 0.28));
        if (this.pt >= 0.5) this.go('charge');
        break;
      case 'charge':
        this.liftP = Math.min(1, this.pt / 0.4);
        this.spin += (5 - this.spin) * k(3);
        if (this.pt >= 0.55) { if (target) this.launch(target); this.go('hold'); }
        break;
      case 'hold':
        this.spin += (1.5 - this.spin) * k(3);
        if (this.pt >= 0.35) this.go('reseal');
        break;
      case 'reseal':
        this.liftP = Math.max(0, 1 - this.pt / 0.25);
        this.slideP = Math.max(0, 1 - Math.max(0, this.pt - 0.15) / 0.25);
        this.lidP = Math.max(0, 1 - Math.max(0, this.pt - 0.28) / 0.3);
        if (this.pt >= 0.6) { this.go('sealed'); this.podsEmpty = false; this.refill = 0; }
        break;
    }
  }

  private launch(target: THREE.Vector3): void {
    const m = new Tesseract(ROLE.area, 0.03, this.stage === 'mk1' ? 3 : 4, 1.2);
    this.root.add(m.group);
    const from = this.coreG.getWorldPosition(new THREE.Vector3());
    this.shots.push({ g: m.group, m, from, to: target.clone(), off: new THREE.Vector3(), t: 0, T: 0.85, main: true, arc: 0.5 + from.distanceTo(target) * 0.12 });
    this.pods.forEach((p, i) => {
      const bm = new Tesseract(ROLE.area, 0.018, 3, 1.2);
      this.root.add(bm.group);
      const a = (i / this.pods.length) * Math.PI * 2 + Math.PI / 4;
      const pf = p.at.getWorldPosition(new THREE.Vector3());
      this.shots.push({ g: bm.group, m: bm, from: pf, to: target.clone(), off: new THREE.Vector3(Math.sin(a) * 0.32, 0, Math.cos(a) * 0.32), t: 0, T: 0.95, main: false, arc: 0.55 + pf.distanceTo(target) * 0.12 });
    });
    if (this.pods.length) this.podsEmpty = true;
    this.cooldown = 2.2;
    this.recoil = 1;
    this.flash = 0.2;
  }

  /**
   * Remote: the vault stays sealed. Over the reload the tesseract spins up and the pads charge; then
   * the four clamp blocks close round it into a sealed cell, which homes onto its one target. New
   * clamp blocks regrow on the posts.
   */
  private animateRemote(dt: number, target: THREE.Vector3 | null): void {
    this.lidP = 0; this.slideP = 0; this.liftP = 0;
    const charge = target ? 1 - Math.max(0, this.cooldown) / 2.6 : 0;
    this.spin += ((target ? 1 + charge * 3 : 0.6) - this.spin) * Math.min(1, dt * 2);
    for (const m of this.padMats) m.emissiveIntensity += charge * 1.0;
    this.regrow = Math.min(1, this.regrow + dt / 1.2);
    const closing = !!target && this.cooldown <= 0 && this.regrow >= 1;
    this.clampP = closing ? Math.min(1, this.clampP + dt / 0.3) : Math.max(0, this.clampP - dt / 0.3);
    const e = this.clampP * this.clampP * (3 - 2 * this.clampP);
    for (const c of this.clamps) { c.g.position.lerpVectors(c.home, c.shut, e); c.g.scale.setScalar(Math.max(0.001, this.regrow)); }
    if (target && this.clampP >= 1) {
      // the sealed cell leaves for its target
      const cell = new THREE.Group();
      for (const c of this.clamps) { const m = c.g.children[0].clone(); m.position.copy(c.shut).sub(new THREE.Vector3(0, c.shut.y, 0)); cell.add(m); }
      this.root.add(cell);
      const from = this.coreG.getWorldPosition(new THREE.Vector3());
      this.shots.push({ g: cell, m: null, from, to: target.clone(), off: new THREE.Vector3(), t: 0, T: 0.7, main: true, arc: 0.25 + from.distanceTo(target) * 0.06 });
      this.clampP = 0; this.regrow = 0;
      this.cooldown = 2.6;
      this.recoil = 0.6;
      for (const c of this.clamps) c.g.position.copy(c.home);
    }
  }
}
