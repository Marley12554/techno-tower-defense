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

/*
 * The monument plinth (user, round 52: the base itself should look royal and grand in how it's built, like a statue or
 * trophy pedestal; the rank crests read as "moths or alien owls" sitting on it; no human-scale cues such as stairs).
 * Shared by every tower in its own footprint shape: the tower passes a function that builds one of its base layers
 * grown outward by a distance, and these add the moldings, corner piers and face panels round its existing layers.
 */
/** Pale trim for moldings and caps: low metalness, or it mirrors the dark scene and goes dark (the Jammer's steel). */
export const PALE = new THREE.MeshStandardMaterial({ color: '#b9c4cf', metalness: 0.3, roughness: 0.36 });
export const PALE_DARK = new THREE.MeshStandardMaterial({ color: '#6f7b88', metalness: 0.35, roughness: 0.4 });
export type GrowLayer = (grow: number, h: number, mat: THREE.Material) => THREE.Mesh;
/**
 * Moldings round one base layer: I a lip on the top layer only / II a lip on every layer and a foot molding under the
 * bottom one, so each face reads as a recessed band between them / III a lit line under every lip / IV a deeper,
 * wider cornice on the top layer. `outer`: the layer reaching the footprint's edge, which overhangs less.
 */
export function molding(make: GrowLayer, y0: number, h: number, tier: number, lit: THREE.Material, parent: THREE.Object3D, o: { outer?: boolean; bottom?: boolean; top?: boolean } = {}): void {
  const add = (g: number, hh: number, y: number, mat: THREE.Material) => { const m = joint(make(g, hh, mat)); m.position.y = y; parent.add(m); };
  // the lip stops just under the layer's top, so the deck stays dark and the lip reads as a pale overhanging rim
  const big = tier >= 4 && o.top, lh = big ? 0.011 : 0.0075;
  if (tier >= 2 || o.top) add(o.outer ? 0.004 : big ? 0.016 : 0.01, lh, y0 + h - 0.002 - lh, PALE);
  if (tier >= 2 && o.bottom) add(o.outer ? 0.003 : 0.007, 0.008, y0, PALE_DARK);
  if (tier >= 3) add(o.outer ? 0.0025 : big ? 0.01 : 0.006, 0.0025, y0 + h - 0.0045 - lh, lit);
}
/**
 * A corner pier, built into the bottom layer's corner (II on): II a solid post to the deck with a cap / III it rises
 * above the deck with a base block, a pyramid capstone and a lit line up its outer face / IV a pylon, higher, a stepped
 * cap and a finial. Origin at its foot (the bottom layer's top); faces +z, outward.
 */
export function pier(tier: number, rise: number, lit: THREE.Material, w = 0.05): THREE.Group {
  const g = new THREE.Group();
  const H = rise + [0, -0.004, 0.03, 0.075][tier - 1];
  g.add(joint(at(box(w, H, w, GEN.armor, 0.004), 0, 0, 0)));
  if (tier >= 3) g.add(joint(at(box(w + 0.012, 0.014, w + 0.012, PALE_DARK, 0.003), 0, 0, 0))); // base block
  g.add(joint(at(box(w + 0.012, 0.009, w + 0.012, PALE, 0.003), 0, H, 0))); // cap
  if (tier >= 3) g.add(joint(at(box(0.004, H - 0.03, 0.003, lit, 0.001), 0, 0.018, w / 2 + 0.001))); // lit line up the outer face
  if (tier === 3) { const c = joint(new THREE.Mesh(new THREE.ConeGeometry((w + 0.006) * 0.72, 0.026, 4), PALE)); c.rotation.y = Math.PI / 4; c.position.y = H + 0.009 + 0.013; c.castShadow = true; g.add(c); }
  if (tier >= 4) {
    g.add(joint(at(box(w - 0.006, 0.012, w - 0.006, GEN.armor, 0.003), 0, H + 0.009, 0)));
    g.add(joint(at(box(w + 0.004, 0.006, w + 0.004, PALE, 0.002), 0, H + 0.021, 0)));
    const c = joint(new THREE.Mesh(new THREE.ConeGeometry(w * 0.5, 0.04, 4), PALE)); c.rotation.y = Math.PI / 4; c.position.y = H + 0.027 + 0.02; c.castShadow = true; g.add(c);
    const gm = joint(new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), lit)); gm.position.y = H + 0.027 + 0.044; g.add(gm); // the finial's light
    for (const sx of [-1, 1]) g.add(joint(at(cyl(0.004, 0.004, GEN.trim, 8), sx * (w / 2 + 0.002), 0.014, w / 2 + 0.004)));
  }
  return g;
}
/** A recessed panel for a base layer's face (II on): III gains a lit border top and bottom, IV a lit bar across it. Faces +z. */
export function facePanel(tier: number, lit: THREE.Material, w: number, h: number): THREE.Group {
  const g = new THREE.Group();
  g.add(joint(at(box(w, h, 0.004, GEN.gunmetalDark, 0.001), 0, -h / 2, 0)));
  g.add(joint(at(box(w + 0.006, h + 0.006, 0.002, PALE_DARK, 0.001), 0, -h / 2 - 0.003, -0.002)));
  if (tier >= 3) for (const sy of [-1, 1]) g.add(joint(at(box(w - 0.004, 0.0022, 0.002, lit, 0.0005), 0, sy * (h / 2 - 0.003) - 0.0011, 0.0025)));
  if (tier >= 4) g.add(joint(at(box(w * 0.5, 0.003, 0.002, lit, 0.0005), 0, -0.0015, 0.0025)));
  return g;
}
