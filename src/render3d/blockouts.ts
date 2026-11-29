/**
 * Round 19 block-outs: the Sandbox's two apex tiers as towers in the same family
 * as the Inspector and Throttler, rough shapes only, to choose silhouettes from
 * before the tiers are designed backwards from them.
 *
 * Family: a layered plinth with a bright rim and an inlaid light line, a central
 * armored column with vents and climbing conduits, one glowing focus at the top
 * (here the cell, held by energy in a cradle), working parts on braced mounts.
 * The Sandbox's own profile: a square column with chamfered corners (an octagon
 * with long and short sides), a quiet nod to the cube.
 *
 * Hive (Cluster II): the top grows into a mortar battery, a ring of eight short
 *   tubes round the central cradle, on a wide head braced down to the plinth.
 * Breach (Remote II): the top is a turntable carrying a heavy breech and a long,
 *   braced rail that aims and fires flat.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint } from './kit';
import { Tower3D } from './core';
import { Tesseract } from './tesseract';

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
  constructor() {
    super();
    this.inlay = this.addGlow(ROLE.area, 0.4, 1.2);
    this.base(ROLE.area, 0.72, 0.42);
    this.range = 4.5;
    this.cell = new Tesseract(ROLE.area, 0.07, 4);
  }
  /** The family's layered plinth, chamfered-square. Returns the top height. */
  protected plinth(): number {
    const r = this.root;
    at(chamfered(0.86, 0.03, 0.14, GEN.gunmetalDark), 0, 0, 0, r);
    joint(at(chamfered(0.864, 0.004, 0.14, this.inlay), 0, 0.012, 0, r));
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; joint(at(box(0.05, 0.005, 0.012, this.inlay, 0.001), Math.sin(a) * 0.41, 0.03, Math.cos(a) * 0.41, r)).rotation.y = a; } // rim lights
    at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0.03, 0, r);
    joint(at(chamfered(0.624, 0.004, 0.1, this.inlay), 0, 0.05, 0, r));
    at(chamfered(0.44, 0.04, 0.07, GEN.armor), 0, 0.075, 0, r);
    return 0.115;
  }
  /** The armored column with vents and lit conduits climbing it. Returns the top height. */
  protected column(y: number, w: number, h: number): number {
    const r = this.root;
    at(chamfered(w, h, w * 0.22, GEN.armor), 0, y, 0, r);
    for (let k = 0; k < 4; k++) {
      const g = at(new THREE.Group(), 0, y, 0, r);
      g.rotation.y = (k * Math.PI) / 2;
      joint(at(box(0.006, h - 0.04, 0.004, this.inlay, 0.001), 0, 0.02, w / 2 + 0.001, g)); // conduit
      for (const vx of [-1, 1]) joint(at(box(0.014, h * 0.3, 0.004, GEN.gunmetalDark, 0.001), vx * w * 0.24, h * 0.35, w / 2 + 0.001, g)); // vents
    }
    joint(at(chamfered(w + 0.02, 0.012, w * 0.22, GEN.trim), 0, y + h - 0.006, 0, r)); // collar
    return y + h;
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
    y = this.column(y, 0.22, 0.2);
    // wide head braced down to the plinth
    at(chamfered(0.5, 0.05, 0.1, GEN.gunmetal), 0, y, 0, r);
    joint(at(chamfered(0.504, 0.004, 0.1, this.inlay), 0, y + 0.025, 0, r));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = new THREE.Vector3(sx * 0.24, 0.075, sz * 0.24), c = new THREE.Vector3(sx * 0.17, y, sz * 0.17);
      const m = joint(new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), GEN.armor));
      m.position.copy(a).add(c).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); m.scale.y = a.distanceTo(c);
      m.castShadow = true; r.add(m);
    }
    y += 0.05;
    // central cradle: four posts round the tesseract, held by energy
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      at(box(0.032, 0.19, 0.032, GEN.armor, 0.005), sx * 0.08, y, sz * 0.08, r);
      joint(at(box(0.014, 0.02, 0.004, this.inlay, 0.001), sx * 0.066, y + 0.095, sz * 0.08, r));
    }
    joint(at(chamfered(0.2, 0.02, 0.04, GEN.trim), 0, y + 0.19, 0, r));
    this.cell.group.position.set(0, y + 0.1, 0);
    r.add(this.cell.group);
    // the battery: a ring of eight short mortar tubes, angled out, each with a mini cell at its mouth
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const g = at(new THREE.Group(), Math.sin(a) * 0.19, y, Math.cos(a) * 0.19, r);
      g.rotation.y = a;
      const t = at(new THREE.Group(), 0, 0, 0, g);
      t.rotation.x = 0.35; // tipped outward
      at(cyl(0.034, 0.13, GEN.gunmetal, 14), 0, 0, 0, t);
      joint(at(cyl(0.039, 0.014, GEN.trim, 14), 0, 0.116, 0, t));
      joint(at(cyl(0.026, 0.004, this.inlay, 12), 0, 0.127, 0, t));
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
    y = this.column(y, 0.22, 0.28);
    // braces from the plinth up to a fixed collar under the turntable
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = new THREE.Vector3(sx * 0.24, 0.075, sz * 0.24), c = new THREE.Vector3(sx * 0.12, y - 0.03, sz * 0.12);
      const m = joint(new THREE.Mesh(new THREE.BoxGeometry(0.036, 1, 0.036), GEN.armor));
      m.position.copy(a).add(c).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); m.scale.y = a.distanceTo(c);
      m.castShadow = true; r.add(m);
    }
    joint(at(chamfered(0.3, 0.03, 0.06, GEN.gunmetal), 0, y - 0.03, 0, r));
    at(cyl(0.15, 0.026, GEN.trim, 32), 0, y, 0, r); // turntable
    y += 0.026;
    at(this.head, 0, y, 0, r);
    this.head.rotation.y = 0.7; // aimed at something off to the front-right
    const h = this.head;
    // breech housing with the cell's chamber on top
    at(box(0.2, 0.12, 0.26, GEN.armor, 0.014), 0, 0, -0.03, h);
    joint(at(box(0.15, 0.004, 0.18, this.inlay, 0.001), 0, 0.118, -0.03, h));
    for (const sx of [-1, 1]) joint(at(box(0.028, 0.09, 0.028, GEN.armor, 0.005), sx * 0.07, 0.12, -0.03, h));
    joint(at(box(0.17, 0.018, 0.05, GEN.trim, 0.004), 0, 0.21, -0.03, h));
    this.cell.group.position.set(0, 0.165, -0.03);
    h.add(this.cell.group);
    // counterweight behind
    joint(at(box(0.16, 0.09, 0.09, GEN.gunmetalDark, 0.012), 0, 0.012, -0.21, h)); // bolted to the breech's back
    // the long rail: two heavy rails, braced by collars, a muzzle block at the end
    for (const sx of [-1, 1]) {
      joint(at(box(0.03, 0.04, 0.56, GEN.gunmetal, 0.005), sx * 0.045, 0.04, 0.37, h));
      joint(at(box(0.005, 0.007, 0.5, this.inlay, 0.001), sx * 0.045, 0.079, 0.37, h));
    }
    for (const z of [0.2, 0.37, 0.54]) joint(at(box(0.14, 0.064, 0.026, GEN.trim, 0.005), 0, 0.028, z, h));
    joint(at(box(0.13, 0.08, 0.06, GEN.armor, 0.01), 0, 0.022, 0.66, h));
  }
}
