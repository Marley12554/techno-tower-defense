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
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, rr));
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

/**
 * The rank crest (user, round 51: the bases should grow "royal and grand" with rank, like a game's rank emblems; the
 * one asset every tower shares). A diamond frame with a gem on a short stem stands on each corner of a base's bottom layer (Jammer and Inspector three,
 * Sandbox four), facing out. It grows the way a rank emblem does, by adding structure: I the diamond alone /
 * II a solid swept wing either side with one feather point, and a gem / III a crown spike, a second feather point, lit
 * wing edges / IV a third feather point, crown points flanking the spike, a bigger gem. The shield's point is lit at
 * every tier. Thick faceted plates with straight
 * edges and pointed tips (never leaves), in bright machined metal, lit in the tower's color.
 * Origin at the bottom center of its mounting block; faces +z.
 */
/** Pale platinum for the crests: low metalness, or it mirrors the dark scene and goes dark (the Jammer's steel lesson). */
const REGAL = new THREE.MeshStandardMaterial({ color: '#c6d0db', metalness: 0.3, roughness: 0.34 });
const REGAL_DARK = new THREE.MeshStandardMaterial({ color: '#8d99a6', metalness: 0.3, roughness: 0.38 });
export function rankCrest(tier: number, lit: THREE.Material, gem: THREE.Material): THREE.Group {
  const g = new THREE.Group(), s = [1, 1.2, 1.4, 1.6][tier - 1];
  const plate = (pts: number[][], depth: number, z: number, mat: THREE.Material) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.0016, bevelSegments: 1 });
    const m = joint(finish(new THREE.Mesh(geo, mat))); m.position.z = z; return m;
  };
  const strip = (a: number[], b: number[], z: number, parent: THREE.Object3D) => { // a thin lit line from a to b
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = joint(new THREE.Mesh(new THREE.BoxGeometry(len, 0.0024, 0.002), lit));
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
    parent.add(m);
  };
  // the mounting block, bolted to the base
  const K = 1.9, mw = 0.05 * s * K * 0.8; // K: the whole crest's scale (a first pass at 1 read as specks at game zoom)
  g.add(joint(at(box(mw, 0.016, 0.034, GEN.armor, 0.003), 0, 0, 0)));
  for (const sx of [-1, 1]) g.add(joint(at(cyl(0.005, 0.005, GEN.trim, 8), sx * mw * 0.38, 0.016, 0.009)));
  const c = at(new THREE.Group(), 0, 0.015, -0.006, g); c.rotation.x = 0.12; c.scale.setScalar(K); // leaning out a little
  const w = 0.02 * s, h1 = 0.026 * s, p = 0.016 * s, d = 0.012, H = h1 + p, mid = H * 0.45;
  // the crest's heart: a diamond frame on a short stem, the gem set in it
  c.add(plate([[-w * 0.35, 0], [w * 0.35, 0], [w * 0.35, mid * 0.4], [-w * 0.35, mid * 0.4]], d * 0.8, -d * 0.4, REGAL_DARK));
  c.add(plate([[0, mid * 0.18], [w, mid], [0, H], [-w, mid]], d, -d / 2, REGAL));
  // a solid swept wing either side (II on): its trailing edge gains a feather point each tier (II one, III two, IV
  // three), the way a rank emblem's wings grow; one mass per side, so it reads as a wing, not a fan of thorns
  const n = tier - 1;
  if (n > 0) {
    const L = [0, 0.036, 0.046, 0.056][tier - 1] * s, x0 = w * 0.5, yTop = mid + (H - mid) * 0.35, y0 = mid * 0.45;
    for (const sx of [-1, 1]) {
      const P0 = [x0 + L, yTop + L * 0.85], Q = [x0 + L * 0.22, y0];
      const on = (t: number) => [P0[0] + (Q[0] - P0[0]) * t, P0[1] + (Q[1] - P0[1]) * t];
      const pts: number[][] = [[x0, y0], Q];
      for (let i = n - 1; i >= 1; i--) { const f = on(i / n); pts.push(on((i + 0.5) / n).map((v, k) => v + (k ? 0.004 * s : -0.004 * s)), [f[0] + L * 0.16, f[1] - L * 0.05]); }
      pts.push(on(0.5 / n).map((v, k) => v + (k ? 0.004 * s : -0.004 * s)), P0, [x0, yTop]);
      const mir = pts.map(([x, y]) => [sx * x, y]);
      c.add(plate(mir, 0.008, -d / 2 - 0.004, REGAL));
      if (tier >= 3) strip([sx * x0, yTop], [sx * P0[0], P0[1]], -d / 2 - 0.004 + 0.008 + 0.0026, c); // lit leading edge
      if (tier >= 4) strip([sx * P0[0], P0[1]], [sx * on(0.5 / n)[0], on(0.5 / n)[1]], -d / 2 - 0.004 + 0.008 + 0.0026, c);
    }
  }
  // the crown spike behind the shield's point, and at IV a crown point either side
  if (tier >= 3) c.add(plate([[-0.006 * s, H * 0.75], [0.006 * s, H * 0.75], [0, H + 0.03 * s]], 0.008, -d / 2 - 0.004, REGAL));
  if (tier >= 4) for (const sx of [-1, 1]) {
    const x = sx * w * 0.85;
    c.add(plate([[x - 0.004 * s, mid * 1.1], [x + 0.004 * s, mid * 1.1], [x * 1.2, H * 0.92 + 0.012 * s]], 0.007, -d / 2 - 0.003, REGAL));
  }
  // the gem, and from III a lit chevron along the shield's point
  if (tier >= 2) {
    const gm = joint(new THREE.Mesh(new THREE.OctahedronGeometry((tier >= 4 ? 0.0085 : 0.0065) * s, 0), gem));
    gm.scale.z = 0.55; gm.position.set(0, mid * 1.05, d / 2 + 0.003); c.add(gm);
  }
  for (const sx of [-1, 1]) strip([sx * w * 0.9, mid * 1.02], [0, H * 0.96], d / 2 + 0.0026, c); // the diamond's upper edges lit, every tier
  if (tier >= 3) for (const sx of [-1, 1]) strip([sx * w * 0.9, mid * 0.98], [0, mid * 0.24], d / 2 + 0.0026, c); // and its lower edges
  return g;
}
