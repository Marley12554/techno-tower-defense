/**
 * Throttler (round 34): the Hourglass Regulator, designed from the apex backwards. An hourglass is the
 * universal "wait" symbol, which is what a rate limiter tells traffic. The glass is the payload, never the
 * tower: two bulbs of light (containment shells with machined ribs, heavy bolted end caps) held by heavy,
 * precise machinery that owns the silhouette.
 *
 * The light is the traffic, and it has a full path: from Mk II it is drawn in from the field up conduits in
 * the corner posts, along the crown arms and down the pour nozzle into the top bulb (the queue); it is
 * metered through the neck, where the real iris sits in a heavy collar; it collects in the lower bulb and
 * drains out through a socket in the plinth along lit channels back to the route. Throttling, the iris
 * tightens and the fall thins into evenly spaced drops. When the top runs out, the whole hourglass turns
 * over on its trunnions: the signature move (calm, heavy, inevitable). Deadlock (Grind): four hydraulic
 * clamps squeeze the collar harder the longer hostiles stay, the neck narrows toward a trickle and the
 * queue backs up; the clamps release for the flip and re-engage after it.
 *
 * Growth (the bright part, the upper bulb and the neck, climbs every tier):
 *   I   a small hourglass on trunnions in a two-stand cradle, on the light plinth; a plain collar, 9 blades
 *   II  full plinth; taller hourglass; four corner posts with intake conduits, the crown and pour nozzle;
 *       a toothed collar with a drive unit; the outflow socket and channels
 *   III taller again; lens heads on the post tops cast the amplifier curtain (+25% in the field)
 *   IV  Deadlock: taller still; the four clamps; lit crown bands
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint, ring, strut } from './kit';
import { Tower3D } from './core';
import { Aperture } from './aperture';
import { Ram, chamfered } from './blockouts';
import { FALL_FS, FALL_VS, FIELD_FS, FIELD_VS } from './throttler';

const D = Math.PI / 180;
const COL = ROLE.sup;
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Per tier: bulb half-height, bulb radius, cap radius, neck height, collar radius, trunnion stand x, post top. */
const SPEC = {
  1: { H: 0.15, R: 0.085, capR: 0.075, neck: 0.31, colR: 0.066, standX: 0.15, post: 0 },
  2: { H: 0.19, R: 0.1, capR: 0.09, neck: 0.4, colR: 0.076, standX: 0.18, post: 0.69 },
  3: { H: 0.23, R: 0.11, capR: 0.1, neck: 0.43, colR: 0.083, standX: 0.2, post: 0.76 },
  4: { H: 0.26, R: 0.12, capR: 0.11, neck: 0.46, colR: 0.09, standX: 0.21, post: 0.82 },
} as const;
const NECK_R = 0.026, CAP_T = 0.035, PY = 0.25; // neck opening, end cap thickness, corner post offset

type Slot = { x: number; y: number; z: number; yaw: number };

export class ThrottlerHourglass extends Tower3D {
  /** Mk III on: malware in the falling light is exposed (+25%); the lab shows the violet cracks. */
  readonly amplifies: boolean;
  private hg = new THREE.Group();
  private rot = 0;
  private iris: Aperture;
  private hole: number;
  /** The packets: small lit cubes stacked in the bulbs (data, never liquid), one instanced mesh per bulb. */
  private pkA!: THREE.InstancedMesh;
  private pkB!: THREE.InstancedMesh;
  private slots: Slot[] = [];
  private orderTop: number[] = [];
  private orderBot: number[] = [];
  private topN = 0;
  private botN = 0;
  private drops: { m: THREE.Mesh; y: number; v: number; u: number }[] = [];
  private dropT = 0;
  private state: 'run' | 'release' | 'flip' | 'engage' = 'run';
  private st = 0;
  private grind = 0;
  private meter = 0;
  private breath = Math.random() * 6;
  private clamps: { ram: Ram; anchor: THREE.Vector3; jaw: THREE.Group; d: THREE.Vector3 }[] = [];
  private clampU = 1;
  private intake: { m: THREE.Mesh; path: THREE.Vector3[]; u: number }[] = [];
  private outflow: { m: THREE.Mesh; dir: number; u: number }[] = [];
  private inT = 0;
  private outT = 0;
  private lenses: THREE.Object3D[] = [];
  private falls: { u: Record<string, { value: unknown }>; lens: THREE.Object3D }[] = [];
  private field: THREE.Mesh;
  private fieldU = { uT: { value: 0 }, uOpacity: { value: 0.035 }, uColor: { value: COL.clone() } };
  private drift = 0;
  private litMat: THREE.MeshStandardMaterial;
  private collarMat: THREE.MeshStandardMaterial;
  private readonly S: (typeof SPEC)[1 | 2 | 3 | 4];

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, S = (this.S = SPEC[T]), r = this.root;
    this.amplifies = T >= 3;
    const inlay = this.addGlow(COL, 0.4, 1.3);
    this.litMat = this.addGlow(COL, 0.45, 1.8);
    this.collarMat = this.addGlow(COL, 0.5, 2.2);
    this.base(COL, [0.5, 0.65, 0.75, 0.85][T - 1], [0.34, 0.42, 0.46, 0.48][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* -------------------------------------------------------------- plinth */
    let y0: number;
    if (T === 1) {
      at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0, 0, r);
      joint(at(chamfered(0.624, 0.004, 0.1, inlay), 0, 0.02, 0, r));
      at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.045, 0, r);
      y0 = 0.085;
    } else {
      at(chamfered(0.86, 0.03, 0.14, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(chamfered(0.864, 0.004, 0.14, inlay), 0, 0.012, 0, r));
      at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(chamfered(0.624, 0.004, 0.1, inlay), 0, 0.05, 0, r));
      at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.075, 0, r);
      y0 = 0.115;
    }

    /* ---------------------------------------------- trunnion stands (cradle) */
    // two stands on the X axis carry the hourglass on its trunnions; it turns over between them
    for (const sx of [-1, 1]) {
      const x = sx * S.standX, h = S.neck - y0 + 0.035;
      joint(at(chamfered(0.09, 0.025, 0.02, GEN.gunmetal), x, y0, 0, r));
      at(box(0.05, h, 0.075, GEN.armor, 0.008), x, y0 + 0.02, 0, r);
      joint(at(box(0.004, h - 0.06, 0.004, this.litMat, 0.001), x, y0 + 0.04, 0.038, r));
      // the bearing block and its lit race
      const b = at(new THREE.Group(), x, S.neck, 0, r);
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.06, 24).rotateZ(Math.PI / 2), GEN.trim), 0, 0, 0, b));
      joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 24).rotateY(Math.PI / 2), this.collarMat), sx * 0.031, 0, 0, b));
      if (T >= 2) { // a gusset bracing each stand to the plinth
        r.add(joint(strut(new THREE.Vector3(x - sx * 0.0, y0 + 0.02, 0.09), new THREE.Vector3(x, S.neck - 0.08, 0.035), 0.009, GEN.gunmetal)));
        r.add(joint(strut(new THREE.Vector3(x, y0 + 0.02, -0.09), new THREE.Vector3(x, S.neck - 0.08, -0.035), 0.009, GEN.gunmetal)));
      }
    }

    /* ------------------------------------------------------- the hourglass */
    at(this.hg, 0, S.neck, 0, r);
    const hg = this.hg;
    // the neck collar, with the real iris on top of it
    at(cyl(S.colR, 0.05, GEN.armor, 40), 0, -0.025, 0, hg);
    joint(at(ring(S.colR + 0.001, 0.005, GEN.trim, 48), 0, 0.025, 0, hg));
    joint(at(ring(S.colR + 0.001, 0.005, GEN.trim, 48), 0, -0.025, 0, hg));
    joint(at(ring(S.colR + 0.002, 0.004, this.collarMat, 48), 0, 0, 0, hg));
    if (T >= 2) { // a toothed drive ring and the drive unit that turns the iris
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        joint(at(box(0.006, 0.014, 0.008, GEN.trim, 0.001), Math.sin(a) * (S.colR + 0.003), 0.008, Math.cos(a) * (S.colR + 0.003), hg)).rotation.y = a;
      }
      const du = at(new THREE.Group(), 0, 0, S.colR + 0.012, hg);
      joint(at(box(0.05, 0.034, 0.03, GEN.armor, 0.005), 0, -0.012, 0.004, du));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 16).rotateX(Math.PI / 2), GEN.gunmetal), 0, 0.004, 0.03, du));
      for (const z of [0.022, 0.032]) joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0025, 6, 16), GEN.trim), 0, 0.004, z, du));
      joint(at(box(0.026, 0.004, 0.003, this.collarMat, 0.001), 0, 0.006, 0.02, du));
    }
    for (const sx of [-1, 1]) { // trunnion pins out to the bearings
      const len = S.standX - S.colR - 0.03;
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 16).rotateZ(Math.PI / 2), GEN.gunmetal), sx * (S.colR + len / 2), 0, 0, hg));
    }
    this.hole = 0.03;
    this.iris = new Aperture({ n: T === 1 ? 9 : 12, span: T === 1 ? 150 : 130, open: 0.04, closed: 0.005, ro: S.colR - 0.012, mat: new THREE.MeshStandardMaterial({ color: '#8a86a3', metalness: 0.45, roughness: 0.38 }) });
    at(this.iris.group, 0, 0.026, 0, hg);
    // the bulbs: faceted, straight-sided glass (the computer icon's hourglass, not a flask), a machined rib on
    // every facet edge and a band at the shoulder, ending in heavy bolted caps
    const y1 = S.H * 0.72;
    const prof = (sgn: number): [number, number][] => ([[NECK_R, 0.03], [S.R, y1], [S.capR * 0.96, S.H]] as [number, number][]).map(([rr, yy]) => [rr, sgn * yy]);
    const shell = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(0.8), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const sgn of [1, -1]) {
      const p = prof(sgn);
      const pts = (sgn > 0 ? p : [...p].reverse()).map(([rr, yy]) => new THREE.Vector2(rr, yy));
      hg.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 8), shell));
      for (let k = 0; k < 8; k++) { // a rib on each facet edge, two of them lit
        const a = (k / 8) * Math.PI * 2, lit = k % 4 === 0;
        const v = p.map(([rr, yy]) => new THREE.Vector3(Math.sin(a) * (rr + 0.003), yy, Math.cos(a) * (rr + 0.003)));
        for (let i = 1; i < v.length; i++) hg.add(joint(strut(v[i - 1], v[i], lit ? 0.0035 : 0.0045, lit ? this.litMat : GEN.trim)));
      }
      joint(at(ring(S.R + 0.006, 0.004, GEN.trim, 8), 0, sgn * y1, 0, hg)).rotation.y = Math.PI / 8; // the shoulder band
      // the end cap: a heavy bolted disc with an inlet ring (the pour comes in here when this end is up)
      const cy = sgn * S.H;
      at(cyl(S.capR, CAP_T, GEN.armor, 40), 0, sgn > 0 ? cy : cy - CAP_T, 0, hg);
      joint(at(ring(S.capR + 0.001, 0.005, GEN.trim, 48), 0, sgn > 0 ? cy + CAP_T : cy - CAP_T, 0, hg));
      joint(at(ring(S.capR * 0.45, 0.004, this.litMat, 32), 0, sgn > 0 ? cy + CAP_T + 0.001 : cy - CAP_T - 0.001, 0, hg));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        joint(at(cyl(0.007, 0.006, GEN.trim, 8), Math.sin(a) * S.capR * 0.78, sgn > 0 ? cy + CAP_T : cy - CAP_T - 0.006, Math.cos(a) * S.capR * 0.78, hg));
      }
      joint(at(cyl(S.capR * 0.98, 0.01, GEN.gunmetal, 40), 0, sgn > 0 ? cy - 0.01 : cy, 0, hg)); // where the bulb seats in the cap
    }
    // the packets: slots on a grid inside the bulb's shape; the top bulb fills up from the neck, the bottom one heaps up from its cap
    const c = T === 1 ? 0.022 : 0.027, rAt = (y: number) => (y < y1 ? NECK_R + (S.R - NECK_R) * (y - 0.03) / (y1 - 0.03) : S.R + (S.capR * 0.96 - S.R) * (y - y1) / (S.H - y1));
    for (let y = 0.03 + c * 0.6; y < S.H - c * 0.5; y += c) {
      const lim = rAt(y) * 0.9 - c * 0.55;
      for (let x = -S.R; x <= S.R; x += c) for (let z = -S.R; z <= S.R; z += c) {
        const xx = x + c / 2, zz = z + c / 2;
        if (Math.hypot(xx, zz) < lim) this.slots.push({ x: xx, y, z: zz, yaw: Math.random() * 0.6 - 0.3 });
      }
    }
    const idx = this.slots.map((_, i) => i);
    this.orderTop = [...idx].sort((a, b) => this.slots[a].y - this.slots[b].y);
    this.orderBot = [...idx].sort((a, b) => (S.H - this.slots[a].y + 0.8 * Math.hypot(this.slots[a].x, this.slots[a].z)) - (S.H - this.slots[b].y + 0.8 * Math.hypot(this.slots[b].x, this.slots[b].z)));
    const total = Math.floor(this.slots.length * 0.55);
    this.topN = Math.round(total * 0.85); this.botN = total - this.topN;
    const pkMat = new THREE.MeshStandardMaterial({ color: '#3b2d66', emissive: COL.clone(), emissiveIntensity: 0.45, metalness: 0.3, roughness: 0.35 });
    const pkGeo = new THREE.BoxGeometry(c * 0.64, c * 0.64, c * 0.64);
    this.pkA = new THREE.InstancedMesh(pkGeo, pkMat, this.slots.length);
    this.pkB = new THREE.InstancedMesh(pkGeo, pkMat, this.slots.length);
    hg.add(this.pkA, this.pkB);
    this.place(this.pkA, this.orderTop, 1);
    this.place(this.pkB, this.orderBot, -1);
    // packets dropping through the neck, one at a time (world-fixed: they always fall down)
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(pkGeo, pkMat); m.visible = false; r.add(m);
      this.drops.push({ m, y: 0, v: 0, u: -1 });
    }

    /* ------------------------------------- Mk II on: corner posts, crown, nozzle */
    if (T >= 2) {
      const top = S.post, nozY = S.neck + Math.hypot(S.H + CAP_T, S.capR) + 0.012;
      for (let k = 0; k < 4; k++) {
        const a = 45 * D + k * 90 * D, px = Math.sin(a) * PY * Math.SQRT2, pz = Math.cos(a) * PY * Math.SQRT2;
        const g = at(new THREE.Group(), px, 0.075, pz, r); g.rotation.y = a; // local +Z outward
        joint(at(chamfered(0.085, 0.025, 0.02, GEN.gunmetal), 0, 0, 0, g));
        at(box(0.055, top - 0.075, 0.055, GEN.armor, 0.008), 0, 0.02, 0, g);
        joint(at(box(0.007, top - 0.2, 0.004, this.litMat, 0.001), 0, 0.06, -0.0285, g)); // intake conduit (inner face)
        joint(at(box(0.062, 0.012, 0.062, GEN.trim, 0.003), 0, top - 0.075 - 0.004, 0, g));
        // crown arm from the post top to the hub over the hourglass
        const a0 = new THREE.Vector3(px, top - 0.012, pz), a1 = new THREE.Vector3(Math.sin(a) * 0.05, top - 0.012, Math.cos(a) * 0.05);
        r.add(joint(strut(a0, a1, 0.014, GEN.armor)));
        r.add(joint(strut(a0.clone().setY(top + 0.004), a1.clone().setY(top + 0.004), 0.003, this.litMat)));
        const path = [new THREE.Vector3(px - Math.sin(a) * 0.031, 0.12, pz - Math.cos(a) * 0.031), new THREE.Vector3(px - Math.sin(a) * 0.031, top - 0.02, pz - Math.cos(a) * 0.031), new THREE.Vector3(Math.sin(a) * 0.05, top + 0.006, Math.cos(a) * 0.05), new THREE.Vector3(0, nozY + 0.004, 0)];
        for (let i = 0; i < 3; i++) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
          m.visible = false; r.add(m); this.intake.push({ m, path, u: -1 });
        }
        if (T >= 3) { // the post rises above the crown into a mast; its lens head faces out and down (the amplifier curtain)
          const mast = T === 4 ? 0.12 : 0.1;
          joint(at(box(0.04, mast, 0.04, GEN.gunmetal, 0.006), 0, top - 0.075, 0, g));
          joint(at(box(0.006, mast - 0.03, 0.004, this.litMat, 0.001), 0, top - 0.06, 0.0205, g));
          const head = at(new THREE.Group(), 0, top - 0.075 + mast, 0, g);
          joint(at(box(0.064, 0.04, 0.064, GEN.armor, 0.007), 0, 0, 0.018, head));
          const em = at(new THREE.Group(), 0, 0.016, 0.052, head); em.rotation.x = 0.55;
          joint(at(box(0.046, 0.016, 0.012, GEN.trim, 0.003), 0, -0.008, 0, em));
          joint(at(box(0.036, 0.005, 0.003, this.collarMat, 0.001), 0, -0.0025, 0.0065, em));
          this.lenses.push(at(new THREE.Object3D(), 0, 0, 0.012, em));
        }
        if (T === 4) { // Deadlock's clamp: a hydraulic ram from the post to a jaw on the collar
          const d = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a));
          const anchor = new THREE.Vector3(px, S.neck, pz).addScaledVector(d, 0.03);
          joint(at(box(0.08, 0.08, 0.05, GEN.gunmetal, 0.006), 0, S.neck - 0.075 - 0.04, -0.045, g)); // the clamp's ram mount
          joint(at(box(0.07, 0.006, 0.004, this.collarMat, 0.001), 0, S.neck - 0.075 + 0.03, -0.0705, g));
          // armored sleeve round the lower post: it takes the clamp's load
          joint(at(box(0.075, 0.2, 0.075, GEN.armor, 0.008), 0, 0.02, 0, g));
          joint(at(box(0.078, 0.008, 0.078, GEN.trim, 0.002), 0, 0.216, 0, g));
          const jaw = at(new THREE.Group(), 0, S.neck, 0, r); jaw.rotation.y = a;
          joint(at(box(0.07, 0.062, 0.036, GEN.trim, 0.006), 0, -0.031, 0, jaw));
          joint(at(box(0.058, 0.008, 0.004, this.collarMat, 0.001), 0, 0.012, 0.0185, jaw));
          this.clamps.push({ ram: new Ram(r, 0.1, 0.023), anchor, jaw, d });
        }
      }
      // the hub and the pour nozzle over the top cap
      at(cyl(0.055, 0.03, GEN.armor, 32), 0, top - 0.028, 0, r);
      joint(at(ring(0.056, 0.004, GEN.trim, 40), 0, top + 0.002, 0, r));
      joint(at(ring(0.04, 0.004, T === 4 ? this.collarMat : this.litMat, 32), 0, top + 0.003, 0, r));
      at(cyl(0.016, top - 0.028 - nozY, GEN.trim, 16, 0.022), 0, nozY, 0, r);
      joint(at(ring(0.017, 0.003, this.collarMat, 20), 0, nozY + 0.004, 0, r));
      if (T === 4) for (let k = 0; k < 4; k++) { // lit bands round the post tops
        const a = 45 * D + k * 90 * D;
        joint(at(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.006, 0.06), this.collarMat), Math.sin(a) * PY * Math.SQRT2, top - 0.05, Math.cos(a) * PY * Math.SQRT2, r)).rotation.y = a;
      }
      // the outflow: a socket in the plinth under the hourglass and lit channels to the front and back edges
      joint(at(ring(0.05, 0.005, this.litMat, 32), 0, y0 + 0.001, 0, r));
      for (const sz of [-1, 1]) {
        joint(at(box(0.012, 0.004, 0.33, this.litMat, 0.001), 0, y0 - 0.039, sz * 0.26, r));
        for (let i = 0; i < 3; i++) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.028), new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
          m.visible = false; r.add(m); this.outflow.push({ m, dir: sz, u: -1 });
        }
      }
    }

    /* -------------------------------------- the amplifier curtains (Mk III on) */
    if (this.lenses.length) {
      const geo = new THREE.BufferGeometry();
      const NU = 26, NV = 18, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, (j / NV) * 2 - 1, 0);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      this.lenses.forEach((lens, k) => {
        const u = { uEm: { value: new THREE.Vector3() }, uR: { value: this.range * 0.98 }, uA: { value: 45 * D + k * 90 * D }, uSpan: { value: 60 * D }, uT: { value: Math.random() * 5 }, uOpacity: { value: 0.03 }, uColor: { value: COL.clone().multiplyScalar(1.2) } };
        const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: FALL_VS, fragmentShader: FALL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        m.frustumCulled = false; m.renderOrder = 2; r.add(m);
        this.falls.push({ u, lens });
      });
    }
    /* ------------------------------------------------------ the ground field */
    const fg = new THREE.PlaneGeometry(2, 2); fg.rotateX(-Math.PI / 2);
    this.field = at(new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: this.fieldU, vertexShader: FIELD_VS, fragmentShader: FIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 0, 0.005, 0, r);
    this.field.scale.setScalar(this.range);
    this.field.renderOrder = 2;
  }

  /** Writes the bulb's packets in the order they fill: the first `count` instances are the ones shown. */
  private place(mesh: THREE.InstancedMesh, order: number[], sgn: number): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    order.forEach((si, i) => {
      const sl = this.slots[si];
      m.compose(p.set(sl.x, sgn * sl.y, sl.z), q.setFromEuler(e.set(0, sl.yaw, 0)), one);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  /** Height above the bottom cap of the next free place on the heap. */
  private heapTop(): number {
    const i = Math.min(this.botN, this.orderBot.length - 1);
    return this.S.H - this.slots[this.orderBot[i]].y;
  }

  /** Test hook: run the top out so it turns over now. */
  flipNow(): void { if (this.state === 'run') { this.botN += this.topN; this.topN = 0; } }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0, S = this.S;
    this.locks.length = 0;
    this.breath += dt * Math.PI * 2 * 0.14;
    const b = 0.5 + 0.5 * Math.sin(this.breath);
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;

    // the iris: rests open; throttling it tightens; grinding (Deadlock) it squeezes on toward a pinhole, never shut
    const wantHole = near ? 0.02 - (this.tier - 1) * 0.002 - 0.009 * g : 0.032;
    this.hole += (wantHole - this.hole) * Math.min(1, dt * 1.6);
    this.iris.setHole(this.hole);
    const open = Math.max(0, this.hole / 0.04);

    // packets drop through the neck one at a time; throttled they come slower and evenly spaced; grinding
    // they slow to a sparse drip. When the top runs out, the hourglass turns over.
    const flowing = this.state === 'run' || this.state === 'engage';
    const inFlight = this.drops.some((d) => d.u >= 0);
    if (this.state === 'run') {
      this.dropT -= dt;
      if (this.topN > 0 && this.dropT <= 0) {
        this.dropT = (0.2 / Math.max(0.05, open * open)) * (1 + 1.6 * g);
        const d = this.drops.find((q) => q.u < 0);
        if (d) { this.topN--; d.u = 0; d.y = S.neck - 0.03; d.v = 0.05; d.m.visible = true; d.m.position.set(0, d.y, 0); }
      }
      if (this.topN === 0 && !inFlight) { this.state = this.clamps.length ? 'release' : 'flip'; this.st = 0; }
    } else {
      this.st += dt;
      if (this.state === 'release' && this.st > 0.6) { this.state = 'flip'; this.st = 0; }
      else if (this.state === 'flip') {
        const u = Math.min(1, this.st / 2.0);
        this.hg.rotation.x = this.rot + Math.PI * ease(u);
        if (u >= 1) {
          this.rot += Math.PI; this.hg.rotation.x = this.rot;
          [this.topN, this.botN] = [this.botN, this.topN];
          const aUp = Math.round(this.rot / Math.PI) % 2 === 0; // bulb A is the +y half; refill orders for the bulbs' new roles
          this.place(this.pkA, aUp ? this.orderTop : this.orderBot, 1);
          this.place(this.pkB, aUp ? this.orderBot : this.orderTop, -1);
          this.state = this.clamps.length ? 'engage' : 'run'; this.st = 0;
        }
      } else if (this.state === 'engage' && this.st > 0.5) { this.state = 'run'; this.st = 0; }
    }
    const aUp = Math.round(this.rot / Math.PI) % 2 === 0;
    (aUp ? this.pkA : this.pkB).count = this.topN;
    (aUp ? this.pkB : this.pkA).count = this.botN;
    const landY = S.neck - S.H + this.heapTop();
    for (const d of this.drops) {
      if (d.u < 0) continue;
      d.v += 1.6 * dt; d.y -= d.v * dt; d.u += dt;
      d.m.position.y = d.y; d.m.rotation.y += dt * 2;
      if (d.y <= landY) { d.u = -1; d.m.visible = false; this.botN = Math.min(this.slots.length, this.botN + 1); }
    }
    void flowing;

    // Deadlock's clamps: they grip the collar, squeeze harder as it grinds, and let go for the flip
    const want = this.state === 'release' || this.state === 'flip' ? 0 : 1;
    this.clampU += (want - this.clampU) * Math.min(1, dt * 4);
    for (const c of this.clamps) {
      const rr = S.colR + 0.019 + (1 - this.clampU) * 0.13 - 0.006 * g * this.clampU;
      c.jaw.children.forEach((m) => (m.position.z = rr));
      const end = new THREE.Vector3(0, S.neck, 0).addScaledVector(c.d, -(rr + 0.019));
      c.ram.set(c.anchor, end);
    }

    // intake: light drawn in from the field climbs the posts and pours into the top
    this.inT -= dt;
    if (this.intake.length && this.inT <= 0) {
      this.inT = near ? 0.45 : 1.2;
      for (let p = 0; p < 4; p++) { const q = this.intake.find((c, i) => Math.floor(i / 3) === p && c.u < 0); if (q) { q.u = 0; q.m.visible = true; } }
    }
    for (const c of this.intake) {
      if (c.u < 0) continue;
      c.u += dt * 0.75;
      if (c.u >= 1) { c.u = -1; c.m.visible = false; continue; }
      this.along(c.path, c.u, c.m.position);
    }
    // outflow: what has passed the neck drains out through the plinth, back toward the route
    this.outT -= dt;
    if (this.outflow.length && this.outT <= 0 && flowing) {
      this.outT = 0.5 + 1.6 * (1 - open);
      for (const dir of [-1, 1]) { const q = this.outflow.find((c) => c.dir === dir && c.u < 0); if (q) { q.u = 0; q.m.visible = true; } }
    }
    for (const c of this.outflow) {
      if (c.u < 0) continue;
      c.u += dt * 0.8;
      if (c.u >= 1) { c.u = -1; c.m.visible = false; continue; }
      c.m.position.set(0, 0.078, c.dir * (0.06 + 0.36 * c.u));
    }

    // the field drifts inward; the curtains pour while throttling; the collar's light builds as it grinds
    this.drift += dt * (0.12 + this.alert * 0.22);
    this.fieldU.uT.value = this.drift;
    this.fieldU.uOpacity.value = 0.035 + this.alert * 0.07 + b * 0.01;
    if (this.falls.length) {
      this.root.updateMatrixWorld();
      for (const f of this.falls) {
        this.root.worldToLocal(f.lens.getWorldPosition(f.u.uEm.value as THREE.Vector3));
        (f.u.uT as { value: number }).value += dt * (0.8 + this.alert * 0.6);
        (f.u.uOpacity as { value: number }).value = 0.03 + this.alert * 0.04 + b * 0.006;
      }
    }
    this.collarMat.emissiveIntensity += 0.25 * b + 1.4 * g;
  }

  private along(path: THREE.Vector3[], u: number, out: THREE.Vector3): void {
    let L = 0; for (let i = 1; i < path.length; i++) L += path[i].distanceTo(path[i - 1]);
    let d = u * L;
    for (let i = 1; i < path.length; i++) {
      const l = path[i].distanceTo(path[i - 1]);
      if (d <= l || i === path.length - 1) { out.lerpVectors(path[i - 1], path[i], Math.min(1, d / l)); return; }
      d -= l;
    }
  }
}
