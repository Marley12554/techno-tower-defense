/**
 * The Sandbox's firing ritual, shared by its body concepts so they compare fairly:
 * sealed (a heartbeat glows in the seams) > unseal (the body opens: each concept
 * poses itself from `open`) > charge (the cell rises out and spins up, the
 * tesseract turning inside out) > hold (it folds into a compact cell and
 * launches; it homes in flight) > reseal (the body closes, a new cell grows).
 */
import * as THREE from 'three';
import { ROLE } from '../kit';
import { Tower3D, type Stage } from '../core';
import { Tesseract } from '../tesseract';

type Phase = 'sealed' | 'unseal' | 'charge' | 'hold' | 'reseal';

export abstract class SandboxRitual extends Tower3D {
  protected seamMat: THREE.MeshStandardMaterial;
  protected coreG = new THREE.Group();
  protected core!: Tesseract;
  protected coreY0 = 0;
  protected coreY1 = 0;
  protected body = new THREE.Group();
  protected tier: 1 | 2;
  private ritual: Phase = 'sealed';
  private pt = 0;
  private open = 0;
  private liftP = 0;
  private fold = 0;
  private grow = 1;
  private spin = 0.6;
  private recoil = 0;
  private shots: { m: Tesseract; from: THREE.Vector3; to: THREE.Vector3; t: number; T: number; arc: number }[] = [];

  constructor(readonly stage: Exclude<Stage, 'mk3'>) {
    super();
    this.tier = stage === 'mk1' ? 1 : 2;
    this.seamMat = this.addGlow(ROLE.area, 0.6, 1.6);
    this.range = stage.startsWith('remote') ? 5.5 : 4.5;
    this.root.add(this.body);
  }

  /** Call at the end of the subclass constructor, once coreY0 / coreY1 are set. */
  protected makeCore(): void {
    at(this.coreG, this.coreY0);
    this.body.add(this.coreG);
    this.core = new Tesseract(ROLE.area, 0.07, this.tier === 1 ? 3 : 4);
    this.coreG.add(this.core.group);
  }

  /** Pose the body: open goes 0 (sealed) to 1 (fully open), already eased. */
  protected abstract pose(open: number): void;

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const target = targets[0] ?? null;
    const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
    const k = (rate: number) => Math.min(1, dt * rate);
    this.locks.length = 0;
    if (target) this.locks.push(target);
    this.pt += dt;
    switch (this.ritual) {
      case 'sealed':
        this.open = Math.max(0, this.open - dt * 3);
        this.liftP = Math.max(0, this.liftP - dt * 3);
        this.spin += (0.6 - this.spin) * k(2);
        if (target && this.cooldown <= 0 && this.grow >= 1) this.go('unseal');
        break;
      case 'unseal':
        this.open = Math.min(1, this.pt / 0.5);
        if (this.pt >= 0.55) this.go('charge');
        break;
      case 'charge':
        this.liftP = Math.min(1, this.pt / 0.5);
        this.spin += (6 - this.spin) * k(3);
        if (this.pt >= 0.65) { this.fold = 0.001; this.go('hold'); }
        break;
      case 'hold':
        if (this.fold > 0) {
          this.fold = Math.min(1, this.fold + dt / 0.15);
          if (this.fold >= 1) { if (target) this.launch(target); else this.cooldown = 0.5; this.fold = 0; this.grow = 0; }
        }
        if (this.pt >= 0.4) this.go('reseal');
        break;
      case 'reseal':
        this.open = Math.max(0, 1 - this.pt / 0.45);
        this.liftP = 0;
        if (this.pt >= 0.5) { this.go('sealed'); this.recoil = 0.7; }
        break;
    }
    this.grow = Math.min(1, this.grow + dt / 0.9);

    // heartbeat in the seams while sealed (a soft double beat, under three per second)
    const hbx = (t * 0.75) % 1;
    const hb = Math.exp(-(((hbx - 0.05) / 0.07) ** 2)) + 0.55 * Math.exp(-(((hbx - 0.27) / 0.07) ** 2));
    this.seamMat.emissiveIntensity += hb * 0.45 * (1 - this.open) + this.open * 0.5;

    this.pose(ease(this.open));
    this.coreG.position.y = this.coreY0 + (this.coreY1 - this.coreY0) * ease(this.liftP);
    const s = this.grow < 1 ? ease(this.grow) : this.fold > 0 ? 1 - 0.65 * ease(this.fold) : 1 + 0.12 * this.liftP;
    this.coreG.scale.setScalar(Math.max(0.001, s));
    // a heavy settle when it slams shut
    this.recoil = Math.max(0, this.recoil - dt * 3);
    this.body.position.y = -0.008 * Math.sin(Math.min(1, this.recoil) * Math.PI);

    this.core.xw += dt * this.spin;
    this.core.zw += dt * this.spin * 0.62;
    this.core.tumble += dt * (0.35 + this.liftP * 1.5);
    this.core.update();
    this.core.setOpacity(0.75 + 0.25 * this.alert);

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
        this.onFire?.({ from: sh.from, to: sh.to.clone(), kind: 'isolate', color: ROLE.area, tier: this.tier, bomblets: 0 });
      }
    }
    this.shots = this.shots.filter((sh) => sh.t < sh.T);
  }

  private go(p: Phase): void { this.ritual = p; this.pt = 0; }

  private launch(target: THREE.Vector3): void {
    const m = new Tesseract(ROLE.area, 0.03, this.tier === 1 ? 3 : 4, 1.2);
    this.root.add(m.group);
    const from = this.coreG.getWorldPosition(new THREE.Vector3());
    this.shots.push({ m, from, to: target.clone(), t: 0, T: 0.85, arc: 0.5 + from.distanceTo(target) * 0.12 });
    this.cooldown = 2.2;
    this.flash = 0.2;
  }
}

function at(o: THREE.Object3D, y: number): void { o.position.set(0, y, 0); }
