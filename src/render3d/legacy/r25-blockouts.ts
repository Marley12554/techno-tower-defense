/**
 * Round 23 block-outs (shapes only): the four apex tiers side by side, so tier IV
 * is judged against tier IV.
 *
 * Inspector IV · Panopticon and Throttler IV · Deadlock: first block-outs, built on
 * the III towers (Panopticon's pod posts grow into three arms, out, straight, then
 * in, framing the halo; Deadlock's lock towers carry a crown and deadbolts that slam
 * into the lens heads; Deadlock's mechanic is still open, the bolt cycle is a placeholder).
 *
 * Cluster II · Hive and Remote II · Breach: the Sandbox as a hulking containment
 * machine that physically turns (user, round 22). Heavy in a containment way, not
 * a military one: blast doors, armored breeches, autoloaders, hydraulic rams and
 * thick cables, all there to handle the cell, which is what the machine exists for.
 *
 * Hive: a heavy turret (toothed traverse ring, armored turret floor, two trunnion
 *   cheeks fed by cables from a power pack) carries the launcher pod, which hydraulic
 *   rams tilt toward the target to lob. The pod is two banks of four armored tubes,
 *   each with a blast door on a track, either side of a sealed containment shaft:
 *   blast doors slide open, the tesseract rises, splits into eight cells that feed
 *   into the tubes, the tube doors open and the cells launch.
 * Breach: a railgun on a turret. The gun rides trunnions in two cheeks and depresses
 *   to hit traffic below its barrel. A drum magazine drops a folded cell in front of
 *   the breech block, a hydraulic rammer drives it between the rails' tall walls,
 *   whose inner faces hold it while it unfolds, and it fires down the rails; the gun
 *   recoils on its slide. Capacitors flank the breech.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint, strut } from '../kit';
import { Tower3D, turn, wrap } from '../core';
import { Tesseract } from '../tesseract';
import { Inspector } from '../inspector';
import { Throttler } from '../throttler';

const CELL = 0.04; // nominal size: spins out to ~0.077 radius
const ease = (u: number): number => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
/** 0 before a, rising over [a, b], held, falling over [c, d], 0 after. */
const window4 = (t: number, a: number, b: number, c: number, d: number): number => (t < a || t > d ? 0 : t < b ? ease((t - a) / (b - a)) : t < c ? 1 : 1 - ease((t - c) / (d - c)));

/** A square prism with chamfered corners (origin at the bottom center). */
function chamfered(w: number, h: number, c: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  const a = w / 2;
  s.moveTo(-a + c, -a); s.lineTo(a - c, -a); s.lineTo(a, -a + c); s.lineTo(a, a - c); s.lineTo(a - c, a); s.lineTo(-a + c, a); s.lineTo(-a, a - c); s.lineTo(-a, -a + c); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2); g.translate(0, 0.002, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A prism from a side profile in the (z, y) plane, extruded across x in [x0, x0 + w]. */
function profileX(pts: [number, number][], x0: number, w: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) s.lineTo(p[0], p[1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
  g.translate(0, 0, 0.003); g.rotateY(-Math.PI / 2); g.translate(x0 + w, 0, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A cylinder lying along x (or z), centered at its own origin. */
function cylX(r: number, len: number, mat: THREE.Material, seg = 20): THREE.Mesh {
  const m = cyl(r, len, mat, seg);
  m.geometry.translate(0, -len / 2, 0); m.geometry.rotateZ(Math.PI / 2);
  return m;
}
function cylZ(r: number, len: number, mat: THREE.Material, seg = 20): THREE.Mesh {
  const m = cyl(r, len, mat, seg);
  m.geometry.translate(0, -len / 2, 0); m.geometry.rotateX(Math.PI / 2);
  return m;
}

/** A thick cable along a smooth curve. */
function cable(pts: THREE.Vector3[], r: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 8), mat);
  m.castShadow = true;
  return joint(m);
}

/** A hydraulic ram between two points in its parent's frame: a fixed-length body and a polished rod. */
class Ram {
  private body: THREE.Mesh;
  private rod: THREE.Mesh;
  private gland: THREE.Mesh;
  constructor(parent: THREE.Object3D, private len: number, rBody: number) {
    const bg = new THREE.CylinderGeometry(rBody, rBody, len, 16); bg.translate(0, len / 2, 0);
    const rg = new THREE.CylinderGeometry(rBody * 0.5, rBody * 0.5, 1, 12); rg.translate(0, 0.5, 0);
    const gg = new THREE.CylinderGeometry(rBody * 1.15, rBody * 1.15, 0.012, 16); gg.translate(0, len - 0.012, 0);
    this.body = joint(new THREE.Mesh(bg, GEN.armor)); this.rod = joint(new THREE.Mesh(rg, GEN.fin)); this.gland = joint(new THREE.Mesh(gg, GEN.trim));
    for (const m of [this.body, this.rod, this.gland]) { m.castShadow = true; parent.add(m); }
  }
  set(a: THREE.Vector3, b: THREE.Vector3): void {
    const d = b.clone().sub(a), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    for (const m of [this.body, this.gland]) { m.position.copy(a); m.quaternion.copy(q); }
    this.rod.position.copy(a).addScaledVector(d, this.len * 0.85); this.rod.quaternion.copy(q);
    this.rod.scale.y = Math.max(0.001, L - this.len * 0.85);
  }
}

/** A point in a pitched child frame (rotation.x = p, origin `o`), expressed in the parent's frame. */
function pitched(o: THREE.Vector3, p: number, x: number, y: number, z: number): THREE.Vector3 {
  const c = Math.cos(p), s = Math.sin(p);
  return new THREE.Vector3(o.x + x, o.y + y * c - z * s, o.z + y * s + z * c);
}

abstract class Blockout extends Tower3D {
  protected cell: Tesseract;
  protected inlay: THREE.MeshStandardMaterial;
  protected emit: THREE.MeshStandardMaterial;
  protected turret = new THREE.Group();
  protected t = 0;
  constructor(dims: 3 | 4 = 4) {
    super();
    this.inlay = this.addGlow(ROLE.area, 0.4, 1.2);
    this.emit = this.addGlow(ROLE.area, 0.8, 2.0);
    this.base(ROLE.area, 0.72, 0.42);
    this.range = 4.5;
    this.cell = new Tesseract(ROLE.area, CELL, dims);
  }
  /** The family's layered plinth, chamfered-square. Returns the top height. */
  protected plinth(full = true): number {
    const r = this.root;
    if (!full) { // the first tier stands on the upper two layers only
      at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0, 0, r);
      joint(at(chamfered(0.624, 0.004, 0.1, this.inlay), 0, 0.02, 0, r));
      at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.045, 0, r);
      return 0.085;
    }
    at(chamfered(0.86, 0.03, 0.14, GEN.gunmetalDark), 0, 0, 0, r);
    joint(at(chamfered(0.864, 0.004, 0.14, this.inlay), 0, 0.012, 0, r));
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; joint(at(box(0.05, 0.005, 0.012, this.inlay, 0.001), Math.sin(a) * 0.41, 0.03, Math.cos(a) * 0.41, r)).rotation.y = a; }
    at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0.03, 0, r);
    joint(at(chamfered(0.624, 0.004, 0.1, this.inlay), 0, 0.05, 0, r));
    at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.075, 0, r);
    return 0.115;
  }
  /** The armored column with vents and conduits, and four solid buttress fins flaring into the plinth. */
  protected column(y: number, w: number, h: number, finH: number, foot = 0.27, top = 0): number {
    const r = this.root;
    at(chamfered(w, h, w * 0.22, GEN.armor), 0, y, 0, r);
    for (let k = 0; k < 4; k++) {
      const g = at(new THREE.Group(), 0, y, 0, r);
      g.rotation.y = (k * Math.PI) / 2;
      joint(at(box(0.006, h - 0.04, 0.004, this.inlay, 0.001), 0, 0.02, w / 2 + 0.001, g));
      if (finH <= 0) continue;
      for (const vx of [-1, 1]) joint(at(box(0.014, h * 0.3, 0.004, GEN.gunmetalDark, 0.001), vx * w * 0.24, h * 0.5, w / 2 + 0.001, g));
      // a buttress fin on the diagonal: a thick plate from the column's corner down into the plinth
      const f = at(new THREE.Group(), 0, y, 0, r);
      f.rotation.y = (k * Math.PI) / 2 + Math.PI / 4;
      const inner = w * 0.42, outer = foot, topOut = top || inner + 0.03;
      const s = new THREE.Shape();
      s.moveTo(inner, 0); s.lineTo(outer, 0); s.lineTo(outer, 0.025); s.lineTo(topOut, finH); s.lineTo(inner, finH); s.closePath();
      const fg = new THREE.ExtrudeGeometry(s, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
      fg.translate(0, 0, -0.018); fg.rotateY(-Math.PI / 2);
      const fm = joint(new THREE.Mesh(fg, GEN.armor));
      fm.castShadow = fm.receiveShadow = true;
      f.add(fm);
      // an inlaid line down the fin's sloped edge
      const a = new THREE.Vector3(0, finH - 0.01, topOut + 0.005), c = new THREE.Vector3(0, 0.03, outer - 0.005);
      const ln = joint(new THREE.Mesh(new THREE.BoxGeometry(0.005, 1, 0.005), this.inlay));
      ln.position.copy(a).add(c).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.004, 0.004)); ln.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); ln.scale.y = a.distanceTo(c);
      f.add(ln);
    }
    joint(at(chamfered(w + 0.02, 0.012, w * 0.22, GEN.trim), 0, y + h - 0.006, 0, r));
    return y + h;
  }
  /**
   * The turret mount on the column: a base plate, a fixed race and the turret's toothed traverse
   * ring, and an armored turret floor. Everything above it lives in `this.turret`, which turns.
   * Returns the floor's top.
   */
  protected mount(y: number, plate: number, ringR: number, floorR: number, teeth = true): number {
    const r = this.root, tr = this.turret;
    at(chamfered(plate, 0.03, plate * 0.2, GEN.gunmetal), 0, y, 0, r);
    joint(at(chamfered(plate + 0.006, 0.006, plate * 0.2, this.inlay), 0, y + 0.012, 0, r));
    y += 0.03;
    at(tr, 0, 0, 0, r);
    at(cyl(ringR - 0.012, 0.022, GEN.gunmetal, 48), 0, y, 0, tr);
    for (let k = 0; k < (teeth ? 48 : 0); k++) { // gear teeth round the traverse ring, so the turning reads
      const a = (k / 48) * Math.PI * 2;
      const tooth = joint(at(box(0.012, 0.02, 0.016, GEN.trim, 0.002), Math.sin(a) * (ringR - 0.006), y + 0.001, Math.cos(a) * (ringR - 0.006), tr));
      tooth.rotation.y = a;
    }
    y += 0.022;
    at(cyl(floorR, 0.055, GEN.armor, 48), 0, y, 0, tr);
    joint(at(cyl(floorR + 0.004, 0.01, GEN.trim, 48), 0, y + 0.041, 0, tr)); // kept below the floor's top face (they z-fought)
    joint(at(cyl(floorR + 0.002, 0.004, this.inlay, 48), 0, y + 0.02, 0, tr));
    return y + 0.055;
  }
  /** A trunnion cheek: a heavy tapered side frame from the floor up past the pivot, with its hub. */
  protected cheek(sx: number, xIn: number, w: number, floor: number, axis: number, zb: number, zt: number): void {
    const tr = this.turret, x0 = sx > 0 ? xIn : -xIn - w;
    at(profileX([[-zb, floor], [zb, floor], [zt, axis + 0.06], [-zt, axis + 0.06]], x0, w, GEN.armor), 0, 0, 0, tr);
    joint(at(box(0.004, axis - floor - 0.04, 0.012, this.inlay, 0.001), sx * (xIn + w + 0.001), floor + 0.015, -zb * 0.55, tr));
    const hub = at(new THREE.Group(), sx * (xIn + w), axis, 0, tr);
    joint(at(cylX(0.052, 0.03, GEN.gunmetal, 24), sx * 0.015, 0, 0, hub));
    joint(at(cylX(0.04, 0.034, GEN.trim, 24), sx * 0.017, 0, 0, hub));
    joint(at(cylX(0.022, 0.036, this.inlay, 16), sx * 0.018, 0, 0, hub));
  }
  protected spin(dt: number, rate = 1): void {
    this.cell.xw += dt * 0.8 * rate; this.cell.zw += dt * 0.5 * rate; this.cell.tumble += dt * 0.3 * rate;
    this.cell.update();
  }
  /** True once the turret points at where its target will be. */
  protected aligned = false;
  private lastSeen: THREE.Vector3 | null = null;
  private vel = new THREE.Vector3();
  private lastBearing = 0;
  private omega = 0;
  private dir = 0;
  private idleFor = 0;
  /**
   * Aims the turret. It leads the target by `flight` seconds of its estimated motion, and picks the
   * turning direction that meets the target soonest, not the shortest one: turning toward a target
   * that is moving the same way means chasing it, so the longer way round can be quicker. After a
   * while with nothing to shoot it returns to a neutral heading. Returns the horizontal distance to
   * the aim point (or -1 with no target).
   */
  protected traverse(dt: number, targets: THREE.Vector3[], rate: number, flight = 0.3): number {
    const tr = this.turret;
    if (!targets.length) {
      this.aligned = false; this.lastSeen = null; this.dir = 0;
      this.idleFor += dt;
      if (this.idleFor > 1.5) tr.rotation.y = turn(tr.rotation.y, 0, rate * 0.5, dt);
      return -1;
    }
    this.idleFor = 0;
    const tgt = targets[0];
    if (this.lastSeen && this.lastSeen.distanceTo(tgt) < 0.3 && dt > 0) this.vel.lerp(tgt.clone().sub(this.lastSeen).divideScalar(dt), 0.25);
    else this.vel.set(0, 0, 0);
    this.lastSeen = tgt.clone();
    const aim = tgt.clone().addScaledVector(this.vel, flight);
    const bearing = this.yawTo(tr, aim);
    if (dt > 0) this.omega += (wrap(bearing - this.lastBearing) / dt - this.omega) * 0.25;
    this.lastBearing = bearing;
    const diff = wrap(bearing - tr.rotation.y);
    if (Math.abs(diff) < 0.06) { // locked: track it
      tr.rotation.y = turn(tr.rotation.y, bearing, rate + Math.abs(this.omega), dt);
      this.dir = 0;
    } else {
      // time to meet turning each way, given how fast the target sweeps round us
      const dPos = diff > 0 ? diff : diff + Math.PI * 2, dNeg = Math.PI * 2 - dPos;
      const tPos = rate - this.omega > 0.05 ? dPos / (rate - this.omega) : Infinity;
      const tNeg = rate + this.omega > 0.05 ? dNeg / (rate + this.omega) : Infinity;
      const best = tPos <= tNeg ? 1 : -1;
      if (this.dir === 0 || (best !== this.dir && Math.min(tPos, tNeg) < 0.8 * (this.dir > 0 ? tPos : tNeg))) this.dir = best;
      const remaining = this.dir > 0 ? dPos : dNeg;
      tr.rotation.y += this.dir * Math.min(rate * dt, remaining);
    }
    this.aligned = Math.abs(wrap(bearing - tr.rotation.y)) < 0.08;
    const w = tr.getWorldPosition(new THREE.Vector3());
    return Math.hypot(aim.x - w.x, aim.z - w.z);
  }
  /**
   * Advances a firing cycle, but holds it just before any firing moment until `ready` (a target in
   * sight and the barrel on it): the tower loads and charges ahead of time and fires on alignment.
   */
  protected cycle(dt: number, period: number, fires: number[], ready: boolean): number {
    const prev = this.t;
    let nt = prev + dt;
    for (const f of fires) if (prev < f && nt >= f && !ready) nt = f - 1e-4;
    this.t = nt % period;
    return prev;
  }
}

/* ============================================ the Sandbox line (round 25) */

/** A sandbox cell in flight or in transit: a small wireframe cube. */
function wireCube(size: number): THREE.LineSegments {
  const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size, size, size)), new THREE.LineBasicMaterial({ color: ROLE.area.clone().multiplyScalar(1.6) }));
  m.visible = false;
  return m;
}
/** A glow this tower drives itself (charging capacitors, firing coils), not the alert blend. */
function driven(intensity: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#0d1d1a', emissive: ROLE.area, emissiveIntensity: intensity, roughness: 0.5 });
}
/** A ring around the z axis (a coil), centered at its own origin. */
function coil(r: number, tube: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 36), mat);
  m.castShadow = true;
  return m;
}
/** A half-cylinder shell along z (a rail housing): `side` +1 bulges toward +x, -1 toward -x. Open on its flat side. */
function halfShell(r: number, len: number, side: 1 | -1, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, len, 18, 1, true, side > 0 ? 0 : Math.PI, Math.PI);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
const DOUBLE_ARMOR = (() => { const m = GEN.armor.clone(); m.side = THREE.DoubleSide; return m; })();
const DOUBLE_GUN = (() => { const m = GEN.gunmetal.clone(); m.side = THREE.DoubleSide; return m; })();

export type MortarStage = 'mk1' | 'mk2' | 'cluster1' | 'cluster2';
const MORTAR: Record<MortarStage, { full: boolean; col: [number, number, number]; mount: [number, number, number, boolean]; jawX: number; cheekIn: number; cheekW: number; L: number }> = {
  mk1: { full: false, col: [0.24, 0.06, 0], mount: [0.44, 0.24, 0.22, false], jawX: 0.06, cheekIn: 0.11, cheekW: 0.04, L: 0.24 },
  mk2: { full: true, col: [0.26, 0.08, 0.08], mount: [0.52, 0.28, 0.26, true], jawX: 0.1, cheekIn: 0.15, cheekW: 0.045, L: 0.32 },
  cluster1: { full: true, col: [0.28, 0.08, 0.08], mount: [0.56, 0.3, 0.28, true], jawX: 0.1, cheekIn: 0.15, cheekW: 0.05, L: 0.25 },
  cluster2: { full: true, col: [0.3, 0.08, 0.08], mount: [0.62, 0.34, 0.32, true], jawX: 0.1, cheekIn: 0.18, cheekW: 0.055, L: 0.27 },
};
const CHAMBER_Z = -0.08;
const CROSS = 0.026; // spacing of the eight cubes a tesseract unfolds into
/** The tesseract's 3D net (the Dali cross): a column of four cubes with four more round the second from the top. */
const NET: [number, number, number][] = [[0, -1.5, 0], [0, -0.5, 0], [0, 0.5, 0], [0, 1.5, 0], [1, 0.5, 0], [-1, 0.5, 0], [0, 0.5, 1], [0, 0.5, -1]];

/**
 * Sandbox I and II, Cluster I and Cluster II · Hive: a containment mortar. Emitter jaws in an
 * open-sided chamber at the breech build the cell edge by edge; Sandbox rams it up a single tube
 * and a launch coil fired from a capacitor pack lobs it. Cluster replaces the tube with a revolving
 * cluster of four, Hive with a honeycomb bundle of eight: the jaws build a tesseract, it unfolds
 * into its eight cubes, and they are fed into the tubes and fired.
 */
export class SandboxMortar extends Blockout {
  private gun = new THREE.Group();
  private axis = new THREE.Vector3();
  private elev = 0; // starts level so the clip check sees axis-aligned parts
  private kick = 0;
  private rams: { ram: Ram; a: THREE.Vector3; b: [number, number, number] }[] = [];
  private pusher = new THREE.Group();
  private rod: THREE.Mesh | null = null;
  private rammer: Ram | null = null;
  private cluster = new THREE.Group();
  private cubes: THREE.LineSegments[] = [];
  private flying: THREE.LineSegments[] = [];
  private tubeXY: [number, number][] = [];
  private coilMat = driven(0.12);
  private capMat = driven(0.3);
  private chanMat = driven(0.2);
  private P: (typeof MORTAR)[MortarStage];
  private cy: number;
  private ready = false;
  constructor(readonly stage: MortarStage) {
    super(stage === 'mk1' ? 3 : 4);
    const P = (this.P = MORTAR[stage]);
    const tr = this.turret, g = this.gun;
    const big = stage !== 'mk1', cl = stage === 'cluster1' || stage === 'cluster2';
    this.range = stage === 'mk1' ? 3.5 : stage === 'mk2' ? 4 : 4.5;
    let y = this.plinth(P.full);
    y = this.column(y, P.col[0], P.col[1], P.col[2], 0.27, P.col[0] * 0.8);
    const floor = this.mount(y, P.mount[0], P.mount[1], P.mount[2], P.mount[3]);
    const AX = floor + 0.21;
    this.axis.set(0, AX, 0);
    const jawO = P.jawX + 0.03, hubX = P.cheekIn + P.cheekW;
    for (const sx of [-1, 1]) {
      this.cheek(sx, P.cheekIn, P.cheekW, floor, AX, 0.13, 0.065);
      joint(at(cylX(0.03, P.cheekIn - jawO + 0.014, GEN.trim, 20), sx * (P.cheekIn + jawO) / 2, 0, 0, g)); // trunnion pin
    }
    // elevation: a geared arc on the gun beside the left hub, meshing with a pinion fixed to the cheek
    const ax = -(hubX + 0.045);
    const arcG = new THREE.TorusGeometry(0.1, 0.009, 6, 24, 2.0);
    arcG.rotateZ(-1.0); arcG.rotateY(Math.PI / 2); arcG.rotateX(-0.58);
    joint(at(new THREE.Mesh(arcG, GEN.trim), ax, 0, 0, g));
    for (let k = 0; k < 14; k++) { // the arc's teeth
      const a = -1.0 + (k / 13) * 2.0, d = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.58);
      joint(at(box(0.012, 0.01, 0.01, GEN.gunmetal, 0.002), ax, d.y * 0.112, d.z * 0.112, g));
    }
    joint(at(cylX(0.016, 0.022, GEN.gunmetal, 12), ax, AX - 0.124, 0, tr)); // pinion
    joint(at(box(0.03, 0.04, 0.05, GEN.gunmetalDark, 0.005), ax, AX - 0.17, 0, tr)); // its motor
    joint(at(box(0.05, 0.02, 0.04, GEN.gunmetal, 0.004), -(hubX + 0.02), AX - 0.15, 0, tr)); // bracket to the cheek
    if (big) {
      // a capacitor pack on the turret floor feeds the launch coil: you see it charge
      const back = -(P.mount[2] - 0.08);
      at(box(0.14, 0.06, 0.09, GEN.gunmetalDark, 0.008), 0, floor, back, tr);
      for (let k = 0; k < 3; k++) joint(at(box(0.11, 0.008, 0.004, this.capMat, 0.001), 0, floor + 0.014 + k * 0.016, back - 0.046, tr));
      for (const sx of [-1, 1]) tr.add(cable([new THREE.Vector3(sx * 0.06, floor + 0.03, back), new THREE.Vector3(sx * (hubX - 0.02), floor + 0.03, back + 0.02), new THREE.Vector3(sx * (hubX + 0.02), floor + 0.09, -0.08), new THREE.Vector3(sx * (hubX + 0.035), AX - 0.02, -0.03)], 0.011, GEN.rubber));
      // and from the hub along the gun to the coil
      g.add(cable([new THREE.Vector3(P.cheekIn - 0.005, 0.02, 0), new THREE.Vector3(jawO, 0.04, -0.01), new THREE.Vector3(0.06, 0.06, 0.0), new THREE.Vector3(0.03, 0.06, 0.02)], 0.007, GEN.rubber));
      // hydraulic elevation: one ram (Sandbox II), two under the heavier clusters
      for (const x of cl ? [-0.03, 0.03] : [0]) {
        this.rams.push({ ram: new Ram(tr, 0.09, 0.02), a: new THREE.Vector3(x, floor, 0.17), b: [x, -0.085, 0.0] });
        joint(at(box(0.05, 0.014, 0.05, GEN.trim, 0.004), x, floor, 0.17, tr));
      }
    }

    // ---- the gun: the breech chamber behind the trunnions, the launcher in front
    at(g, 0, AX, 0, tr);
    at(box(0.06, 0.03, 0.19, GEN.armor, 0.006), 0, -0.085, -0.075, g); // spine (ends at the launcher's base)
    at(box(2 * jawO, 0.12, 0.04, GEN.armor, 0.008), 0, -0.06, -0.17, g); // breech plug
    joint(at(box(2 * jawO - 0.04, 0.006, 0.004, this.inlay, 0.001), 0, 0.02, -0.191, g));
    joint(at(box(2 * jawO, 0.02, 0.05, GEN.gunmetal, 0.004), 0, -0.07, CHAMBER_Z, g)); // cross beam under the jaws
    for (const sx of [-1, 1]) { // the emitter jaws that build and hold the cell
      at(box(0.03, 0.1, 0.12, GEN.armor, 0.008), sx * (P.jawX + 0.015), -0.05, CHAMBER_Z, g);
      joint(at(box(0.004, 0.06, 0.08, this.emit, 0.001), sx * (P.jawX - 0.002), -0.03, CHAMBER_Z, g));
      joint(at(box(0.034, 0.008, 0.124, GEN.trim, 0.002), sx * (P.jawX + 0.015), 0.046, CHAMBER_Z, g));
    }
    this.cy = stage === 'mk1' ? 0.0 : 0.03;
    this.cell.group.position.set(0, this.cy, CHAMBER_Z);
    g.add(this.cell.group);
    if (!cl) {
      // a single tube: launch coil at its base, the tube, a muzzle ring; Sandbox II adds a finned jacket and a brake
      joint(at(coil(0.05, 0.012, this.coilMat), 0, 0.0, 0.02, g));
      at(cylZ(0.042, P.L - 0.03, GEN.gunmetal, 24), 0, 0, (P.L + 0.03) / 2, g);
      joint(at(cylZ(0.031, 0.004, GEN.gunmetalDark, 20), 0, 0, P.L + 0.001, g));
      joint(at(cylZ(0.05, 0.022, GEN.trim, 24), 0, 0, P.L - 0.012, g));
      if (stage === 'mk2') {
        joint(at(cylZ(0.055, 0.15, GEN.armor, 24), 0, 0, 0.13, g));
        for (let k = 0; k < 5; k++) joint(at(cylZ(0.066, 0.006, GEN.trim, 24), 0, 0, 0.07 + k * 0.03, g));
        const br = at(new THREE.Group(), 0, 0, P.L + 0.02, g); // muzzle brake: a block with side ports
        joint(at(box(0.1, 0.06, 0.05, GEN.armor, 0.008), 0, -0.03, 0, br));
        for (const sx of [-1, 1]) joint(at(box(0.004, 0.03, 0.03, GEN.gunmetalDark, 0.001), sx * 0.05, -0.015, 0, br));
      }
      // the rammer: a pusher plate driven by a rod (Sandbox II: a hydraulic rammer)
      at(this.pusher, 0, this.cy, -0.15, g);
      joint(at(box(0.05, 0.05, 0.012, GEN.trim, 0.004), 0, -0.025, 0, this.pusher));
      if (stage === 'mk2') this.rammer = new Ram(g, 0.02, 0.012);
      else { this.rod = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5), GEN.fin)); g.add(this.rod); }
    } else if (stage === 'cluster1') {
      // a revolving cluster of four tubes round a spine; it turns each tube to the feed
      at(cylZ(0.02, 0.3, GEN.trim, 14), 0, 0, 0.15, g);
      at(this.cluster, 0, 0, 0, g);
      for (const z of [0.045, 0.2]) joint(at(cylZ(0.1, 0.014, GEN.armor, 28), 0, 0, z, this.cluster)); // frames clamped on the spine
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 2 + (k * Math.PI) / 2, x = Math.cos(a) * 0.058, yy = Math.sin(a) * 0.058;
        this.tubeXY.push([x, yy]);
        joint(at(coil(0.036, 0.008, this.coilMat), x, yy, 0.03, this.cluster));
        at(cylZ(0.031, P.L - 0.03, GEN.gunmetal, 18), x, yy, (P.L + 0.03) / 2, this.cluster);
        joint(at(cylZ(0.022, 0.004, GEN.gunmetalDark, 16), x, yy, P.L + 0.001, this.cluster));
        joint(at(cylZ(0.037, 0.02, GEN.trim, 18), x, yy, P.L - 0.01, this.cluster));
      }
    } else {
      // Hive: a honeycomb bundle of eight tubes in an armored hex shroud, a distributor plate behind it
      const p = 0.068, dy = 0.059;
      for (const [x, yy] of [[-p, dy], [0, dy], [p, dy], [-p / 2, 0], [p / 2, 0], [-p, -dy], [0, -dy], [p, -dy]] as [number, number][]) this.tubeXY.push([x, yy]);
      const hex = (r: number, len: number, mat: THREE.Material) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6, 1, true).rotateX(Math.PI / 2).rotateZ(Math.PI / 6), mat); m.castShadow = true; return m; };
      joint(at(hex(0.155, 0.22, DOUBLE_ARMOR), 0, 0, 0.16, g));
      for (const z of [0.09, 0.16, 0.23]) joint(at(hex(0.162, 0.012, GEN.trim), 0, 0, z, g));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 6), GEN.gunmetal), 0, 0, 0.04, g)); // distributor plate
      for (const [x, yy] of this.tubeXY) {
        const len = Math.hypot(x, yy);
        if (len > 0.01) { const c = joint(at(box(0.008, len, 0.004, this.chanMat, 0.001), 0, 0, 0.051, g)); c.rotation.z = Math.atan2(yy, x) - Math.PI / 2; } // a lit feed channel
        joint(at(coil(0.034, 0.007, this.coilMat), x, yy, 0.06, g));
        at(cylZ(0.029, 0.22, GEN.gunmetal, 16), x, yy, 0.16, g);
        joint(at(cylZ(0.021, 0.004, GEN.gunmetalDark, 14), x, yy, 0.271, g));
        joint(at(cylZ(0.034, 0.016, GEN.trim, 16), x, yy, 0.262, g));
      }
    }
    if (cl) for (let k = 0; k < 8; k++) { const c = wireCube(0.02); g.add(c); this.cubes.push(c); }
    for (let k = 0; k < (cl ? 8 : 0); k++) { const f = wireCube(0.022); (stage === 'cluster1' ? this.cluster : g).add(f); this.flying.push(f); }
    this.place();
  }
  private place(): void {
    this.gun.rotation.x = -(this.elev - this.kick);
    for (const { ram, a, b } of this.rams) ram.set(a, pitched(this.axis, this.gun.rotation.x, b[0], b[1], b[2]));
    const pz = this.pusher.position.z;
    this.rammer?.set(new THREE.Vector3(0, this.cy - 0.025, -0.15), new THREE.Vector3(0, this.cy - 0.025, pz - 0.006));
    if (this.rod) { this.rod.position.set(0, this.cy - 0.025, -0.15); this.rod.scale.z = Math.max(0.001, pz + 0.15 - 0.006); }
  }
  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    // aim: turn toward the target and set a lob (nearer = steeper)
    const d = this.traverse(dt, targets, this.stage === 'mk1' ? 1.2 : 0.9, 1.0);
    const want = d < 0 ? 0.6 : Math.min(1.2, Math.max(0.75, 1.25 - 0.08 * d)); // idle: a neutral, ready angle
    this.elev += Math.max(-0.5 * dt, Math.min(0.5 * dt, want - this.elev));
    this.kick = Math.max(0, this.kick - dt * 0.25);
    this.ready = d >= 0 && this.aligned && Math.abs(want - this.elev) < 0.05;
    const prev = this.t;
    if (this.stage === 'mk1' || this.stage === 'mk2') this.single(dt, prev);
    else this.clustered(dt, prev);
    this.place();
  }
  /** Sandbox I and II: build the cell, ram it up the tube, the coil fires it. */
  private single(dt: number, prev: number): void {
    void prev; prev = this.cycle(dt, 5.5, [1.95], this.ready);
    const t = this.t, c = this.cell, P = this.P;
    this.capMat.emissiveIntensity = t < 1.95 ? 0.3 + 1.6 * ease(t / 1.9) : 0.3 + 1.6 * (1 - ease((t - 1.95) / 0.3));
    this.coilMat.emissiveIntensity = 0.12 + 1.6 * window4(t, 1.4, 1.95, 1.95, 2.6);
    this.pusher.position.z = t < 1.2 ? -0.15 : t < 1.7 ? -0.15 + 0.12 * ease((t - 1.2) / 0.5) : -0.03 - 0.12 * ease((t - 2.4) / 0.6);
    if (t < 1.2) { // the jaws build the cell edge by edge
      c.group.visible = true;
      c.scale = 0.1 + 0.9 * ease(t / 0.9); c.unfold = this.stage === 'mk2' ? ease((t - 0.5) / 0.6) : 1;
      c.group.position.set(0, this.cy, CHAMBER_Z);
    } else if (t < 1.7) { // rammed up into the tube
      const u = ease((t - 1.2) / 0.5);
      c.unfold = 1 - u; c.scale = 1 - 0.4 * u;
      c.group.position.set(0, this.cy * (1 - u), CHAMBER_Z + (0.05 - CHAMBER_Z) * u);
    } else if (t < 1.95) c.group.visible = false;
    else if (t < 2.4) { // out of the muzzle
      const u = (t - 1.95) / 0.45;
      c.group.visible = true; c.unfold = 0; c.scale = 0.6;
      c.group.position.set(0, 0, P.L + 0.03 + u * 0.6);
    } else c.group.visible = false;
    if (prev < 1.95 && this.t >= 1.95) this.kick = 0.04;
    this.spin(dt, t < 1.2 ? 1 : 2);
  }
  /** Cluster I and Hive: build a tesseract, unfold it into its eight cubes, feed the tubes, fire. */
  private clustered(dt: number, prev: number): void {
    const hive = this.stage === 'cluster2', T = hive ? 6.5 : 7;
    void prev; prev = this.cycle(dt, T, hive ? [2.4] : [3.2, 5.3], this.ready);
    const t = this.t, c = this.cell, C = new THREE.Vector3(0, this.cy, CHAMBER_Z);
    // build, then unfold into the net
    c.group.visible = t < 1.5;
    if (t < 0.8) { c.scale = 0.1 + 0.9 * ease(t / 0.8); c.unfold = ease(t / 0.8); }
    else if (t < 1.5) c.scale = 1 - ease((t - 0.8) / 0.7);
    const split = ease((t - 0.8) / 0.7);
    const netPos = (k: number) => C.clone().add(new THREE.Vector3(NET[k][0], NET[k][1], NET[k][2]).multiplyScalar(CROSS * split));
    const fireAt = hive ? [2.4] : [3.2, 5.3];
    const loadAt = (k: number) => (hive ? 1.5 : 1.5 + 0.4 * (k % 4) + (k < 4 ? 0 : 2.1));
    this.cubes.forEach((cube, k) => {
      const s = loadAt(k);
      cube.visible = t > 0.8 && t < s + (hive ? 0.75 : 0.3);
      if (!cube.visible) return;
      const to = hive ? new THREE.Vector3(this.tubeXY[k][0], this.tubeXY[k][1], 0.06) : new THREE.Vector3(0, 0.058, 0.03);
      cube.position.copy(netPos(k)).lerp(to, ease((t - s) / (hive ? 0.7 : 0.3)));
      cube.scale.setScalar(Math.max(0.2, split));
    });
    if (!hive) { // the cluster turns one tube to the feed after each load
      let turns = 0;
      for (let k = 0; k < 8; k++) turns += ease((t - loadAt(k) - 0.3) / 0.12);
      this.cluster.rotation.z = (turns * Math.PI) / 2;
    }
    this.chanMat.emissiveIntensity = 0.2 + 1.6 * window4(t, 1.5, 1.8, 2.2, 2.6);
    let coilU = 0, capU = 1;
    for (const f of fireAt) { coilU = Math.max(coilU, window4(t, f - 0.5, f, f, f + 0.6)); if (t >= f && t < f + 0.4) capU = 0; }
    this.coilMat.emissiveIntensity = 0.12 + 1.6 * coilU;
    this.capMat.emissiveIntensity = 0.3 + 1.6 * capU * Math.min(1, t / 1.2);
    // the volley: cells leave the muzzles
    const fa = fireAt.find((f) => t >= f && t < f + 0.45);
    this.flying.forEach((f, k) => {
      f.visible = fa !== undefined && k < this.tubeXY.length;
      if (!f.visible) return;
      const [x, yy] = this.tubeXY[k], z0 = hive ? 0.28 : this.P.L + 0.02;
      f.position.set(x, yy, z0 + ((t - fa!) / 0.45) * 0.6);
    });
    for (const f of fireAt) if (prev < f && this.t >= f) this.kick = 0.04;
    this.spin(dt, t < 0.8 ? 1 : 2);
  }
}

/** Cluster II · Hive. */
export class HiveBlockout extends SandboxMortar { constructor() { super('cluster2'); } }

/* ============================================================ Remote I, Breach */

/**
 * Remote I and Remote II · Breach: the mortar's tube split lengthwise and laid flat, its jacket
 * halves now two rail housings whose inner faces are conductors with emitter arrays near the breech.
 * The arrays' beams grip the cell while it forms; a capacitor pack charges, the base coil fires and
 * current arcs between the rails behind the cell as it leaves. Breach adds armored rail shrouds with
 * heat-sink fins, accelerator coils that fire in sequence ahead of the cell, capacitors flanking the
 * breech that drain and recharge, and the autoloader: the breech block slides back under a revolving
 * magazine of folded cells, it turns one chamber, a cell drops through the gate and the block rams it.
 */
export class RemoteRailgun extends Blockout {
  private gun = new THREE.Group();
  private slide = new THREE.Group();
  private axis = new THREE.Vector3();
  private pitch = 0;
  private recoil = 0;
  private lift: Ram;
  private liftA: THREE.Vector3;
  private block = new THREE.Group();
  private rammer: Ram | null = null;
  private drum = new THREE.Group();
  private beams: THREE.Object3D[] = [];
  private coils: { mat: THREE.MeshStandardMaterial; z: number }[] = [];
  private capMat = driven(0.3);
  private arc: THREE.Mesh;
  private fly = 0;
  private END: number;
  private flow = 0;
  private railMat = driven(0.25);
  private glints: THREE.Mesh[] = [];
  constructor(readonly tier: 1 | 2 = 2) {
    super();
    const T2 = tier === 2, END = (this.END = T2 ? 0.56 : 0.42);
    this.range = T2 ? 5.5 : 5;
    const tr = this.turret, gun = this.gun, sl = this.slide;
    let y = this.plinth();
    y = this.column(y, T2 ? 0.28 : 0.26, 0.1, 0.1, 0.27, 0.22);
    const floor = this.mount(y, T2 ? 0.56 : 0.52, 0.3, T2 ? 0.28 : 0.26);
    const AX = floor + 0.19;
    this.axis.set(0, AX, 0);
    for (const sx of [-1, 1]) {
      this.cheek(sx, 0.16, 0.06, floor, AX, 0.14, 0.07);
      tr.add(cable([new THREE.Vector3(sx * 0.06, floor + 0.03, -0.2), new THREE.Vector3(sx * 0.2, floor + 0.03, -0.2), new THREE.Vector3(sx * 0.27, floor + 0.08, -0.1), new THREE.Vector3(sx * 0.255, AX - 0.03, -0.03)], 0.012, GEN.rubber));
    }
    // the capacitor pack on the turret floor (inherited from Sandbox II): you see it charge
    at(box(0.14, 0.06, 0.09, GEN.gunmetalDark, 0.008), 0, floor, -0.2, tr);
    for (let k = 0; k < 3; k++) joint(at(box(0.11, 0.008, 0.004, this.capMat, 0.001), 0, floor + 0.014 + k * 0.016, -0.246, tr));
    this.liftA = new THREE.Vector3(0, floor, 0.17);
    joint(at(box(0.05, 0.014, 0.05, GEN.trim, 0.004), 0, floor, 0.17, tr));
    this.lift = new Ram(tr, 0.05, 0.022);

    // ---- the gun: a cradle on the trunnions, the slide that recoils on it
    at(gun, 0, AX, 0, tr);
    at(box(0.31, 0.02, 0.3, GEN.gunmetal, 0.005), 0, -0.13, 0, gun);
    for (const sx of [-1, 1]) joint(at(cylX(0.036, 0.03, GEN.trim, 20), sx * 0.155, 0, 0, gun));
    at(sl, 0, 0, 0, gun);
    const hz0 = T2 ? -0.33 : -0.2;
    at(box(0.3, 0.06, 0.1 - hz0, GEN.armor, 0.012), 0, -0.11, (0.1 + hz0) / 2, sl); // breech housing (Breach: + the rammer tray)
    joint(at(box(0.306, 0.008, 0.106 - hz0, GEN.trim, 0.003), 0, -0.075, (0.1 + hz0) / 2, sl));
    const C = 0.088, RR = 0.05, len = END + 0.14, zc = (END - 0.14) / 2;
    for (const sx of [-1, 1] as const) {
      // the split tube: a half-shell rail housing, its flat inner face a conductor
      joint(at(halfShell(RR, len, sx, DOUBLE_GUN), sx * C, 0, zc, sl));
      joint(at(box(0.008, 2 * RR, len, GEN.trim, 0.002), sx * (C - 0.004), -RR, zc, sl));
      joint(at(box(0.002, 0.006, len * 0.86, this.railMat, 0.0005), sx * (C - 0.0085), 0.022, zc + 0.03, sl)); // the conductor's lit strip
      for (let k = 0; k < 2; k++) { // pulses of energy travelling down it
        const gl = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.006, 0.08), new THREE.MeshBasicMaterial({ color: ROLE.area.clone().lerp(new THREE.Color('#ffffff'), 0.4), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
        gl.position.set(sx * (C - 0.004), 0.054, 0); sl.add(gl); this.glints.push(gl); // along the conductor's top edge, where the camera sees it
      }
      joint(at(box(0.004, 0.003, len * 0.92, this.railMat, 0.0005), sx * (C - 0.004), 0.05, zc + 0.01, sl)); // the conductor's lit top edge
      joint(at(box(0.07, 0.12, 0.04, GEN.armor, 0.008), sx * (C + 0.025), -0.06, -0.14, sl)); // rear end block
      joint(at(box(0.07, 0.12, 0.05, GEN.armor, 0.008), sx * (C + 0.025), -0.06, END, sl)); // muzzle tip
      // emitter arrays near the breech, and the beams they grip the cell with
      for (const z of [-0.08, -0.04, 0.0]) for (const yy of [-0.02, 0.03]) {
        joint(at(cylX(0.007, 0.004, this.emit, 12), sx * (C - 0.0095), yy, z, sl));
        const b = new THREE.Vector3(sx * (C - 0.011), yy, z), cpt = new THREE.Vector3(sx * 0.018, 0.03 + (yy > 0 ? 0.012 : -0.012), -0.04 + (z + 0.04) * 0.3);
        const m = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 1, 6), this.emit));
        m.position.copy(b).add(cpt).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cpt.clone().sub(b).normalize()); m.scale.y = b.distanceTo(cpt);
        m.visible = false; sl.add(m); this.beams.push(m);
      }
      if (T2) {
        // armored rail shrouds with heat-sink fins
        joint(at(halfShell(RR + 0.012, 0.4, sx, DOUBLE_ARMOR), sx * C, 0, 0.32, sl));
        for (let k = 0; k < 7; k++) joint(at(box(0.012, 0.09, 0.008, GEN.trim, 0.002), sx * (C + RR + 0.016), -0.045, 0.15 + k * 0.055, sl));
        joint(at(cylZ(0.018, 0.24, GEN.gunmetal, 14), sx * 0.11, -0.072, 0.26, sl)); // recoil buffers
        joint(at(cylZ(0.022, 0.03, GEN.trim, 14), sx * 0.11, -0.072, 0.15, sl));
        // capacitors flanking the breech, cabled into the base coil
        const cap = at(new THREE.Group(), sx * 0.26, -0.06, -0.21, sl);
        joint(at(cylZ(0.035, 0.18, GEN.gunmetalDark, 18), 0, 0, 0, cap));
        for (const z of [-0.05, 0, 0.05]) joint(at(cylZ(0.037, 0.008, this.capMat, 18), 0, 0, z, cap));
        joint(at(box(0.08, 0.02, 0.05, GEN.gunmetal, 0.004), -sx * 0.06, -0.035, 0.04, cap));
        sl.add(cable([new THREE.Vector3(sx * 0.26, -0.04, -0.12), new THREE.Vector3(sx * 0.25, 0.0, -0.04), new THREE.Vector3(sx * 0.2, 0.04, 0.04), new THREE.Vector3(sx * 0.15, 0.03, 0.08)], 0.01, GEN.rubber));
      }
    }
    // the base coil round both rails (Remote I and Breach), then Breach's accelerator coils
    for (const z of T2 ? [0.08, 0.2, 0.3, 0.4, 0.5] : [0.08]) {
      const mat = driven(0.1);
      joint(at(coil(z === 0.08 ? 0.15 : 0.165, 0.016, GEN.gunmetal), 0, 0, z, sl)); // the coil's armored housing
      joint(at(coil(z === 0.08 ? 0.134 : 0.149, 0.005, mat), 0, 0, z, sl)); // its winding, lit when it fires
      for (const sx of [-1, 1]) joint(at(box(0.02, 0.03, 0.03, GEN.gunmetal, 0.004), sx * (z === 0.08 ? 0.142 : 0.155), -0.015, z, sl));
      this.coils.push({ mat, z });
    }
    if (T2) {
      joint(at(box(2 * (C + RR) + 0.032, 0.028, 0.06, GEN.armor, 0.008), 0, 0.05, END, sl)); // muzzle bridge
      joint(at(box(2 * C - 0.02, 0.04, 0.004, this.inlay, 0.001), 0, 0.005, END - 0.02, sl));
    }
    const arcMat = new THREE.MeshBasicMaterial({ color: ROLE.area.clone().lerp(new THREE.Color('#ffffff'), 0.5), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.arc = new THREE.Mesh(new THREE.BoxGeometry(2 * C - 0.02, 0.004, 0.006), arcMat);
    this.arc.visible = false; sl.add(this.arc);
    // the breech block: Remote I's is a fixed plug; Breach's rides a rammer under the magazine
    at(this.block, 0, -0.05, -0.12, sl);
    joint(at(box(0.168, 0.09, 0.04, GEN.gunmetal, 0.008), 0, 0, 0, this.block));
    joint(at(box(0.12, 0.004, 0.03, this.inlay, 0.001), 0, 0.09, 0, this.block));
    if (T2) {
      joint(at(box(0.05, 0.05, 0.02, GEN.trim, 0.005), 0, -0.05, -0.32, sl)); // rammer anchor
      this.rammer = new Ram(sl, 0.03, 0.014);
      // the revolving magazine: four chambers with armored windows, a folded cell visible in each
      at(this.drum, 0, 0.11, -0.22, sl);
      joint(at(cylX(0.055, 0.15, GEN.armor, 24), 0, 0, 0, this.drum));
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2, w = at(new THREE.Group(), 0, 0, 0, this.drum);
        w.rotation.x = a;
        joint(at(box(0.1, 0.006, 0.034, GEN.trim, 0.002), 0, 0.053, 0, w));
        joint(at(box(0.08, 0.004, 0.024, GEN.gunmetalDark, 0.001), 0, 0.057, 0, w));
        const cell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.016, 0.016, 0.016)), new THREE.LineBasicMaterial({ color: ROLE.area.clone().multiplyScalar(1.6) }));
        cell.position.set(0, 0.062, 0); w.add(cell);
      }
      for (const sx of [-1, 1]) {
        const end = at(new THREE.Group(), sx * 0.08, 0, 0, this.drum); // ratchet wheels on the ends
        joint(at(cylX(0.06, 0.012, GEN.gunmetal, 24), 0, 0, 0, end));
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, t = joint(at(box(0.012, 0.012, 0.01, GEN.trim, 0.002), 0, Math.cos(a) * 0.062 - 0.006, Math.sin(a) * 0.062, end)); t.rotation.x = -a; }
        joint(at(box(0.016, 0.16, 0.05, GEN.gunmetal, 0.004), sx * 0.1, -0.05, -0.22, sl)); // magazine bracket
      }
      joint(at(box(0.04, 0.025, 0.035, GEN.trim, 0.004), 0, 0.045, -0.175, sl)); // the gate the cell drops through
    }
    sl.add(this.cell.group);
    this.place();
  }
  private place(): void {
    this.gun.rotation.x = this.pitch;
    this.slide.position.z = -this.recoil;
    this.lift.set(this.liftA, pitched(this.axis, this.pitch, 0, -0.13, 0.13));
    this.rammer?.set(new THREE.Vector3(0, -0.025, -0.31), new THREE.Vector3(0, -0.025, this.block.position.z - 0.025));
  }
  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    // aim: turn, and depress the barrel down onto traffic below it
    const d = this.traverse(dt, targets, 0.9, 0.25);
    let want = 0.05;
    if (d >= 0) {
      const ax = this.gun.getWorldPosition(new THREE.Vector3());
      want = Math.min(0.42, Math.max(-0.15, Math.atan2(ax.y - targets[0].y, Math.max(0.2, d - 0.1))));
    }
    this.pitch += Math.max(-0.6 * dt, Math.min(0.6 * dt, want - this.pitch));
    const T2 = this.tier === 2, period = T2 ? 5 : 4;
    // the timeline: [load] > form (beams grip, it unfolds, capacitors charge) > fire; it holds charged until on target
    const formAt = T2 ? 1.45 : 0, fireAt = T2 ? 2.3 : 1.6;
    const prev = this.cycle(dt, period, [fireAt], d >= 0 && this.aligned && Math.abs(want - this.pitch) < 0.04);
    const t = this.t, c = this.cell;
    if (T2) {
      const open = window4(t, 0, 0.45, 0.95, 1.45);
      this.block.position.z = -0.12 - 0.1 * open;
      if (t > 0.45 && t < 0.95) this.drum.rotation.x = -(Math.PI / 2) * ease((t - 0.45) / 0.5);
    }
    const holdZ = -0.04, cyH = 0.03;
    this.beams.forEach((b) => (b.visible = t >= formAt && t < fireAt));
    if (T2 && t < 0.45) c.group.visible = false;
    else if (T2 && t < 0.95) { // a folded cell drops from the magazine through the gate
      const u = ease((t - 0.45) / 0.5);
      c.group.visible = true; c.unfold = 0; c.scale = 0.55;
      c.group.position.set(0, 0.04 - 0.03 * u, -0.175 + 0.02 * u);
    } else if (T2 && t < formAt) c.group.position.set(0, 0.012, this.block.position.z + 0.05);
    else if (t < fireAt) { // held by the arrays' beams: it forms / unfolds into 4D
      const u = ease((t - formAt) / (fireAt - formAt - 0.2));
      c.group.visible = true; c.unfold = u; c.scale = T2 ? 0.55 + 0.45 * u : 0.15 + 0.85 * u;
      c.group.position.set(0, 0.012 + (cyH - 0.012) * u, (T2 ? -0.07 : holdZ) + (T2 ? 0.03 * u : 0));
    }
    // charging and firing: capacitors build, the coils fire in sequence ahead of the cell, current arcs behind it
    const charge = t < fireAt ? ease((t - formAt * 0.5) / (fireAt - formAt * 0.5)) : 1 - ease((t - fireAt) / 0.25) + ease((t - fireAt - 0.6) / (period - fireAt - 0.8));
    this.capMat.emissiveIntensity = 0.3 + 1.6 * Math.min(1, Math.max(0, charge));
    // energy flows down the rails all the time: slow when idle, quicker and brighter as it charges
    const ch = Math.min(1, Math.max(0, charge));
    this.flow += dt * (0.22 + 0.33 * ch);
    this.railMat.emissiveIntensity = 0.25 + 1.1 * ch;
    const span = this.END + 0.1;
    this.glints.forEach((gl, k) => {
      const u = (this.flow + (k % 2) * 0.5) % 1;
      gl.position.z = -0.1 + u * span;
      (gl.material as THREE.MeshBasicMaterial).opacity = (0.35 + 0.55 * ch) * Math.sin(u * Math.PI);
    });
    const ft = t - fireAt;
    if (ft >= 0 && ft < 0.32) {
      const u = ft / 0.32;
      this.fly = holdZ + (this.END + 0.4 - holdZ) * u * u; // it accelerates down the rails
      c.group.visible = true; c.unfold = Math.max(0, 1 - u * 4); c.scale = 0.55;
      c.group.position.set(0, 0.0, this.fly);
      this.arc.visible = this.fly < this.END; this.arc.position.set(0, 0.0, Math.max(holdZ, this.fly - 0.05));
    } else {
      this.arc.visible = false;
      if (ft >= 0.32) c.group.visible = false;
    }
    for (const k of this.coils) {
      const pre = k.z === 0.08 ? window4(t, fireAt - 0.5, fireAt, fireAt, fireAt + 0.3) : 0;
      const pass = ft >= 0 && ft < 0.6 ? Math.exp(-(((this.fly - k.z) / 0.06) ** 2)) * Math.max(0, 1 - ft / 0.6) : 0;
      // the windings pick up the energy flowing past them (soft swells, never a flash)
      let hum = 0;
      for (let g = 0; g < 2; g++) hum = Math.max(hum, Math.exp(-(((-0.1 + ((this.flow + g * 0.5) % 1) * span - k.z) / 0.05) ** 2)));
      k.mat.emissiveIntensity = 0.1 + 1.8 * Math.max(pre, pass) + (0.15 + 0.35 * ch) * hum;
    }
    if (prev < fireAt && t >= fireAt) this.recoil = T2 ? 0.045 : 0.035;
    this.recoil = Math.max(0, this.recoil - dt * 0.07);
    this.place();
    this.spin(dt, t >= formAt && t < fireAt ? 2 : 1);
  }
}

/** Remote II · Breach. */
export class BreachBlockout extends RemoteRailgun { constructor() { super(2); } }

/* ================================================== Inspector IV · Panopticon */


/** Panopticon block-out: Inspector III whose pod posts grow into three arms, out, straight, then in, framing the halo. */
export class PanopticonBlockout extends Inspector {
  constructor() {
    super(3);
    const r = this.root;
    const haloY = (this as unknown as { haloY: number }).haloY;
    const lit = new THREE.MeshStandardMaterial({ color: ROLE.dmg, emissive: ROLE.dmg, emissiveIntensity: 1.6 });
    for (const th of [60, 180, 300].map((d) => (d * Math.PI) / 180)) {
      const u = (rad: number, y: number) => new THREE.Vector3(Math.sin(th) * rad, y, Math.cos(th) * rad);
      const p0 = u(0.32, 0.2), p1 = u(0.45, 0.26), p2 = u(0.45, haloY - 0.03), p3 = u(0.25, haloY + 0.09);
      r.add(joint(strut(p0, p1, 0.016, GEN.armor)), joint(strut(p1, p2, 0.018, GEN.armor)), joint(strut(p2, p3, 0.016, GEN.armor)));
      const out = u(0.019, 0); // a lit conduit up the outside of the arm
      r.add(joint(strut(p1.clone().add(out).setY(p1.y + 0.03), p2.clone().add(out).setY(p2.y - 0.04), 0.004, lit)));
      for (const p of [p1, p2]) { const k = joint(at(box(0.045, 0.045, 0.045, GEN.gunmetal, 0.008), p.x, p.y - 0.0225, p.z, r)); k.rotation.y = th; }
      // the sensor head at each tip, looking down into the halo
      const head = at(new THREE.Group(), p3.x, p3.y, p3.z, r);
      head.lookAt(0, haloY - 0.05, 0);
      joint(at(box(0.05, 0.04, 0.06, GEN.armor, 0.008), 0, -0.02, 0, head));
      joint(at(cylZ(0.016, 0.006, lit, 16), 0, 0, 0.032, head));
    }
  }
}

/* ===================================================== Throttler IV · Deadlock */

/** Deadlock block-out: Throttler III with lock towers carrying a crown, and deadbolts that slam into the lens heads. */
export class DeadlockBlockout extends Throttler {
  private bolts: THREE.Object3D[] = [];
  private lt = 0;
  constructor() {
    super(3);
    const r = this.root;
    const rams = (this as unknown as { rams: { head: THREE.Object3D; base: number }[] }).rams;
    const lit = new THREE.MeshStandardMaterial({ color: ROLE.sup, emissive: ROLE.sup, emissiveIntensity: 1.6 });
    const tops: THREE.Vector3[] = [];
    for (const { head, base } of rams) {
      const g = head.parent!;
      const uH = base - 0.12, crown = base + 0.05 + 0.1;
      // a lock tower beside the pylon, from the drive upright to the crown
      at(box(0.04, crown - uH, 0.05, GEN.armor, 0.006), 0.07, uH, 0, g);
      joint(at(box(0.006, crown - uH - 0.04, 0.004, lit, 0.001), 0.07, uH + 0.02, 0.026, g));
      // the deadbolt housing at the lifted head's height, and the bolt
      const hy = base + 0.05 + 0.012;
      joint(at(box(0.034, 0.034, 0.05, GEN.gunmetal, 0.005), 0.045, hy - 0.004, 0, g));
      const bolt = at(new THREE.Group(), 0.05, hy + 0.006, 0, g);
      joint(at(box(0.03, 0.014, 0.016, GEN.trim, 0.003), 0, 0, 0, bolt));
      this.bolts.push(bolt);
      const p = new THREE.Vector3(0.07, crown, 0);
      g.updateMatrix(); p.applyMatrix4(g.matrix);
      tops.push(p);
    }
    // the crown: heavy beams joining the four lock towers
    for (let k = 0; k < tops.length; k++) {
      const a = tops[k], b = tops[(k + 1) % tops.length];
      const m = joint(new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b) + 0.05, 0.035, 0.04), GEN.armor));
      m.position.copy(a).add(b).multiplyScalar(0.5); m.position.y += 0.0175;
      m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
      m.castShadow = true; r.add(m);
      const s = joint(new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b) - 0.04, 0.005, 0.042), lit));
      s.position.copy(m.position); s.position.y += 0.005; s.rotation.y = m.rotation.y; r.add(s);
    }
  }
  protected override animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    super.animate(dt, t, targets);
    // placeholder cycle (Deadlock's mechanic is open): the deadbolts slam into the lens heads, hold, and draw back
    this.lt = (this.lt + dt) % 4;
    const lock = window4(this.lt, 1.0, 1.08, 1.85, 2.15);
    for (const b of this.bolts) b.position.x = 0.05 - 0.028 * lock;
  }
}
