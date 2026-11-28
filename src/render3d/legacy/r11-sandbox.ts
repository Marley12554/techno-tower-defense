/**
 * Sandbox (round 11): a vault built from interlocking tetromino blocks around a
 * containment chamber holding a tesseract. Guarded and ritualistic: sealed with a
 * heartbeat glowing through the seams between the pieces; to fire, the pieces
 * shift apart in stages like a Tetris stack, the core lifts and spins up, the
 * charge launches, and the vault reseals.
 *
 * Four tiers per path: Mk I CELL > Mk II VAULT > (Cluster I or Remote I) > (Cluster
 * II or Remote II). Branch I is the third tier, so it must read as strongly as the
 * other towers' Mk III, and the two branches must not share a silhouette:
 * - Mk II VAULT: compact. Wider plinth, 4 braced I-piece pillars level with the
 *   vault, the lid splits in two, the Mk I cube becomes a tesseract (3D to 4D).
 * - CLUSTER I: wide. An outrigger arm cantilevers out of each pillar's top cell,
 *   knee-braced, carrying a containment pod with a mini cube, fed by a lit rail
 *   from the vault. Pods open with the lid and each launches a bomblet.
 *   (Cluster II HIVE stacks a second pod on each arm: 8 bomblets.)
 * - REMOTE I: tall. Every pillar telescopes up three cells; beams of tetromino
 *   cells tie the tops into a crown whose four emitter arms hold the tesseract up
 *   in the open. The vault stays sealed as the power base; the tesseract charges
 *   and beams the cage onto the target. Nothing turns to aim.
 *   (Remote II UPLINK turns the frame into a lattice carrying a dish round it.)
 */
import * as THREE from 'three';
import { GEN, MAT, ROLE, at, box, joint, strut } from '../kit';
import { Tower3D, type Stage } from '../core';
import { Tesseract } from '../tesseract';

const U = 0.068; // one tetromino cell
const GAP = 0.0065; // inset on faces that border another piece (where the light leaks through)
const TONES = [
  new THREE.MeshStandardMaterial({ color: '#56616e', metalness: 0.55, roughness: 0.32 }),
  new THREE.MeshStandardMaterial({ color: '#333b45', metalness: 0.5, roughness: 0.4 }),
  new THREE.MeshStandardMaterial({ color: '#77828f', metalness: 0.6, roughness: 0.3 }),
];
/** Perimeter of a 4x4 layer, clockwise from the back-left corner. */
const RING: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];
const LAYER_OFFSET = [0, 2, 1];

type Phase = 'sealed' | 'unseal' | 'charge' | 'hold' | 'reseal';
interface Piece { g: THREE.Group; out: THREE.Vector3 }

export class SandboxR11 extends Tower3D {
  private branch: 'none' | 'cluster' | 'remote';
  private seamMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;
  private topPieces: Piece[] = [];
  private lids: { g: THREE.Group; lift: THREE.Vector3; slide: THREE.Vector3 }[] = [];
  private coreG = new THREE.Group();
  private core: Tesseract;
  private coreY0 = 0;
  private coreY1 = 0;
  private pods: Tesseract[] = [];
  private podMats: THREE.MeshStandardMaterial[] = [];
  private podLids: THREE.Group[] = [];
  private podCenters: THREE.Object3D[] = [];
  private padMats: THREE.MeshStandardMaterial[] = [];
  private relayTip = new THREE.Object3D();
  private beam: THREE.Mesh | null = null;
  private ritual: Phase = 'sealed';
  private pt = 0;
  private lidP = 0;
  private slideP = 0;
  private liftP = 0;
  private spin = 0.6;
  private recoil = 0;
  private shots: { m: Tesseract; from: THREE.Vector3; to: THREE.Vector3; off: THREE.Vector3; t: number; T: number; main: boolean }[] = [];
  private beamT = 0;
  private aim = new THREE.Vector3();
  private body = new THREE.Group();

  constructor(readonly stage: Exclude<Stage, 'mk3'>) {
    super();
    const col = ROLE.area, r = this.root;
    const T = stage === 'mk1' ? 1 : 2;
    this.branch = stage.startsWith('cluster') ? 'cluster' : stage.startsWith('remote') ? 'remote' : 'none';
    this.seamMat = this.addGlow(col, 0.35, 1.2);
    this.floorMat = this.addGlow(col, 0.4, 1.6);
    const inlay = this.addGlow(col, 0.3, 1.0);
    this.base(col, T === 1 ? 0.5 : 0.65, T === 1 ? 0.28 : 0.36);
    this.range = this.branch === 'remote' ? 5.5 : 4.5;
    r.add(this.body);
    const b = this.body;

    /* ------------------------------------------------------------- plinth */
    let y = 0;
    if (T === 2) {
      at(box(0.5, 0.03, 0.5, GEN.gunmetalDark, 0.008), 0, 0, 0, b);
      this.rimSquare(0.5, 0.03, GEN.trim);
      y = 0.03;
    }
    at(box(0.34, 0.035, 0.34, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rimSquare(0.34, y + 0.035, GEN.trim);
    joint(at(box(0.343, 0.005, 0.343, inlay, 0.002), 0, y + 0.012, 0, b)); // inlaid light
    y += 0.035;
    const floor = y;
    joint(at(box(2 * U - 0.01, 0.003, 2 * U - 0.01, this.floorMat, 0.001), 0, floor, 0, b)); // chamber floor glows

    /* ------------------------------------------------------ tetromino walls */
    const owner = new Map<string, number>();
    const pieces: [number, number, number][][] = [];
    for (let L = 0; L < 3; L++) {
      for (let p = 0; p < 3; p++) {
        const cells: [number, number, number][] = [];
        for (let k = 0; k < 4; k++) { const [i, j] = RING[(LAYER_OFFSET[L] + p * 4 + k) % 12]; cells.push([i, L, j]); }
        pieces.push(cells);
      }
    }
    // lid: one O piece at Mk I, two dominoes from Mk II
    const lidCells: [number, number, number][] = [[1, 2, 1], [2, 2, 1], [1, 2, 2], [2, 2, 2]];
    if (T === 1) pieces.push(lidCells);
    else { pieces.push([lidCells[0], lidCells[2]]); pieces.push([lidCells[1], lidCells[3]]); }
    pieces.forEach((cells, id) => cells.forEach(([i, L, j]) => owner.set(`${i},${L},${j}`, id)));
    // light behind the walls, seen only through the seams between pieces
    for (const [sx, sz, w, d] of [[0, -1, 4, 0], [0, 1, 4, 0], [-1, 0, 0, 4], [1, 0, 0, 4]] as const) {
      joint(at(box(w ? w * U - 0.01 : 0.004, 3 * U - 0.006, d ? d * U - 0.01 : 0.004, this.seamMat, 0.001), sx * 1.5 * U, floor + 0.003, sz * 1.5 * U, b));
    }
    const nLid = T === 1 ? 1 : 2;
    pieces.forEach((cells, id) => {
      const g = at(new THREE.Group(), 0, 0, 0, b);
      const tone = TONES[id % 3];
      for (const [i, L, j] of cells) {
        const same = (di: number, dl: number, dj: number) => owner.get(`${i + di},${L + dl},${j + dj}`) === id;
        const ix0 = same(-1, 0, 0) ? 0 : GAP, ix1 = same(1, 0, 0) ? 0 : GAP;
        const iz0 = same(0, 0, -1) ? 0 : GAP, iz1 = same(0, 0, 1) ? 0 : GAP;
        const iy0 = same(0, -1, 0) ? 0 : GAP * 0.5, iy1 = same(0, 1, 0) ? 0 : GAP * 0.5;
        const cx = (i - 1.5) * U + (ix0 - ix1) / 2, cz = (j - 1.5) * U + (iz0 - iz1) / 2;
        // tiny bevel so cells of one piece merge into one shape; the gaps between pieces carry the light
        at(box(U - ix0 - ix1, U - iy0 - iy1, U - iz0 - iz1, tone, 0.0012), cx, floor + L * U + iy0, cz, g);
      }
      const c = cells.reduce((a, [i, , j]) => a.add(new THREE.Vector3((i - 1.5) * U, 0, (j - 1.5) * U)), new THREE.Vector3()).multiplyScalar(1 / cells.length);
      const isLid = id >= pieces.length - nLid;
      // the lid lifts clear of the top layer first, then slides aside (back at Mk I; the two halves part at Mk II)
      if (isLid) this.lids.push({ g, lift: new THREE.Vector3(0, U + 0.004, 0), slide: T === 1 ? new THREE.Vector3(0, 0, -U * 2.05) : new THREE.Vector3(Math.sign(c.x) * U * 1.05, 0, 0) });
      else if (cells[0][1] === 2) this.topPieces.push({ g, out: c.setY(0).normalize().multiplyScalar(0.03) });
    });
    const top = floor + 3 * U;

    /* --------------------------------------------------------------- core */
    this.coreY0 = floor + U;
    this.coreY1 = top + 0.075;
    at(this.coreG, 0, this.coreY0, 0, b);
    this.core = new Tesseract(col, T === 1 ? 0.07 : 0.05, T === 1 ? 3 : 4);
    this.coreG.add(this.core.group);

    /* ----------------------------------------------------------- pillars */
    if (T === 2) {
      const P = 0.06, PR = 0.205;
      const ptop = floor - 0.034 + 4 * P;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        for (let k = 0; k < 4; k++) at(box(P - 0.002, P - 0.002, P - 0.002, TONES[(k + (sx > 0 ? 1 : 0)) % 3], 0.004), sx * PR, floor - 0.035 + 0.001 + k * P, sz * PR, b);
        // seams of light on the two outer faces
        joint(at(box(0.004, 4 * P - 0.02, 0.012, this.seamMat, 0.0015), sx * (PR + P / 2 - 0.0005), floor - 0.025, sz * PR, b));
        joint(at(box(0.012, 4 * P - 0.02, 0.004, this.seamMat, 0.0015), sx * PR, floor - 0.025, sz * (PR + P / 2 - 0.0005), b));
        // brace to the vault corner
        const br = joint(at(box(0.07, 0.022, 0.026, GEN.armor, 0.004), sx * (PR - 0.045), floor + 1.4 * U, sz * (PR - 0.045), b));
        br.rotation.y = Math.atan2(-sz, sx); // long axis along the diagonal
        if (this.branch === 'cluster') this.outrigger(sx, sz, PR, P, ptop, top, col);
        if (this.branch === 'remote') this.mastExtension(sx, sz, PR, P, ptop);
      }
      if (this.branch === 'remote') this.crown(PR, ptop, col);
    }
  }

  /**
   * Cluster I: an outrigger arm (a horizontal I-piece) cantilevers out from each pillar's
   * top cell, knee-braced, carrying a containment pod with a mini cube that becomes a
   * bomblet. The tower spreads wide instead of tall. (Cluster II stacks a second pod.)
   */
  private outrigger(sx: number, sz: number, PR: number, P: number, ptop: number, top: number, col: THREE.Color): void {
    const b = this.body, c = 0.05, along = new THREE.Vector3(sx, 0, sz).normalize();
    const g = at(new THREE.Group(), sx * PR, 0, sz * PR, b);
    g.rotation.y = Math.atan2(sx, sz); // local +Z points out along the diagonal
    const armY = ptop - P + 0.008;
    for (let k = 0; k < 2; k++) (k === 0 ? joint : <T>(o: T) => o)(at(box(c - 0.002, c - 0.002, c - 0.002, TONES[(k + 2) % 3], 0.004), 0, armY, P / 2 * Math.SQRT2 - 0.012 + c / 2 + k * c, g)); // the first cell sockets into the pillar
    joint(at(box(0.004, 0.006, 2 * c - 0.01, this.seamMat, 0.0015), 0, armY + c - 0.004, P / 2 * Math.SQRT2 - 0.012 + c, g)); // seam along the arm's top
    const podZ = P / 2 * Math.SQRT2 - 0.012 + 2 * c + 0.045;
    const S = 0.096, podY = armY - 0.022;
    const pod = at(new THREE.Group(), 0, podY, podZ, g);
    at(box(S, 0.012, S, GEN.armor, 0.004), 0, 0, 0, pod);
    for (const ax of [-1, 1]) for (const az of [-1, 1]) joint(at(box(0.015, S - 0.022, 0.015, GEN.trim, 0.003), ax * (S / 2 - 0.0075), 0.012, az * (S / 2 - 0.0075), pod));
    const pm = this.addGlow(col, 0.45, 1.6);
    this.podMats.push(pm);
    joint(at(box(S - 0.026, 0.003, S - 0.026, pm, 0.001), 0, 0.0115, 0, pod)); // pod floor glows
    const lid = at(new THREE.Group(), 0, S - 0.01, 0, pod);
    at(box(S, 0.01, S, GEN.armor, 0.004), 0, 0, 0, lid);
    joint(at(box(S - 0.03, 0.003, S - 0.03, GEN.trim, 0.001), 0, 0.009, 0, lid));
    this.podLids.push(lid);
    const mini = at(new THREE.Group(), 0, S / 2, 0, pod);
    const m = new Tesseract(col, 0.028, 3, 1.3);
    mini.add(m.group);
    this.pods.push(m);
    this.podCenters.push(mini);
    // knee brace from the pillar's second cell up under the pod
    g.add(joint(strut(new THREE.Vector3(0, ptop - 3 * P + 0.02, P / 2 * Math.SQRT2 - 0.01), new THREE.Vector3(0, podY + 0.004, podZ - S / 2 + 0.01), 0.008, GEN.armor)));
    // lit feed rail from the vault's top corner out to the pod
    const a = new THREE.Vector3(Math.sign(sx) * 1.6 * U, top - 0.012, Math.sign(sz) * 1.6 * U);
    const e = new THREE.Vector3(sx * PR, 0, sz * PR).addScaledVector(along, podZ - S / 2).setY(podY + S * 0.55);
    b.add(joint(strut(a, e, 0.005, pm)));
    b.add(joint(strut(a, e, 0.0085, MAT.glass)));
  }

  /** Remote I: every pillar telescopes up three narrower cells (height = range), with a lit conduit. */
  private mastExtension(sx: number, sz: number, PR: number, P: number, ptop: number): void {
    const b = this.body, Q = P * 0.82;
    joint(at(box(P + 0.006, 0.01, P + 0.006, GEN.trim, 0.003), sx * PR, ptop - 0.004, sz * PR, b)); // telescoping collar
    for (let k = 0; k < 3; k++) at(box(Q - 0.002, Q - 0.002, Q - 0.002, TONES[(k + (sz > 0 ? 2 : 0)) % 3], 0.004), sx * PR, ptop + 0.006 + k * Q, sz * PR, b);
    joint(at(box(0.004, 3 * Q - 0.014, 0.01, this.seamMat, 0.0015), sx * (PR + Q / 2 - 0.0005), ptop + 0.012, sz * PR, b));
    joint(at(box(0.01, 3 * Q - 0.014, 0.004, this.seamMat, 0.0015), sx * PR, ptop + 0.012, sz * (PR + Q / 2 - 0.0005), b));
  }

  /**
   * Remote I crown: four beams of tetromino cells tie the pillar tops into a square frame;
   * an arm from each beam's middle ends in an emitter pad, and the four pads hold the
   * tesseract up here in the open, moved out of the vault: from up high it locks on and
   * beams the containment cage onto the target. (Remote II turns the frame into a lattice
   * carrying a dish around it.)
   */
  private crown(PR: number, ptop: number, col: THREE.Color): void {
    const b = this.body, Q = 0.06 * 0.82;
    const y = ptop + 0.006 + 3 * Q;
    const span = 2 * PR - Q, cell = span / 6, h = 0.036;
    for (let side = 0; side < 4; side++) {
      const g = at(new THREE.Group(), 0, y, 0, b);
      g.rotation.y = (side * Math.PI) / 2;
      for (let piece = 0; piece < 2; piece++) {
        const tone = TONES[(side + piece) % 3];
        for (let k = 0; k < 3; k++) {
          const i = piece * 3 + k;
          const i0 = k === 0 ? 0.004 : 0, i1 = k === 2 ? 0.004 : 0; // gaps only between pieces
          at(box(cell - i0 - i1, h, h, tone, 0.0012), -span / 2 + (i + 0.5) * cell + (i0 - i1) / 2, 0, PR, g);
        }
      }
      joint(at(box(span - 0.01, h - 0.008, 0.004, this.seamMat, 0.001), 0, 0.004, PR, g)); // light behind the beam's seams
      // arm in from the beam's middle to an emitter pad facing the tesseract
      const armL = PR - h / 2 - 0.075;
      joint(at(box(0.024, 0.02, armL, GEN.armor, 0.004), 0, 0.008, PR - h / 2 - armL / 2, g));
      joint(at(box(0.03, 0.03, 0.01, GEN.trim, 0.003), 0, 0.003, 0.075, g));
      const pad = this.addGlow(col, 0.4, 2.0);
      this.padMats.push(pad);
      joint(at(box(0.02, 0.02, 0.004, pad, 0.0015), 0, 0.008, 0.0695, g));
    }
    // corner caps where the beams meet the pillars
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) at(box(Q + 0.004, h + 0.008, Q + 0.004, GEN.armor, 0.005), sx * PR, y - 0.004, sz * PR, b);
    // the tesseract leaves the vault and is held in the crown
    this.coreY0 = this.coreY1 = y + 0.018;
    this.coreG.position.set(0, this.coreY0, 0);
    at(this.relayTip, 0, 0, 0, this.coreG);
    const bg = new THREE.CylinderGeometry(0.006, 0.006, 1, 6); bg.translate(0, 0.5, 0);
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.beam.visible = false;
    this.root.add(this.beam);
  }

  /** Thin machined rim around the top edge of a square slab. */
  private rimSquare(w: number, yTop: number, mat: THREE.Material): void {
    for (const [x, z, rw, rd] of [[0, w / 2 - 0.005, w - 0.01, 0.008], [0, -w / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, w - 0.01], [-w / 2 + 0.005, 0, 0.008, w - 0.01]]) {
      joint(at(box(rw, 0.004, rd, mat, 0.0015), x, yTop - 0.001, z, this.body));
    }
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

    // pieces follow the ritual: lid first, then the top layer shifts out, then the core lifts
    for (const l of this.lids) l.g.position.copy(l.lift).multiplyScalar(ease(this.lidP * 2)).addScaledVector(l.slide, ease(this.lidP * 2 - 1));
    for (const p of this.topPieces) p.g.position.copy(p.out).multiplyScalar(ease(this.slideP));
    this.coreG.position.y = this.coreY0 + (this.coreY1 - this.coreY0) * ease(this.liftP);
    this.recoil = Math.max(0, this.recoil - dt * 3);
    this.body.position.y = -0.012 * Math.sin(Math.min(1, this.recoil) * Math.PI);

    // the core turns through 4D; it spins up while charging
    this.core.xw += dt * this.spin;
    this.core.zw += dt * this.spin * 0.62;
    this.core.tumble += dt * 0.35;
    this.core.update();
    this.core.setOpacity(0.65 + 0.35 * this.alert);
    for (const l of this.podLids) l.position.y = 0.086 + 0.035 * ease(this.lidP * 2);
    for (const p of this.pods) { p.tumble += dt * (0.8 + this.liftP * 3); p.update(); p.group.visible = !this.podsEmpty; }
    for (const m of this.podMats) m.emissiveIntensity += this.liftP * 0.8;

    // charges in flight (the main one homes; bomblets keep their spread round it)
    for (const sh of this.shots) {
      sh.t += dt;
      if (target) sh.to.lerp(target, Math.min(1, dt * 4));
      const u = Math.min(1, sh.t / sh.T);
      const p = sh.from.clone().lerp(sh.to.clone().add(sh.off), u);
      p.y += Math.sin(u * Math.PI) * (0.5 + sh.from.distanceTo(sh.to) * 0.12);
      sh.m.group.position.copy(this.root.worldToLocal(p));
      sh.m.xw += dt * 6; sh.m.zw += dt * 4; sh.m.tumble += dt * 3; sh.m.update();
      if (u >= 1) {
        this.root.remove(sh.m.group); sh.m.dispose();
        if (sh.main) this.onFire?.({ from: sh.from, to: sh.to.clone(), kind: 'isolate', color: ROLE.area, tier: this.stage === 'mk1' ? 1 : 2, bomblets: this.branch === 'cluster' ? 4 : 0 });
      }
    }
    this.shots = this.shots.filter((sh) => sh.t < sh.T);
  }

  /** Cell, Vault, Cluster: unseal in stages, charge, launch, reseal. */
  private animateRitual(dt: number, target: THREE.Vector3 | null): void {
    const k = (rate: number) => Math.min(1, dt * rate);
    switch (this.ritual) {
      case 'sealed':
        this.lidP = Math.max(0, this.lidP - dt * 3); this.slideP = Math.max(0, this.slideP - dt * 3); this.liftP = Math.max(0, this.liftP - dt * 3);
        this.spin += (0.6 - this.spin) * k(2);
        if (target && this.cooldown <= 0) this.go('unseal');
        break;
      case 'unseal':
        this.lidP = Math.min(1, this.pt / 0.28);
        this.slideP = Math.min(1, Math.max(0, (this.pt - 0.18) / 0.25));
        if (this.pt >= 0.45) this.go('charge');
        break;
      case 'charge':
        this.liftP = Math.min(1, this.pt / 0.4);
        this.spin += (5 - this.spin) * k(3);
        if (this.pt >= 0.55) {
          if (target) this.launch(target);
          this.go('hold');
        }
        break;
      case 'hold':
        this.spin += (1.5 - this.spin) * k(3);
        if (this.pt >= 0.35) this.go('reseal');
        break;
      case 'reseal':
        this.liftP = Math.max(0, 1 - this.pt / 0.25);
        this.slideP = Math.max(0, 1 - Math.max(0, this.pt - 0.15) / 0.22);
        this.lidP = Math.max(0, 1 - Math.max(0, this.pt - 0.25) / 0.25);
        if (this.pt >= 0.55) { this.go('sealed'); this.podsEmpty = false; }
        break;
    }
  }

  private podsEmpty = false;
  private launch(target: THREE.Vector3): void {
    const m = new Tesseract(ROLE.area, 0.03, this.stage === 'mk1' ? 3 : 4, 1.2);
    this.root.add(m.group);
    const from = this.coreG.getWorldPosition(new THREE.Vector3());
    this.shots.push({ m, from, to: target.clone(), off: new THREE.Vector3(), t: 0, T: 0.85, main: true });
    this.podCenters.forEach((c, i) => {
      const bm = new Tesseract(ROLE.area, 0.018, 3, 1.2);
      this.root.add(bm.group);
      const a = (i / this.podCenters.length) * Math.PI * 2 + Math.PI / 4;
      this.shots.push({ m: bm, from: c.getWorldPosition(new THREE.Vector3()), to: target.clone(), off: new THREE.Vector3(Math.sin(a) * 0.32, 0, Math.cos(a) * 0.32), t: 0, T: 0.95, main: false });
    });
    if (this.podCenters.length) this.podsEmpty = true;
    this.cooldown = 2.2;
    this.recoil = 1;
    this.flash = 0.25;
  }

  /** Remote: the vault stays sealed; the tesseract in the crown charges over the reload and beams the cage onto the target. */
  private animateRemote(dt: number, target: THREE.Vector3 | null): void {
    this.lidP = 0; this.slideP = 0; this.liftP = 0;
    const charge = target ? 1 - Math.max(0, this.cooldown) / 2.2 : 0;
    this.spin += ((target ? 1 + charge * 3 : 0.6) - this.spin) * Math.min(1, dt * 2);
    for (const m of this.padMats) m.emissiveIntensity += charge * 1.2;
    if (!this.beam) return;
    if (target) {
      this.aim.copy(target);
      if (this.cooldown <= 0) {
        this.cooldown = 2.2;
        this.beamT = 1;
        this.flash = 0.2;
        this.onFire?.({ from: this.relayTip.getWorldPosition(new THREE.Vector3()), to: target.clone(), kind: 'isolate', color: ROLE.area, tier: 2, bomblets: 0 });
      }
    }
    // one slow pulse per shot: the beam fades out over about half a second
    this.beamT = Math.max(0, this.beamT - dt * 2.2);
    const bm = this.beam.material as THREE.MeshBasicMaterial;
    bm.opacity = 0.7 * this.beamT;
    this.beam.visible = this.beamT > 0.01;
    if (this.beam.visible) {
      const a = this.root.worldToLocal(this.relayTip.getWorldPosition(new THREE.Vector3()));
      const b = this.root.worldToLocal(this.aim.clone());
      const d = b.clone().sub(a);
      this.beam.position.copy(a);
      this.beam.scale.set(1 + (1 - this.beamT) * 1.5, d.length(), 1 + (1 - this.beamT) * 1.5);
      this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    }
  }
}
