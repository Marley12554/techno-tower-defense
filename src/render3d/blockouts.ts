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
import { GEN, ROLE, at, box, cyl, joint, strut } from './kit';
import { Tower3D, turn } from './core';
import { Tesseract } from './tesseract';
import { Inspector } from './inspector';
import { Throttler } from './throttler';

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
  constructor() {
    super();
    this.inlay = this.addGlow(ROLE.area, 0.4, 1.2);
    this.emit = this.addGlow(ROLE.area, 0.8, 2.0);
    this.base(ROLE.area, 0.72, 0.42);
    this.range = 4.5;
    this.cell = new Tesseract(ROLE.area, CELL, 4);
  }
  /** The family's layered plinth, chamfered-square. Returns the top height. */
  protected plinth(): number {
    const r = this.root;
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
  protected mount(y: number, plate: number, ringR: number, floorR: number): number {
    const r = this.root, tr = this.turret;
    at(chamfered(plate, 0.03, plate * 0.2, GEN.gunmetal), 0, y, 0, r);
    joint(at(chamfered(plate + 0.006, 0.006, plate * 0.2, this.inlay), 0, y + 0.012, 0, r));
    y += 0.03;
    at(tr, 0, 0, 0, r);
    at(cyl(ringR - 0.012, 0.022, GEN.gunmetal, 48), 0, y, 0, tr);
    for (let k = 0; k < 48; k++) { // gear teeth round the traverse ring, so the turning reads
      const a = (k / 48) * Math.PI * 2;
      const tooth = joint(at(box(0.012, 0.02, 0.016, GEN.trim, 0.002), Math.sin(a) * (ringR - 0.006), y + 0.001, Math.cos(a) * (ringR - 0.006), tr));
      tooth.rotation.y = a;
    }
    y += 0.022;
    at(cyl(floorR, 0.055, GEN.armor, 48), 0, y, 0, tr);
    joint(at(cyl(floorR + 0.004, 0.01, GEN.trim, 48), 0, y + 0.045, 0, tr));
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
  /** Turns the turret toward the first target; returns its horizontal distance (or -1). */
  protected traverse(dt: number, targets: THREE.Vector3[], rate: number): number {
    if (!targets.length) return -1;
    const want = this.yawTo(this.turret, targets[0]);
    this.turret.rotation.y = turn(this.turret.rotation.y, want, rate, dt);
    const w = this.turret.getWorldPosition(new THREE.Vector3());
    return Math.hypot(targets[0].x - w.x, targets[0].z - w.z);
  }
}

/* ======================================================================== Hive */

const TUBES: [number, number][] = [];
for (const sx of [-1, 1]) for (const x of [0.145, 0.235]) for (const sz of [-1, 1]) TUBES.push([sx * x, sz * 0.05]);

export class HiveBlockout extends Blockout {
  private pod = new THREE.Group();
  private axis = new THREE.Vector3();
  private pitch = 0; // starts level so the clip check sees axis-aligned parts
  private kick = 0;
  private rams: { ram: Ram; a: THREE.Vector3; b: [number, number, number] }[] = [];
  private shutters: THREE.Object3D[] = [];
  private doors: { door: THREE.Object3D; z: number; dz: number; delay: number }[] = [];
  private minis: THREE.Mesh[] = [];
  constructor() {
    super();
    const r = this.root, tr = this.turret, pod = this.pod;
    let y = this.plinth();
    y = this.column(y, 0.3, 0.08, 0.08, 0.27, 0.25);
    const floor = this.mount(y, 0.62, 0.35, 0.33);
    void r;
    const AX = floor + 0.195;
    this.axis.set(0, AX, 0);
    for (const sx of [-1, 1]) {
      this.cheek(sx, 0.3, 0.05, floor, AX, 0.15, 0.075);
      joint(at(box(0.06, 0.03, 0.3, GEN.gunmetal, 0.006), sx * 0.32, floor, 0, tr)); // cheek foot
    }
    // power pack at the back of the turret, cooling fins, cables up into both trunnion hubs
    at(box(0.18, 0.075, 0.12, GEN.gunmetalDark, 0.01), 0, floor, -0.21, tr);
    for (let k = 0; k < 4; k++) joint(at(box(0.16, 0.012, 0.008, GEN.trim, 0.002), 0, floor + 0.075, -0.255 + k * 0.03, tr));
    joint(at(box(0.12, 0.006, 0.004, this.inlay, 0.001), 0, floor + 0.04, -0.271, tr));
    for (const sx of [-1, 1]) {
      tr.add(cable([new THREE.Vector3(sx * 0.09, floor + 0.04, -0.21), new THREE.Vector3(sx * 0.24, floor + 0.03, -0.22), new THREE.Vector3(sx * 0.37, floor + 0.09, -0.12), new THREE.Vector3(sx * 0.385, AX - 0.02, -0.03)], 0.013, GEN.rubber));
      tr.add(cable([new THREE.Vector3(sx * 0.09, floor + 0.02, -0.19), new THREE.Vector3(sx * 0.22, floor + 0.012, -0.17), new THREE.Vector3(sx * 0.36, floor + 0.06, -0.06), new THREE.Vector3(sx * 0.38, AX - 0.04, 0.02)], 0.008, GEN.rubber));
      // hydraulic rams from the floor to the pod's underside: they tilt the pod toward the target
      this.rams.push({ ram: new Ram(tr, 0.08, 0.022), a: new THREE.Vector3(sx * 0.2, floor, -0.05), b: [sx * 0.2, -0.1, -0.12] });
      joint(at(box(0.05, 0.016, 0.05, GEN.trim, 0.004), sx * 0.2, floor, -0.05, tr)); // ram mount
    }

    // ---- the launcher pod, pivoting on the trunnions
    at(pod, 0, AX, 0, tr);
    for (const sx of [-1, 1]) {
      at(box(0.195, 0.2, 0.34, GEN.armor, 0.012), sx * 0.1925, -0.1, 0, pod); // tube bank
      joint(at(cylX(0.04, 0.03, GEN.trim, 20), sx * 0.3, 0, 0, pod)); // trunnion pin
      joint(at(box(0.004, 0.09, 0.13, this.inlay, 0.001), sx * 0.0935, -0.045, 0, pod)); // shaft wall emitter
      joint(at(box(0.014, 0.014, 0.34, GEN.trim, 0.003), sx * 0.101, 0.1, 0, pod)); // blast door guide
      for (const sz of [-1, 1]) { // vents on the bank's ends
        const v = at(new THREE.Group(), sx * 0.1925, -0.06, sz * 0.171, pod);
        v.rotation.y = sz > 0 ? 0 : Math.PI;
        joint(at(box(0.13, 0.11, 0.004, GEN.gunmetalDark, 0.002), 0, 0, 0, v));
        for (let n = 0; n < 3; n++) joint(at(box(0.1, 0.008, 0.004, this.inlay, 0.001), 0, 0.022 + n * 0.03, 0.002, v));
      }
    }
    for (const sz of [-1, 1]) at(box(0.19, 0.2, 0.085, GEN.armor, 0.01), 0, -0.1, sz * 0.1275, pod); // shaft ends
    at(box(0.19, 0.03, 0.17, GEN.gunmetal, 0.004), 0, -0.1, 0, pod); // shaft floor
    joint(at(box(0.15, 0.003, 0.13, this.emit, 0.001), 0, -0.07, 0, pod));
    // the containment shaft's blast doors
    for (const sz of [-1, 1]) {
      const d = at(new THREE.Group(), 0, 0.1, sz * 0.0425, pod);
      joint(at(box(0.186, 0.024, 0.085, GEN.armor, 0.006), 0, 0, 0, d));
      joint(at(box(0.12, 0.003, 0.01, this.inlay, 0.001), 0, 0.024, -sz * 0.03, d));
      d.userData.sz = sz;
      this.shutters.push(d);
    }
    // eight tubes: armored housings, each with a blast door that slides out along its track
    TUBES.forEach(([x, z], k) => {
      const sz = Math.sign(z);
      at(box(0.08, 0.04, 0.08, GEN.trim, 0.008), x, 0.1, z, pod);
      joint(at(cyl(0.03, 0.002, GEN.gunmetalDark, 20), x, 0.14, z, pod));
      joint(at(cyl(0.017, 0.002, this.inlay, 16), x, 0.1405, z, pod));
      joint(at(box(0.08, 0.04, 0.075, GEN.gunmetal, 0.006), x, 0.1, z + sz * 0.0775, pod)); // door track
      const door = at(new THREE.Group(), x, 0.14, z, pod);
      joint(at(box(0.074, 0.02, 0.078, GEN.armor, 0.005), 0, 0, 0, door));
      joint(at(box(0.012, 0.003, 0.012, this.inlay, 0.001), 0, 0.02, 0, door));
      this.doors.push({ door, z, dz: sz * 0.078, delay: (k % 4) * 0.06 });
      const mini = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), this.emit);
      mini.visible = false;
      pod.add(mini);
      this.minis.push(mini);
    });
    this.cell.group.position.set(0, 0.012, 0);
    pod.add(this.cell.group);
    this.place();
  }
  private place(): void {
    this.pod.rotation.x = this.pitch - this.kick;
    for (const { ram, a, b } of this.rams) ram.set(a, pitched(this.axis, this.pod.rotation.x, b[0], b[1], b[2]));
  }
  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    // aim: turn toward the target and tilt the pod to lob (nearer = steeper)
    const d = this.traverse(dt, targets, 0.9);
    const want = d < 0 ? 0.25 : Math.min(0.65, Math.max(0.15, 0.12 + 0.13 * d));
    this.pitch += Math.max(-0.5 * dt, Math.min(0.5 * dt, want - this.pitch));
    this.kick = Math.max(0, this.kick - dt * 0.25);
    this.place();
    // the launch cycle
    const prev = this.t;
    this.t = (this.t + dt) % 6.5;
    const t = this.t;
    const open = window4(t, 0, 0.6, 3.6, 4.2);
    for (const s of this.shutters) s.position.z = (s.userData.sz as number) * (0.0425 + 0.085 * open);
    const rise = window4(t, 0.4, 1.0, 3.2, 3.8);
    this.cell.group.position.y = 0.012 + 0.07 * rise;
    // the cell splits: eight cells stream out of it into the tubes
    const split = (t - 1.0) / 0.7;
    this.minis.forEach((m, k) => {
      const [x, z] = TUBES[k];
      const cy = this.cell.group.position.y;
      if (split > 0 && split < 1) {
        const u = ease(split);
        m.visible = true;
        m.position.set(x * u, cy + (0.14 - cy) * u + Math.sin(u * Math.PI) * 0.05, z * u);
        m.scale.setScalar(0.6 + 0.4 * u);
      } else if (t > 2.15 && t < 2.6) { // launch: up out of the tubes
        const u = (t - 2.15) / 0.45;
        m.visible = true;
        m.position.set(x, 0.14 + u * 0.5, z);
        m.scale.setScalar(1 - u * 0.5);
      } else m.visible = false;
    });
    this.cell.scale = split > 0 && split < 1 ? 1 - 0.35 * Math.sin(Math.min(1, split) * Math.PI) : 1;
    for (const dr of this.doors) dr.door.position.z = dr.z + dr.dz * window4(t, 1.6 + dr.delay, 1.95 + dr.delay, 2.7, 3.1);
    if (prev < 2.15 && t >= 2.15) this.kick = 0.05;
    this.spin(dt, 1 + rise);
  }
}

/* ====================================================================== Breach */

export class BreachBlockout extends Blockout {
  private gun = new THREE.Group();
  private slide = new THREE.Group();
  private axis = new THREE.Vector3();
  private pitch = 0;
  private recoil = 0;
  private lift: Ram;
  private liftA: THREE.Vector3;
  private block = new THREE.Group();
  private rammer: Ram;
  private drum = new THREE.Group();
  constructor() {
    super();
    this.range = 5.5;
    const tr = this.turret, gun = this.gun, sl = this.slide;
    let y = this.plinth();
    y = this.column(y, 0.28, 0.1, 0.1, 0.27, 0.22);
    const floor = this.mount(y, 0.56, 0.3, 0.28);
    const AX = floor + 0.19;
    this.axis.set(0, AX, 0);
    for (const sx of [-1, 1]) {
      this.cheek(sx, 0.16, 0.06, floor, AX, 0.14, 0.07);
      tr.add(cable([new THREE.Vector3(sx * 0.07, floor + 0.04, -0.2), new THREE.Vector3(sx * 0.2, floor + 0.03, -0.2), new THREE.Vector3(sx * 0.27, floor + 0.08, -0.1), new THREE.Vector3(sx * 0.255, AX - 0.03, -0.03)], 0.012, GEN.rubber));
    }
    at(box(0.12, 0.06, 0.1, GEN.gunmetalDark, 0.008), 0, floor, -0.2, tr); // junction box
    joint(at(box(0.08, 0.005, 0.004, this.inlay, 0.001), 0, floor + 0.03, -0.251, tr));
    // elevation ram from the turret floor up to the cradle's front
    this.liftA = new THREE.Vector3(0, floor, 0.17);
    joint(at(box(0.05, 0.014, 0.05, GEN.trim, 0.004), 0, floor, 0.17, tr));
    this.lift = new Ram(tr, 0.05, 0.022);

    // ---- the gun: a cradle on the trunnions, and the slide that recoils on it
    at(gun, 0, AX, 0, tr);
    at(box(0.31, 0.02, 0.3, GEN.gunmetal, 0.005), 0, -0.12, 0, gun); // cradle
    for (const sx of [-1, 1]) joint(at(cylX(0.036, 0.03, GEN.trim, 20), sx * 0.155, 0, 0, gun)); // trunnion pins
    at(sl, 0, 0, 0, gun);
    at(box(0.29, 0.07, 0.44, GEN.armor, 0.012), 0, -0.1, -0.08, sl); // breech housing and rammer tray
    joint(at(box(0.296, 0.008, 0.446, GEN.trim, 0.003), 0, -0.065, -0.08, sl));
    const gap = 0.088, rw = 0.05, top = -0.03;
    const prof: [number, number][] = [[-0.17, 0], [0.64, 0], [0.64, 0.1], [0.24, 0.1], [0.14, 0.17], [-0.13, 0.17], [-0.17, 0.13]];
    for (const sx of [-1, 1]) {
      joint(at(profileX(prof, sx > 0 ? gap : -gap - rw, rw, GEN.gunmetal), 0, top, 0, sl));
      joint(at(box(rw + 0.008, 0.01, 0.22, GEN.gunmetal, 0.003), sx * (gap + rw / 2), top + 0.165, -0.02, sl)); // wall cap
      joint(at(box(0.004, 0.07, 0.12, this.inlay, 0.001), sx * (gap - 0.002), top + 0.055, -0.015, sl)); // holding face
      joint(at(box(0.004, 0.006, 0.36, this.inlay, 0.001), sx * (gap - 0.002), top + 0.08, 0.42, sl)); // lit down the barrel
      joint(at(box(rw + 0.016, 0.13, 0.06, GEN.armor, 0.008), sx * (gap + rw / 2), top - 0.01, 0.64, sl)); // muzzle tips
      for (const z of [0.33, 0.48]) joint(at(box(0.016, 0.12, 0.04, GEN.trim, 0.004), sx * (gap + rw + 0.007), top - 0.015, z, sl)); // side clamps
      // recoil buffers under the barrel
      joint(at(cylZ(0.018, 0.24, GEN.gunmetal, 14), sx * 0.11, top - 0.022, 0.26, sl));
      joint(at(cylZ(0.022, 0.03, GEN.trim, 14), sx * 0.11, top - 0.022, 0.15, sl));
      // capacitors flanking the breech, cabled into the rails
      const cap = at(new THREE.Group(), sx * 0.26, -0.06, -0.21, sl);
      joint(at(cylZ(0.035, 0.18, GEN.gunmetalDark, 18), 0, 0, 0, cap));
      for (const z of [-0.05, 0, 0.05]) joint(at(cylZ(0.037, 0.008, this.inlay, 18), 0, 0, z, cap));
      joint(at(box(0.08, 0.02, 0.05, GEN.gunmetal, 0.004), -sx * 0.06, -0.035, 0.04, cap)); // bracket to the housing
      sl.add(cable([new THREE.Vector3(sx * 0.26, -0.04, -0.12), new THREE.Vector3(sx * 0.25, 0.0, -0.08), new THREE.Vector3(sx * 0.17, 0.05, -0.12), new THREE.Vector3(sx * 0.139, 0.08, -0.14)], 0.01, GEN.rubber));
    }
    joint(at(box(2 * gap - 0.01, 0.004, 0.14, this.inlay, 0.001), 0, top, -0.015, sl)); // lit floor under the cell
    joint(at(box(2 * (gap + rw) + 0.032, 0.028, 0.06, GEN.armor, 0.008), 0, top + 0.1, 0.64, sl)); // muzzle bridge
    joint(at(box(2 * gap, 0.04, 0.004, this.inlay, 0.001), 0, top + 0.057, 0.62, sl)); // glowing slot
    // breech block on a hydraulic rammer, and the drum magazine above the tray
    at(this.block, 0, top, -0.225, sl);
    joint(at(box(0.168, 0.11, 0.08, GEN.gunmetal, 0.008), 0, 0, 0, this.block));
    joint(at(box(0.12, 0.004, 0.05, this.inlay, 0.001), 0, 0.11, 0, this.block));
    joint(at(box(0.03, 0.03, 0.02, GEN.trim, 0.004), 0, 0.03, -0.045, this.block));
    joint(at(box(0.05, 0.05, 0.02, GEN.trim, 0.005), 0, top + 0.01, -0.29, sl)); // rammer anchor
    this.rammer = new Ram(sl, 0.03, 0.014);
    at(this.drum, 0, 0.14, -0.235, sl);
    joint(at(cylX(0.055, 0.17, GEN.armor, 24), 0, 0, 0, this.drum));
    for (let k = 0; k < 4; k++) { // loaded cells showing through slots round the drum
      const a = (k / 4) * Math.PI * 2;
      const s = joint(at(box(0.11, 0.004, 0.022, this.inlay, 0.001), 0, Math.cos(a) * 0.055, Math.sin(a) * 0.055, this.drum));
      s.rotation.x = a;
    }
    for (const sx of [-1, 1]) {
      joint(at(cylX(0.06, 0.012, GEN.trim, 24), sx * 0.091, 0.14, -0.235, sl));
      joint(at(box(0.016, 0.17, 0.05, GEN.gunmetal, 0.004), sx * 0.1, top, -0.235, sl)); // drum bracket
    }
    sl.add(this.cell.group);
    this.place();
  }
  private place(): void {
    this.gun.rotation.x = this.pitch;
    this.slide.position.z = -this.recoil;
    this.lift.set(this.liftA, pitched(this.axis, this.pitch, 0, -0.12, 0.13));
    this.rammer.set(new THREE.Vector3(0, -0.015, -0.28 - 0.0), new THREE.Vector3(0, -0.015, this.block.position.z - 0.055));
  }
  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    // aim: turn, and depress the barrel down onto traffic below it
    const d = this.traverse(dt, targets, 0.9);
    let want = 0.05;
    if (d >= 0) {
      const ax = this.gun.getWorldPosition(new THREE.Vector3());
      want = Math.min(0.42, Math.max(-0.15, Math.atan2(ax.y - targets[0].y, Math.max(0.2, d - 0.1))));
    }
    this.pitch += Math.max(-0.6 * dt, Math.min(0.6 * dt, want - this.pitch));
    // the loading and firing cycle
    const prev = this.t;
    this.t = (this.t + dt) % 5;
    const t = this.t, top = -0.03;
    const open = window4(t, 0, 0.45, 0.95, 1.45); // the breech block draws back, then rams forward
    this.block.position.z = -0.135 - 0.09 * open;
    if (t > 0.45 && t < 0.95) this.drum.rotation.x = -(Math.PI / 2) * ease((t - 0.45) / 0.5); // one slot per shot (four-fold, so the reset is invisible)
    const c = this.cell;
    if (t < 0.45) { c.group.visible = false; }
    else if (t < 0.95) { // a folded cell drops from the drum in front of the block
      const u = ease((t - 0.45) / 0.5);
      c.group.visible = true; c.unfold = 0; c.scale = 0.7;
      c.group.position.set(0, top + 0.17 - 0.08 * u, -0.2 + 0.045 * u);
    } else if (t < 1.45) { // rammed forward with the block
      c.group.position.set(0, top + 0.09, this.block.position.z + 0.075);
    } else if (t < 2.3) { // held by the walls: it drifts to the center and unfolds into 4D
      const u = ease((t - 1.45) / 0.85);
      c.unfold = u; c.scale = 0.7 + 0.3 * u;
      c.group.position.set(0, top + 0.09, -0.06 + 0.045 * u);
    } else if (t < 2.45) { // fired down the rails
      const u = (t - 2.3) / 0.15;
      c.group.position.set(0, top + 0.09, -0.015 + 0.8 * u);
    } else c.group.visible = false;
    if (prev < 2.3 && t >= 2.3) this.recoil = 0.045;
    this.recoil = Math.max(0, this.recoil - dt * 0.07);
    this.place();
    this.spin(dt, t > 1.45 && t < 2.3 ? 2 : 1);
  }
}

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
