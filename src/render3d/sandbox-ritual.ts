/**
 * The Sandbox's firing ritual and its held cell, shared by every Sandbox body.
 *
 * The cell is held in place by energy: beams from emitters on the machine to the
 * cell's corners (8 for the Mk I cube, 16 for the tesseract). Closed, the cell is
 * compressed tiny inside the armor; as the machine opens, the emitters move with
 * it and the beams pull the cell open (at Mk II they unfold it from a folded
 * cube into the full tesseract). Then the beams let go: the cell rises free,
 * spins up (the tesseract turning inside out), folds into a compact cell and
 * launches; the machine closes and its beams catch a new cell.
 *
 * Shots: a lobbed arc (Mk I, Mk II, Cluster, plus Cluster's bomblets), or, for
 * Remote, the cell is carried up to a breech and fired in a straight line.
 */
import * as THREE from 'three';
import { ROLE } from './kit';
import { Tower3D, type Stage } from './core';
import { Tesseract } from './tesseract';

type Phase = 'sealed' | 'unseal' | 'charge' | 'carry' | 'fold' | 'reseal';
const UP = new THREE.Vector3(0, 1, 0);

export abstract class SandboxRitual extends Tower3D {
  protected seamMat: THREE.MeshStandardMaterial;
  protected coreG = new THREE.Group();
  protected core!: Tesseract;
  protected coreY0 = 0;
  protected coreY1 = 0;
  protected body = new THREE.Group();
  protected tier: 1 | 2;
  protected branch: 'none' | 'cluster' | 'remote';
  protected apex: boolean;
  /** Remote: fire in a straight line from the breech instead of lobbing. */
  protected straight = false;
  private beams: THREE.Mesh[] = [];
  private beamMat = new THREE.MeshBasicMaterial({ color: ROLE.area.clone().multiplyScalar(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  private emit = Array.from({ length: 16 }, () => new THREE.Vector3());
  private verts = Array.from({ length: 16 }, () => new THREE.Vector3());
  private ritual: Phase = 'sealed';
  private pt = 0;
  private open = 0;
  private liftP = 0;
  private carryP = 0;
  private fold = 0;
  private grow = 1;
  private release = 0;
  private spin = 0.6;
  private recoil = 0;
  private shots: { g: THREE.Object3D; m: Tesseract; from: THREE.Vector3; to: THREE.Vector3; off: THREE.Vector3; t: number; T: number; arc: number; main: boolean; trail: THREE.Mesh | null }[] = [];

  constructor(readonly stage: Exclude<Stage, 'mk3'>) {
    super();
    this.tier = stage === 'mk1' ? 1 : 2;
    this.branch = stage.startsWith('cluster') ? 'cluster' : stage.startsWith('remote') ? 'remote' : 'none';
    this.apex = stage.endsWith('2');
    this.seamMat = this.addGlow(ROLE.area, 0.6, 1.6);
    this.range = this.branch === 'remote' ? 5.5 : 4.5;
    this.root.add(this.body);
  }

  /** Call at the end of the subclass constructor, once coreY0 / coreY1 are set. */
  protected makeCore(): void {
    this.coreG.position.set(0, this.coreY0, 0);
    this.body.add(this.coreG);
    this.core = new Tesseract(ROLE.area, 0.07, this.tier === 1 ? 3 : 4);
    this.coreG.add(this.core.group);
    const bg = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6);
    for (let i = 0; i < (this.tier === 1 ? 8 : 16); i++) {
      const m = new THREE.Mesh(bg, this.beamMat);
      m.renderOrder = 3;
      m.frustumCulled = false;
      this.body.add(m);
      this.beams.push(m);
    }
  }

  /** Pose the body for an open amount (0 sealed, 1 fully open, eased). */
  protected abstract pose(open: number): void;
  /**
   * The held cell for an open amount: fill emit[i] (emitter on the machine) and verts[i] (the
   * cell's corner it holds), in body space, for i in 0..15 indexed like the tesseract's corners
   * (bit 0 = x, bit 1 = y, bit 2 = z, bit 3 = the outer cube; the Mk I cube uses bit 3 set only).
   */
  protected abstract cell(open: number, emit: THREE.Vector3[], verts: THREE.Vector3[]): void;
  /** Remote: where the freed cell is carried before it folds and fires (body space). */
  protected breech(): THREE.Vector3 | null { return null; }
  /** Called every frame with the current target (Remote aims its rail head). */
  protected aim(_target: THREE.Vector3 | null, _dt: number): void {}
  /** Cluster: world points bomblets launch from, with their spread offsets at the target. */
  protected bomblets(): { from: THREE.Vector3; off: THREE.Vector3 }[] { return []; }
  /** Called when the shot leaves (Remote's bolt slams, Cluster's pods empty). */
  protected fired(): void {}
  /** 0..1 progress of the fold just before a launch (Remote drives its bolt from it). */
  protected get folding(): number { return this.fold; }
  /** True while the freed cell is in the air above the machine. */
  protected get loose(): boolean { return this.ritual === 'charge' || this.ritual === 'carry' || this.ritual === 'fold'; }
  /** 0..1 how far the cell has been carried to the breech. */
  protected get carried(): number { return this.carryP; }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const target = targets[0] ?? null;
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    const k = (rate: number) => Math.min(1, dt * rate);
    this.locks.length = 0;
    if (target) this.locks.push(target);
    this.aim(target, dt);
    this.pt += dt;
    switch (this.ritual) {
      case 'sealed':
        this.open = Math.max(0, this.open - dt * 3);
        this.spin += (0.6 - this.spin) * k(2);
        if (target && this.cooldown <= 0 && this.grow >= 1) this.go('unseal');
        break;
      case 'unseal': // the machine opens; its beams pull the cell open with it
        this.open = Math.min(1, this.pt / 0.6);
        if (this.pt >= 0.65) { this.go('charge'); this.release = 0; }
        break;
      case 'charge': // the beams let go; the cell rises free and spins up
        this.release = Math.min(1, this.pt / 0.15);
        this.liftP = Math.min(1, this.pt / 0.5);
        this.spin += (6 - this.spin) * k(3);
        if (this.pt >= 0.6) this.go(this.breech() ? 'carry' : 'fold');
        break;
      case 'carry': // Remote: up to the breech
        this.carryP = Math.min(1, this.pt / 0.4);
        if (this.pt >= 0.45) this.go('fold');
        break;
      case 'fold': // folds into a compact cell and launches
        this.fold = Math.min(1, this.pt / 0.18);
        if (this.fold >= 1) {
          if (target) this.launch(target); else this.cooldown = 0.5;
          this.fold = 0; this.grow = 0; this.liftP = 0; this.carryP = 0;
          this.go('reseal');
        }
        break;
      case 'reseal':
        this.open = Math.max(0, 1 - this.pt / 0.5);
        if (this.pt >= 0.55) { this.go('sealed'); this.recoil = 0.7; }
        break;
    }
    this.grow = Math.min(1, this.grow + dt / 0.9);

    // heartbeat in the seams while sealed (a soft double beat, under three per second)
    const hbx = (t * 0.75) % 1;
    const hb = Math.exp(-(((hbx - 0.05) / 0.07) ** 2)) + 0.55 * Math.exp(-(((hbx - 0.27) / 0.07) ** 2));
    this.seamMat.emissiveIntensity += hb * 0.45 * (1 - this.open) + this.open * 0.5;

    const eo = ease(this.open);
    this.pose(eo);
    this.root.updateMatrixWorld(true);
    this.recoil = Math.max(0, this.recoil - dt * 3);
    this.body.position.y = -0.008 * Math.sin(Math.min(1, this.recoil) * Math.PI);

    this.core.xw += dt * this.spin;
    this.core.zw += dt * this.spin * 0.62;
    this.core.tumble += dt * (0.35 + this.liftP * 1.5);
    if (!this.loose) {
      // held: the cell's corners sit where the beams hold them (a new cell grows into them after a shot)
      this.cell(eo, this.emit, this.verts);
      const g = ease(this.grow);
      const c = new THREE.Vector3(0, this.coreY0, 0);
      const local = this.verts.map((v) => v.clone().sub(c).multiplyScalar(g));
      this.coreG.position.copy(c);
      this.coreG.scale.setScalar(1);
      this.core.holdAt(local);
      this.beamMat.opacity = 0.75 * Math.min(1, eo * 4) * g;
      this.beams.forEach((m, i) => this.spanBeam(m, this.emit[this.tier === 1 ? i + 8 : i], this.verts[this.tier === 1 ? i + 8 : i]));
    } else {
      // free: it rises, spins up (turning inside out), may be carried to the breech, then folds
      this.beamMat.opacity = 0.75 * (1 - this.release);
      const up = new THREE.Vector3(0, this.coreY0 + (this.coreY1 - this.coreY0) * ease(this.liftP), 0);
      const br = this.breech();
      if (br) up.lerp(br, ease(this.carryP));
      this.coreG.position.copy(up);
      this.core.unfold = 1;
      this.coreG.scale.setScalar(Math.max(0.001, 0.8 + 0.2 * this.liftP - 0.6 * ease(this.fold)));
      this.core.update();
    }
    this.core.setOpacity(0.75 + 0.25 * this.alert);

    for (const sh of this.shots) {
      sh.t += dt;
      if (target && sh.main) sh.to.lerp(target, Math.min(1, dt * 8));
      const u = Math.min(1, sh.t / sh.T);
      const p = sh.from.clone().lerp(sh.to.clone().add(sh.off), u);
      p.y += Math.sin(u * Math.PI) * sh.arc;
      sh.g.position.copy(this.root.worldToLocal(p));
      sh.m.xw += dt * 6; sh.m.zw += dt * 4; sh.m.tumble += dt * 3; sh.m.update();
      if (sh.trail) { // the straight shot leaves a brief streak behind it
        const a = this.root.worldToLocal(sh.from.clone()), b = sh.g.position;
        this.spanBeam(sh.trail, a, b);
        (sh.trail.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - u * 0.6);
      }
      if (u >= 1) {
        this.root.remove(sh.g); sh.m.dispose();
        if (sh.trail) { this.root.remove(sh.trail); (sh.trail.material as THREE.Material).dispose(); }
        if (sh.main) this.onFire?.({ from: sh.from, to: sh.to.clone(), kind: 'isolate', color: ROLE.area, tier: this.tier, bomblets: this.branch === 'cluster' ? (this.apex ? 8 : 4) : 0 });
      }
    }
    this.shots = this.shots.filter((sh) => sh.t < sh.T);
  }

  private spanBeam(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const d = new THREE.Vector3().subVectors(b, a);
    const l = d.length();
    m.visible = l > 0.002;
    if (!m.visible) return;
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / l));
    m.scale.set(1, l, 1);
  }

  private go(p: Phase): void { this.ritual = p; this.pt = 0; }

  private launch(target: THREE.Vector3): void {
    const m = new Tesseract(ROLE.area, 0.03, this.tier === 1 ? 3 : 4, 1.2);
    this.root.add(m.group);
    const from = this.coreG.getWorldPosition(new THREE.Vector3());
    if (this.straight) {
      const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 6), new THREE.MeshBasicMaterial({ color: ROLE.area.clone().multiplyScalar(1.8), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      trail.renderOrder = 3;
      this.root.add(trail);
      this.shots.push({ g: m.group, m, from, to: target.clone(), off: new THREE.Vector3(), t: 0, T: Math.max(0.12, from.distanceTo(target) / 7), arc: 0, main: true, trail });
    } else {
      this.shots.push({ g: m.group, m, from, to: target.clone(), off: new THREE.Vector3(), t: 0, T: 0.85, arc: 0.5 + from.distanceTo(target) * 0.12, main: true, trail: null });
      for (const bl of this.bomblets()) {
        const bm = new Tesseract(ROLE.area, 0.018, 3, 1.2);
        this.root.add(bm.group);
        this.shots.push({ g: bm.group, m: bm, from: bl.from, to: target.clone(), off: bl.off, t: 0, T: 0.95, arc: 0.55 + bl.from.distanceTo(target) * 0.12, main: false, trail: null });
      }
    }
    this.fired();
    this.cooldown = this.branch === 'remote' ? 2.6 : 2.2;
    this.flash = 0.2;
  }
}
