/**
 * A rising stream of data made of light (the Throttler's traffic): many thin
 * streaks shooting upward at different speeds, with crystalline glints riding
 * on their heads, inside a faint haze. Think a bridge of light streaks, but
 * digital: no particles of matter, no binary.
 *
 * It is an open cylinder drawn from both sides, so streaks on the far side
 * show through and it reads as a volume. The radius follows the iris that lets
 * it out; `meter` turns the continuous flow into evenly spaced packets (rate
 * limiting made visible), and `waist` pinches it at one height (the Mk III
 * clamp). Everything moves, nothing blinks in place (photosensitivity rule).
 */
import * as THREE from 'three';

const VS = `
uniform float uRadius; uniform float uHeight; uniform float uTaper; uniform float uWaist; uniform float uPinch;
varying vec2 vUv; varying float vH;
void main() {
  vec3 p = position;
  float h = p.y;
  float prof = (1.0 - uWaist * exp(-((h - uPinch) / 0.1) * ((h - uPinch) / 0.1))) * mix(1.0, uTaper, h);
  p.xz *= uRadius * prof;
  p.y *= uHeight;
  vUv = vec2(atan(position.z, position.x) / 6.28318 + 0.5, h);
  vH = p.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FS = `
uniform float uPhase; uniform float uMeter; uniform float uSpacing; uniform float uOpacity;
uniform vec3 uColor; uniform vec3 uGlint; uniform float uFadeIn;
varying vec2 vUv; varying float vH;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  const float COLS = 52.0;
  float ci = floor(vUv.x * COLS);
  float r1 = hash(ci), r2 = hash(ci + 17.0);
  // a thin line down the middle of each column
  float cx = abs(fract(vUv.x * COLS) - 0.5);
  float line = 1.0 - smoothstep(0.05, 0.26, cx);
  // streaks shooting up the column: bright head, fading tail, varied length and speed
  float y = vH * (9.0 + r1 * 8.0) - uPhase * (8.0 + r2 * 7.0) + r1 * 13.0;
  float cell = floor(y), f = fract(y);
  float on = step(0.3, hash(ci * 3.1 + cell));
  float len = 0.45 + 0.5 * hash(ci + cell * 7.3);
  float streak = on * smoothstep(1.0 - len, 1.0, f) * smoothstep(1.0, 0.97, f);
  // crystalline glint riding a few streak heads (moves with them, never blinks in place)
  float glint = on * step(0.86, hash(ci * 5.7 + cell * 1.3)) * smoothstep(0.93, 0.985, f) * smoothstep(1.0, 0.985, f);
  // rate limiting: the flow breaks into evenly spaced packets that move with it
  float m = fract((vH - uPhase) / uSpacing);
  float packet = smoothstep(0.0, 0.12, m) * smoothstep(0.62, 0.42, m);
  float env = mix(1.0, packet, uMeter);
  // let out at the iris, fade into nothing as it rises
  float fade = smoothstep(0.0, uFadeIn, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 0.9);
  vec3 col = uColor * (0.12 + streak * line * 2.0) + uGlint * glint * line * 2.6;
  gl_FragColor = vec4(col * env * fade * uOpacity, 1.0);
}`;

export class DataStream {
  readonly mesh: THREE.Mesh;
  readonly u = {
    uRadius: { value: 0.05 }, uHeight: { value: 0.2 }, uTaper: { value: 0.7 }, uWaist: { value: 0 }, uPinch: { value: 0.3 },
    uPhase: { value: 0 }, uMeter: { value: 0 }, uSpacing: { value: 0.11 }, uOpacity: { value: 1 }, uFadeIn: { value: 0.06 },
    uColor: { value: new THREE.Color() }, uGlint: { value: new THREE.Color('#e9f3ff') },
  };

  constructor(color: THREE.Color, height: number, taper = 0.7) {
    this.u.uColor.value.copy(color).multiplyScalar(1.3);
    this.u.uHeight.value = height;
    this.u.uTaper.value = taper;
    const g = new THREE.CylinderGeometry(1, 1, 1, 40, 28, true);
    g.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
  }

  /** Advances the flow by `speed` (units/s of travel). */
  advance(dt: number, speed: number): void { this.u.uPhase.value += dt * speed; }
}
