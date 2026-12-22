/**
 * Shared 3D construction kit: materials and part builders. Every part is built
 * with its origin at the bottom center, so stacking is just "put it on top of
 * the previous part's height", and nothing floats or clips by accident.
 *
 * Units: one board cell = 1. +Y is up, +Z faces the camera (the front).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const ROLE = {
  dmg: new THREE.Color('#46c8ff'),
  area: new THREE.Color('#35e0b2'),
  sup: new THREE.Color('#a58bff'),
  hot: new THREE.Color('#ff4d4f'),
  ice: new THREE.Color('#cfe6ff'),
};

/** Industrial materials: one construction language for every tower. */
export const MAT = {
  body: new THREE.MeshStandardMaterial({ color: '#46505c', metalness: 0.5, roughness: 0.45 }),
  plate: new THREE.MeshStandardMaterial({ color: '#58626f', metalness: 0.55, roughness: 0.38 }),
  heavy: new THREE.MeshStandardMaterial({ color: '#68737f', metalness: 0.6, roughness: 0.32 }),
  dark: new THREE.MeshStandardMaterial({ color: '#232a32', metalness: 0.4, roughness: 0.6 }),
  well: new THREE.MeshStandardMaterial({ color: '#050709', metalness: 0.1, roughness: 0.9 }),
  fin: new THREE.MeshStandardMaterial({ color: '#8893a0', metalness: 0.75, roughness: 0.28 }),
  glass: new THREE.MeshStandardMaterial({ color: '#0a1a22', metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.55 }),
};

/** A per-tower emissive material, so each tower can light up on its own. */
export function glow(color: THREE.Color, intensity = 1.5): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: color.clone(), emissiveIntensity: intensity, metalness: 0, roughness: 0.4 });
}

function finish<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

/** Bevelled box, origin at bottom center. */
export function box(w: number, h: number, d: number, mat: THREE.Material, r = 0.015): THREE.Mesh {
  const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  // small parts get a single bevel step: at board zoom it looks the same for a third of the triangles
  const g = new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.03 ? 1 : 2, Math.max(0.001, rr));
  g.translate(0, h / 2, 0);
  return finish(new THREE.Mesh(g, mat));
}

/** Regular prism (6 = hex, 8 = octagon), flat side facing the camera. Origin at bottom center. */
export function prism(sides: number, r: number, h: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, h, sides);
  g.rotateY(Math.PI / sides);
  g.translate(0, h / 2, 0);
  return finish(new THREE.Mesh(g, mat));
}

export function cyl(r: number, h: number, mat: THREE.Material, seg = 28, rTop = r): THREE.Mesh {
  const g = new THREE.CylinderGeometry(rTop, r, h, seg);
  g.translate(0, h / 2, 0);
  return finish(new THREE.Mesh(g, mat));
}

/** A ring lying flat (like a collar), centered at its own origin. */
export function ring(r: number, tube: number, mat: THREE.Material, seg = 40): THREE.Mesh {
  const g = new THREE.TorusGeometry(r, tube, 10, seg);
  g.rotateX(Math.PI / 2);
  return finish(new THREE.Mesh(g, mat));
}

/** Round beam between two points (struts, braces, pipes). */
export function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, 10);
  const m = finish(new THREE.Mesh(g, mat));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

/** Places an object and returns it, for terse assembly code. */
export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, parent?: THREE.Object3D): T {
  o.position.set(x, y, z);
  parent?.add(o);
  return o;
}

/** A soft additive light pool on the board under an emissive part. Opacity is driven by the tower state. */
let poolTex: THREE.Texture | null = null;
export function lightPool(color: THREE.Color, radius: number): THREE.Mesh {
  if (!poolTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    poolTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  m.renderOrder = 1;
  return m;
}

/** Fake contact shadow: a dark soft disc right under a part, grounding it on the board. */
export function contactShadow(radius: number): THREE.Mesh {
  const m = lightPool(new THREE.Color('#000000'), radius);
  const mat = m.material as THREE.MeshBasicMaterial;
  mat.blending = THREE.NormalBlending;
  mat.color.set('#000000');
  mat.opacity = 0.55;
  m.position.y = 0.003;
  return m;
}

/* -------------------------------------------------------------- generations */
/**
 * Materials that mark a tower's technology generation. Gen 1-2 is painted,
 * machined gunmetal with lighter bevelled trim; gen 3 is dark glossy ceramic
 * and glass with light inlaid in it. A tier jump that changes generation must
 * read as new technology, not just more size.
 */
export const GEN = {
  gunmetal: new THREE.MeshStandardMaterial({ color: '#3a444f', metalness: 0.55, roughness: 0.38 }),
  gunmetalDark: new THREE.MeshStandardMaterial({ color: '#262d35', metalness: 0.5, roughness: 0.45 }),
  trim: new THREE.MeshStandardMaterial({ color: '#aab4bf', metalness: 0.8, roughness: 0.22 }),
  armor: new THREE.MeshStandardMaterial({ color: '#4a5561', metalness: 0.5, roughness: 0.32 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#0c0e11', metalness: 0.1, roughness: 0.85 }),
  fin: new THREE.MeshStandardMaterial({ color: '#b9c3ce', metalness: 0.85, roughness: 0.2 }),
  // gen 3: pale ceramic with a clear coat, dark glass visors, light inlaid in the shell
  ceramic: new THREE.MeshPhysicalMaterial({ color: '#c3ccd6', metalness: 0.05, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
  ceramicEdge: new THREE.MeshStandardMaterial({ color: '#7d8995', metalness: 0.45, roughness: 0.28 }),
  darkGlass: new THREE.MeshPhysicalMaterial({ color: '#05090d', metalness: 0.1, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.05 }),
};

/** Hex prism with flats facing ±X (side mounts sit flush) and a vertex facing the camera. */
export function hexX(r: number, h: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, h, 6);
  g.translate(0, h / 2, 0);
  return finish(new THREE.Mesh(g, mat));
}
/** Distance from center to a flat of a hex of circumradius r. */
export const hexFlat = (r: number) => r * Math.cos(Math.PI / 6);

/** Cylinder lying along +Z starting at the origin (lens barrels, nozzles). */
export function barrel(r: number, len: number, mat: THREE.Material, seg = 24): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, len / 2);
  return finish(new THREE.Mesh(g, mat));
}
/** Cylinder lying along X, centered (axles, pivots). */
export function axle(r: number, len: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, len, 16);
  g.rotateZ(Math.PI / 2);
  return finish(new THREE.Mesh(g, mat));
}

/** Marks an object as an intended joint (it may overlap what it connects); the clipping check skips it. */
export function joint<T extends THREE.Object3D>(o: T): T { o.userData.joint = true; return o; }

/**
 * Finds parts that interpenetrate: mesh pairs whose world bounding boxes overlap
 * by more than `frac` of the smaller box's volume. Touching faces don't count;
 * meshes tagged with joint() and non-shadow-casting effects are ignored.
 */
export function findClipping(root: THREE.Object3D, frac = 0.18): string[] {
  root.updateWorldMatrix(true, true);
  const items: { name: string; box: THREE.Box3; vol: number }[] = [];
  const size = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow || m.userData.joint || (o.parent && o.parent.userData.joint)) return;
    const b = new THREE.Box3().setFromObject(m);
    b.getSize(size);
    const c = b.getCenter(new THREE.Vector3()).sub(new THREE.Vector3().setFromMatrixPosition(root.matrixWorld));
    items.push({ name: `${m.name || m.geometry.type.replace('Geometry', '')}@(${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)})`, box: b, vol: Math.max(1e-9, size.x * size.y * size.z) });
  });
  const out: string[] = [];
  const inter = new THREE.Box3();
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (!a.box.intersectsBox(b.box)) continue;
    inter.copy(a.box).intersect(b.box).getSize(size);
    const v = size.x * size.y * size.z;
    if (v / Math.min(a.vol, b.vol) > frac) out.push(`${a.name} x ${b.name} (${Math.round((100 * v) / Math.min(a.vol, b.vol))}%)`);
  }
  return out;
}

/**
 * Finds floating parts. Every solid mesh must connect, through a chain of parts that really touch, to one resting
 * on the ground; and every cable (a mesh with `userData.ends`, its two end points in world space) must land on
 * something at both ends. Two parts touch when a vertex of one lies within `gap` of the other's own (oriented)
 * bounding box, which is far tighter than comparing world boxes. Effects (transparent or additive materials) and
 * parts tagged `userData.float` (held by energy on purpose) are skipped.
 */
export function findFloating(root: THREE.Object3D, gap = 0.004): string[] {
  root.updateWorldMatrix(true, true);
  const rootPos = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld);
  type Item = { m: THREE.Mesh; name: string; world: THREE.Box3; local: THREE.Box3; inv: THREE.Matrix4; pts: THREE.Vector3[]; c: THREE.Vector3 };
  const items: Item[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    let p: THREE.Object3D | null = m, hidden = false, tagged = false;
    while (p) { if (!p.visible) hidden = true; if (p.userData.float) tagged = true; if (p === root) break; p = p.parent; }
    if (hidden || tagged) return;
    const mat = m.material as THREE.Material;
    if (Array.isArray(mat) || mat.transparent || mat.blending === THREE.AdditiveBlending) return;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const pos = g.getAttribute('position'); if (!pos) return;
    // sample across the surfaces, not just the corners: a plain column has vertices only at its two ends
    const idx = g.getIndex(), nTri = (idx ? idx.count : pos.count) / 3, stride = Math.max(1, Math.floor(nTri / 260));
    const pts: THREE.Vector3[] = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    const vi = (k: number) => (idx ? idx.getX(k) : k);
    for (let t = 0; t < nTri; t += stride) {
      A.fromBufferAttribute(pos, vi(3 * t)); B.fromBufferAttribute(pos, vi(3 * t + 1)); C.fromBufferAttribute(pos, vi(3 * t + 2));
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [0.5, 0], [0, 0.5], [0.5, 0.5], [1 / 3, 1 / 3], [0.25, 0], [0.75, 0], [0, 0.25], [0, 0.75], [0.25, 0.75], [0.75, 0.25]]) {
        pts.push(new THREE.Vector3().copy(A).multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v).applyMatrix4(m.matrixWorld));
      }
    }
    const world = new THREE.Box3().setFromObject(m);
    items.push({ m, name: m.name || g.type.replace('Geometry', ''), world, local: g.boundingBox!.clone().expandByScalar(gap), inv: m.matrixWorld.clone().invert(), pts, c: world.getCenter(new THREE.Vector3()).sub(rootPos) });
  });
  const tmp = new THREE.Vector3();
  const inside = (p: THREE.Vector3, it: Item) => it.local.containsPoint(tmp.copy(p).applyMatrix4(it.inv));
  const touch = (a: Item, b: Item) => a.world.clone().expandByScalar(gap).intersectsBox(b.world) && (a.pts.some((p) => inside(p, b)) || b.pts.some((p) => inside(p, a)));
  // cables never hold anything up: they only have to land on something at both ends (checked below)
  const isCable = items.map((it) => !!it.m.userData.ends);
  const reached = items.map((it, i) => !isCable[i] && it.world.min.y - rootPos.y <= 0.02);
  const queue = reached.flatMap((r, i) => (r ? [i] : []));
  while (queue.length) {
    const i = queue.pop()!;
    for (let j = 0; j < items.length; j++) if (!reached[j] && !isCable[j] && touch(items[i], items[j])) { reached[j] = true; queue.push(j); }
  }
  const out = items.flatMap((it, i) => (reached[i] || isCable[i] ? [] : [`${it.name} @ (${it.c.x.toFixed(2)}, ${it.c.y.toFixed(2)}, ${it.c.z.toFixed(2)})`]));
  for (const it of items) { // cables must land on something at both ends
    const ends0 = it.m.userData.ends as THREE.Vector3[] | undefined;
    if (!ends0) continue;
    const ends = ends0.map((e) => e.clone().applyMatrix4(it.m.matrixWorld)); // recorded in the cable's own frame
    ends.forEach((e, k) => { if (!items.some((o) => o !== it && inside(e, o))) out.push(`${it.name} end ${k} hangs @ (${(e.x - rootPos.x).toFixed(2)}, ${(e.y - rootPos.y).toFixed(2)}, ${(e.z - rootPos.z).toFixed(2)})`); });
  }
  return out;
}

/**
 * A cap on the front (+Z) of a sphere of radius r: for irises and pupils that
 * sit on an eyeball's surface instead of a flat disc buried inside it.
 * `angle` is the cap's half-angle in radians.
 */
export function eyeCap(r: number, angle: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, 32, 8, 0, Math.PI * 2, 0, angle);
  g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

/** Flat annulus facing up (or down), centered at its own origin. For housings with real openings instead of stacked discs. */
export function annulus(r0: number, r1: number, mat: THREE.Material, down = false, seg = 64): THREE.Mesh {
  const g = new THREE.RingGeometry(r0, r1, seg, 1);
  g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}
/** Open cylinder wall, origin at bottom center. `inward` flips it so it is seen from inside (throats, lips). */
export function wall(r: number, h: number, mat: THREE.Material, inward = false, seg = 64): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true);
  g.translate(0, h / 2, 0);
  const m = finish(new THREE.Mesh(g, mat));
  if (inward) { m.scale.x = -1; m.castShadow = false; }
  return m;
}

/*
 * The power foundation (user, round 53: the base must reform every tier and become more technologically advanced and
 * grander, not gain layers; round 52's moldings and piers read as "an excessive amount of layers"). Shared by every
 * tower in its own footprint shape. The base is the tower's power supply, and each tier changes what it does:
 *   I   Mount: anchored to the board with bolts round its edge
 *   II  Powered: a lit power bus runs round the bottom layer, and conduits carry it into the tower's foot
 *   III Active: radiator fins stand out from the middle layer with heat glowing between them; pulses run round the
 *       bus and up the conduits, quicker when the tower is working
 *   IV  Apex: armored slots in the top layer look onto the glowing power core inside; the bus and conduits run hot
 * The tower supplies its layers (bottom to top) as outline functions, the angles its conduits leave the bus at, and
 * where each one enters the tower.
 */
/** A layer's outline: its corners in the ground plane (x, z), shrunk inward by `inset`. */
export type Outline = (inset: number) => THREE.Vector2[];
export interface FoundationSpec {
  tier: number;
  layers: { outline: Outline; y: number; h: number }[];
  /** Angle of each conduit (x = sin, z = cos) and the point on the tower's foot it runs into. */
  feeds: { a: number; foot: THREE.Vector3 }[];
  color: THREE.Color;
  /** Which middle-layer faces get radiator fins, by length (default: every face 0.12 or longer). */
  finFaces?: (len: number) => boolean;
}
/** How far a ray from the center at angle `a` runs before leaving the polygon. */
function rayOut(pts: THREE.Vector2[], a: number): number {
  const dx = Math.sin(a), dz = Math.cos(a);
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], ex = q.x - p.x, ez = q.y - p.y;
    const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = (p.x * ez - p.y * ex) / den, u = (p.x * dz - p.y * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
  }
  return best;
}
/** A closed tube along a polygon at height y. */
function loopTube(pts: THREE.Vector2[], y: number, r: number, mat: THREE.Material): THREE.Mesh {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; path.add(new THREE.LineCurve3(new THREE.Vector3(p.x, y, p.y), new THREE.Vector3(q.x, y, q.y))); }
  return joint(new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, pts.length * 8, r, 6, true), mat));
}
type Path = { pts: THREE.Vector3[]; len: number; closed: boolean };
function makePath(pts: THREE.Vector3[], closed: boolean): Path {
  let len = 0; const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) len += pts[i].distanceTo(pts[(i + 1) % pts.length]);
  return { pts, len, closed };
}
function pathAt(P: Path, u: number, out: THREE.Vector3): THREE.Vector3 {
  let d = (P.closed ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u))) * P.len;
  const n = P.closed ? P.pts.length : P.pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = P.pts[i], b = P.pts[(i + 1) % P.pts.length], l = a.distanceTo(b);
    if (d <= l || i === n - 1) return out.copy(a).lerp(b, l > 0 ? Math.min(1, d / l) : 0);
    d -= l;
  }
  return out.copy(P.pts[0]);
}
export class Foundation {
  private pulses: { m: THREE.Mesh; path: Path; u: number; speed: number }[] = [];
  private flow = 0;
  constructor(parent: THREE.Object3D, o: FoundationSpec) {
    const T = o.tier, L = o.layers, bot = L[0], top = L[L.length - 1];
    const lit = glow(o.color, T >= 4 ? 2.2 : 1.5), core = glow(o.color, 3.2);
    const botTop = bot.y + bot.h, topY = top.y + top.h;
    // I: anchor bolts round the bottom layer's edge
    const edge = bot.outline(0.016);
    for (let i = 0; i < edge.length; i++) {
      const p = edge[i], q = edge[(i + 1) % edge.length], len = p.distanceTo(q), n = Math.max(1, Math.round(len / 0.13));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = p.x + (q.x - p.x) * t, z = p.y + (q.y - p.y) * t;
        parent.add(joint(at(cyl(0.011, 0.003, GEN.gunmetalDark, 10), x, botTop, z)));
        parent.add(joint(at(cyl(0.007, 0.007, GEN.trim, 6), x, botTop + 0.003, z)));
      }
    }
    if (T < 2) return;
    // II: the power bus round the bottom layer, in a channel, and conduits from it into the tower's foot
    const busPts = bot.outline(0.04), busY = botTop + 0.004;
    parent.add(loopTube(busPts, busY, 0.0075, GEN.gunmetalDark));
    parent.add(loopTube(busPts, busY + 0.004, 0.0038, lit));
    const busPath = makePath(busPts.map((p) => new THREE.Vector3(p.x, busY + 0.008, p.y)), true);
    const conduits: Path[] = [];
    for (const f of o.feeds) {
      const rb = rayOut(busPts, f.a), b = new THREE.Vector3(Math.sin(f.a) * rb, busY, Math.cos(f.a) * rb);
      const hy = topY + 0.01, up = new THREE.Vector3(b.x, hy, b.z), foot = new THREE.Vector3(f.foot.x, hy, f.foot.z);
      parent.add(joint(at(box(0.026, 0.018, 0.026, GEN.armor, 0.003), b.x, busY - 0.004, b.z))); // junction on the bus
      parent.add(joint(strut(b, up, 0.0075, GEN.gunmetal)));
      parent.add(joint(strut(up, foot, 0.0075, GEN.gunmetal)));
      const out = new THREE.Vector3(Math.sin(f.a), 0, Math.cos(f.a)).multiplyScalar(0.0068);
      parent.add(joint(strut(b.clone().add(out).setY(busY + 0.012), up.clone().add(out), 0.0026, lit))); // lit line on the riser
      parent.add(joint(strut(up.clone().setY(hy + 0.0068), foot.clone().setY(hy + 0.0068), 0.0026, lit))); // and along the top
      const el = joint(at(box(0.02, 0.02, 0.02, GEN.armor, 0.003), up.x, hy - 0.01, up.z)); el.rotation.y = f.a; parent.add(el); // elbow
      const ft = joint(at(box(0.024, 0.022, 0.016, GEN.armor, 0.003), foot.x, hy - 0.011, foot.z)); ft.rotation.y = f.a; parent.add(ft); // where it enters
      conduits.push(makePath([b.clone().setY(busY + 0.012).add(out), up.clone().add(out), up.clone().setY(hy + 0.0068), foot.clone().setY(hy + 0.0068)], false));
    }
    if (T < 3) return;
    // III: radiator fins on the middle layer's long faces, heat glowing between them
    const mid = L[Math.min(1, L.length - 1)], mo = mid.outline(0);
    for (let i = 0; i < mo.length; i++) {
      const p = mo[i], q = mo[(i + 1) % mo.length], len = p.distanceTo(q);
      if (!(o.finFaces ?? ((l: number) => l >= 0.12))(len)) continue;
      const g = new THREE.Group(), fa = Math.atan2(q.x - p.x, q.y - p.y) - Math.PI / 2; // outward normal
      g.position.set((p.x + q.x) / 2, mid.y, (p.y + q.y) / 2); g.rotation.y = fa; parent.add(g);
      const w = len * 0.62, n = Math.max(4, Math.round(w / 0.022));
      g.add(joint(at(box(w, mid.h * 0.64, 0.004, glow(o.color, T >= 4 ? 1.9 : 1.3), 0.001), 0, mid.h * 0.18, 0.001)));
      for (let k = 0; k <= n; k++) g.add(joint(at(box(0.005, mid.h * 0.8, 0.016, GEN.trim, 0.001), -w / 2 + (w * k) / n, mid.h * 0.1, 0.007)));
    }
    // pulses round the bus and up every conduit
    const pm = new THREE.MeshBasicMaterial({ color: o.color.clone().multiplyScalar(2.2), toneMapped: true });
    const add = (path: Path, u: number, speed: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 6), pm); parent.add(m); this.pulses.push({ m, path, u, speed }); };
    const nb = T >= 4 ? 6 : 4;
    for (let k = 0; k < nb; k++) add(busPath, k / nb, 0.09);
    for (const c of conduits) { add(c, 0, 0.55); if (T >= 4) add(c, 0.5, 0.55); }
    if (T < 4) return;
    // IV: armored slots in the top layer's faces, onto the power core glowing inside
    const to = top.outline(0);
    for (let i = 0; i < to.length; i++) {
      const p = to[i], q = to[(i + 1) % to.length], len = p.distanceTo(q);
      if (len < 0.12) continue;
      const g = new THREE.Group(), fa = Math.atan2(q.x - p.x, q.y - p.y) - Math.PI / 2;
      g.position.set((p.x + q.x) / 2, top.y, (p.y + q.y) / 2); g.rotation.y = fa; parent.add(g);
      const w = Math.min(0.15, len * 0.45), h = top.h * 0.62;
      g.add(joint(at(box(w + 0.014, h + 0.012, 0.006, GEN.armor, 0.002), 0, top.h * 0.19 - 0.006, 0.001)));
      g.add(joint(at(box(w, h, 0.004, core, 0.001), 0, top.h * 0.19, 0.004)));
      for (let k = 1; k < 5; k++) g.add(joint(at(box(0.005, h, 0.006, GEN.gunmetalDark, 0.001), -w / 2 + (w * k) / 5, top.h * 0.19, 0.006)));
    }
  }
  /** `busy`: 0-1, how hard the tower is working; the pulses run quicker. */
  update(dt: number, busy: number): void {
    this.flow += ((0.35 + 1.4 * busy) - this.flow) * Math.min(1, dt * 2);
    for (const p of this.pulses) {
      p.u += dt * p.speed * this.flow * (p.path.closed ? 1 : 1 / Math.max(0.2, p.path.len) * 0.25);
      if (!p.path.closed && p.u > 1) p.u -= 1;
      pathAt(p.path, p.u, p.m.position);
    }
  }
}
