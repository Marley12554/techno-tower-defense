/**
 * Round 20 block-outs (shapes only): the Sandbox's apex tiers as towers in the
 * same family as the Inspector and Throttler, to settle silhouettes before the
 * tiers are designed backwards from them.
 *
 * Family: a layered plinth with a bright rim, rim lights and an inlaid line, a
 * central armored column (a square with chamfered corners, the Sandbox's own
 * profile) with vents and climbing conduits, four solid buttress fins flaring
 * from the column into the plinth, and one glowing focus on top: the cell, held
 * by energy at the center of a chamber built round it. The chamber clears the
 * tesseract's full spinning extent (it reaches ~1.93x its nominal size).
 *
 * Cluster II · Hive: a battery drum on the column with four armored twin-tube
 *   mortars pointing straight up (8 bomblets) round the central chamber; cells fire
 *   straight up and drop onto the target area, so nothing needs to aim.
 * Remote II · Breach: a turntable carrying a heavy breech with the chamber set
 *   into it, a counterweight behind and a long rail in front, braced from below;
 *   it turns to aim and fires flat.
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
  protected column(y: number, w: number, h: number, finH: number): number {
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
      const inner = w * 0.42, outer = 0.27;
      const s = new THREE.Shape();
      s.moveTo(inner, 0); s.lineTo(outer, 0); s.lineTo(outer, 0.025); s.lineTo(inner + 0.03, finH); s.lineTo(inner, finH); s.closePath();
      const fg = new THREE.ExtrudeGeometry(s, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
      fg.translate(0, 0, -0.018); fg.rotateY(-Math.PI / 2);
      const fm = joint(new THREE.Mesh(fg, GEN.armor));
      fm.castShadow = fm.receiveShadow = true;
      f.add(fm);
      // an inlaid line down the fin's sloped edge
      const a = new THREE.Vector3(0, finH - 0.01, inner + 0.035), c = new THREE.Vector3(0, 0.03, outer - 0.005);
      const ln = joint(new THREE.Mesh(new THREE.BoxGeometry(0.005, 1, 0.005), this.inlay));
      ln.position.copy(a).add(c).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.004, 0.004)); ln.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); ln.scale.y = a.distanceTo(c);
      f.add(ln);
    }
    joint(at(chamfered(w + 0.02, 0.012, w * 0.22, GEN.trim), 0, y + h - 0.006, 0, r));
    return y + h;
  }
  /**
   * The cell's chamber: four heavy corner pillars on a floor, low walls between them, open above,
   * with an emitter on each pillar's inner face holding the cell at the exact center.
   * Returns the cell's height.
   */
  protected chamber(parent: THREE.Object3D, y: number, z = 0): number {
    const half = 0.1, ph = 0.17, pw = 0.05;
    at(chamfered(2 * half + 0.03, 0.02, 0.03, GEN.gunmetal), 0, y, z, parent);
    joint(at(box(2 * half - 0.04, 0.004, 2 * half - 0.04, this.emit, 0.001), 0, y + 0.019, z, parent)); // the floor glows
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      at(box(pw, ph, pw, GEN.armor, 0.008), sx * (half - pw / 2 + 0.015), y + 0.02, z + sz * (half - pw / 2 + 0.015), parent);
      joint(at(box(pw + 0.006, 0.012, pw + 0.006, GEN.trim, 0.003), sx * (half - pw / 2 + 0.015), y + 0.02 + ph - 0.006, z + sz * (half - pw / 2 + 0.015), parent));
      const e = joint(at(box(0.016, 0.03, 0.004, this.emit, 0.001), sx * (half - pw + 0.012), y + 0.02 + ph / 2 - 0.015, z + sz * (half - pw + 0.012), parent));
      e.rotation.y = Math.atan2(-sx, -sz);
    }
    for (let k = 0; k < 4; k++) { // low walls between the pillars
      const g = at(new THREE.Group(), 0, y + 0.02, z, parent);
      g.rotation.y = (k * Math.PI) / 2;
      at(box(2 * half - 2 * pw + 0.03, 0.04, 0.02, GEN.armor, 0.004), 0, 0, half + 0.005, g);
    }
    const cy = y + 0.02 + ph / 2 + 0.01;
    this.cell.group.position.set(0, cy, z);
    parent.add(this.cell.group);
    return cy;
  }
  protected animate(dt: number): void {
    this.cell.xw += dt * 0.8; this.cell.zw += dt * 0.5; this.cell.tumble += dt * 0.3;
    this.cell.update();
  }
}

export class HiveBlockout extends Blockout {
  constructor() {
    super();
    const r = this.root;
    let y = this.plinth();
    y = this.column(y, 0.24, 0.17, 0.15);
    // the battery drum, carried on corbels under its overhang
    at(chamfered(0.52, 0.07, 0.12, GEN.gunmetal), 0, y, 0, r);
    joint(at(chamfered(0.524, 0.004, 0.12, this.inlay), 0, y + 0.035, 0, r));
    for (let k = 0; k < 4; k++) {
      const g = at(new THREE.Group(), 0, y, 0, r);
      g.rotation.y = (k * Math.PI) / 2;
      joint(at(box(0.05, 0.05, 0.06, GEN.armor, 0.006), 0, -0.045, 0.14, g));
    }
    y += 0.07;
    this.chamber(r, y);
    // four armored twin-tube mortars, pointing straight up, on the drum's diagonals
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      const g = at(new THREE.Group(), Math.sin(a) * 0.215, y, Math.cos(a) * 0.215, r);
      g.rotation.y = a;
      at(box(0.12, 0.08, 0.075, GEN.armor, 0.01), 0, 0, 0, g); // housing
      for (const tx of [-1, 1]) {
        joint(at(cyl(0.024, 0.13, GEN.gunmetal, 14), tx * 0.03, 0.02, 0, g));
        joint(at(cyl(0.028, 0.012, GEN.trim, 14), tx * 0.03, 0.14, 0, g));
        joint(at(cyl(0.018, 0.004, this.emit, 12), tx * 0.03, 0.149, 0, g)); // a loaded cell glowing in the mouth
      }
      joint(at(box(0.09, 0.005, 0.004, this.inlay, 0.001), 0, 0.05, 0.0385, g));
    }
  }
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
    // the breech block, with the cell's chamber set into its top
    at(box(0.26, 0.07, 0.3, GEN.armor, 0.014), 0, 0, -0.02, h);
    joint(at(box(0.2, 0.004, 0.24, this.inlay, 0.001), 0, 0.068, -0.02, h));
    this.chamber(h, 0.07, -0.02);
    // counterweight behind
    joint(at(box(0.18, 0.1, 0.09, GEN.gunmetalDark, 0.012), 0, 0, -0.22, h));
    // the long rail: two heavy rails, collars, a muzzle block, a brace from the breech underneath
    for (const sx of [-1, 1]) {
      joint(at(box(0.032, 0.045, 0.56, GEN.gunmetal, 0.005), sx * 0.05, 0.03, 0.4, h));
      joint(at(box(0.005, 0.007, 0.5, this.inlay, 0.001), sx * 0.05, 0.074, 0.4, h));
    }
    for (const z of [0.22, 0.4, 0.58]) joint(at(box(0.15, 0.07, 0.026, GEN.trim, 0.005), 0, 0.017, z, h));
    joint(at(box(0.14, 0.085, 0.065, GEN.armor, 0.01), 0, 0.01, 0.69, h));
    const a = new THREE.Vector3(0, 0.0, 0.12), c = new THREE.Vector3(0, 0.03, 0.42);
    const br = joint(new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.03), GEN.armor));
    br.position.copy(a).add(c).multiplyScalar(0.5); br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); br.scale.y = a.distanceTo(c);
    br.castShadow = true; h.add(br);
  }
}
