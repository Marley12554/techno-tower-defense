/**
 * A real iris diaphragm: N long curved blades, each on a pivot pin under a
 * housing, swinging in together to close the opening down to a pinhole.
 *
 * Each blade is a banana-shaped band between two arcs (the opening's radius and
 * an outer radius hidden under the housing), wrapping `span` degrees from its
 * pivot. Blades overlap several deep, which is what keeps the closing iris
 * solid: a coverage test (every point of the visible opening is either the
 * central hole or under a blade, at every stage of closing) picked n = 9 /
 * span 150 and n = 12 / span 130 with a housing lip at 0.11 for the drum size.
 * Blades are helical: each rises along its length, so it rides over the next
 * one the way real iris blades shingle, and no two are ever coplanar.
 *
 * Opening vs blade angle has no closed form for curved blades, so the
 * constructor tabulates it once (the hole is the largest circle round the
 * center that no blade touches).
 */
import * as THREE from 'three';

export interface ApertureOpts {
  n: number;
  /** degrees each blade wraps round from its pivot */ span: number;
  /** hole radius fully open (the blades' inner arc) / fully closed */ open: number; closed: number;
  /** blades' outer arc radius (must stay under the housing) */ ro: number;
  mat: THREE.Material;
  thick?: number;
  /** how far a blade rises from its pivot end to its far end */ rise?: number;
  /** -1 mirrors the blades, so the iris closes the other way round */ dir?: 1 | -1;
}

type V2 = [number, number];
const D = Math.PI / 180;
const PIV_ANG = -30 * D;

function segDist(a: V2, b: V2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, (-a[0] * dx - a[1] * dz) / (dx * dx + dz * dz)));
  return Math.hypot(a[0] + t * dx, a[1] + t * dz);
}
function containsOrigin(P: V2[]): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > 0) !== (zj > 0) && 0 < ((xj - xi) * -zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export class Aperture {
  readonly group = new THREE.Group();
  private pivots: THREE.Group[] = [];
  private dir: 1 | -1;
  private phis: number[] = [];
  private holes: number[] = [];

  constructor(private o: ApertureOpts) {
    const dir = (this.dir = o.dir ?? 1);
    const thick = o.thick ?? 0.0016, rise = o.rise ?? 0.009, span = o.span * D;
    // blade outline at the open position (x, z), and its pivot pin mid-band near the leading end
    const pts: V2[] = [];
    const N = 28;
    for (let i = 0; i <= N; i++) { const th = PIV_ANG + (span * i) / N; pts.push([Math.sin(th) * o.open, Math.cos(th) * o.open]); }
    for (let i = N; i >= 0; i--) { const th = PIV_ANG + (span * i) / N; pts.push([Math.sin(th) * o.ro, Math.cos(th) * o.ro]); }
    const pa = PIV_ANG + 4 * D, pr = (o.open + o.ro) / 2;
    const P: V2 = [Math.sin(pa) * pr, Math.cos(pa) * pr];

    // opening vs blade angle, tabulated
    const holeAt = (phi: number) => {
      const c = Math.cos(phi), s = Math.sin(phi);
      const blade = pts.map(([x, z]): V2 => { const rx = x - P[0], rz = z - P[1]; return [rx * c + rz * s + P[0], -rx * s + rz * c + P[1]]; });
      let m = Infinity;
      for (let k = 0; k < o.n; k++) {
        const ck = Math.cos((k * 2 * Math.PI) / o.n), sk = Math.sin((k * 2 * Math.PI) / o.n);
        const B = blade.map(([x, z]): V2 => [x * ck + z * sk, -x * sk + z * ck]);
        if (containsOrigin(B)) return 0;
        for (let i = 0; i < B.length; i++) m = Math.min(m, segDist(B[i], B[(i + 1) % B.length]));
      }
      return m;
    };
    let lo = 0, hi = 2.5;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (holeAt(mid) > o.closed) lo = mid; else hi = mid; }
    for (let i = 0; i <= 48; i++) { const phi = (lo * i) / 48; this.phis.push(phi); this.holes.push(holeAt(phi)); }

    // blade mesh, pivot-local (mirrored for dir -1; Shape y = -z so rotateX(-90deg) lays it on XZ)
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(dir * (x - P[0]), -(z - P[1]))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.0003, bevelSize: 0.0005, bevelSegments: 1, curveSegments: 4 });
    g.rotateX(-Math.PI / 2);
    // helical: lift each vertex by how far along the blade it is
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = dir * pos.getX(i) + P[0], wz = pos.getZ(i) + P[1];
      const t = Math.max(0, Math.min(1, (Math.atan2(wx, wz) - PIV_ANG) / span));
      pos.setY(i, pos.getY(i) + rise * t);
    }
    g.computeVertexNormals();
    for (let k = 0; k < o.n; k++) {
      const car = new THREE.Group();
      car.rotation.y = (k * Math.PI * 2) / o.n;
      this.group.add(car);
      const piv = new THREE.Group();
      piv.position.set(dir * P[0], 0, P[1]);
      car.add(piv);
      piv.add(new THREE.Mesh(g, o.mat));
      this.pivots.push(piv);
    }
    this.set(0);
  }

  get openR(): number { return this.o.open; }
  get closedR(): number { return this.o.closed; }
  /** Sets the opening by its radius (clamped to the iris's range). */
  setHole(r: number): void { this.set((this.o.open - r) / (this.o.open - this.o.closed)); }

  /** 0 = fully open, 1 = closed down to a pinhole. Linear in the hole's radius. */
  set(c: number): void {
    const want = this.o.open + (this.o.closed - this.o.open) * Math.max(0, Math.min(1, c));
    let i = 0;
    while (i < this.holes.length - 2 && this.holes[i + 1] > want) i++;
    const h0 = this.holes[i], h1 = this.holes[i + 1];
    const f = h0 === h1 ? 0 : Math.max(0, Math.min(1, (h0 - want) / (h0 - h1)));
    const phi = this.phis[i] + (this.phis[i + 1] - this.phis[i]) * f;
    for (const p of this.pivots) p.rotation.y = this.dir * phi;
  }
}
