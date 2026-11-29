/**
 * Round 21 block-outs (shapes only): the Sandbox's apex tiers as towers in the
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
 *   carrying a massive launcher block; its deck is a 3x3 grid of launch cells
 *   bored into the block, eight armored tubes with hinged caps (8 bomblets) round a lit well
 *   in the center, where the main cell floats. Hatches open in a ripple and the
 *   cells fire straight up and drop onto the target area, so nothing aims.
 * Remote II · Breach: a railgun. A turntable carries a breech housing with two
 *   massive rails; at the back they rise into tall walls whose inner faces are
 *   the emitters holding the cell between them, open above, and run forward as
 *   the barrel. Capacitor bank behind, clamps and a brace under the barrel. It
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

export class HiveBlockout extends Blockout {
  private hatches: { hinge: THREE.Group; delay: number }[] = [];
  private t = 0;
  constructor() {
    super();
    const r = this.root;
    let y = this.plinth();
    // the column's fins grow into piers that carry the launcher block's corners
    y = this.column(y, 0.26, 0.15, 0.18, 0.265, 0.235);
    // a skirt, then the launcher block itself: the tubes run down through it
    at(chamfered(0.38, 0.03, 0.08, GEN.gunmetal), 0, y, 0, r);
    y += 0.03;
    const W = 0.5, H = 0.15;
    at(chamfered(W, H, 0.09, GEN.armor), 0, y, 0, r);
    joint(at(chamfered(W + 0.012, 0.014, 0.09, GEN.trim), 0, y, 0, r));
    joint(at(chamfered(W + 0.012, 0.016, 0.09, GEN.trim), 0, y + H - 0.016, 0, r));
    for (let k = 0; k < 4; k++) { // per face: an exhaust uptake under each column of tubes, lit slats
      const g = at(new THREE.Group(), 0, y, 0, r);
      g.rotation.y = (k * Math.PI) / 2;
      for (const x of [-0.13, 0, 0.13]) {
        joint(at(box(0.075, 0.09, 0.006, GEN.gunmetalDark, 0.002), x, 0.028, W / 2, g));
        for (let s = 0; s < 3; s++) joint(at(box(0.055, 0.006, 0.004, this.inlay, 0.001), x, 0.045 + s * 0.022, W / 2 + 0.003, g));
      }
    }
    const deck = y + H;
    // the 3x3 deck: eight launch cells with hatches round the central well
    const P = 0.13;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const x = i * P, z = j * P;
      if (i === 0 && j === 0) continue;
      joint(at(box(0.112, 0.006, 0.112, GEN.gunmetal, 0.002), x, deck, z, r)); // deck plate over the tube
      // the tube's armored muzzle collar rising out of the deck, the bore, a loaded cell glowing down it
      at(cyl(0.047, 0.026, GEN.trim, 24), x, deck + 0.004, z, r);
      joint(at(cyl(0.035, 0.002, GEN.gunmetalDark, 24), x, deck + 0.0295, z, r));
      joint(at(cyl(0.02, 0.002, this.emit, 16), x, deck + 0.0305, z, r));
      // a round armored cap, hinged on its outer side (corners in a pinwheel so the deck stays 4-fold symmetric)
      const dir = i !== 0 && j !== 0 ? (i * j > 0 ? [i, 0] : [0, j]) : [i, j];
      const yaw = at(new THREE.Group(), x + dir[0] * 0.047, deck + 0.03, z + dir[1] * 0.047, r);
      yaw.rotation.y = Math.atan2(dir[0], dir[1]);
      const hinge = at(new THREE.Group(), 0, 0, 0, yaw);
      joint(at(cyl(0.045, 0.01, GEN.armor, 24), 0, 0, -0.045, hinge));
      joint(at(box(0.022, 0.012, 0.012, GEN.gunmetal, 0.003), 0, 0, -0.004, hinge)); // the hinge block
      joint(at(cyl(0.008, 0.003, this.inlay, 10), 0, 0.01, -0.045, hinge));
      const ring = Math.atan2(z, x);
      this.hatches.push({ hinge, delay: ((ring / (Math.PI * 2) + 1) % 1) * 0.35 });
    }
    // the central well: a lit floor the main cell floats above, emitters at its corners holding it
    at(box(0.13, 0.016, 0.13, GEN.trim, 0.004), 0, deck, 0, r);
    joint(at(box(0.1, 0.002, 0.1, GEN.gunmetalDark, 0.0005), 0, deck + 0.0155, 0, r));
    joint(at(box(0.07, 0.002, 0.07, this.emit, 0.0005), 0, deck + 0.0165, 0, r));
    const cy = deck + 0.11;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      joint(at(box(0.022, 0.024, 0.022, GEN.gunmetal, 0.004), sx * 0.054, deck + 0.016, sz * 0.054, r));
      joint(at(box(0.014, 0.003, 0.014, this.emit, 0.001), sx * 0.054, deck + 0.04, sz * 0.054, r));
      beam(new THREE.Vector3(sx * 0.054, deck + 0.042, sz * 0.054), new THREE.Vector3(sx * 0.02, cy - 0.02, sz * 0.02), this.emit, r);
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
  s.moveTo(-0.17, 0); s.lineTo(0.64, 0); s.lineTo(0.64, 0.07); s.lineTo(0.21, 0.07); s.lineTo(0.11, 0.17); s.lineTo(-0.13, 0.17); s.lineTo(-0.17, 0.13); s.closePath();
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
      joint(at(box(rw + 0.008, 0.01, 0.22, GEN.trim, 0.003), sx * (gap + rw / 2), top + 0.165, -0.02, h)); // a capping strip on the wall
      // the wall's inner face is the emitter that holds the cell
      joint(at(box(0.004, 0.09, 0.15, this.emit, 0.001), sx * (gap - 0.002), top + 0.045, -0.015, h));
      joint(at(box(0.004, 0.008, 0.42, this.inlay, 0.001), sx * (gap - 0.002), top + 0.028, 0.42, h)); // lit down the barrel
      joint(at(box(rw + 0.016, 0.09, 0.05, GEN.armor, 0.008), sx * (gap + rw / 2), top - 0.01, 0.64, h)); // heavy muzzle tips
    }
    joint(at(box(2 * gap - 0.01, 0.004, 0.14, this.emit, 0.001), 0, top, -0.015, h)); // lit floor under the cell
    this.cell.group.position.set(0, top + 0.09, -0.015);
    h.add(this.cell.group);
    // U-clamps round the barrel (open on top so the rails read as rails)
    for (const z of [0.3, 0.45]) {
      joint(at(box(2 * (gap + rw) + 0.03, 0.022, 0.032, GEN.trim, 0.005), 0, top - 0.022, z, h));
      for (const sx of [-1, 1]) joint(at(box(0.016, 0.085, 0.032, GEN.trim, 0.004), sx * (gap + rw + 0.008), top - 0.022, z, h));
    }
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
