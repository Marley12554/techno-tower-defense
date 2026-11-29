/**
 * Round 22 block-outs (shapes only): the Sandbox's apex tiers as towers in the
 * same family as the Inspector and Throttler, to settle silhouettes before the
 * tiers are designed backwards from them.
 *
 * Family: a layered plinth with a bright rim, rim lights and an inlaid line, a
 * central armored column (a square with chamfered corners, the Sandbox's own
 * profile) with vents and climbing conduits, four solid buttress fins flaring
 * from the column into the plinth, and one glowing focus: the cell, held by
 * energy in a place the machine's own structure makes for it (no posts round it,
 * no roof over it). The tesseract spins out to ~1.93x its nominal size, so every
 * holder clears that.
 *
 * Cluster II · Hive: a vertical launch battery. The column's fins become piers
 *   carrying the launcher: four armored quarters split by lit seams round a
 *   central core, flaring outward as they rise, each with two tubes bored down
 *   into it (8 bomblets) under hinged caps that open in a ripple; the main cell
 *   floats above the core's lit well. Cells fire straight up and drop onto the
 *   target area, so nothing aims.
 * Remote II · Breach: a railgun. A turntable carries a breech housing with two
 *   massive rails; at the back they rise into tall walls whose inner faces are
 *   the emitters holding the cell between them, open above, and run forward as
 *   the barrel: a solid keel fills between them under a lit firing channel,
 *   two armored bands, and a muzzle bridge over a glowing slot so it reads from the
 *   front. Capacitor bank behind, a brace under the barrel. It
 *   turns to aim and fires flat, down the rails.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint } from './kit';
import { Tower3D } from './core';
import { Tesseract } from './tesseract';

const CELL = 0.04; // nominal size: spins out to ~0.077 radius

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

abstract class Blockout extends Tower3D {
  protected cell: Tesseract;
  protected inlay: THREE.MeshStandardMaterial;
  protected emit: THREE.MeshStandardMaterial;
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
  protected animate(dt: number): void {
    this.cell.xw += dt * 0.8; this.cell.zw += dt * 0.5; this.cell.tumble += dt * 0.3;
    this.cell.update();
  }
}

/** A beam of holding energy between two points. */
function beam(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, parent: THREE.Object3D): void {
  const m = joint(new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6), mat));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.scale.y = a.distanceTo(b);
  parent.add(m);
}

/**
 * One armored quarter of Hive's launcher (the +x/+z quadrant), notched round the central core,
 * with a chamfered outer corner; `flare` < 1 makes it narrower at the foot than at the deck.
 */
function quarter(A: number, K: number, G: number, ch: number, h: number, flare: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(G, K + G); s.lineTo(G, A); s.lineTo(A - ch, A); s.lineTo(A, A - ch); s.lineTo(A, G); s.lineTo(K + G, G); s.lineTo(K + G, K + G); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
  g.rotateX(Math.PI / 2); g.translate(0, h - 0.002, 0); // shape y becomes +z, extruded downward from the top
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / h, 0, 1), sc = flare + (1 - flare) * t;
    pos.setX(i, pos.getX(i) * sc); pos.setZ(i, pos.getZ(i) * sc);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export class HiveBlockout extends Blockout {
  private hatches: { hinge: THREE.Group; delay: number }[] = [];
  private t = 0;
  constructor() {
    super();
    const r = this.root;
    let y = this.plinth();
    // the column's fins grow into piers that carry the launcher block's corners
    y = this.column(y, 0.26, 0.15, 0.18, 0.265, 0.235);
    // a skirt, then the launcher: four armored quarters split by lit seams round a central core,
    // flaring outward as they rise; each carries two tubes bored down into it
    at(chamfered(0.38, 0.03, 0.08, GEN.gunmetal), 0, y, 0, r);
    y += 0.03;
    const H = 0.15, A = 0.25, K = 0.075, G = 0.012, FLARE = 0.86;
    for (let k = 0; k < 4; k++) {
      const g = at(new THREE.Group(), 0, y, 0, r);
      g.rotation.y = (k * Math.PI) / 2;
      at(quarter(A, K, G, 0.09, H, FLARE, GEN.armor), 0, 0, 0, g);
      joint(at(quarter(A + 0.006, K, G, 0.09, 0.016, 1, GEN.trim), 0, H - 0.016, 0, g)); // deck rim
      joint(at(quarter(A * FLARE + 0.006, K, G, 0.09 * FLARE, 0.012, 1, GEN.trim), 0, 0, 0, g)); // foot band
      // exhaust uptakes on both outer faces, under the tubes
      const vf = A * (FLARE + (1 - FLARE) * (0.025 / H)) + 0.003; // the flared face at the vent's foot
      for (const [vx, vz, ry] of [[vf, 0.068, Math.PI / 2], [0.068, vf, 0]] as const) {
        const v = at(new THREE.Group(), vx, 0.025, vz, g);
        v.rotation.y = ry; v.rotation.x = Math.atan((1 - FLARE) * A / H);
        joint(at(box(0.07, 0.085, 0.006, GEN.gunmetalDark, 0.002), 0, 0, 0, v));
        for (let n = 0; n < 3; n++) joint(at(box(0.05, 0.006, 0.004, this.inlay, 0.001), 0, 0.017 + n * 0.022, 0.003, v));
      }
      // a lit seam deep in the split beside this quarter
      joint(at(box(A - K - 0.03, H * 0.6, 0.004, this.inlay, 0.001), K + (A - K) / 2, H * 0.15, 0, g));
    }
    const deck = y + H;
    // eight tubes on a ring, two per quarter, caps hinged on their outer side
    for (let n = 0; n < 8; n++) {
      const ang = (Math.floor(n / 2) * Math.PI) / 2 + Math.PI / 4 + (n % 2 ? 1 : -1) * (Math.PI / 8);
      const x = Math.cos(ang) * 0.172, z = Math.sin(ang) * 0.172;
      at(cyl(0.047, 0.026, GEN.trim, 24), x, deck - 0.004, z, r); // muzzle collar
      joint(at(cyl(0.035, 0.002, GEN.gunmetalDark, 24), x, deck + 0.0215, z, r));
      joint(at(cyl(0.016, 0.002, this.inlay, 16), x, deck + 0.0225, z, r)); // a loaded cell glowing down the tube
      const yaw = at(new THREE.Group(), x + Math.cos(ang) * 0.047, deck + 0.022, z + Math.sin(ang) * 0.047, r);
      yaw.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
      const hinge = at(new THREE.Group(), 0, 0, 0, yaw);
      joint(at(cyl(0.045, 0.01, GEN.armor, 24), 0, 0, -0.045, hinge));
      joint(at(box(0.022, 0.012, 0.012, GEN.gunmetal, 0.003), 0, 0, -0.004, hinge));
      joint(at(cyl(0.008, 0.003, this.inlay, 10), 0, 0.01, -0.045, hinge));
      this.hatches.push({ hinge, delay: (n / 8) * 0.35 });
    }
    // the central core rises a step above the quarters; the main cell floats above its lit well
    at(chamfered(2 * K, H + 0.03, 0.035, GEN.gunmetal), 0, y, 0, r);
    joint(at(chamfered(2 * K + 0.008, 0.012, 0.035, GEN.trim), 0, deck + 0.018, 0, r));
    const top = deck + 0.03;
    joint(at(box(0.1, 0.002, 0.1, GEN.gunmetalDark, 0.0005), 0, top, 0, r));
    joint(at(box(0.07, 0.002, 0.07, this.emit, 0.0005), 0, top + 0.001, 0, r));
    const cy = top + 0.1;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      joint(at(box(0.022, 0.022, 0.022, GEN.gunmetal, 0.004), sx * 0.054, top, sz * 0.054, r));
      joint(at(box(0.014, 0.003, 0.014, this.emit, 0.001), sx * 0.054, top + 0.022, sz * 0.054, r));
      beam(new THREE.Vector3(sx * 0.054, top + 0.024, sz * 0.054), new THREE.Vector3(sx * 0.02, cy - 0.02, sz * 0.02), this.emit, r);
    }
    this.cell.group.position.set(0, cy, 0);
    r.add(this.cell.group);
  }
  protected override animate(dt: number): void {
    super.animate(dt);
    // a launch every few seconds: hatches ripple open, hold, and close again
    this.t = (this.t + dt) % 5;
    for (const h of this.hatches) {
      const u = this.t - h.delay;
      const open = u < 0 ? 0 : u < 0.45 ? u / 0.45 : u < 1.9 ? 1 : u < 2.5 ? 1 - (u - 1.9) / 0.6 : 0;
      const e = open * open * (3 - 2 * open);
      h.hinge.rotation.x = e * 1.6;
    }
  }
}

/** One railgun rail, its side profile extruded across its width; spans x in [-w, 0]. */
function rail(w: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(-0.17, 0); s.lineTo(0.64, 0); s.lineTo(0.64, 0.1); s.lineTo(0.24, 0.1); s.lineTo(0.14, 0.17); s.lineTo(-0.13, 0.17); s.lineTo(-0.17, 0.13); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
  g.translate(0, 0, 0.003); g.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export class BreachBlockout extends Blockout {
  private head = new THREE.Group();
  constructor() {
    super();
    const r = this.root;
    this.range = 5.5;
    let y = this.plinth();
    y = this.column(y, 0.24, 0.26, 0.2);
    joint(at(chamfered(0.3, 0.03, 0.06, GEN.gunmetal), 0, y, 0, r)); // fixed collar
    y += 0.03;
    at(cyl(0.15, 0.026, GEN.trim, 32), 0, y, 0, r); // turntable
    y += 0.026;
    at(this.head, 0, y, 0, r);
    this.head.rotation.y = 0.7; // aimed at something off to the front-right
    const h = this.head;
    // the breech housing the rails sit on
    at(box(0.3, 0.06, 0.34, GEN.armor, 0.012), 0, 0, -0.03, h);
    joint(at(box(0.31, 0.01, 0.35, GEN.trim, 0.004), 0, 0.0, -0.03, h));
    // two massive rails: tall walls at the back that hold the cell between them, the barrel in front
    const gap = 0.088, rw = 0.05, top = 0.06;
    for (const sx of [-1, 1]) {
      joint(at(rail(rw, GEN.gunmetal), sx > 0 ? gap + rw : -gap, top, 0, h));
      joint(at(box(rw + 0.008, 0.01, 0.22, GEN.gunmetal, 0.003), sx * (gap + rw / 2), top + 0.165, -0.02, h)); // a capping strip on the wall
      // the wall's inner face is the emitter that holds the cell
      joint(at(box(0.004, 0.07, 0.12, this.inlay, 0.001), sx * (gap - 0.002), top + 0.055, -0.015, h));
      joint(at(box(0.004, 0.006, 0.36, this.inlay, 0.001), sx * (gap - 0.002), top + 0.08, 0.42, h)); // lit down the channel
      joint(at(box(rw + 0.016, 0.13, 0.06, GEN.armor, 0.008), sx * (gap + rw / 2), top - 0.01, 0.64, h)); // heavy muzzle tips
    }
    joint(at(box(2 * gap - 0.01, 0.004, 0.14, this.emit, 0.001), 0, top, -0.015, h)); // lit floor under the cell
    this.cell.group.position.set(0, top + 0.09, -0.015);
    h.add(this.cell.group);
    // the barrel: a solid keel fills between the rails' lower half, leaving a lit firing channel on top
    joint(at(box(2 * gap + 0.004, 0.055, 0.5, GEN.gunmetalDark, 0.004), 0, top, 0.36, h));
    joint(at(box(0.012, 0.004, 0.46, this.inlay, 0.001), 0, top + 0.055, 0.37, h));
    // two armored bands round the barrel
    for (const z of [0.33, 0.48]) {
      joint(at(box(2 * (gap + rw) + 0.024, 0.024, 0.04, GEN.trim, 0.005), 0, top - 0.024, z, h));
      for (const sx of [-1, 1]) joint(at(box(0.014, 0.13, 0.04, GEN.trim, 0.004), sx * (gap + rw + 0.006), top - 0.024, z, h));
    }
    // the muzzle: the rail tips joined by a bridge over the slot, which glows at the mouth
    joint(at(box(2 * (gap + rw) + 0.032, 0.028, 0.06, GEN.armor, 0.008), 0, top + 0.1, 0.64, h));
    joint(at(box(2 * gap, 0.04, 0.004, this.emit, 0.001), 0, top + 0.057, 0.62, h));
    // the capacitor bank behind feeds the rails
    joint(at(box(0.25, 0.12, 0.1, GEN.gunmetalDark, 0.012), 0, 0, -0.25, h));
    for (let k = 0; k < 3; k++) joint(at(box(0.2, 0.008, 0.004, this.inlay, 0.001), 0, 0.03 + k * 0.03, -0.301, h));
    for (const sx of [-1, 1]) joint(at(box(0.03, 0.03, 0.08, GEN.gunmetal, 0.005), sx * (gap + rw / 2), 0.12, -0.2, h));
    // a brace from the housing up under the barrel
    const a = new THREE.Vector3(0, 0.0, 0.1), c = new THREE.Vector3(0, top - 0.02, 0.4);
    const br = joint(new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.03), GEN.armor));
    br.position.copy(a).add(c).multiplyScalar(0.5); br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); br.scale.y = a.distanceTo(c);
    br.castShadow = true; h.add(br);
  }
}
