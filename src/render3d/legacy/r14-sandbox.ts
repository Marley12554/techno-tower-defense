/**
 * Sandbox (round 14): a containment prism. The cell (a cube of light at Mk I that
 * matures into a tesseract at Mk II: 3D to 4D) floats fully enclosed in a sealed
 * vessel of dark crystal-glass, clamped between a heavy machined base cap and a
 * locking top cap. Something dangerous, visibly trapped, with no way out.
 *
 * Mk I: one sealed prism holding the cube; glowing edge seams hold the top cap.
 * Mk II: a second, larger prism round the first (a vessel within a vessel, the
 *   same cube-within-a-cube as the tesseract it now holds), a lower stage,
 *   heavier caps with locking collars on the outer edges.
 *
 * Ritual per shot: the latches glow, the hatches of the top cap (each cap at Mk
 * II) swing open on their hinges, the cell rises out and spins up (the tesseract turning
 * inside out), folds into a compact cell and launches (it homes in flight); the
 * caps close and lock, and a new cell grows inside. Guarded, ritualistic.
 *
 * Branches next (once Mk I and Mk II are approved): Cluster = satellite prisms
 * docked round the main one; Remote = the prism raised on a tall launch rail.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, joint } from '../kit';
import { Tower3D, type Stage } from '../core';
import { Tesseract } from '../tesseract';

type Phase = 'sealed' | 'unseal' | 'charge' | 'hold' | 'reseal';

const GLASS = new THREE.MeshStandardMaterial({ color: '#0c2326', metalness: 0.15, roughness: 0.06, transparent: true, opacity: 0.32, depthWrite: false, emissive: new THREE.Color('#0b3b33'), emissiveIntensity: 0.25 });
const GLASS_OUTER = GLASS.clone();
GLASS_OUTER.opacity = 0.2;

export class SandboxR14 extends Tower3D {
  private edgeMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;
  private hubMat: THREE.MeshStandardMaterial;
  private leaves: { g: THREE.Group; slide: THREE.Vector3 }[] = [];
  private coreG = new THREE.Group();
  private core: Tesseract;
  private coreY0 = 0;
  private coreY1 = 0;
  private ritual: Phase = 'sealed';
  private pt = 0;
  private open = 0;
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
    this.edgeMat = this.addGlow(col, 0.7, 2.0);
    this.floorMat = this.addGlow(col, 0.5, 1.6);
    this.hubMat = this.addGlow(col, 0.5, 2.2);
    const inlay = this.addGlow(col, 0.35, 1.1);
    this.base(col, T === 1 ? 0.5 : 0.66, T === 1 ? 0.28 : 0.38);
    this.range = stage.startsWith('remote') ? 5.5 : 4.5;
    r.add(this.body);
    const b = this.body;

    /* ---------------------------------------------------------- base cap */
    let y = 0;
    if (T === 2) {
      at(box(0.54, 0.03, 0.54, GEN.gunmetalDark, 0.01), 0, 0, 0, b);
      this.rim(0.54, 0.03);
      joint(at(box(0.543, 0.004, 0.543, inlay, 0.0015), 0, 0.012, 0, b));
      y = 0.03;
    }
    const BW = T === 1 ? 0.34 : 0.46; // base cap width
    at(box(BW, 0.03, BW, GEN.gunmetal, 0.008), 0, y, 0, b);
    this.rim(BW, y + 0.03);
    y += 0.03;
    at(box(BW - 0.05, 0.03, BW - 0.05, GEN.armor, 0.008), 0, y, 0, b);
    joint(at(box(BW - 0.047, 0.004, BW - 0.047, inlay, 0.0015), 0, y + 0.014, 0, b)); // inlaid line
    y += 0.03;
    const floor = y;

    /* ------------------------------------------------------------ vessels */
    const vessel = (w: number, h: number, mat: THREE.Material, heavy: boolean) => {
      // the socket the vessel seats into
      for (const [x, z, sw, sd] of [[0, w / 2 + 0.006, w + 0.024, 0.012], [0, -w / 2 - 0.006, w + 0.024, 0.012], [w / 2 + 0.006, 0, 0.012, w], [-w / 2 - 0.006, 0, 0.012, w]]) {
        joint(at(box(sw, 0.012, sd, GEN.trim, 0.003), x, floor, z, b));
      }
      // four glass walls (sealed on every side; the caps close top and bottom)
      for (let k = 0; k < 4; k++) {
        const g = at(new THREE.Group(), 0, 0, 0, b);
        g.rotation.y = (k * Math.PI) / 2;
        const m = at(new THREE.Mesh(new THREE.BoxGeometry(w - 0.012, h, 0.004).translate(0, h / 2, 0), mat), 0, floor, w / 2 - 0.002, g);
        m.renderOrder = 2;
      }
      // glowing edge seams: the vessel's corners, which carry the top cap
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        at(box(0.012, h, 0.012, GEN.trim, 0.002), sx * (w / 2 - 0.004), floor, sz * (w / 2 - 0.004), b);
        joint(at(box(0.004, h - 0.01, 0.004, this.edgeMat, 0.001), sx * (w / 2 - 0.009), floor + 0.005, sz * (w / 2 - 0.009), b));
        if (heavy) { // locking collars clamped round the outer vessel's edges
          for (const cy of [0.03, h - 0.05]) joint(at(box(0.026, 0.02, 0.026, GEN.armor, 0.004), sx * (w / 2 - 0.004), floor + cy, sz * (w / 2 - 0.004), b));
        }
      }
    };
    const cap = (w: number, yy: number, thick: number) => {
      // the top cap is a pair of hatches hinged at the vessel's outer edges, each a machined frame
      // round a glass window (you look down through the windows at the cell); to fire they swing open
      const fb = 0.03, sb = 0.01; // frame bar, seam bar
      for (const sx of [-1, 1]) {
        const hinge = at(new THREE.Group(), sx * w / 2, yy, 0, b);
        const half = w / 2;
        const lx = (x0: number, x1: number) => -sx * ((x0 + x1) / 2); // local x of a span measured inward from the hinge
        at(box(fb, thick, w, GEN.armor, 0.005), lx(0, fb), 0, 0, hinge); // outer bar, on the hinge
        at(box(sb, thick, w, GEN.armor, 0.003), lx(half - sb, half - 0.002), 0, 0, hinge); // seam bar
        for (const sz of [-1, 1]) at(box(half - fb - sb - 0.002, thick, fb, GEN.armor, 0.004), lx(fb, half - sb), 0, sz * (w / 2 - fb / 2), hinge);
        const pane = at(new THREE.Mesh(new THREE.BoxGeometry(half - fb - sb, 0.004, w - 2 * fb).translate(0, 0.002, 0), GLASS), lx(fb, half - sb), thick * 0.5, 0, hinge);
        pane.renderOrder = 2;
        joint(at(box(0.008, thick * 0.6, w * 0.8, GEN.trim, 0.002), lx(0, 0.008) * 1, thick * 0.2, 0, hinge)); // hinge barrel
        for (const sz of [-1, 1]) { // lit latches where the two hatches meet
          joint(at(box(0.016, 0.006, 0.02, this.hubMat, 0.002), lx(half - 0.02, half - 0.004), thick - 0.002, sz * (w / 2 - fb / 2), hinge));
        }
        this.leaves.push({ g: hinge, slide: new THREE.Vector3(sx, 0, 0) });
      }
    };

    const IW = 0.22, IH = 0.22;
    vessel(IW, IH, GLASS, false);
    joint(at(box(0.08, 0.003, 0.08, this.floorMat, 0.001), 0, floor + 0.001, 0, b)); // where a new cell grows
    let ceiling = floor + IH;
    cap(IW + 0.03, ceiling, 0.03);
    ceiling += 0.03;
    if (T === 2) {
      const OW = 0.36, OH = IH + 0.1;
      vessel(OW, OH, GLASS_OUTER, true);
      ceiling = floor + OH;
      cap(OW + 0.034, ceiling, 0.036);
      ceiling += 0.036;
    }

    /* ------------------------------------------------------------- core */
    this.coreY0 = floor + IH / 2;
    this.coreY1 = ceiling + 0.08;
    at(this.coreG, 0, this.coreY0, 0, b);
    this.core = new Tesseract(col, T === 1 ? 0.07 : 0.07, T === 1 ? 3 : 4);
    this.coreG.add(this.core.group);
  }

  /** Thin machined rim round the top edge of a square slab. */
  private rim(w: number, yTop: number): void {
    for (const [x, z, rw, rd] of [[0, w / 2 - 0.005, w - 0.01, 0.008], [0, -w / 2 + 0.005, w - 0.01, 0.008], [w / 2 - 0.005, 0, 0.008, w - 0.01], [-w / 2 + 0.005, 0, 0.008, w - 0.01]]) {
      joint(at(box(rw, 0.004, rd, GEN.trim, 0.0015), x, yTop - 0.001, z, this.body));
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
        this.open = Math.max(0, this.open - dt * 3);
        this.liftP = Math.max(0, this.liftP - dt * 3);
        this.spin += (0.6 - this.spin) * k(2);
        if (target && this.cooldown <= 0 && this.grow >= 1) this.go('unseal');
        break;
      case 'unseal': // the hub turns to unlock, then the cap halves slide aside
        this.open = Math.min(1, this.pt / 0.5);
        if (this.pt >= 0.55) this.go('charge');
        break;
      case 'charge': // the cell rises out and spins up: the tesseract turning inside out
        this.liftP = Math.min(1, this.pt / 0.5);
        this.spin += (6 - this.spin) * k(3);
        if (this.pt >= 0.65) { this.fold = 0.001; this.go('hold'); }
        break;
      case 'hold': // it folds into a compact cell and launches
        if (this.fold > 0) {
          this.fold = Math.min(1, this.fold + dt / 0.15);
          if (this.fold >= 1) { if (target) this.launch(target); else this.cooldown = 0.5; this.fold = 0; this.grow = 0; }
        }
        if (this.pt >= 0.4) this.go('reseal');
        break;
      case 'reseal': // the caps close and lock; a new cell grows inside
        this.open = Math.max(0, 1 - this.pt / 0.5);
        this.liftP = 0;
        if (this.pt >= 0.55) this.go('sealed');
        break;
    }
    this.grow = Math.min(1, this.grow + dt / 0.9);

    // heartbeat in the edge seams while sealed (a soft double beat, under three per second)
    const hbx = (t * 0.75) % 1;
    const hb = Math.exp(-(((hbx - 0.05) / 0.07) ** 2)) + 0.55 * Math.exp(-(((hbx - 0.27) / 0.07) ** 2));
    this.edgeMat.emissiveIntensity += hb * 0.4 * (1 - this.open);
    this.floorMat.emissiveIntensity += (1 - this.grow) * 0.6;
    this.hubMat.emissiveIntensity += this.open * 0.8;

    // the latches glow to unlock, then the hatches swing open on their hinges
    for (const l of this.leaves) l.g.rotation.z = -l.slide.x * 1.9 * ease(this.open * 1.4 - 0.25);
    this.coreG.position.y = this.coreY0 + (this.coreY1 - this.coreY0) * ease(this.liftP);
    const s = this.grow < 1 ? ease(this.grow) : this.fold > 0 ? 1 - 0.65 * ease(this.fold) : 1 + 0.12 * this.liftP;
    this.coreG.scale.setScalar(Math.max(0.001, s));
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
