/**
 * Inspector (round 10): the v3 2D Array built in 3D, worked backwards so every
 * tier is an earlier stage of the same machine. Nothing appears that isn't in
 * Mk III, and nothing that appears is ever removed.
 *
 * Part            Mk I PROBE          Mk II SENTINEL                 Mk III ARRAY
 * head + lens     round head, lens    + inner lens ring              + second ring        (damage)
 * column          short pedestal      becomes armored lower stage    + upper stage        (range)
 * cooling         -                   vents in the lower stage       vents lit            (fire rate)
 * conduits        lit footing trim    + up the lower stage           + up both stages     (power)
 * radar pods      -                   1 on a post with a strut       3                    (targets)
 * plinth          hex footing         + low octagon (carries pod)    + wide lit foot
 * collar / halo   -                   collar ring on the head        collar projects halo
 * antenna         -                   short mast                     mast telescopes up
 *
 * No aiming head: the body stays fixed and a holographic eye, projected from the
 * head (`eye.ts`), does the looking. The eye itself matures tier by tier (finer
 * lines, a richer iris, ticks, turning rings); nothing is built round it. The
 * radar bars spin and the lens breathes; on a hostile each bar snaps to a
 * target's bearing, the eye narrows and the halo contracts.
 *
 * Targets: I and II read one, III reads up to three at once (one strand each,
 * every strand at the full rate; the pupil flicks between them), and IV ·
 * Panopticon reads everything in range at once with one fixed total rate split
 * between them, so each strand thins as the count grows.
 *
 * It doesn't shoot, it reads (deep packet inspection): on lock a thin strand
 * appears instantly between the lens and the packet (the query), and on each
 * read a chunk of binary peels off the packet's shell and travels back along
 * the strand into the lens. Damage lands at the packet the instant of the read,
 * so nothing outruns it; the stream is what that read looks like. The lens takes
 * the stream in as a steady glow that builds, never a per-read flash.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, hexFlat, hexX, joint, prism, ring, strut } from './kit';
import { Spring, Tower3D, wrap } from './core';
import { HoloEye } from './eye';

const D = Math.PI / 180;
/** Where things sit, so later tiers keep earlier parts exactly in place. */
const FOOT_H = 0.03, OCT_H = 0.035, FOOTING_H = 0.035, NECK_H = 0.035, HEAD_R = 0.12, HEAD_H = 0.055;
const POD_R = 0.32, POD_POST_H = 0.2;
/** Pod bearings (theta: x = sin, z = cos). Mk II's pod is front-right; Mk III adds back and front-left. */
const POD_THETA = [60 * D, 180 * D, 300 * D];

/** Radar bar rotation speed (rad/s). */
const SWEEP_SPEED = 2.2;

interface Chunk { glyphs: THREE.Sprite[]; u: number; len: number }
interface Strand { trace: THREE.Mesh; chunks: Chunk[]; target: THREE.Vector3 | null; at: THREE.Vector3; from: THREE.Vector3; cd: number }
interface Pod { spin: THREE.Group; slot: THREE.MeshStandardMaterial; yaw: Spring; speed: number; sweep: number }

export class Inspector extends Tower3D {
  private lensMat: THREE.MeshStandardMaterial;
  readonly eye: HoloEye;
  readonly eyeCenter = new THREE.Vector3();
  private lensTip = new THREE.Object3D();
  private pods: Pod[] = [];
  private halo: THREE.Group | null = null;
  private haloY = 0;
  private haloMats: THREE.MeshBasicMaterial[] = [];
  private trimMat: THREE.MeshStandardMaterial;
  private strands: Strand[] = [];
  private readonly apex: boolean;
  private intake = 0;
  private focus = 0;
  private breath = 0;

  constructor(readonly tier: 1 | 2 | 3, apex = false) {
    super();
    this.apex = apex;
    const col = ROLE.dmg, T = tier, r = this.root;
    this.lensMat = this.addGlow(col, 0.55, 3.2);
    const trimMat = this.trimMat = this.addGlow(col, 0.5, 2.2);
    const ventMat = this.addGlow(col, 0.25, 1.6);
    const studMat = this.addGlow(col, 0.6, 2.6);
    this.base(col, [0.5, 0.65, 0.8][T - 1], [0.26, 0.36, 0.44][T - 1]);
    this.range = [2.4, 2.8, 3.2][T - 1];

    /* ------------------------------------------------------------- plinth */
    let y = 0;
    if (T === 3) { // wide foot with rim lights, under Mk II's octagon
      at(prism(8, 0.46, FOOT_H, GEN.gunmetalDark), 0, 0, 0, r);
      this.rim(8, 0.46, FOOT_H, GEN.gunmetal);
      for (let i = 0; i < 8; i++) {
        const a = (i + 0.5) * 45 * D;
        const s = joint(at(box(0.05, 0.006, 0.012, studMat, 0.002), Math.sin(a) * 0.415, FOOT_H - 0.002, Math.cos(a) * 0.415, r));
        s.rotation.y = a;
      }
      y = FOOT_H;
    }
    const plinthTop = T >= 2 ? y + OCT_H : 0;
    if (T >= 2) {
      at(prism(8, 0.38, OCT_H, GEN.gunmetalDark), 0, y, 0, r);
      joint(at(prism(8, 0.383, 0.006, GEN.trim), 0, y + OCT_H - 0.01, 0, r));
      this.rim(8, 0.38, y + OCT_H, GEN.trim);
      y += OCT_H;
    }
    // Mk I's hex footing stays at every tier, with its lit trim
    at(hexX(0.23, FOOTING_H, GEN.armor), 0, y, 0, r);
    joint(at(hexX(0.233, 0.006, GEN.trim), 0, y + FOOTING_H - 0.009, 0, r));
    joint(at(hexX(0.232, 0.005, trimMat), 0, y + 0.01, 0, r)); // inlaid light strip
    this.rim(6, 0.23, y + FOOTING_H, GEN.trim);
    y += FOOTING_H;

    /* ------------------------------------------------------------- column */
    // Mk I: a short pedestal. Mk II: it becomes the armored lower stage (taller, vented, conduits).
    const lowR = T === 1 ? 0.17 : 0.2, lowH = T === 1 ? 0.09 : 0.17;
    const lowY = y;
    at(hexX(lowR, lowH, T === 1 ? GEN.gunmetal : GEN.armor), 0, y, 0, r);
    joint(at(hexX(lowR + 0.003, 0.008, GEN.trim), 0, y + lowH - 0.011, 0, r));
    if (T >= 2) {
      joint(at(hexX(lowR + 0.002, 0.006, GEN.rubber), 0, y + 0.045, 0, r)); // panel seam
      // vents on the two front faces
      for (const k of [0, 5]) {
        const face = this.face(lowR, k, y, r);
        for (let i = 0; i < 4; i++) {
          joint(at(box(0.014, 0.075, 0.006, GEN.rubber, 0.002), -0.042 + i * 0.028, 0.065, 0, face));
          if (T === 3) joint(at(box(0.006, 0.06, 0.007, ventMat, 0.001), -0.042 + i * 0.028, 0.072, 0, face));
        }
      }
      this.conduits(lowR, y, lowH, trimMat);
    }
    y += lowH;
    if (T === 3) { // upper stage telescopes out of the lower one
      const upR = 0.15, upH = 0.14;
      joint(at(hexX(upR + 0.012, 0.012, GEN.trim), 0, y, 0, r)); // telescoping collar
      at(hexX(upR, upH, GEN.armor), 0, y, 0, r);
      joint(at(hexX(upR + 0.003, 0.008, GEN.trim), 0, y + upH - 0.011, 0, r));
      this.conduits(upR, y, upH, trimMat);
      y += upH;
    }

    /* --------------------------------------------------------- head + lens */
    at(cyl(0.065, NECK_H, GEN.trim, 24), 0, y, 0, r);
    y += NECK_H;
    const headY = y;
    at(cyl(HEAD_R, HEAD_H, GEN.armor, 40), 0, y, 0, r);
    joint(at(ring(HEAD_R, 0.006, GEN.trim), 0, y + HEAD_H, 0, r));
    joint(at(box(0.05, 0.008, 0.006, trimMat, 0.002), 0, y + 0.02, HEAD_R, r)); // status light
    y += HEAD_H;
    // the projector that casts the eye: a well, an emitter barrel, a lit aperture pointing up
    joint(at(cyl(0.092, 0.006, GEN.rubber, 40), 0, y - 0.003, 0, r));
    at(cyl(0.042, 0.03, GEN.trim, 24), 0, y, 0, r);
    joint(at(cyl(0.03, 0.004, this.lensMat, 20), 0, y + 0.03, 0, r));
    if (T >= 2) joint(at(ring(0.077, 0.005, GEN.trim), 0, y + 0.002, 0, r));
    if (T === 3) joint(at(ring(0.086, 0.003, studMat), 0, y + 0.002, 0, r));
    /* ------------------------------------------------------------ the eye */
    // the eye itself matures tier by tier (see eye.ts); it grows a little each time
    const eyeW = apex ? 0.27 : [0.13, 0.16, 0.2][T - 1];
    const eyeY = y + (apex ? 0.29 : [0.11, 0.12, 0.13][T - 1]);
    const eyeH = eyeW * 0.62;
    this.eye = new HoloEye(col, eyeW, apex ? 4 : T);
    at(this.eye.mesh, 0, eyeY, 0, r);
    this.eyeCenter.set(0, eyeY, 0);
    if (!apex) { // the projection rising from the aperture into the eye (Panopticon's arms cast its eye instead)
      const beamMat = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.2), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false });
      const bh = eyeY - eyeH * 0.3 - (y + 0.034);
      const bg = new THREE.CylinderGeometry(eyeW * 0.26, 0.026, bh, 24, 1, true); bg.translate(0, bh / 2, 0);
      at(new THREE.Mesh(bg, beamMat), 0, y + 0.034, 0, r);
    }
    at(this.lensTip, 0, eyeY, 0, r); // the read strand starts at the pupil (moved there every frame)

    /* ------------------------------------------------------ collar + halo */
    if (T >= 2) {
      joint(at(ring(HEAD_R + 0.014, 0.011, GEN.gunmetal), 0, headY + HEAD_H * 0.45, 0, r));
      if (T === 3) {
        // the collar's three emitters project the halo
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 30 * D;
          joint(at(box(0.016, 0.018, 0.016, studMat, 0.003), Math.sin(a) * (HEAD_R + 0.014), headY + HEAD_H * 0.45 + 0.008, Math.cos(a) * (HEAD_R + 0.014), r));
        }
        this.haloY = eyeY + (apex ? 0.15 : 0.09); // a halo sits above the head: above the eye and its lashes or rays
        this.halo = at(new THREE.Group(), 0, this.haloY, 0, r);
        const hot = col.clone().multiplyScalar(1.6);
        const core = new THREE.MeshBasicMaterial({ color: hot, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
        const soft = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
        this.haloMats.push(core, soft);
        const g1 = new THREE.TorusGeometry(0.2, 0.0045, 6, 72); g1.rotateX(Math.PI / 2);
        const g2 = new THREE.TorusGeometry(0.2, 0.018, 8, 72); g2.rotateX(Math.PI / 2);
        this.halo.add(new THREE.Mesh(g1, core), new THREE.Mesh(g2, soft));
        // three tick marks riding the halo, so its spin reads
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const tick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.008), core);
          tick.position.set(Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2);
          tick.rotation.y = a;
          this.halo.add(tick);
        }
      }
    }

    /* ----------------------------------------------------------- antenna */
    if (T >= 2) {
      const a = 240 * D, ar = lowR * 0.88;
      const ax = Math.sin(a) * ar, az = Math.cos(a) * ar, ay = lowY + lowH;
      at(cyl(0.012, 0.012, GEN.trim, 12), ax, ay, az, r);
      at(cyl(0.007, 0.13, GEN.gunmetal, 8), ax, ay + 0.012, az, r);
      let tip = ay + 0.142;
      if (T === 3) { joint(at(cyl(0.0045, 0.13, GEN.trim, 8), ax, tip - 0.01, az, r)); tip += 0.12; }
      at(new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), studMat), ax, tip + 0.006, az, r);
    }

    /* ---------------------------------------------------------- radar pods */
    const nPods = T === 1 ? 0 : T === 2 ? 1 : 3;
    for (let i = 0; i < nPods; i++) {
      const th = POD_THETA[i], px = Math.sin(th) * POD_R, pz = Math.cos(th) * POD_R;
      at(cyl(0.03, 0.012, GEN.trim, 16), px, plinthTop, pz, r); // foot
      at(cyl(0.018, POD_POST_H, GEN.gunmetal, 12), px, plinthTop + 0.012, pz, r);
      const top = plinthTop + 0.012 + POD_POST_H;
      at(cyl(0.034, 0.022, GEN.armor, 20), px, top, pz, r); // turntable
      // strut back to the lower stage, so the pod is braced to the body
      const flat = hexFlat(lowR);
      const a = new THREE.Vector3(Math.sin(th) * flat * 0.92, lowY + lowH * 0.72, Math.cos(th) * flat * 0.92);
      const b = new THREE.Vector3(px - Math.sin(th) * 0.016, top - 0.04, pz - Math.cos(th) * 0.016);
      r.add(joint(strut(a, b, 0.009, GEN.gunmetal)));
      // the spinning array bar
      const spin = at(new THREE.Group(), px, top + 0.022, pz, r);
      at(cyl(0.01, 0.018, GEN.trim, 10), 0, 0, 0, spin);
      at(box(0.18, 0.042, 0.024, GEN.armor, 0.006), 0, 0.018, 0, spin);
      const slot = glowFor(this, col);
      for (const s of [-1, 1]) {
        joint(at(box(0.15, 0.014, 0.004, slot, 0.0015), 0, 0.032, s * 0.0125, spin));
        for (let k = 0; k < 5; k++) joint(at(box(0.003, 0.016, 0.005, GEN.rubber, 0.001), -0.06 + k * 0.03, 0.031, s * 0.0125, spin));
      }
      const yaw = new Spring((i * 2 * Math.PI) / 3);
      this.pods.push({ spin, slot, yaw, speed: SWEEP_SPEED, sweep: i * 2 });
    }

    /* ------------------------------------------------ strands + read streams */
    // one strand per target it reads; chunks of binary travel back along each from the packet into the eye
    const [t0, t1] = glyphTextures();
    const nStrands = apex ? 8 : T === 3 ? 3 : 1, nChunks = apex ? 10 : 8;
    const tg = new THREE.CylinderGeometry(0.0025, 0.0025, 1, 6); tg.translate(0, 0.5, 0);
    for (let s = 0; s < nStrands; s++) {
      const chunks: Chunk[] = [];
      for (let i = 0; i < nChunks; i++) {
        const glyphs: THREE.Sprite[] = [];
        for (let k = 0; k < 4; k++) {
          const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: Math.random() < 0.5 ? t0 : t1, color: col.clone().lerp(new THREE.Color('#ffffff'), 0.35), transparent: true, opacity: 0, depthWrite: false }));
          g.scale.setScalar(0.05);
          g.visible = false;
          g.renderOrder = 4;
          r.add(g);
          glyphs.push(g);
        }
        chunks.push({ glyphs, u: -1, len: 1 });
      }
      const trace = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.4), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
      trace.visible = false;
      r.add(trace);
      this.strands.push({ trace, chunks, target: null, at: new THREE.Vector3(), from: new THREE.Vector3(), cd: Math.random() * 0.1 });
    }
  }

  /** A group sitting on face k of a hex (flats at ±X) at height y, local +Z = the face's outward normal. */
  private face(rad: number, k: number, y: number, parent: THREE.Object3D): THREE.Group {
    const a = (60 * k + 30) * D, f = hexFlat(rad);
    const g = at(new THREE.Group(), Math.sin(a) * f, y, Math.cos(a) * f, parent);
    g.rotation.y = a;
    return g;
  }

  /** A thin machined rim along the top edges of a hex (flats at ±X) or an octagon (flat to the camera). */
  private rim(sides: 6 | 8, rad: number, yTop: number, mat: THREE.Material): void {
    const n = sides, ap = rad * Math.cos(Math.PI / n), len = 2 * rad * Math.sin(Math.PI / n);
    const off = n === 6 ? Math.PI / 6 : 0;
    for (let k = 0; k < n; k++) {
      const a = off + (k * 2 * Math.PI) / n;
      const m = joint(at(box(len * 0.98, 0.004, 0.009, mat, 0.0015), Math.sin(a) * (ap - 0.005), yTop - 0.001, Math.cos(a) * (ap - 0.005), this.root));
      m.rotation.y = a;
    }
  }

  /** Lit conduits up the two front-side edges of a hex stage. */
  private conduits(rad: number, y: number, h: number, mat: THREE.Material): void {
    for (const a of [60 * D, -60 * D]) joint(at(box(0.009, h - 0.02, 0.009, mat, 0.002), Math.sin(a) * (rad + 0.002), y + 0.01, Math.cos(a) * (rad + 0.002), this.root));
  }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const target = targets[0] ?? null;
    this.locks.length = 0;

    // which targets the strands hold: a strand keeps its target while it stays in range, free strands take new ones
    const S = this.strands;
    for (const st of S) if (st.target && !targets.includes(st.target)) this.drop(st);
    for (const tg of targets) {
      if (S.some((st) => st.target === tg)) continue;
      const free = S.find((st) => !st.target);
      if (!free) break;
      free.target = tg;
    }
    const held = S.filter((st) => st.target);

    let aligned = this.pods.length === 0;
    this.pods.forEach((p, i) => {
      // each radar bar spots one of the targets being read
      const tg = held.length ? held[i % held.length].target! : target;
      if (tg) {
        p.sweep += dt * 3;
        const want = this.yawTo(p.spin, tg) + Math.sin(p.sweep) * 0.25 * (1 - this.focus);
        p.spin.rotation.y = p.yaw.step(want, 380, 26, dt);
        if (Math.abs(wrap(want - p.yaw.x)) < 0.4) aligned = true;
      } else {
        // steady rotation; after a contact it eases back up to speed
        p.yaw.v += (p.speed - p.yaw.v) * Math.min(1, dt * 2.5);
        p.yaw.x += p.yaw.v * dt;
        p.spin.rotation.y = p.yaw.x;
      }
      p.slot.emissiveIntensity = 0.6 + this.alert * 2.4;
    });
    const locked = !!target && this.alert > 0.6 && aligned;
    this.focus += ((locked ? 1 : 0) - this.focus) * Math.min(1, dt * 4);

    // the lens breathes: slow when idle, quicker with a hostile near, steady when locked
    this.breath += dt * Math.PI * 2 * (0.3 + this.alert * 0.6);
    const b = (0.5 + 0.5 * Math.sin(this.breath)) * (1 - this.focus);
    this.lensMat.emissiveIntensity += b * 0.9;
    this.trimMat.emissiveIntensity += b * 0.35;
    // the eye: nervous glances when idle, wide with a hostile near, narrowed on its targets when locked
    const reads = locked ? held.map((st) => st.target!) : [];
    this.eye.update(dt, t, this.alert, this.focus, target, reads, 0.85 + 0.2 * this.alert + this.intake * 0.3 + b * 0.15);
    this.lensTip.position.copy(this.root.worldToLocal(this.eye.pupilWorld()));

    // halo: idles slow and wide; spins up and contracts when locked
    if (this.halo) {
      this.halo.rotation.y += dt * (0.5 + this.alert * 1.5 + this.focus * 1.5);
      this.halo.scale.setScalar(1 - this.focus * 0.18 + b * 0.02);
      this.halo.position.y = this.haloY + this.focus * 0.03;
      this.haloMats[0].opacity = 0.45 + this.alert * 0.35 + this.focus * 0.2;
      this.haloMats[1].opacity = 0.08 + this.alert * 0.12 + b * 0.04;
    }

    // read interval per strand: I-III read each target at the full rate; IV splits one total rate between them
    const interval = this.apex ? 0.12 * Math.max(1, held.length) : [0.42, 0.33, 0.26][this.tier - 1];
    const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const st of S) {
      if (!st.target) continue;
      if (!locked) { this.hide(st); continue; } // the strands appear the instant it locks and vanish when it drops
      st.at.copy(this.root.worldToLocal(st.target.clone()));
      // where it starts: the pupil (I-III), or the point on the iris rim facing its target (IV, the strands radiate)
      st.from.copy(this.apex ? this.root.worldToLocal(this.eye.rimWorld(st.target)) : this.lensTip.position);
      const d = tmp.copy(st.at).sub(st.from);
      st.trace.visible = true;
      st.trace.position.copy(st.from);
      st.trace.scale.set(1, d.length(), 1);
      st.trace.quaternion.setFromUnitVectors(up, d.normalize());
      this.locks.push(st.target);
      // each read: the layer is stripped at the packet now, and a chunk of it starts back up the strand
      st.cd -= dt;
      if (st.cd <= 0) {
        st.cd += interval;
        if (st.cd < 0) st.cd = interval;
        this.onFire?.({ from: this.root.localToWorld(st.from.clone()), to: st.target.clone(), kind: 'field', color: ROLE.dmg, tier: this.tier });
        const free = st.chunks.find((c) => c.u < 0);
        if (free) { free.u = 0; free.len = Math.max(0.3, st.at.distanceTo(st.from)); }
      }
      for (const c of st.chunks) {
        if (c.u < 0) continue;
        c.u += (dt * 1.4) / c.len;
        c.glyphs.forEach((g, k) => {
          const u = c.u - k * (0.075 / c.len); // a short train of digits
          g.visible = u > 0 && u < 1;
          if (!g.visible) return;
          g.position.lerpVectors(st.at, st.from, u).y += 0.012; // rides the strand as the packet moves
          (g.material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI) * 0.9;
        });
        if (c.u - 3 * (0.075 / c.len) >= 1) { c.u = -1; c.glyphs.forEach((g) => (g.visible = false)); this.intake = Math.min(1, this.intake + (this.apex ? 0.12 : 0.22)); }
      }
    }
    // the eye takes the streams in: a glow that builds and settles, not a flash per read
    this.intake = Math.max(0, this.intake - dt * 0.9);
    this.lensMat.emissiveIntensity += this.intake * 0.8;
  }

  /** The strand and its data vanish at once (it keeps its target). */
  private hide(st: Strand): void {
    st.trace.visible = false;
    for (const c of st.chunks) { c.u = -1; c.glyphs.forEach((g) => (g.visible = false)); }
  }
  /** The target left: the strand lets go. */
  private drop(st: Strand): void { this.hide(st); st.target = null; }
}

let glyphTex: [THREE.Texture, THREE.Texture] | null = null;
/** "0" and "1" glyph textures for the binary stream. */
function glyphTextures(): [THREE.Texture, THREE.Texture] {
  if (glyphTex) return glyphTex;
  const make = (ch: string) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.font = 'bold 112px ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false; // mipmaps blur small glyphs into blobs
    t.minFilter = THREE.LinearFilter;
    return t;
  };
  glyphTex = [make('0'), make('1')];
  return glyphTex;
}

/** A radar slot material that the pod drives itself (not blended by the tower's alert). */
function glowFor(_t: Inspector, col: THREE.Color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: col.clone(), emissiveIntensity: 0.6, metalness: 0, roughness: 0.4 });
}
