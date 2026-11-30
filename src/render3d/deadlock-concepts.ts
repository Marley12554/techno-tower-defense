/**
 * Throttler IV · Deadlock concepts (round 33), designed from the apex backwards after the drum-and-iris
 * "pot" was dropped. Block-outs: shapes and the core motion only, to pick a direction.
 *
 * A · Hourglass Regulator: the universal "wait" symbol, which is what a rate limiter says. Light drawn in
 * from the field climbs the four posts into the top cap and pours into an upper bulb of light; it falls
 * through a narrow neck into a lower bulb. The real iris sits in a heavy collar at the neck, held by four
 * hydraulic clamps from the frame. Throttling, the iris tightens and the fall thins into evenly spaced
 * drops. Grind: the longer hostiles stay, the harder the clamps squeeze, the neck narrows toward a trickle
 * and the light backs up in the upper bulb.
 *
 * B · Governor: the flyball governor, the historical device that controls a throttle. A light tube rises
 * through the spindle; four armored flyweights on hinged arms spin round it; as they swing out and up they
 * lift a sleeve whose iris squeezes the tube. Grind: the arms rise further the longer hostiles stay, so the
 * grind level reads from across the board.
 */
import * as THREE from 'three';
import { GEN, ROLE, at, box, cyl, joint, ring } from './kit';
import { Tower3D } from './core';
import { Aperture } from './aperture';
import { DataStream } from './datastream';
import { Ram, chamfered } from './blockouts';

const D = Math.PI / 180;
const VIOLET = ROLE.sup;

/** The family plinth in violet, chamfered-square. Returns its top height. */
function plinth(t: Tower3D, root: THREE.Object3D, inlay: THREE.Material): number {
  void t;
  at(chamfered(0.86, 0.03, 0.14, GEN.gunmetalDark), 0, 0, 0, root);
  joint(at(chamfered(0.864, 0.004, 0.14, inlay), 0, 0.012, 0, root));
  at(chamfered(0.62, 0.045, 0.1, GEN.gunmetal), 0, 0.03, 0, root);
  joint(at(chamfered(0.624, 0.004, 0.1, inlay), 0, 0.05, 0, root));
  return 0.075;
}

/** A bulb of light: a lathed shell (faint) with a fill inside that only shows below a level. */
const FILL_VS = `varying float vY; varying vec3 vN; void main() { vY = position.y; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FILL_FS = `
uniform float uLevel; uniform float uT; uniform vec3 uColor; uniform float uOpacity; uniform float uFromTop; varying float vY; varying vec3 vN;
void main() {
  if (uFromTop < 0.5 ? vY > uLevel : vY < uLevel) discard;
  float swirl = 0.75 + 0.25 * sin(vY * 70.0 - uT * 2.0 + atan(vN.z, vN.x) * 3.0);
  gl_FragColor = vec4(uColor * swirl * uOpacity, 1.0);
}`;
function lathe(pts: [number, number][], mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 40), mat);
}

export class DeadlockHourglass extends Tower3D {
  private iris: Aperture;
  private hole = 0.04;
  private fall: DataStream;
  private upFill: { uLevel: { value: number } } & Record<string, { value: unknown }>;
  private loFill: { uLevel: { value: number } } & Record<string, { value: unknown }>;
  private clamps: { ram: Ram; a: THREE.Vector3; jaw: THREE.Object3D; dir: THREE.Vector3 }[] = [];
  private climbs: { m: THREE.Mesh; k: number; u: number }[] = [];
  private lit: THREE.MeshStandardMaterial;
  private grind = 0;
  private meter = 0;
  private spawn = 0;
  private readonly NECK = 0.43;
  private readonly TOP = 0.8;
  constructor() {
    super();
    const r = this.root, inlay = this.addGlow(VIOLET, 0.4, 1.4);
    this.lit = this.addGlow(VIOLET, 0.5, 2.2);
    this.base(VIOLET, 0.8, 0.46);
    this.range = 2.3;
    const y0 = plinth(this, r, inlay), NECK = this.NECK, TOP = this.TOP, P = 0.24;

    // the frame: four heavy posts braced at the foot, joined at the top by the cap ring
    for (let k = 0; k < 4; k++) {
      const a = 45 * D + k * 90 * D, px = Math.sin(a) * P * Math.SQRT2, pz = Math.cos(a) * P * Math.SQRT2;
      const g = at(new THREE.Group(), px, y0, pz, r); g.rotation.y = a; // local +Z points outward
      joint(at(chamfered(0.085, 0.03, 0.02, GEN.gunmetal), 0, 0, 0, g)); // foot
      joint(at(box(0.06, TOP - y0, 0.06, GEN.armor, 0.008), 0, 0.03, 0, g));
      joint(at(box(0.008, TOP - y0 - 0.12, 0.004, this.lit, 0.001), 0, 0.08, -0.031, g)); // the conduit the light climbs (inner face)
      joint(at(box(0.07, 0.014, 0.07, GEN.trim, 0.003), 0, TOP - y0 - 0.005, 0, g));
      // a lens head on top, facing out and down (Throttler III's amplifier curtain comes from here)
      const head = at(new THREE.Group(), 0, TOP - y0 + 0.01, 0, g);
      joint(at(box(0.07, 0.045, 0.07, GEN.armor, 0.007), 0, 0, 0, head));
      const em = at(new THREE.Group(), 0, 0.02, 0.036, head); em.rotation.x = 0.55;
      joint(at(box(0.05, 0.016, 0.012, GEN.trim, 0.003), 0, -0.008, 0, em));
      joint(at(box(0.04, 0.005, 0.003, this.lit, 0.001), 0, -0.002, 0.007, em));
      for (let i = 0; i < 3; i++) { // light drawn in from the field, climbing the post
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.006), new THREE.MeshBasicMaterial({ color: VIOLET.clone().multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.visible = false; r.add(m);
        this.climbs.push({ m, k, u: -1 });
      }
      // the clamp: a hydraulic ram from the post to a jaw on the neck collar
      const dir = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a));
      const A = new THREE.Vector3(px, NECK + 0.02, pz).addScaledVector(dir, 0.03);
      const jaw = at(new THREE.Group(), 0, NECK + 0.02, 0, r);
      jaw.rotation.y = a;
      joint(at(box(0.05, 0.05, 0.03, GEN.gunmetal, 0.006), 0, -0.025, 0.11, jaw));
      this.clamps.push({ ram: new Ram(r, 0.09, 0.016), a: A, jaw, dir });
    }
    // the cap: a ring frame between the post tops and the top cap that pours into the upper bulb
    for (let k = 0; k < 4; k++) {
      const a = k * 90 * D, w = at(new THREE.Group(), Math.sin(a) * P, TOP - 0.03, Math.cos(a) * P, r);
      w.rotation.y = a;
      joint(at(box(2 * P, 0.03, 0.035, GEN.gunmetal, 0.005), 0, 0, 0, w));
      joint(at(box(2 * P - 0.08, 0.004, 0.004, inlay, 0.001), 0, 0.012, 0.018, w));
    }
    for (let k = 0; k < 4; k++) { // spokes from the corners to the top cap
      const a = 45 * D + k * 90 * D, s = at(new THREE.Group(), Math.sin(a) * 0.17, TOP - 0.02, Math.cos(a) * 0.17, r);
      s.rotation.y = a; joint(at(box(0.03, 0.02, 0.2, GEN.armor, 0.004), 0, 0, 0, s));
    }
    at(cyl(0.12, 0.04, GEN.armor, 40), 0, TOP - 0.035, 0, r);
    joint(at(ring(0.12, 0.005, GEN.trim, 48), 0, TOP + 0.005, 0, r));
    joint(at(ring(0.06, 0.004, this.lit, 32), 0, TOP + 0.006, 0, r));

    // the bulbs: faint shells of light round the queue above and the fall below
    const shell = new THREE.MeshBasicMaterial({ color: VIOLET.clone().multiplyScalar(0.9), transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const up: [number, number][] = [[0.03, NECK + 0.03], [0.07, NECK + 0.07], [0.13, NECK + 0.17], [0.135, TOP - 0.11], [0.115, TOP - 0.04]];
    const lo: [number, number][] = [[0.115, y0 + 0.05], [0.135, y0 + 0.12], [0.13, NECK - 0.17], [0.07, NECK - 0.07], [0.03, NECK - 0.03]];
    r.add(lathe(up, shell), lathe(lo, shell));
    for (let k = 0; k < 8; k++) { // containment ribs: lit lines down each bulb
      const a = (k / 8) * Math.PI * 2;
      for (const prof of [up, lo]) {
        const pts = prof.map(([rr, yy]) => new THREE.Vector3(Math.sin(a) * rr, yy, Math.cos(a) * rr));
        r.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.003, 4), this.lit));
      }
    }
    const fillMat = (fromTop: boolean) => new THREE.ShaderMaterial({ uniforms: { uLevel: { value: 0 }, uT: { value: 0 }, uColor: { value: VIOLET.clone().multiplyScalar(1.3) }, uOpacity: { value: 0.32 }, uFromTop: { value: fromTop ? 1 : 0 } }, vertexShader: FILL_VS, fragmentShader: FILL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const fu = fillMat(false), fl = fillMat(false);
    this.upFill = fu.uniforms as typeof this.upFill; this.loFill = fl.uniforms as typeof this.loFill;
    r.add(lathe(up.map(([rr, yy]) => [rr * 0.9, yy]), fu), lathe(lo.map(([rr, yy]) => [rr * 0.9, yy]), fl));
    // the base cap the lower bulb drains into, and the bulbs' end rings
    at(cyl(0.13, 0.05, GEN.armor, 40), 0, y0, 0, r);
    joint(at(ring(0.13, 0.005, GEN.trim, 48), 0, y0 + 0.05, 0, r));

    // the neck collar with the real iris inside
    at(cyl(0.085, 0.05, GEN.armor, 40), 0, NECK - 0.025, 0, r);
    joint(at(ring(0.086, 0.005, GEN.trim, 48), 0, NECK + 0.025, 0, r));
    joint(at(ring(0.087, 0.004, this.lit, 48), 0, NECK, 0, r));
    this.iris = new Aperture({ n: 12, span: 130, open: 0.045, closed: 0.006, ro: 0.062, mat: new THREE.MeshStandardMaterial({ color: '#8a86a3', metalness: 0.45, roughness: 0.38 }) });
    at(this.iris.group, 0, NECK + 0.026, 0, r);
    // the fall: light streaks dropping through the neck into the lower bulb
    this.fall = new DataStream(VIOLET, NECK - y0 - 0.06, 1);
    this.fall.mesh.rotation.x = Math.PI;
    at(this.fall.mesh, 0, NECK - 0.02, 0, r);
  }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    const g = this.grind;
    // the iris: rests open; throttling it tightens; grinding, it squeezes on toward a pinhole (never shut)
    const want = near ? 0.022 - 0.013 * g : 0.04;
    this.hole += (want - this.hole) * Math.min(1, dt * 1.6);
    this.iris.setHole(this.hole);
    this.fall.u.uRadius.value = this.hole * 0.8;
    this.fall.u.uMeter.value = this.meter;
    this.fall.advance(dt, (0.55 - 0.3 * this.meter) * (1 - 0.6 * g));
    // the queue backs up in the upper bulb as it grinds; the lower bulb keeps a steady pool
    this.upFill.uLevel.value = this.NECK + 0.06 + (0.12 + 0.12 * this.meter + 0.1 * g);
    this.loFill.uLevel.value = 0.075 + 0.09;
    for (const f of [this.upFill, this.loFill]) (f.uT as { value: number }).value = t;
    // the clamps squeeze the collar as it grinds
    for (const c of this.clamps) {
      c.jaw.children[0].position.z = 0.11 - 0.014 * g;
      const end = new THREE.Vector3(0, this.NECK + 0.02, 0).addScaledVector(c.dir, -(0.135 - 0.014 * g));
      c.ram.set(c.a, end);
    }
    // light drawn in from the field climbs the posts into the cap
    this.spawn -= dt;
    if (this.spawn <= 0) {
      this.spawn = near ? 0.35 : 0.9;
      for (let k = 0; k < 4; k++) { const q = this.climbs.find((c) => c.k === k && c.u < 0); if (q) { q.u = 0; q.m.visible = true; } }
    }
    for (const c of this.climbs) {
      if (c.u < 0) continue;
      c.u += dt * 0.7;
      if (c.u >= 1) { c.u = -1; c.m.visible = false; continue; }
      const a = 45 * D + c.k * 90 * D, rr = 0.24 * Math.SQRT2 - 0.034;
      c.m.position.set(Math.sin(a) * rr, 0.16 + (this.TOP - 0.2) * c.u, Math.cos(a) * rr);
      c.m.rotation.y = a;
    }
    this.lit.emissiveIntensity += 0.8 * g;
  }
}

export class DeadlockGovernor extends Tower3D {
  private head = new THREE.Group();
  private arms: { pivot: THREE.Group; link: THREE.Mesh; lp: THREE.Vector3 }[] = [];
  private sleeve = new THREE.Group();
  private iris: Aperture;
  private hole = 0.03;
  private tube: DataStream;
  private lit: THREE.MeshStandardMaterial;
  private grind = 0;
  private meter = 0;
  private angle = 0.35;
  private readonly HUB = 0.84;
  private readonly ARM = 0.3;
  constructor() {
    super();
    const r = this.root, inlay = this.addGlow(VIOLET, 0.4, 1.4);
    this.lit = this.addGlow(VIOLET, 0.5, 2.2);
    this.base(VIOLET, 0.8, 0.46);
    this.range = 2.3;
    const y0 = plinth(this, r, inlay);
    // the column: a chamfered armored housing with four buttresses and lit conduits
    at(chamfered(0.28, 0.3, 0.07, GEN.armor), 0, y0, 0, r);
    joint(at(chamfered(0.29, 0.012, 0.072, GEN.trim), 0, y0 + 0.3, 0, r));
    for (let k = 0; k < 4; k++) {
      const a = k * 90 * D, f = at(new THREE.Group(), 0, y0, 0, r); f.rotation.y = a + 45 * D;
      joint(at(box(0.034, 0.18, 0.18, GEN.gunmetal, 0.004), 0, 0, 0.15, f));
      joint(at(box(0.008, 0.24, 0.004, this.lit, 0.001), Math.sin(a) * 0.141, y0 + 0.03, Math.cos(a) * 0.141, r)).rotation.y = a;
    }
    // the light tube rising through the spindle
    const tubeBase = y0 + 0.31;
    at(cyl(0.05, 0.03, GEN.trim, 24), 0, tubeBase, 0, r);
    const glass = new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, this.HUB - tubeBase, 24, 1, true).translate(0, (this.HUB - tubeBase) / 2, 0), glass), 0, tubeBase, 0, r);
    this.tube = new DataStream(VIOLET, this.HUB - tubeBase + 0.16, 1);
    this.tube.u.uRadius.value = 0.034;
    at(this.tube.mesh, 0, tubeBase + 0.02, 0, r);
    // the sleeve: rides up the tube, its iris squeezing it
    at(this.sleeve, 0, tubeBase + 0.12, 0, r);
    at(cyl(0.065, 0.05, GEN.armor, 32), 0, 0, 0, this.sleeve);
    joint(at(ring(0.066, 0.004, this.lit, 40), 0, 0.025, 0, this.sleeve));
    this.iris = new Aperture({ n: 9, span: 150, open: 0.034, closed: 0.006, ro: 0.05, mat: new THREE.MeshStandardMaterial({ color: '#8a86a3', metalness: 0.45, roughness: 0.38 }) });
    at(this.iris.group, 0, 0.051, 0, this.sleeve);
    // the spinning head: hub, four hinged arms with armored flyweights, links down to the sleeve
    at(this.head, 0, 0, 0, r);
    const hub = at(new THREE.Group(), 0, this.HUB, 0, this.head);
    at(cyl(0.075, 0.06, GEN.armor, 32), 0, 0, 0, hub);
    joint(at(ring(0.076, 0.005, GEN.trim, 40), 0, 0.06, 0, hub));
    joint(at(ring(0.077, 0.004, this.lit, 40), 0, 0.03, 0, hub));
    at(cyl(0.05, 0.03, GEN.gunmetal, 24), 0, 0.06, 0, hub); // the crown
    joint(at(cyl(0.024, 0.05, GEN.trim, 16), 0, 0.09, 0, hub)); // the tube's outlet
    for (let k = 0; k < 4; k++) {
      const a = 45 * D + k * 90 * D, yaw = at(new THREE.Group(), 0, this.HUB + 0.01, 0, this.head);
      yaw.rotation.y = a;
      const pivot = at(new THREE.Group(), 0, 0, 0.075, yaw);
      joint(at(cyl(0.012, 0.03, GEN.trim, 12), 0, -0.015, 0, pivot)).rotation.x = Math.PI / 2;
      joint(at(box(0.026, this.ARM, 0.02, GEN.armor, 0.004), 0, -this.ARM, 0, pivot));
      const ball = at(new THREE.Group(), 0, -this.ARM, 0, pivot);
      at(new THREE.Mesh(new THREE.SphereGeometry(0.072, 24, 16), GEN.armor), 0, 0, 0, ball);
      for (const ry of [-0.028, 0.028]) joint(at(ring(0.066, 0.005, this.lit, 32), 0, ry, 0, ball));
      joint(at(ring(0.074, 0.008, GEN.trim, 32), 0, 0, 0, ball)).rotation.x = Math.PI / 2;
      joint(at(cyl(0.022, 0.03, GEN.trim, 16), 0, -0.09, 0, ball)); // a bolted cap under each flyweight
      const lg = new THREE.CylinderGeometry(0.007, 0.007, 1, 8); lg.translate(0, 0.5, 0);
      const link = joint(new THREE.Mesh(lg, GEN.gunmetal)); yaw.add(link);
      this.arms.push({ pivot, link, lp: new THREE.Vector3() });
    }
  }
  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    this.meter += ((near ? 1 : 0) - this.meter) * Math.min(1, dt * 1.5);
    const g = this.grind;
    // it spins calmly; throttling, the flyweights swing out, and as it grinds they climb further
    this.head.rotation.y += dt * (0.8 + 1.2 * this.meter);
    const wantA = 0.3 + 0.45 * this.meter + 0.55 * g;
    this.angle += (wantA - this.angle) * Math.min(1, dt * 1.2);
    const sleeveY = 0.075 + 0.31 + 0.1 + 0.2 * Math.min(1, (this.angle - 0.3) / 1.0);
    this.sleeve.position.y = sleeveY;
    for (const a of this.arms) {
      a.pivot.rotation.x = -this.angle; // swing outward
      // the link from mid-arm down to the sleeve (in the yaw frame)
      const s = Math.sin(this.angle), c = Math.cos(this.angle), m = this.ARM * 0.55;
      const p = new THREE.Vector3(0, -c * m, 0.075 + s * m); // in the yaw frame (origin at the hub)
      const q = new THREE.Vector3(0, sleeveY + 0.05 - (this.HUB + 0.01), 0.064);
      const d = p.clone().sub(q);
      a.link.position.copy(q); a.link.scale.y = d.length(); a.link.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    }
    const want = near ? 0.018 - 0.01 * g : 0.03;
    this.hole += (want - this.hole) * Math.min(1, dt * 1.6);
    this.iris.setHole(this.hole);
    this.tube.u.uMeter.value = this.meter;
    this.tube.advance(dt, (0.5 - 0.28 * this.meter) * (1 - 0.6 * g));
    this.lit.emissiveIntensity += 0.8 * g;
    void t;
  }
}
