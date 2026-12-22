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
import { Foundation, GEN, ROLE, annulus, at, box, cyl, joint, ring, strut, wall } from './kit';
import { Tower3D, turn, wrap } from './core';
import { Tesseract } from './tesseract';
import { Inspector, POD_R } from './inspector';
import { Throttler } from './throttler';
import { DataStream } from './datastream';
const D2R = Math.PI / 180;

const CELL = 0.04; // nominal size: spins out to ~0.077 radius
const ease = (u: number): number => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
/** 0 before a, rising over [a, b], held, falling over [c, d], 0 after. */
const window4 = (t: number, a: number, b: number, c: number, d: number): number => (t < a || t > d ? 0 : t < b ? ease((t - a) / (b - a)) : t < c ? 1 : 1 - ease((t - c) / (d - c)));

/** A square prism with chamfered corners (origin at the bottom center). */
export function chamfered(w: number, h: number, c: number, mat: THREE.Material): THREE.Mesh {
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
export class Ram {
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

export abstract class Blockout extends Tower3D {
  protected override stepped(): void { if (this.drive) this.drive.fired = false; }
  protected cell: Tesseract;
  protected inlay: THREE.MeshStandardMaterial;
  protected emit: THREE.MeshStandardMaterial;
  protected turret = new THREE.Group();
  protected t = 0;
  constructor(dims: 3 | 4 = 4) {
    super();
    this.inlay = this.addGlow(ROLE.area, 1.2, 1.8); // bright enough to bloom, like the Inspector's lit strips
    this.emit = this.addGlow(ROLE.area, 2.0, 2.8);
    this.base(ROLE.area, 0.72, 0.42);
    this.range = 4.5;
    this.cell = new Tesseract(ROLE.area, CELL, dims);
  }
  /** The family's layered plinth, chamfered-square. Returns the top height. */
  protected plinth(full = true, kind: 'base' | 'cluster1' | 'cluster2' | 'remote1' | 'remote2' = 'base'): number {
    const r = this.root;
    if (!full) { // the first tier stands on the upper two layers only
      at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0, 0, r);
      joint(at(chamfered(0.624, 0.004, 0.1, this.inlay), 0, 0.02, 0, r));
      at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.045, 0, r);
      this.dress(1, [[0.62, 0.1, 0, 0.045], [0.44, 0.07, 0.045, 0.04]], 0.085);
      return 0.085;
    }
    at(chamfered(0.86, 0.03, 0.14, GEN.gunmetalDark), 0, 0, 0, r);
    joint(at(chamfered(0.864, 0.004, 0.14, this.inlay), 0, 0.012, 0, r));
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; joint(at(box(0.05, 0.005, 0.012, this.inlay, 0.001), Math.sin(a) * 0.41, 0.03, Math.cos(a) * 0.41, r)).rotation.y = a; }
    at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0.03, 0, r);
    joint(at(chamfered(0.624, 0.004, 0.1, this.inlay), 0, 0.05, 0, r));
    at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.075, 0, r);
    if (kind !== 'base') this.branchBase(kind);
    this.dress(kind === 'base' ? 2 : kind.endsWith('1') ? 3 : 4, [[0.86, 0.14, 0, 0.03], [0.62, 0.1, 0.03, 0.045], [0.44, 0.07, 0.075, 0.04]], 0.115);
    return 0.115;
  }
  /**
   * The shared power foundation (round 53; see Foundation in kit) round the chamfered layers ([width, chamfer, y, h]).
   * Its conduits run in on the diagonals to the buttress fins' feet; the radiator fins go on the chamfered faces, since
   * the branches' lockers and outriggers sit on the long ones.
   */
  private dress(tier: number, L: number[][], _top: number): void {
    const oct = (w: number, c: number) => (i: number) => {
      const h = w / 2 - i, cc = Math.max(0.01, c - 0.83 * i);
      return [[h - cc, h], [h, h - cc], [h, -(h - cc)], [h - cc, -h], [-(h - cc), -h], [-h, -(h - cc)], [-h, h - cc], [-(h - cc), h]].map(([x, z]) => new THREE.Vector2(x, z));
    };
    this.powerBase = new Foundation(this.root, {
      tier, color: this.inlay.emissive.clone(),
      layers: L.map(([w, c, y, h]) => ({ outline: oct(w, c), y, h })),
      feeds: [45, 135, 225, 315].map((d) => ({ a: d * D2R, foot: new THREE.Vector3(Math.sin(d * D2R) * 0.29, 0, Math.cos(d * D2R) * 0.29) })),
      finFaces: (len) => len < 0.2,
    });
  }
  /**
   * The base reforms with each branch tier (user, round 47: it used to gain a layer at Sandbox II and then never change,
   * branches included). Cluster stores cells: an armored locker on each side of the bottom layer, showing a folded cell
   * behind dark glass; Hive widens each into a magazine bin with three windows. Remote braces against recoil: hydraulic
   * outriggers from the middle layer's sides down to foot pads; Breach makes them heavy, twin-beamed and bolted. (They
   * moved from the corners to the sides in round 51; the corners carry the plinth's piers.)
   */
  private branchBase(kind: 'cluster1' | 'cluster2' | 'remote1' | 'remote2'): void {
    const r = this.root, cellCol = ROLE.area.clone().multiplyScalar(1.6);
    const stored = (parent: THREE.Object3D, x: number, y: number, z: number) => {
      const c = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.026, 0.026, 0.026)), new THREE.LineBasicMaterial({ color: cellCol.clone().multiplyScalar(1.5) }));
      c.rotation.set(0.5, 0.6, 0); at(c, x, y, z, parent);
    };
    for (let k = 0; k < 4; k++) {
      const a = k * 90 * D2R, cl = kind === 'cluster1' || kind === 'cluster2';
      const rad = cl ? 0.385 : 0.37;
      const g = at(new THREE.Group(), Math.sin(a) * rad, 0.03, Math.cos(a) * rad, r); g.rotation.y = a;
      if (cl) {
        const W = kind === 'cluster2' ? 0.3 : 0.12, xs = kind === 'cluster2' ? [-0.095, 0, 0.095] : [0];
        joint(at(box(W, 0.068, 0.085, GEN.armor, 0.007), 0, 0, 0, g)); // the locker (Hive: a magazine bin)
        for (const x of xs) { joint(at(box(0.07, 0.042, 0.004, GEN.darkGlass, 0.002), x, 0.012, 0.0425, g)); stored(g, x, 0.033, 0.028); } // window, cell
        joint(at(box(W - 0.042, 0.004, 0.004, this.inlay, 0.001), 0, 0.058, 0.043, g)); // lit strip over it
        for (const sx of [-1, 1]) joint(at(box(0.01, 0.07, 0.09, GEN.trim, 0.002), sx * (W / 2 - 0.002), -0.001, 0, g)); // bands
      } else {
        const T2 = kind === 'remote2';
        // a hinge block on the middle layer's corner, a beam down to a pad, a ram braced under it
        const hinge = new THREE.Vector3(0, 0.03, -0.055), pad = new THREE.Vector3(0, -0.0, 0.05);
        joint(at(box(0.06, 0.05, 0.03, GEN.gunmetal, 0.004), 0, 0, -0.06, g));
        joint(at(cyl(T2 ? 0.04 : 0.032, T2 ? 0.012 : 0.009, GEN.gunmetal, 16), pad.x, 0, pad.z, g)); // foot pad
        joint(at(ring(T2 ? 0.04 : 0.032, 0.0025, this.inlay, 20), pad.x, T2 ? 0.006 : 0.0045, pad.z, g)); // its lit rim
        if (T2) for (let b = 0; b < 4; b++) { const ba = (b * 90 + 45) * D2R; joint(at(cyl(0.005, 0.016, GEN.trim, 6), Math.sin(ba) * 0.026, 0, pad.z + Math.cos(ba) * 0.026, g)); } // bolted down
        const foot = pad.clone().add(new THREE.Vector3(0, T2 ? 0.012 : 0.009, 0));
        for (const sx of T2 ? [-0.014, 0.014] : [0]) {
          const bm = joint(strut(hinge.clone().add(new THREE.Vector3(sx, 0, 0)), foot.clone().add(new THREE.Vector3(sx, 0.004, -0.01)), T2 ? 0.011 : 0.01, GEN.trim)); g.add(bm);
        }
        const ramA = new THREE.Vector3(0, 0.012, -0.045), ramB = foot.clone().add(new THREE.Vector3(0, 0.006, -0.012));
        g.add(joint(strut(ramA, ramB, 0.006, GEN.gunmetal)));
        if (T2) g.add(joint(strut(ramA.clone().lerp(ramB, 0.35), ramA.clone().lerp(ramB, 0.45), 0.0055, this.inlay))); // lit band on the ram
        joint(at(box(0.03, 0.004, 0.003, this.inlay, 0.001), 0, 0.03, -0.0445, g)); // status light on the hinge
      }
    }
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
  protected cheek(sx: number, xIn: number, w: number, floor: number, axis: number, zb: number, zt: number, armored = false): void {
    const tr = this.turret, x0 = sx > 0 ? xIn : -xIn - w;
    at(profileX([[-zb, floor], [zb, floor], [zt, axis + 0.06], [-zt, axis + 0.06]], x0, w, GEN.armor), 0, 0, 0, tr);
    if (armored) {
      // from tier II: an armor plate on the cheek's front face, with a lit line up it
      const dy = axis + 0.06 - floor, dz = zt - zb, len = Math.hypot(dy, dz), th = Math.atan2(dz, dy);
      const pl = at(new THREE.Group(), sx * (xIn + w / 2), floor + dy / 2, (zb + zt) / 2, tr);
      pl.rotation.x = th;
      pl.translateZ(0.007);
      joint(at(box(w + 0.01, len * 0.82, 0.012, GEN.gunmetal, 0.004), 0, -len * 0.41, 0, pl));
      joint(at(box(0.006, len * 0.6, 0.004, this.inlay, 0.001), 0, -len * 0.3, 0.007, pl));
    }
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
  /**
   * Set by the game: its simulation decides where the turret points and when it fires, and the machine follows.
   * `until` is the time left before the next shot, `fired` is set for the frame a shot leaves.
   */
  drive: { yaw: number; until: number; fired: boolean; target: THREE.Vector3 | null } | null = null;
  /** World positions a shot leaves from: the muzzle, or a pod's ports. */
  abstract muzzles(): THREE.Vector3[];
  /** Reports a shot to whoever draws it (the lab; the game draws from its simulation's events). */
  protected shoot(kind: 'lob' | 'salvo' | 'rail', flight: number, from: THREE.Vector3[], big = false): void {
    if (this.drive || !this.target) return;
    const to = this.target.clone().addScaledVector(this.vel, flight);
    this.onFire?.({ kind, from: from[0], muzzles: from, to, color: ROLE.area, big });
  }
  /** True once the turret points at where its target will be. */
  protected aligned = false;
  private lastSeen: THREE.Vector3 | null = null;
  private current: THREE.Vector3 | null = null;
  /** The target the turret is actually tracking (the one `traverse` picked). */
  protected target: THREE.Vector3 | null = null;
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
    if (this.drive) {
      tr.rotation.y = this.drive.yaw - this.root.rotation.y;
      this.target = this.drive.target;
      if (!this.target) return -1;
      const w = tr.getWorldPosition(new THREE.Vector3());
      return Math.hypot(this.target.x - w.x, this.target.z - w.z);
    }
    if (!targets.length) {
      this.aligned = false; this.lastSeen = null; this.current = null; this.target = null; this.dir = 0;
      this.idleFor += dt;
      if (this.idleFor > 1.5) tr.rotation.y = turn(tr.rotation.y, 0, rate * 0.5, dt);
      return -1;
    }
    this.idleFor = 0;
    // stick with the current target while it's still in range (the nearest-first list can swap two
    // hostiles at a similar distance every frame, which made the turret flip back and forth)
    let tgt = this.current && targets.includes(this.current) ? this.current : null;
    if (!tgt && this.lastSeen) for (const t of targets) if (t.distanceTo(this.lastSeen) < 0.15) { tgt = t; break; }
    const same = tgt !== null;
    if (!tgt) tgt = targets[0];
    this.current = tgt; this.target = tgt;
    if (same && this.lastSeen && dt > 0) this.vel.lerp(tgt.clone().sub(this.lastSeen).divideScalar(dt), 0.2);
    else this.vel.set(0, 0, 0);
    this.lastSeen = tgt.clone();
    const aim = tgt.clone().addScaledVector(this.vel, flight);
    const bearing = this.yawTo(tr, aim);
    if (!same) { this.lastBearing = bearing; this.omega = 0; this.dir = 0; } // a new target: start the estimate over
    if (dt > 0) this.omega += (Math.max(-1.5, Math.min(1.5, wrap(bearing - this.lastBearing) / dt)) - this.omega) * 0.15;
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
      // commit to a direction once chosen: reverse only if the other way is clearly quicker and there's far to go
      const mine = this.dir > 0 ? tPos : tNeg, other = this.dir > 0 ? tNeg : tPos, left = this.dir > 0 ? dPos : dNeg;
      if (this.dir === 0 || (best !== this.dir && other < 0.6 * mine && left > 0.8)) this.dir = best;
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
    if (this.drive) {
      // the game's shots: load at the pace that finishes just as it's due, hold there, jump on the shot itself
      const next = fires.find((f) => f > prev + 1e-4);
      if (this.drive.fired) { this.t = next ?? fires[0]; return this.t - 1e-3; }
      if (next === undefined) { this.t = prev + dt > fires[fires.length - 1] + 0.7 ? 0 : prev + dt; return prev; } // the shot's aftermath, then reload
      const gap = next - 2e-3 - prev;
      this.t = prev + Math.min(gap, dt * Math.max(1, gap / Math.max(dt, this.drive.until)));
      return prev;
    }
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
function driven(intensity: number, role: THREE.Color = ROLE.area): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: role === ROLE.area ? '#0d1d1a' : '#15111f', emissive: role, emissiveIntensity: intensity, roughness: 0.5 });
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

/**
 * The loader arm shared by the whole Sandbox line: a cradle with two emitter jaws on an arm that
 * pivots above the launcher. The cell is built in the cradle where the camera can see it, resting
 * on top of the machine, and the arm swings over to load it (into a mortar's muzzle, in front of a
 * pod's ports, down between a railgun's rails).
 */
class LoaderArm {
  readonly arm = new THREE.Group();
  private A: number;
  private off: number;
  private phiLoad: number;
  private phiRest: number;
  phi = 0;
  constructor(parent: THREE.Object3D, readonly P: THREE.Vector3, T: THREE.Vector3, rest: number, jaw: number, off: number, heavy: boolean, inlay: THREE.Material, emit: THREE.Material, postFrom: number | null) {
    const d = T.clone().sub(P);
    this.off = off;
    this.A = d.length() - off;
    this.phiLoad = Math.atan2(d.z, d.y);
    this.phiRest = rest; // where it rests, cradle up on top of the machine
    this.phi = this.phiRest;
    // the post and pivot hub
    if (postFrom !== null) joint(at(box(0.026, P.y - postFrom, 0.032, GEN.gunmetal, 0.004), 0, postFrom, P.z, parent));
    joint(at(cylX(0.022, 0.06, GEN.trim, 16), 0, P.y, P.z, parent));
    joint(at(cylX(0.012, 0.064, inlay, 12), 0, P.y, P.z, parent));
    at(this.arm, P.x, P.y, P.z, parent);
    const w = heavy ? 0.03 : 0.022;
    for (const x of heavy ? [-0.018, 0.018] : [0]) joint(at(box(w * (heavy ? 0.6 : 1), this.A, w, GEN.armor, 0.004), x, 0, 0, this.arm));
    if (heavy) joint(at(box(0.004, this.A * 0.8, 0.004, inlay, 0.001), 0, this.A * 0.1, w / 2, this.arm));
    // the cradle: a base plate and two emitter jaws the cell sits between
    joint(at(box(2 * jaw + 0.034, 0.012, 0.05, GEN.trim, 0.003), 0, this.A - 0.012, 0, this.arm));
    for (const sx of [-1, 1]) {
      joint(at(box(0.016, 2 * off, 0.042, GEN.armor, 0.004), sx * (jaw + 0.008), this.A, 0, this.arm));
      joint(at(box(0.003, off * 1.3, 0.028, emit, 0.001), sx * (jaw - 0.0015), this.A + off * 0.35, 0, this.arm));
    }
    this.set(0);
  }
  /** 0 = resting on top, 1 = at the load point. */
  set(u: number): void { this.phi = this.phiRest + (this.phiLoad - this.phiRest) * ease(u); this.arm.rotation.x = this.phi; }
  /** Where the cradle holds the cell, in the parent's frame. */
  cellPos(): THREE.Vector3 { const r = this.A + this.off; return new THREE.Vector3(this.P.x, this.P.y + r * Math.cos(this.phi), this.P.z + r * Math.sin(this.phi)); }
}

export type MortarStage = 'mk1' | 'mk2' | 'cluster1' | 'cluster2';
const MORTAR: Record<MortarStage, { full: boolean; col: [number, number, number]; mount: [number, number, number, boolean]; cheekIn: number; cheekW: number; ax: number }> = {
  mk1: { full: false, col: [0.24, 0.06, 0], mount: [0.44, 0.24, 0.22, false], cheekIn: 0.1, cheekW: 0.04, ax: 0.15 },
  mk2: { full: true, col: [0.26, 0.08, 0.08], mount: [0.52, 0.28, 0.26, true], cheekIn: 0.12, cheekW: 0.045, ax: 0.16 },
  cluster1: { full: true, col: [0.28, 0.08, 0.08], mount: [0.56, 0.3, 0.28, true], cheekIn: 0.13, cheekW: 0.05, ax: 0.19 },
  cluster2: { full: true, col: [0.3, 0.08, 0.08], mount: [0.62, 0.34, 0.32, true], cheekIn: 0.21, cheekW: 0.055, ax: 0.21 },
};
const CROSS = 0.026; // spacing of the eight cubes a tesseract unfolds into
/** The tesseract's 3D net (the Dali cross): a column of four cubes with four more round the second from the top. */
const NET: [number, number, number][] = [[0, -1.5, 0], [0, -0.5, 0], [0, 0.5, 0], [0, 1.5, 0], [1, 0.5, 0], [-1, 0.5, 0], [0, 0.5, 1], [0, 0.5, -1]];

/**
 * Sandbox I and II: a short, fat containment mortar. The cell is built in the loader's cradle on top
 * of the breech, the arm swings it over and drops it down the muzzle, and the launch coil inside the
 * breech (glowing through its side vents, fed by the capacitor pack from Sandbox II) fires it.
 * Sandbox II gains armor and machinery, not length: a slotted armor sleeve with lengthwise cooling
 * fins, recoil cylinders, a muzzle brake, a heavier twin-beam loader, hydraulic elevation, the
 * tesseract. (Rings round a barrel are Breach's alone.)
 * Cluster I and Cluster II · Hive: an armored artillery pod whose face is a grid of square ports
 * (2 x 2, then 4 x 2). The loader carries a tesseract in front of the face, it unfolds into its eight
 * cubes, and they slot into the ports, so the pod's face shows its loaded sandboxes; then it fires
 * them (Cluster I in two salvos of four, Hive all eight at once).
 */
export class SandboxMortar extends Blockout {
  private gun = new THREE.Group();
  private axis = new THREE.Vector3();
  private elev = 0; // starts level so the clip check sees axis-aligned parts
  private kick = 0;
  private ready = false;
  private rams: { ram: Ram; a: THREE.Vector3; b: [number, number, number] }[] = [];
  private loader: LoaderArm | null = null;
  private tube = new THREE.Group();
  private recoil = 0;
  private cubes: THREE.LineSegments[] = [];
  private shuttle = new THREE.Group();
  private drum = new THREE.Group();
  private rammer: Ram | null = null;
  private hiveTop = 0;
  private ports: THREE.Vector3[] = [];
  private coilMat = driven(0.12);
  private capMat = driven(0.6);
  private muzzle = 0;
  constructor(readonly stage: MortarStage) {
    super(stage === 'mk1' ? 3 : 4);
    const P = MORTAR[stage];
    const tr = this.turret, g = this.gun;
    const big = stage !== 'mk1', pod = stage === 'cluster1' || stage === 'cluster2';
    this.range = stage === 'mk1' ? 3.5 : stage === 'mk2' ? 4 : 4.5;
    let y = this.plinth(P.full, stage === 'cluster1' || stage === 'cluster2' ? stage : 'base');
    y = this.column(y, P.col[0], P.col[1], P.col[2], 0.27, P.col[0] * 0.8);
    const floor = this.mount(y, P.mount[0], P.mount[1], P.mount[2], P.mount[3]);
    const AX = floor + P.ax;
    this.axis.set(0, AX, 0);
    const hubX = P.cheekIn + P.cheekW;
    for (const sx of [-1, 1]) this.cheek(sx, P.cheekIn, P.cheekW, floor, AX, 0.13, 0.065, big);
    // elevation: a geared arc on the gun beside the left hub, meshing with a pinion fixed to the cheek
    const ax = -(hubX + 0.045);
    const arcG = new THREE.TorusGeometry(0.1, 0.009, 6, 24, 2.0);
    arcG.rotateZ(-1.0); arcG.rotateY(Math.PI / 2); arcG.rotateX(-0.58);
    joint(at(new THREE.Mesh(arcG, GEN.trim), ax, 0, 0, g));
    for (let k = 0; k < 14; k++) {
      const a = -1.0 + (k / 13) * 2.0, d = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.58);
      joint(at(box(0.012, 0.01, 0.01, GEN.gunmetal, 0.002), ax, d.y * 0.112, d.z * 0.112, g));
    }
    joint(at(cylX(0.016, 0.022, GEN.gunmetal, 12), ax, AX - 0.124, 0, tr));
    joint(at(box(0.03, 0.04, 0.05, GEN.gunmetalDark, 0.005), ax, AX - 0.17, 0, tr));
    joint(at(box(0.05, 0.02, 0.04, GEN.gunmetal, 0.004), -(hubX + 0.02), AX - 0.15, 0, tr));
    if (big) {
      // a capacitor pack on the turret floor charges the launch coil
      const back = -(P.mount[2] - 0.08);
      at(box(0.14, 0.06, 0.09, GEN.gunmetalDark, 0.008), 0, floor, back, tr);
      for (let k = 0; k < 3; k++) joint(at(box(0.11, 0.008, 0.004, this.capMat, 0.001), 0, floor + 0.014 + k * 0.016, back - 0.046, tr));
      for (const sx of [-1, 1]) tr.add(cable([new THREE.Vector3(sx * 0.06, floor + 0.03, back), new THREE.Vector3(sx * (hubX - 0.02), floor + 0.03, back + 0.02), new THREE.Vector3(sx * (hubX + 0.02), floor + 0.09, -0.08), new THREE.Vector3(sx * (hubX + 0.035), AX - 0.02, -0.03)], 0.011, GEN.rubber));
      for (const x of pod ? [-0.04, 0.04] : [0]) {
        this.rams.push({ ram: new Ram(tr, 0.08, 0.02), a: new THREE.Vector3(x, floor, 0.16), b: [x, pod ? -0.09 : -0.065, 0.0] });
        joint(at(box(0.05, 0.014, 0.05, GEN.trim, 0.004), x, floor, 0.16, tr));
      }
    }
    at(g, 0, AX, 0, tr);
    let T: THREE.Vector3, Pv: THREE.Vector3, top: number, jaw: number, off: number, rest: number;
    if (!pod) {
      // ---- the mortar: breech with the launch coil inside, a short fat barrel
      // Sandbox II keeps Sandbox I's size: its upgrade is machinery, not scale
      const mk2 = stage === 'mk2', bw = mk2 ? 0.15 : 0.14, bh = 0.12, r = 0.05, L = mk2 ? 0.21 : 0.2;
      this.muzzle = 0.02 + L;
      at(box(bw, bh, 0.16, GEN.armor, 0.012), 0, -bh / 2, -0.06, g);
      joint(at(box(bw + 0.006, 0.01, 0.164, GEN.trim, 0.003), 0, bh / 2 - 0.016, -0.06, g));
      for (const sx of [-1, 1]) {
        joint(at(cylX(0.03, P.cheekIn - bw / 2 + 0.012, GEN.trim, 20), sx * (P.cheekIn + bw / 2) / 2, 0, 0, g)); // trunnion pin
        // the coil inside the breech glows through vents in its sides (lengthwise slats)
        joint(at(box(0.004, 0.07, 0.1, GEN.gunmetalDark, 0.001), sx * (bw / 2 + 0.002), -0.045, -0.07, g));
        for (let k = 0; k < 3; k++) joint(at(box(0.003, 0.007, 0.085, this.coilMat, 0.001), sx * (bw / 2 + 0.004), -0.03 + k * 0.02, -0.07, g));
      }
      // the barrel (Sandbox II: on a recoil slide, so it's its own group), a dark bore, the muzzle lip
      at(this.tube, 0, 0, 0, g);
      at(cylZ(r, L, GEN.gunmetal, 28), 0, 0, 0.02 + L / 2, this.tube);
      // the lip stands 4 mm proud of the barrel's end and the bore sits just in front of it, so no two faces share a plane
      joint(at(cylZ(r - 0.012, 0.002, GEN.gunmetalDark, 24), 0, 0, 0.02 + L + 0.0055, this.tube));
      joint(at(cylZ(r + 0.008, 0.025, GEN.trim, 28), 0, 0, 0.02 + L - 0.0085, this.tube));
      if (mk2) {
        // the recoil system: the barrel rides an armored cradle and slides back on every shot, braked by two
        // hydraulic recoil cylinders along its top whose rods clamp to it; a yoke across them carries the loader
        at(box(2 * r + 0.034, 0.024, L * 0.9, GEN.armor, 0.006), 0, -(r + 0.024), 0.02 + L * 0.47, g); // cradle, out under the muzzle
        joint(at(box(2 * r + 0.02, 0.005, 0.004, this.inlay, 0.001), 0, -(r + 0.006), 0.02 + L * 0.92 + 0.001, g)); // its lit front edge
        for (const sx of [-1, 1]) {
          joint(at(box(0.012, 0.04, L * 0.9, GEN.gunmetal, 0.003), sx * (r + 0.011), -(r + 0.006), 0.02 + L * 0.47, g)); // cradle cheeks
          joint(at(cylZ(0.015, L * 0.75, GEN.gunmetal, 14), sx * 0.046, r + 0.008, 0.02 + L * 0.45, g)); // recoil cylinder, run forward
          joint(at(cylZ(0.011, 0.003, this.inlay, 12), sx * 0.046, r + 0.008, 0.02 + L * 0.825 + 0.0015, g)); // its lit end cap, facing front
          joint(at(box(0.004, 0.004, L * 0.6, this.inlay, 0.001), sx * 0.046, r + 0.023, 0.02 + L * 0.45, g)); // its lit pressure line
          joint(at(cylZ(0.006, 0.02, GEN.fin, 10), sx * 0.046, r + 0.008, 0.02 + L * 0.84, this.tube)); // rod
          joint(at(box(0.026, 0.02, 0.012, GEN.trim, 0.004), sx * 0.046, r - 0.002, 0.02 + L * 0.87, this.tube)); // clamp on the barrel
        }
        joint(at(box(0.12, 0.016, 0.03, GEN.armor, 0.004), 0, r + 0.022, 0.15, g)); // yoke
        // the coil also shows through a lit grille on the breech's top
        joint(at(box(bw * 0.6, 0.004, 0.09, GEN.gunmetalDark, 0.001), 0, bh / 2 + 0.001, -0.07, g));
        for (let k = 0; k < 3; k++) joint(at(box(0.006, 0.003, 0.08, this.coilMat, 0.001), -0.025 + k * 0.025, bh / 2 + 0.004, -0.07, g));
      }
      top = mk2 ? r + 0.038 : r; jaw = mk2 ? 0.07 : 0.05; off = mk2 ? 0.07 : 0.05; rest = mk2 ? -1.2 : -1.5;
      // the pivot sits high and forward so the arm passes over the muzzle on its way
      Pv = new THREE.Vector3(0, r + (mk2 ? 0.11 : 0.1), mk2 ? 0.15 : 0.17);
      T = new THREE.Vector3(0, 0, this.muzzle + (mk2 ? 0.12 : 0.1));
    } else {
      // ---- the artillery pod: a long armored body, square ports in its face
      const hive = stage === 'cluster2', W = hive ? 0.36 : 0.2, H = hive ? 0.2 : 0.18, z0 = hive ? -0.18 : -0.14, z1 = hive ? 0.24 : 0.22, zc = (z0 + z1) / 2, Lp = z1 - z0;
      at(box(W, H, Lp, GEN.armor, 0.014), 0, -H / 2, zc, g);
      for (const sx of [-1, 1]) {
        joint(at(box(0.016, H * 0.78, Lp * 0.62, GEN.gunmetal, 0.004), sx * (W / 2 + 0.008), -H * 0.39, zc - 0.02, g)); // layered side armor
        joint(at(box(0.003, 0.008, Lp * 0.5, this.inlay, 0.001), sx * (W / 2 + 0.017), 0.0, zc - 0.02, g)); // accent stripe
        joint(at(cylX(0.03, P.cheekIn - W / 2 - 0.016 + 0.012, GEN.trim, 20), sx * (P.cheekIn + W / 2 + 0.016) / 2, 0, 0, g)); // trunnion pin
        // vents along the pod's underside flanks, lit by the coils behind the ports
        joint(at(box(0.004, 0.04, Lp * 0.4, GEN.gunmetalDark, 0.001), sx * (W / 2 + 0.018), -H * 0.32, zc + Lp * 0.2, g));
        for (let k = 0; k < 2; k++) joint(at(box(0.003, 0.006, Lp * 0.36, this.coilMat, 0.001), sx * (W / 2 + 0.02), -H * 0.3 + k * 0.016, zc + Lp * 0.2, g));
        joint(at(box(0.003, 0.008, Lp * 0.6, this.inlay, 0.001), sx * W * 0.28, H / 2 + 0.013, zc - 0.03, g)); // top stripes
      }
      if (hive) joint(at(box(W * 0.84, 0.012, Lp - 0.07, GEN.gunmetal, 0.003), 0, H / 2, zc + 0.01, g)); // top plate (carries the autoloader's track)
      else joint(at(box(W * 0.84, 0.012, Lp * 0.72, GEN.gunmetal, 0.003), 0, H / 2, zc - 0.03, g)); // top plate
      joint(at(box(W + 0.03, H + 0.03, 0.05, GEN.armor, 0.01), 0, -(H + 0.03) / 2, z0 + 0.025, g)); // heavy rear end
      joint(at(box(0.05, 0.03, 0.03, GEN.trim, 0.005), 0, -0.015, z0 - 0.012, g)); // rear lug
      // the ports: bevelled square frames with a dark recess
      const xs = hive ? [-0.135, -0.045, 0.045, 0.135] : [-0.045, 0.045];
      for (const yy of [0.045, -0.045]) for (const x of xs) {
        joint(at(box(0.078, 0.078, 0.014, GEN.trim, 0.006), x, yy - 0.039, z1 + 0.006, g));
        joint(at(box(0.06, 0.06, 0.004, GEN.gunmetalDark, 0.002), x, yy - 0.03, z1 + 0.0135, g));
        this.ports.push(new THREE.Vector3(x, yy, z1 + 0.03));
      }
      for (let k = 0; k < 8; k++) { const c = wireCube(0.04); g.add(c); this.cubes.push(c); }
      top = H / 2 + 0.012; jaw = 0.07; off = 0.07; rest = -1.57;
      this.muzzle = z1;
      Pv = new THREE.Vector3(0, H / 2 + 0.1, z1 - 0.04);
      T = new THREE.Vector3(0, hive ? 0.03 : 0, z1 + 0.1);
      if (hive) {
        // Hive's autoloader (the apex, like Breach): a revolving magazine of folded tesseracts on top of the pod,
        // a shuttle that runs on a track to it and back, driven by a hydraulic rammer
        const ty = H / 2 + 0.012;
        this.hiveTop = ty;
        for (const sx of [-1, 1]) joint(at(box(0.012, 0.01, 0.36, GEN.trim, 0.002), sx * 0.045, ty, 0.03, g)); // track
        at(this.shuttle, 0, ty + 0.01, 0.17, g);
        joint(at(box(0.11, 0.04, 0.07, GEN.gunmetal, 0.006), 0, 0, 0, this.shuttle));
        joint(at(box(0.08, 0.004, 0.05, this.inlay, 0.001), 0, 0.04, 0, this.shuttle));
        for (const sx of [-1, 1]) joint(at(box(0.012, 0.03, 0.02, GEN.trim, 0.003), sx * 0.04, 0.04, 0.02, this.shuttle)); // holders for the cell
        joint(at(box(0.05, 0.045, 0.02, GEN.trim, 0.005), 0, ty, -0.165, g)); // rammer anchor
        this.rammer = new Ram(g, 0.03, 0.014);
        const dy = ty + 0.16;
        at(this.drum, 0, dy, -0.1, g);
        joint(at(cylX(0.06, 0.2, GEN.armor, 24), 0, 0, 0, this.drum));
        for (let k = 0; k < 4; k++) { // windows showing a folded tesseract in each chamber
          const a = (k / 4) * Math.PI * 2, w = at(new THREE.Group(), 0, 0, 0, this.drum);
          w.rotation.x = a;
          joint(at(box(0.13, 0.006, 0.036, GEN.trim, 0.002), 0, 0.058, 0, w));
          joint(at(box(0.1, 0.004, 0.026, GEN.gunmetalDark, 0.001), 0, 0.062, 0, w));
          const cell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.018, 0.018, 0.018)), new THREE.LineBasicMaterial({ color: ROLE.area.clone().multiplyScalar(1.6) }));
          cell.position.set(0, 0.068, 0); w.add(cell);
        }
        for (const sx of [-1, 1]) {
          const end = at(new THREE.Group(), sx * 0.105, 0, 0, this.drum); // ratchet wheels
          joint(at(cylX(0.066, 0.012, GEN.gunmetal, 24), 0, 0, 0, end));
          for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, tt = joint(at(box(0.012, 0.012, 0.01, GEN.trim, 0.002), 0, Math.cos(a) * 0.068 - 0.006, Math.sin(a) * 0.068, end)); tt.rotation.x = -a; }
          joint(at(box(0.016, dy - ty, 0.05, GEN.gunmetal, 0.004), sx * 0.125, ty, -0.1, g)); // magazine brackets
        }
        joint(at(box(0.04, 0.03, 0.035, GEN.trim, 0.004), 0, dy - 0.085, -0.065, g)); // the gate
      }
    }
    if (stage !== 'cluster2') this.loader = new LoaderArm(g, Pv, T, rest, jaw, off, big, this.inlay, this.emit, top);
    this.cell.group.position.copy(this.loader ? this.loader!.cellPos() : T);
    g.add(this.cell.group);
    this.place();
  }
  muzzles(): THREE.Vector3[] {
    this.gun.updateWorldMatrix(true, false);
    return (this.ports.length ? this.ports : [new THREE.Vector3(0, 0, this.muzzle + 0.03)]).map((p) => this.gun.localToWorld(p.clone()));
  }
  private place(): void {
    this.gun.rotation.x = -(this.elev - this.kick);
    for (const { ram, a, b } of this.rams) ram.set(a, pitched(this.axis, this.gun.rotation.x, b[0], b[1], b[2]));
    this.rammer?.set(new THREE.Vector3(0, this.hiveTop + 0.03, -0.155), new THREE.Vector3(0, this.hiveTop + 0.03, this.shuttle.position.z - 0.035));
  }
  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    const d = this.traverse(dt, targets, this.stage === 'mk1' ? 1.2 : 0.9, 1.0);
    const want = d < 0 ? 0.6 : Math.min(1.13, Math.max(0.75, 1.2 - 0.08 * d)); // idle: a neutral, ready angle
    this.elev += Math.max(-0.5 * dt, Math.min(0.5 * dt, want - this.elev));
    this.kick = Math.max(0, this.kick - dt * 0.25);
    this.ready = d >= 0 && this.aligned && Math.abs(want - this.elev) < 0.05;
    if (this.stage === 'mk1' || this.stage === 'mk2') this.mortar(dt);
    else if (this.stage === 'cluster2') this.hive(dt);
    else this.salvo(dt);
    this.place();
  }
  /** Sandbox I and II: build in the cradle, swing it over, drop it down the muzzle, fire. */
  private mortar(dt: number): void {
    const prev = this.cycle(dt, 6, [2.8], this.ready);
    const t = this.t, c = this.cell;
    this.loader!.set(window4(t, 1.0, 1.8, 2.2, 2.8));
    this.capMat.emissiveIntensity = t < 2.8 ? 0.6 + 1.6 * ease(t / 2.8) : 0.6 + 1.6 * (1 - ease((t - 2.8) / 0.3));
    this.coilMat.emissiveIntensity = 0.12 + 1.5 * window4(t, 2.0, 2.8, 2.8, 3.4);
    c.group.visible = t < 2.2;
    if (t < 1.8) { // built in the cradle, then carried over
      c.scale = (this.stage === 'mk1' ? 1.15 : 0.8) * (t < 1.0 ? 0.15 + 0.85 * ease(t / 1.0) : 1); // Sandbox I's cube is small: shown a little larger
      c.unfold = this.stage === 'mk2' ? ease((t - 0.4) / 0.6) : 1;
      c.group.position.copy(this.loader!.cellPos());
    } else if (t < 2.2) { // dropped down the muzzle
      const u = ease((t - 1.8) / 0.4);
      c.unfold = 1 - u; c.scale = 0.8 - 0.35 * u;
      c.group.position.copy(this.loader!.cellPos().lerp(new THREE.Vector3(0, 0, this.muzzle - 0.04), u));
    }
    if (prev < 2.8 && this.t >= 2.8) { this.kick = 0.09; if (this.stage === 'mk2') this.recoil = 0.05; this.shoot('lob', 1.0, this.muzzles()); }
    this.recoil = Math.max(0, this.recoil - dt * 0.08); // the barrel runs back out on its slide
    this.tube.position.z = -this.recoil;
    this.spin(dt, t < 1.0 ? 1 : 2);
  }
  /**
   * Hive: the shuttle runs back under the magazine, the magazine turns one notch and drops a folded
   * tesseract onto it, the rammer drives it forward to the face, the tesseract lifts off in front of
   * the ports and unfolds into its eight cubes, they slot into the ports, and the pod fires all eight.
   */
  private hive(dt: number): void {
    const F = 3.7, prev = this.cycle(dt, 7.5, [F], this.ready);
    const t = this.t, c = this.cell, top = this.hiveTop + 0.01;
    const back = window4(t, 0, 0.5, 1.0, 1.7);
    this.shuttle.position.z = 0.17 - 0.27 * back;
    if (t > 0.5 && t < 1.0) this.drum.rotation.x = -(Math.PI / 2) * ease((t - 0.5) / 0.5);
    const T = new THREE.Vector3(0, 0.03, this.muzzle + 0.1);
    c.group.visible = t > 0.5 && t < 2.8;
    if (t < 1.0) { // dropped from the gate onto the shuttle
      const u = ease((t - 0.5) / 0.5);
      c.unfold = 0; c.scale = 0.45;
      c.group.position.set(0, top + 0.08 - 0.02 * u, -0.065 - 0.015 * u);
    } else if (t < 1.7) c.group.position.set(0, top + 0.06, this.shuttle.position.z + 0.02); // rammed forward on the shuttle
    else if (t < 2.1) { // lifted off in front of the ports, unfolding into 4D
      const u = ease((t - 1.7) / 0.4);
      c.unfold = u; c.scale = 0.45 + 0.35 * u;
      c.group.position.copy(new THREE.Vector3(0, top + 0.06, 0.19).lerp(T, u));
    } else { c.scale = 0.8 * (1 - ease((t - 2.1) / 0.7)); c.group.position.copy(T); }
    const split = ease((t - 2.1) / 0.7);
    this.cubes.forEach((cube, k) => {
      const port = this.ports[k];
      cube.visible = t > 2.1 && t < F;
      if (!cube.visible) return;
      const net = T.clone().add(new THREE.Vector3(NET[k][0], NET[k][1], NET[k][2]).multiplyScalar(CROSS * split));
      if (t < 2.8) { cube.position.copy(net); cube.scale.setScalar(0.5 * Math.max(0.3, split)); }
      else { const u = ease((t - 2.8) / 0.6); cube.position.copy(net.lerp(port, u)); cube.scale.setScalar(0.5 + 0.5 * u); }
    });
    this.coilMat.emissiveIntensity = 0.12 + 1.5 * window4(t, F - 0.6, F, F, F + 0.6);
    this.capMat.emissiveIntensity = t < F ? 0.6 + 1.6 * ease(t / F) : 0.6 + 1.6 * Math.max(0, 1 - (t - F) / 0.3);
    if (prev < F && this.t >= F) { this.kick = 0.1; this.shoot('salvo', 1.0, this.muzzles()); }
    this.spin(dt, t < 1.7 ? 1 : 2);
  }
  /** Cluster I and Hive: the tesseract unfolds into its eight cubes in front of the pod; they slot into the ports and fire. */
  private salvo(dt: number): void {
    const hive = false, T = 8;
    const fires = [3.2, 4.5];
    const prev = this.cycle(dt, T, fires, this.ready);
    const t = this.t, c = this.cell;
    this.loader!.set(window4(t, 0.9, 1.7, 4.7, 5.5));
    const C = this.loader!.cellPos();
    c.group.visible = t < 2.4;
    c.group.position.copy(C);
    if (t < 1.7) { c.scale = 0.8 * (t < 0.9 ? 0.15 + 0.85 * ease(t / 0.9) : 1); c.unfold = ease(t / 0.8); }
    else c.scale = 0.8 * (1 - ease((t - 1.7) / 0.7));
    const split = ease((t - 1.7) / 0.7);
    // each port is two deep: all eight cubes slot in, four at the front and four behind them inside the pod;
    // after the first salvo the second four slide forward into the ports
    void hive;
    this.cubes.forEach((cube, k) => {
      const second = k >= 4, f = second ? 4.5 : 3.2, front = this.ports[k % 4], inside = front.clone().setZ(front.z - 0.07);
      cube.visible = t > 1.7 && t < f && !(second && t > 3.0 && t < 3.7);
      if (!cube.visible) return;
      const net = C.clone().add(new THREE.Vector3(NET[k][0], NET[k][1], NET[k][2]).multiplyScalar(CROSS * split));
      if (t < 2.4) { cube.position.copy(net); cube.scale.setScalar(0.5 * Math.max(0.3, split)); }
      else if (t < 3.0) { const u = ease((t - 2.4) / 0.6); cube.position.copy(net.lerp(second ? inside : front, u)); cube.scale.setScalar(0.5 + 0.5 * u); } // slotted in
      else cube.position.copy(second ? inside.clone().lerp(front, ease((t - 3.7) / 0.4)) : front); // waiting in its port
    });
    let coilU = 0, capU = 1;
    for (const f of fires) { coilU = Math.max(coilU, window4(t, f - 0.6, f, f, f + 0.6)); if (t >= f && t < f + 0.4) capU = 0; }
    this.coilMat.emissiveIntensity = 0.12 + 1.5 * coilU;
    this.capMat.emissiveIntensity = 0.6 + 1.6 * capU * Math.min(1, t / 1.5);
    for (const f of fires) if (prev < f && this.t >= f) { this.kick = 0.08; this.shoot('salvo', 1.0, this.muzzles()); }
    this.spin(dt, t < 0.9 ? 1 : 2);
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
  private capMat = driven(0.6);
  private arc: THREE.Mesh;
  private fly = 0;
  private END: number;
  private railMat = driven(0.15);
  private fills: THREE.Mesh[] = [];
  private fillMat = new THREE.MeshBasicMaterial({ color: ROLE.area.clone().lerp(new THREE.Color('#ffffff'), 0.35), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
  /** Remote I's loader: the family's arm on a post behind the breech, with a wrist ram that lowers the level cradle. */
  private crane = new THREE.Group();
  private craneRam: Ram | null = null;
  private rArm = new THREE.Group();
  private rPhi = 0.25;
  private static readonly ARM_P = new THREE.Vector3(0, 0.22, -0.225);
  private static readonly ARM_L = 0.185;
  constructor(readonly tier: 1 | 2 = 2) {
    super();
    const T2 = tier === 2, END = (this.END = T2 ? 0.56 : 0.42);
    this.range = T2 ? 5.5 : 5;
    const tr = this.turret, gun = this.gun, sl = this.slide;
    let y = this.plinth(true, T2 ? 'remote2' : 'remote1');
    y = this.column(y, T2 ? 0.28 : 0.26, 0.1, 0.1, 0.27, 0.22);
    const floor = this.mount(y, T2 ? 0.56 : 0.52, 0.3, T2 ? 0.28 : 0.26);
    const AX = floor + 0.19;
    this.axis.set(0, AX, 0);
    for (const sx of [-1, 1]) {
      this.cheek(sx, 0.16, 0.06, floor, AX, 0.14, 0.07, true);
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
      // the charge: light that fills the conductor's top edge from the breech toward the muzzle as it charges
      const fg = new THREE.BoxGeometry(0.008, 0.006, 1); fg.translate(0, 0, 0.5);
      const fill = new THREE.Mesh(fg, this.fillMat);
      fill.position.set(sx * (C - 0.004), 0.054, -0.1); fill.scale.z = 0.001; sl.add(fill); this.fills.push(fill);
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
    if (!T2) {
      // Remote I's loader is the same arm as Sandbox I, II and Cluster I, on a post behind the breech. The breech is
      // closed in by the plug, the end blocks and the base coil, so the arm swings forward only until it's level over
      // the breech, and a hydraulic wrist ram lowers the cradle (kept level) straight down between the rails
      // (Breach's magazine replaces it)
      const P = RemoteRailgun.ARM_P, L = RemoteRailgun.ARM_L;
      joint(at(box(0.034, P.y + 0.11, 0.036, GEN.gunmetal, 0.004), 0, -0.11, P.z, sl)); // the post
      joint(at(cylX(0.022, 0.06, GEN.trim, 16), 0, P.y, P.z, sl));
      joint(at(cylX(0.012, 0.064, this.inlay, 12), 0, P.y, P.z, sl));
      at(this.rArm, P.x, P.y, P.z, sl);
      for (const x of [-0.018, 0.018]) joint(at(box(0.018, L, 0.03, GEN.armor, 0.004), x, 0, 0, this.rArm));
      joint(at(box(0.004, L * 0.8, 0.004, this.inlay, 0.001), 0, L * 0.1, 0.015, this.rArm));
      joint(at(cylX(0.016, 0.05, GEN.trim, 12), 0, L, 0, this.rArm)); // the wrist knuckle
      // the cradle: a base plate and two emitter jaws, hanging level from the wrist ram
      at(this.crane, 0, P.y, P.z, sl);
      joint(at(box(0.19, 0.012, 0.05, GEN.trim, 0.003), 0, 0, 0, this.crane));
      for (const sx of [-1, 1]) {
        joint(at(box(0.016, 0.1, 0.042, GEN.armor, 0.004), sx * 0.078, -0.1, 0, this.crane));
        joint(at(box(0.003, 0.07, 0.028, this.emit, 0.001), sx * 0.0685, -0.085, 0, this.crane));
      }
      this.craneRam = new Ram(sl, 0.03, 0.014);
    }
    sl.add(this.cell.group);
    this.place();
  }
  muzzles(): THREE.Vector3[] { this.slide.updateWorldMatrix(true, false); return [this.slide.localToWorld(new THREE.Vector3(0, 0, this.END + 0.06))]; }
  private place(): void {
    this.gun.rotation.x = this.pitch;
    this.slide.position.z = -this.recoil;
    this.lift.set(this.liftA, pitched(this.axis, this.pitch, 0, -0.13, 0.13));
    this.rammer?.set(new THREE.Vector3(0, -0.025, -0.31), new THREE.Vector3(0, -0.025, this.block.position.z - 0.025));
    if (this.craneRam) {
      const P = RemoteRailgun.ARM_P, L = RemoteRailgun.ARM_L, tip = new THREE.Vector3(0, P.y + L * Math.cos(this.rPhi), P.z + L * Math.sin(this.rPhi));
      this.rArm.rotation.x = this.rPhi;
      this.crane.position.set(0, Math.min(this.crane.position.y, tip.y - 0.03), tip.z);
      this.craneRam.set(tip, new THREE.Vector3(0, this.crane.position.y + 0.012, tip.z));
    }
  }
  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    // aim: turn, and depress the barrel down onto traffic below it
    const d = this.traverse(dt, targets, 0.9, 0.25);
    let want = 0.05;
    if (d >= 0) {
      const ax = this.gun.getWorldPosition(new THREE.Vector3());
      want = Math.min(0.42, Math.max(-0.15, Math.atan2(ax.y - (this.target ?? targets[0]).y, Math.max(0.2, d - 0.1))));
    }
    this.pitch += Math.max(-0.6 * dt, Math.min(0.6 * dt, want - this.pitch));
    const T2 = this.tier === 2, period = 5;
    // the timeline: [load] > form (beams grip, it unfolds, capacitors charge) > fire; it holds charged until on target
    const formAt = T2 ? 1.45 : 1.7, fireAt = T2 ? 2.3 : 2.6;
    const prev = this.cycle(dt, period, [fireAt], d >= 0 && this.aligned && Math.abs(want - this.pitch) < 0.04);
    const t = this.t, c = this.cell;
    if (T2) {
      const open = window4(t, 0, 0.45, 0.95, 1.45);
      this.block.position.z = -0.12 - 0.1 * open;
      if (t > 0.45 && t < 0.95) this.drum.rotation.x = -(Math.PI / 2) * ease((t - 0.45) / 0.5);
    }
    const holdZ = -0.04, cyH = 0.03;
    this.beams.forEach((b) => (b.visible = t >= formAt && t < fireAt));
    if (!T2) {
      // built in the cradle held up on the arm, swung forward until level over the breech, lowered on the wrist ram
      const P = RemoteRailgun.ARM_P, L = RemoteRailgun.ARM_L;
      this.rPhi = 0.25 + (Math.PI / 2 - 0.25) * ease(window4(t, 0.8, 1.2, 2.2, 2.7));
      const tipY = P.y + L * Math.cos(this.rPhi);
      this.crane.position.y = tipY - 0.03 - 0.14 * window4(t, 1.2, 1.7, 1.8, 2.2);
      this.crane.position.z = P.z + L * Math.sin(this.rPhi);
    }
    if (!T2 && t < formAt) { // Remote I: built in the crane's cradle up top, then lowered between the rails
      c.group.visible = true; c.unfold = ease(t / 0.8); c.scale = 0.8 * (t < 1.0 ? 0.15 + 0.85 * ease(t / 1.0) : 1);
      c.group.position.set(0, this.crane.position.y - 0.05, this.crane.position.z);
    } else if (T2 && t < 0.45) c.group.visible = false;
    else if (T2 && t < 0.95) { // a folded cell drops from the magazine through the gate
      const u = ease((t - 0.45) / 0.5);
      c.group.visible = true; c.unfold = 0; c.scale = 0.55;
      c.group.position.set(0, 0.04 - 0.03 * u, -0.175 + 0.02 * u);
    } else if (T2 && t < formAt) c.group.position.set(0, 0.012, this.block.position.z + 0.05);
    else if (t < fireAt) { // held by the arrays' beams: it forms / unfolds into 4D
      const u = ease((t - formAt) / (fireAt - formAt - 0.2));
      c.group.visible = true;
      if (T2) { c.unfold = u; c.scale = 0.55 + 0.45 * u; c.group.position.set(0, 0.012 + (cyH - 0.012) * u, -0.07 + 0.03 * u); }
      else { c.unfold = 1; c.scale = 0.8 + 0.2 * u; c.group.position.set(0, cyH, holdZ); } // handed to the arrays' beams
    }
    // charging and firing: the capacitors charge and the energy fills the barrel from the breech toward the
    // muzzle, arming each coil as it reaches it; on the shot it all dumps into the cell: the coils fire one after
    // another as it passes them, current arcs behind it, and the barrel is left dark to refill
    const ch = t < fireAt ? ease(t / fireAt) : Math.max(0, 1 - (t - fireAt) / 0.25);
    this.capMat.emissiveIntensity = 0.6 + 1.6 * ch;
    this.railMat.emissiveIntensity = 0.12 + 0.45 * ch;
    const z0 = -0.1, span = this.END - z0;
    const ft = t - fireAt, FT = 0.12, flying = ft >= 0 && ft < FT;
    if (flying) {
      const u = ft / FT;
      this.fly = holdZ + (this.END + 0.1 - holdZ) * u * u; // it accelerates down the rails; past the muzzle the shot's own effect takes over
      c.group.visible = this.fly < this.END; c.unfold = Math.max(0, 1 - u * 4); c.scale = 0.55;
      c.group.position.set(0, 0.0, this.fly);
      this.arc.visible = this.fly < this.END; this.arc.position.set(0, 0.0, Math.max(holdZ, this.fly - 0.05));
      // what's left of the charge is the stretch still ahead of the cell
      const start = Math.min(this.END, Math.max(z0, this.fly));
      for (const f of this.fills) { f.position.z = start; f.scale.z = Math.max(0.001, this.END - start); }
      this.fillMat.opacity = 0.95;
    } else {
      this.arc.visible = false;
      if (ft >= FT) c.group.visible = false;
      for (const f of this.fills) { f.position.z = z0; f.scale.z = Math.max(0.001, ch * span); }
      this.fillMat.opacity = 0.2 + 0.65 * ch;
    }
    const front = z0 + ch * span;
    for (const k of this.coils) {
      const armed = Math.min(1, Math.max(0, (front - k.z) / 0.05)) * ch; // lit once the charge has filled up to it
      let glow = 0.06 + 0.8 * armed;
      if (flying) glow = (this.fly < k.z ? 0.86 : 0.04) + 2.6 * Math.exp(-(((this.fly - k.z) / 0.05) ** 2)); // fires as the cell passes, then spent
      k.mat.emissiveIntensity = glow;
    }
    if (prev < fireAt && t >= fireAt) { this.recoil = T2 ? 0.075 : 0.055; this.shoot('rail', 0.1, this.muzzles(), T2); }
    this.recoil = Math.max(0, this.recoil - dt * (this.recoil > 0.02 ? 0.12 : 0.05)); // runs back out, easing home
    this.place();
    this.spin(dt, t >= formAt && t < fireAt ? 2 : 1);
  }
}

/** Remote II · Breach. */
export class BreachBlockout extends RemoteRailgun { constructor() { super(2); } }

/* ================================================== Inspector IV · Panopticon */


/**
 * Inspector IV · Panopticon: Inspector III whose radar posts grow into three arms, out, straight, then in;
 * their heads are the projectors that cast the large eye. The arms carry the data: every read runs from the
 * eye down the arm nearest its target, through a processing module at the upper elbow, down the post's brace
 * into the housing, and on down the conduit to the cards. With a swarm in range all three arms work at once.
 * Armored footings anchor the posts into the foot.
 */
export class PanopticonBlockout extends Inspector {
  private arms: { th: number; path: THREE.Vector3[]; len: number }[] = [];
  private armPulses: { m: THREE.Mesh; arm: number; u: number }[] = [];
  private modules: THREE.MeshStandardMaterial[] = [];
  constructor() {
    super(3, true);
    const r = this.root;
    const eye = this.eyeCenter;
    const lit = new THREE.MeshStandardMaterial({ color: ROLE.dmg, emissive: ROLE.dmg, emissiveIntensity: 1.6 });
    const beamMat = new THREE.MeshBasicMaterial({ color: ROLE.dmg.clone().multiplyScalar(1.2), transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false });
    const plinthTop = 0.065;
    for (const th of [60, 180, 300].map((d) => (d * Math.PI) / 180)) {
      const u = (rad: number, y: number) => new THREE.Vector3(Math.sin(th) * rad, y, Math.cos(th) * rad);
      const p0 = u(POD_R, 0.2), p1 = u(0.5, 0.27), p2 = u(0.5, eye.y - 0.06), p3 = u(0.36, eye.y + 0.04);
      r.add(joint(strut(p0, p1, 0.016, GEN.armor)), joint(strut(p1, p2, 0.018, GEN.armor)), joint(strut(p2, p3, 0.016, GEN.armor)));
      // the data line along all three segments, on the arm's outer side
      const out = u(0.02, 0), up = new THREE.Vector3(0, 0.014, 0);
      r.add(joint(strut(p0.clone().add(up), p1.clone().add(up), 0.004, lit)), joint(strut(p1.clone().add(out).setY(p1.y + 0.03), p2.clone().add(out).setY(p2.y - 0.05), 0.004, lit)), joint(strut(p2.clone().add(up), p3.clone().add(up), 0.004, lit)));
      // lower elbow: a knuckle; upper elbow: a processing module with lit card slots
      joint(at(box(0.05, 0.05, 0.05, GEN.gunmetal, 0.008), p1.x, p1.y - 0.025, p1.z, r)).rotation.y = th;
      const mod = at(new THREE.Group(), p2.x, p2.y - 0.06, p2.z, r); mod.rotation.y = th;
      joint(at(box(0.07, 0.1, 0.07, GEN.armor, 0.008), 0, 0, 0, mod));
      joint(at(box(0.074, 0.008, 0.074, GEN.trim, 0.002), 0, 0.095, 0, mod));
      const mm = new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: ROLE.dmg.clone(), emissiveIntensity: 0.3, metalness: 0, roughness: 0.4 });
      for (const k of [-1, 0, 1]) joint(at(box(0.008, 0.07, 0.004, mm, 0.001), k * 0.018, 0.015, 0.036, mod));
      this.modules.push(mm);
      // projector head and its beam into the eye (it stops at the eye's edge)
      const head = at(new THREE.Group(), p3.x, p3.y, p3.z, r);
      head.lookAt(eye);
      joint(at(box(0.05, 0.04, 0.06, GEN.armor, 0.008), 0, -0.02, 0, head));
      joint(at(cylZ(0.016, 0.006, lit, 16), 0, 0, 0.032, head));
      const a = p3.clone(), len = a.distanceTo(eye) - 0.13;
      const g = new THREE.CylinderGeometry(0.018, 0.01, len, 16, 1, true); g.translate(0, len / 2, 0);
      const m = new THREE.Mesh(g, beamMat); m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), eye.clone().sub(a).normalize()); r.add(m);
      // an armored footing round the post's base, bolted into the foot
      const ft = at(new THREE.Group(), Math.sin(th) * POD_R, plinthTop, Math.cos(th) * POD_R, r); ft.rotation.y = th;
      joint(at(box(0.11, 0.045, 0.11, GEN.gunmetal, 0.008), 0, 0, 0, ft));
      joint(at(box(0.08, 0.03, 0.08, GEN.armor, 0.006), 0, 0.045, 0, ft));
      for (const bx of [-1, 1]) for (const bz of [-1, 1]) joint(at(cyl(0.008, 0.008, GEN.trim, 8), bx * 0.042, 0.045, bz * 0.042, ft));
      joint(at(box(0.004, 0.02, 0.06, lit, 0.001), 0.056, 0.012, 0, ft));
      // the data's way down: head, upper elbow, lower elbow, post, brace into the housing
      const brace = u(0.16, this.braceY);
      const path = [p3.clone().add(up), p2.clone().add(out), p1.clone().add(up), p0.clone().add(up), brace];
      let L = 0; for (let k = 1; k < path.length; k++) L += path[k].distanceTo(path[k - 1]);
      this.arms.push({ th, path, len: L });
    }
    // the base reforms here too (user, round 47): armored shoes clamp down three of the foot's corners
    for (let k = 0; k < 3; k++) {
      const a = (k * 120 + 60) * D2R, sh = at(new THREE.Group(), Math.sin(a) * 0.474, 0, Math.cos(a) * 0.474, r); sh.rotation.y = a;
      joint(at(box(0.075, 0.046, 0.056, GEN.armor, 0.006), 0, 0, 0, sh));
      for (const sx of [-1, 1]) joint(at(cyl(0.007, 0.008, GEN.trim, 8), sx * 0.022, 0.046, 0, sh));
      joint(at(box(0.04, 0.005, 0.003, lit, 0.001), 0, 0.026, 0.0285, sh));
    }
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: ROLE.dmg.clone().multiplyScalar(2.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; r.add(m);
      this.armPulses.push({ m, arm: 0, u: -1 });
    }
  }
  /** A read landed in the eye: it runs down the arm nearest its target before entering the housing. */
  protected override dataIn(from: THREE.Vector3): void {
    const l = this.root.worldToLocal(from.clone()), b = Math.atan2(l.x, l.z);
    let best = 0, bd = 9;
    this.arms.forEach((a, i) => { const d = Math.abs(Math.atan2(Math.sin(b - a.th), Math.cos(b - a.th))); if (d < bd) { bd = d; best = i; } });
    const p = this.armPulses.find((q) => q.u < 0);
    if (p) { p.u = 0; p.arm = best; p.m.visible = true; } else this.sendDown();
  }
  protected override animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    super.animate(dt, t, targets);
    const v = new THREE.Vector3();
    for (const mm of this.modules) mm.emissiveIntensity = Math.max(0.3, mm.emissiveIntensity - dt * 2);
    for (const p of this.armPulses) {
      if (p.u < 0) continue;
      const a = this.arms[p.arm];
      p.u += (dt * 1.1) / a.len;
      if (p.u >= 1) { p.u = -1; p.m.visible = false; this.sendDown(); continue; }
      let d = p.u * a.len;
      for (let k = 1; k < a.path.length; k++) {
        const l = a.path[k].distanceTo(a.path[k - 1]);
        if (d <= l || k === a.path.length - 1) { v.lerpVectors(a.path[k - 1], a.path[k], Math.min(1, d / l)); break; }
        d -= l;
      }
      p.m.position.copy(v);
      if (p.u > 0.2 && p.u < 0.45) this.modules[p.arm].emissiveIntensity = 2.6; // passing through the processing module
    }
  }
}

/* ===================================================== Throttler IV · Deadlock */

/**
 * Throttler IV · Deadlock: Grind (malware slows further the longer it stays in the field, toward a crawl,
 * never a stop). It grows out of Mk II's chopper: the lens barrel telescopes a third time into a tall caged
 * stage above the upper choke, and inside it, seen between the cage's ribs, four shutter wheels are stacked,
 * counter-rotating, driven from their rims like the iris (two motors outside the cage). The jet has to get
 * through all of them. While hostiles stay in the field the wheels slow and their open sectors line up less
 * and less: the packets come out thinner and further apart, grinding the traffic toward a crawl. The cage's
 * lit bands build as it grinds.
 */
export class DeadlockBlockout extends Throttler {
  private wheels: { g: THREE.Group; dir: number }[] = [];
  private rimPins: THREE.Group[] = [];
  private lockMat = driven(0.4, ROLE.sup);
  private grind = 0;
  private inner: DataStream;
  constructor() {
    super(3);
    const r = this.root, base = this.upperTop, CR = 0.13, CH = 0.21;
    // the cage: a base ring, eight ribs, two lit bands, a top ring the jet leaves through
    joint(at(cyl(CR + 0.012, 0.016, GEN.armor, 40), 0, base, 0, r));
    joint(at(ring(CR + 0.012, 0.004, GEN.trim, 48), 0, base + 0.014, 0, r));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const rib = joint(at(box(0.018, CH, 0.02, GEN.gunmetal, 0.003), Math.sin(a) * CR, base + 0.016, Math.cos(a) * CR, r));
      rib.rotation.y = a;
      joint(at(box(0.004, CH - 0.04, 0.004, this.lockMat, 0.001), Math.sin(a) * (CR + 0.011), base + 0.036, Math.cos(a) * (CR + 0.011), r)).rotation.y = a;
    }
    const topY = base + 0.016 + CH;
    at(annulus(0.075, CR + 0.016, GEN.armor), 0, topY + 0.02, 0, r);
    at(wall(CR + 0.016, 0.02, GEN.armor), 0, topY, 0, r);
    at(wall(0.075, 0.02, GEN.gunmetalDark, true), 0, topY, 0, r);
    joint(at(ring(CR + 0.016, 0.004, GEN.trim, 48), 0, topY + 0.02, 0, r));
    joint(at(ring(0.078, 0.003, this.lockMat, 40), 0, topY + 0.021, 0, r));
    // the jet runs up through the shutters (seen between the ribs) and leaves through the top ring
    this.inner = new DataStream(ROLE.sup, CH + 0.02, 1);
    this.inner.u.uRadius.value = 0.03;
    at(this.inner.mesh, 0, base + 0.01, 0, r);
    this.plume.mesh.position.y = topY + 0.024;
    // four shutter wheels stacked inside, each a rim ring with three wide blades reaching to the center
    for (let n = 0; n < 4; n++) {
      const g = at(new THREE.Group(), 0, base + 0.05 + n * 0.042, 0, r);
      joint(at(new THREE.Mesh(new THREE.TorusGeometry(CR - 0.02, 0.006, 6, 40).rotateX(Math.PI / 2), GEN.trim), 0, 0, 0, g));
      for (let k = 0; k < 3; k++) {
        const geo = new THREE.CylinderGeometry(CR - 0.022, CR - 0.022, 0.004, 8, 1, false, (k * 120) * D2R, 55 * D2R);
        joint(at(new THREE.Mesh(geo, GEN.gunmetal), 0, -0.002, 0, g));
      }
      this.wheels.push({ g, dir: n % 2 ? -1 : 1 });
    }
    // the rim drives: a motor outside the cage on each side, its pinion through a gap between the ribs
    for (const sx of [-1, 1]) {
      const mx = sx * (CR + 0.045);
      joint(at(box(0.05, CH * 0.7, 0.05, GEN.armor, 0.006), mx, base + 0.04, 0, r));
      const mc = at(new THREE.Group(), mx, base + 0.04 + CH * 0.7, 0, r);
      at(cyl(0.022, 0.04, GEN.gunmetal, 20), 0, 0, 0, mc);
      for (const fy of [0.01, 0.02, 0.03]) joint(at(ring(0.0225, 0.003, GEN.trim, 24), 0, fy, 0, mc));
      joint(at(ring(0.0228, 0.003, this.lockMat, 24), 0, 0.036, 0, mc));
      const pin = at(new THREE.Group(), sx * (CR + 0.012), base + 0.05, 0, r);
      joint(at(cyl(0.008, 0.13, GEN.trim, 10), 0, -0.004, 0, pin));
      this.rimPins.push(pin);
    }
  }
  protected override animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    // Grind: while hostiles stay in the field the shutters slow and line up less; it eases off once the field is clear
    const near = targets.length > 0;
    this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    this.slow = this.grind;
    super.animate(dt, t, targets);
    const g = this.grind, w = dt * (near ? 3.6 * (1 - 0.85 * g) : 0.4);
    for (const s of this.wheels) s.g.rotation.y += w * s.dir;
    this.inner.advance(dt, 0.4 * (1 - 0.65 * g));
    this.inner.u.uMeter.value = this.meter;
    for (const p of this.rimPins) p.rotation.y -= w * 8;
    this.lockMat.emissiveIntensity = 0.4 + 1.6 * g;
  }
}
