/**
 * Makes tower models cheap enough for a full board. A model is hundreds of small meshes because that's the easy way to
 * build one; on a phone that many draw calls is what costs. Everything that never moves relative to its parent is merged
 * into one mesh per moving part and material, and the shared structural materials (steel, armor, rubber) are baked into
 * vertex colors so they share a single material.
 *
 * What moves is found by watching: a spare copy of the model is run through its whole behavior once per type, and any
 * node whose transform or visibility changes, or that the model keeps a reference to, stays a separate object. Merged
 * geometry is cached per type, so a second tower of the same kind only pays for its own materials.
 */
import * as THREE from 'three';
import type { Tower3D } from './core';

interface Group { parent: number; mat: number; baked: boolean; cast: boolean; order: number; members: number[]; geo: THREE.BufferGeometry }
interface Recipe { groups: Group[]; drop: Set<number> }
const cache = new Map<string, Recipe>();

/** One material for every shared structural surface: color, metalness and roughness come from the vertices. */
export const BAKED = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 });
BAKED.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSurf; varying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.x;');
};

const nodesOf = (root: THREE.Object3D) => { const a: THREE.Object3D[] = []; root.traverse((o) => a.push(o)); return a; };
const isStd = (m: THREE.Material): m is THREE.MeshStandardMaterial => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;

/** Every object the model can reach through its own fields: it may move them later, so they stay separate. */
function held(tower: Tower3D, inTree: Set<THREE.Object3D>): Set<THREE.Object3D> {
  const out = new Set<THREE.Object3D>(), seen = new Set<unknown>();
  const visit = (v: unknown, depth: number): void => {
    if (!v || typeof v !== 'object' || depth > 6 || seen.has(v)) return;
    seen.add(v);
    if ((v as THREE.Object3D).isObject3D) { if (inTree.has(v as THREE.Object3D)) out.add(v as THREE.Object3D); return; }
    if ((v as THREE.Material).isMaterial || (v as THREE.BufferGeometry).isBufferGeometry || (v as THREE.Texture).isTexture || ArrayBuffer.isView(v)) return;
    for (const x of v instanceof Map || v instanceof Set ? v.values() : Object.values(v as object)) visit(x, depth + 1);
  };
  visit(Object.fromEntries(Object.entries(tower).filter(([k]) => k !== 'root')), 0);
  return out;
}

function learn(build: () => Tower3D): Recipe {
  const tower = build(), twin = build();
  const nodes = nodesOf(tower.root), other = nodesOf(twin.root), index = new Map(nodes.map((n, i) => [n, i]));
  if (nodes.length !== other.length) return { groups: [], drop: new Set() }; // not reproducible: leave it alone
  const snap = nodes.map((n) => { n.updateMatrix(); return { m: n.matrix.clone(), v: n.visible, g: (n as THREE.Mesh).geometry }; });
  const moving = held(tower, new Set(nodes));
  moving.add(tower.root);
  // its whole life: quiet, a contact circling through its range, a long siege, quiet again
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), R = tower.range * 0.7;
  const dt = 1 / 12;
  for (let i = 0; i < 30 * 12; i++) {
    const t = i * dt, on = t > 2 && t < 20;
    a.set(Math.sin(t * 0.7) * R, 0.28, Math.cos(t * 0.7) * R); b.set(Math.sin(t * 0.7 + 0.5) * R, 0.28, Math.cos(t * 0.7 + 0.5) * R); c.set(-R * 0.6, 0.28, R * 0.6);
    tower.update(dt, t, on ? [a, b, c] : []);
    if (i % 2) continue;
    nodes.forEach((n, k) => {
      if (moving.has(n)) return;
      const s = snap[k]; n.updateMatrix();
      if (n.visible !== s.v || (n as THREE.Mesh).geometry !== s.g || n.matrix.elements.some((e, q) => Math.abs(e - s.m.elements[q]) > 1e-5)) moving.add(n);
    });
  }

  twin.root.position.set(0, 0, 0); twin.root.updateMatrixWorld(true);
  const groups = new Map<string, Group>(), drop = new Set<number>(), mats: THREE.Material[] = [];
  other.forEach((o, i) => {
    const mesh = o as THREE.Mesh, orig = nodes[i];
    if (!mesh.isMesh || moving.has(orig) || Array.isArray(mesh.material) || !isStd(mesh.material) || !mesh.visible) return;
    const m = mesh.material;
    if (m.transparent || m.map || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return;
    // the nearest ancestor that moves; everything between is fixed to it
    let p = orig.parent!, hidden = false;
    while (!moving.has(p)) { hidden ||= !snap[index.get(p)!].v; p = p.parent!; }
    if (hidden) return;
    const shared = (nodes[i] as THREE.Mesh).material === m && m.emissive.getHex() === 0 && m.side === THREE.FrontSide;
    let mi = mats.indexOf(m); if (mi < 0) mi = mats.push(m) - 1;
    const pi = index.get(p)!, key = `${pi}|${shared ? 'baked' : mi}|${mesh.renderOrder}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { parent: pi, mat: i, baked: shared, cast: shared, order: mesh.renderOrder, members: [], geo: null! }));
    g.members.push(i); drop.add(i);
  });
  for (const g of groups.values()) g.geo = join(g.members.map((i) => other[i] as THREE.Mesh), other[g.parent], g.baked);
  return { groups: [...groups.values()], drop };
}

function join(meshes: THREE.Mesh[], parent: THREE.Object3D, bake: boolean): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const m of meshes) { const g = m.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = bake ? new Float32Array(nv * 3) : null, surf = bake ? new Float32Array(nv * 2) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const inv = parent.matrixWorld.clone().invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3();
  let vo = 0, io = 0;
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position, n = g.attributes.normal, mat = m.material as THREE.MeshStandardMaterial;
    M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(M).toArray(pos, (vo + i) * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(N).normalize().toArray(nor, (vo + i) * 3);
      if (col && surf) { mat.color.toArray(col, (vo + i) * 3); surf[(vo + i) * 2] = mat.metalness; surf[(vo + i) * 2 + 1] = mat.roughness; }
    }
    const count = g.index ? g.index.count : p.count, flip = M.determinant() < 0;
    for (let i = 0; i < count; i++) { const k = flip ? i - (i % 3) + (2 - (i % 3)) : i; idx[io + i] = vo + (g.index ? g.index.getX(k) : k); }
    vo += p.count; io += count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col && surf) { out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('aSurf', new THREE.BufferAttribute(surf, 2)); }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** Works a type's recipe out ahead of time (about 0.1 s each), so building one mid-game doesn't hitch. */
export function prepare(key: string, build: () => Tower3D): Recipe {
  let r = cache.get(key);
  if (!r) cache.set(key, (r = learn(build)));
  return r;
}

/** Builds a tower and merges it. `key` names its type (kind and tier). */
export function buildMerged(key: string, build: () => Tower3D): Tower3D {
  const r = prepare(key, build), tower = build(), nodes = nodesOf(tower.root);
  for (const g of r.groups) {
    const m = new THREE.Mesh(g.geo, g.baked ? BAKED : (nodes[g.mat] as THREE.Mesh).material);
    m.castShadow = g.cast; m.receiveShadow = g.baked; m.renderOrder = g.order;
    nodes[g.parent].add(m);
  }
  const gone = new Set([...r.drop].map((i) => nodes[i]));
  for (const i of r.drop) {
    const n = nodes[i] as THREE.Mesh;
    if (n.children.some((c) => !gone.has(c))) { n.geometry = EMPTY; n.castShadow = false; } else n.removeFromParent();
  }
  tower.root.traverse((o) => { const mt = (o as THREE.Mesh).material as THREE.Material | undefined; if (mt && !Array.isArray(mt) && isStd(mt) && mt.emissive.getHex() !== 0) o.castShadow = false; });
  return tower;
}
const EMPTY = new THREE.BufferGeometry();
EMPTY.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); EMPTY.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));

/** Frees a tower's own graphics memory. What its type shares (the merged geometry) stays for the next one. */
export function freeModel(tower: Tower3D): void {
  const shared = new Set<THREE.BufferGeometry>([EMPTY]); for (const r of cache.values()) for (const g of r.groups) shared.add(g.geo);
  tower.root.traverse((o) => {
    const m = o as THREE.Mesh; if (m.geometry && !shared.has(m.geometry)) m.geometry.dispose();
    for (const mt of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) for (const v of [...Object.values(mt), ...Object.values((mt as THREE.ShaderMaterial).uniforms ?? {}).map((u) => (u as { value: unknown }).value)]) if (v && (v as THREE.CanvasTexture).isCanvasTexture) (v as THREE.Texture).dispose();
  });
}

/** Merges everything under a group that never moves (board scenery) into one mesh per material. */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const by = new Map<THREE.Material | 'baked', THREE.Mesh[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material) || !isStd(m.material) || m.material.transparent || m.material.map) return;
    const k = m.material.emissive.getHex() === 0 ? 'baked' : m.material; by.set(k, [...(by.get(k) ?? []), m]);
  });
  for (const [k, list] of by) {
    const m = new THREE.Mesh(join(list, root, k === 'baked'), k === 'baked' ? BAKED : k);
    m.castShadow = m.receiveShadow = k === 'baked'; for (const o of list) o.removeFromParent(); root.add(m);
  }
}
