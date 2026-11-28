/**
 * A real iris diaphragm: N curved blades, each on a pivot pin under a housing,
 * swinging in together so their straight inner edges form a regular polygon
 * that shrinks to a pinhole. Each blade is tilted a few degrees so it rides over
 * the next one, the way real iris blades shingle (and so no two blades are ever
 * coplanar, which is what z-fights).
 *
 * Geometry (top view, blade 0, open): the pivot P sits at radius `rp` and the
 * blade's inner edge runs from P along +X, so it lies at distance `open` from
 * the center. Turning the blade by phi about P moves that edge to distance
 * rp * cos(phi + delta) (delta = P's angle off the axis), so phi for any opening
 * has a closed form. The blade's outer edge is an arc at radius `ro`, hidden
 * under the housing.
 */
import * as THREE from 'three';

export interface ApertureOpts {
  n: number;
  /** pivot radius */ rp: number;
  /** apothem of the opening when fully open / fully closed */ open: number; closed: number;
  /** outer arc radius (must stay under the housing) */ ro: number;
  /** length of the straight inner edge from the pivot (>= rp + closed * tan(PI/n)) */ len: number;
  mat: THREE.Material;
  thick?: number;
  /** degrees */ tilt?: number;
  /** -1 mirrors the blades, so the iris closes the other way round */ dir?: 1 | -1;
}

export class Aperture {
  readonly group = new THREE.Group();
  private pivots: THREE.Group[] = [];
  private delta: number;
  private dir: 1 | -1;

  constructor(private o: ApertureOpts) {
    const dir = (this.dir = o.dir ?? 1);
    const thick = o.thick ?? 0.0022, tilt = ((o.tilt ?? 2.5) * Math.PI) / 180;
    const a = o.open, b = Math.sqrt(o.rp * o.rp - a * a);
    this.delta = Math.atan2(b, a);
    const P = new THREE.Vector2(-b, a); // (x, z)
    const back = new THREE.Vector2(-b - 0.07 * o.rp, a); // a little material behind the pin
    const E = new THREE.Vector2(-b + o.len, a);
    const pts = [back, E];
    const th0 = Math.atan2(E.x, E.y), th1 = Math.atan2(back.x, back.y);
    for (let i = 0; i <= 14; i++) { const th = th0 + ((th1 - th0) * i) / 14; pts.push(new THREE.Vector2(Math.sin(th) * o.ro, Math.cos(th) * o.ro)); }
    // pivot-local, mirrored for dir -1; Shape y = -z so rotateX(-90deg) lands it on the XZ plane
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(dir * (p.x - P.x), -(p.y - P.y))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0006, bevelSegments: 1, curveSegments: 4 });
    g.rotateX(-Math.PI / 2);
    for (let k = 0; k < o.n; k++) {
      const car = new THREE.Group();
      car.rotation.y = (k * Math.PI * 2) / o.n;
      this.group.add(car);
      const piv = new THREE.Group();
      piv.position.set(dir * P.x, 0, P.y);
      car.add(piv);
      const tg = new THREE.Group();
      tg.rotation.z = dir * tilt; // the far end rides over the next blade's pivot end
      piv.add(tg);
      tg.add(new THREE.Mesh(g, o.mat));
      this.pivots.push(piv);
    }
    this.set(0);
  }

  /** 0 = fully open, 1 = closed down to a pinhole. */
  set(c: number): void {
    const A = this.o.open + (this.o.closed - this.o.open) * Math.max(0, Math.min(1, c));
    const phi = Math.acos(Math.min(1, A / this.o.rp)) - this.delta;
    for (const p of this.pivots) p.rotation.y = this.dir * phi;
  }
}
