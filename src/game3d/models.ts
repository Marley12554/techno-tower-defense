/** Which 3D model each tower uses at each tier, built merged so a full board stays cheap. */
import * as THREE from 'three';
import type { TowerKind } from '../game/types';
import { Inspector } from '../render3d/inspector';
import { Jammer } from '../render3d/jammer';
import { PanopticonBlockout, RemoteRailgun, SandboxMortar } from '../render3d/blockouts';
import type { Tower3D } from '../render3d/core';
import { buildMerged, prepare } from '../render3d/merge';
export { freeModel } from '../render3d/merge';

export const BUILD: Record<string, () => Tower3D> = {
  inspector1: () => new Inspector(1), inspector2: () => new Inspector(2), inspector3: () => new Inspector(3), inspector4: () => new PanopticonBlockout(),
  jammer1: () => new Jammer(1), jammer2: () => new Jammer(2), jammer3: () => new Jammer(3), jammer4: () => new Jammer(4),
  sandbox1: () => new SandboxMortar('mk1'), sandbox2: () => new SandboxMortar('mk2'),
  c1: () => new SandboxMortar('cluster1'), c2: () => new SandboxMortar('cluster2'), r1: () => new RemoteRailgun(1), r2: () => new RemoteRailgun(2),
};
export const MODELS = Object.keys(BUILD);

export function modelKey(kind: TowerKind, path: readonly string[]): string {
  const last = path[path.length - 1];
  return last && BUILD[last] ? last : `${kind}${path.length + 1}`;
}
export const buildModel = (key: string): Tower3D => buildMerged(key, BUILD[key]);
export const prepareModel = (key: string): void => { prepare(key, BUILD[key]); };

/** A tower's shape as a projection: what the player holds before it's placed. */
/* The rim's base is clamped: at triangle edges |vN.z| passes 1, and pow() of a negative number is NaN on Apple GPUs. */
export function hologram(key: string): { root: THREE.Group; color: THREE.Color } {
  const color = new THREE.Color();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uC: { value: color }, uT: { value: 0 } }, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vN; varying float vY; void main() { vN = normalize(normalMatrix * normal); vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform vec3 uC; varying vec3 vN; varying float vY; void main() { float f = pow(clamp(1.0 - abs(vN.z), 0.0, 1.0), 1.6), l = 0.25 + 0.45 * max(vN.y, 0.0); float s = 0.88 + 0.12 * step(0.5, fract(vY * 26.0)); gl_FragColor = vec4(uC * (l * 0.5 + f * 1.15) * s, 0.55); }',
  });
  const model = buildModel(key).root, drop: THREE.Object3D[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) { if (o.type === 'Sprite' || o.type.startsWith('Line')) drop.push(o); return; }
    if ((m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) { m.material = mat; m.castShadow = m.receiveShadow = false; } else drop.push(o);
  });
  for (const o of drop) o.visible = false;
  return { root: model, color };
}
