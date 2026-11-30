/**
 * The Inspector's holographic eye: an almond of light with an iris and a pupil, no eyelids,
 * projected above the tower by the machine. It always faces the camera (a flat hologram turned
 * edge-on would vanish), and shows where it's looking by where its iris sits.
 *
 * Personality (the anxious bouncer): idle, the gaze snaps from place to place with overshoot and
 * double-takes; with a hostile near it widens and the pupil dilates; locked on, it narrows, the
 * pupil tightens and the gaze holds steady on the target. Everything moves; nothing blinks or
 * flashes (photosensitivity rule).
 */
import * as THREE from 'three';
import { Spring } from './core';

const VS = `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `
uniform vec3 uColor; uniform vec2 uGaze; uniform float uPupil; uniform float uOpen; uniform float uGlow; uniform float uT; uniform float uAspect;
varying vec2 vUv;
void main() {
  // the plane is wider than the almond; p is in almond units (x: -1..1)
  vec2 p = vec2(vUv.x * 1.25, vUv.y * 1.25 * uAspect); // isotropic: the same scale across and up
  float h = 0.5 * uOpen;                       // half-height of the almond
  float d = (1.0 - h * h) / (2.0 * h), R = h + d; // two circles whose overlap is the almond
  float e = min(R - length(p - vec2(0.0, -d)), R - length(p - vec2(0.0, d)));
  float inside = step(0.0, e);
  float outline = smoothstep(0.075, 0.0, abs(e)) + 0.45 * exp(-max(-e, 0.0) * 9.0) * (1.0 - inside);
  // iris: a ring with fine radial striations, clipped to the almond
  vec2 q = p - uGaze;
  float r = length(q);
  float ri = 0.44, rp = uPupil;
  float ring = smoothstep(0.06, 0.0, abs(r - ri));
  float fiber = 0.5 + 0.5 * sin(atan(q.y, q.x) * 26.0);
  float irisFill = smoothstep(ri, ri - 0.02, r) * smoothstep(rp, rp + 0.04, r) * (0.25 + 0.35 * fiber);
  float pupilRim = smoothstep(0.05, 0.0, abs(r - rp));
  // faint holographic scanlines drifting slowly through it
  float scan = 0.82 + 0.18 * sin((p.y + uT * 0.12) * 90.0);
  float body = inside * (0.1 + (ring * 1.2 + irisFill * 1.2 + pupilRim * 1.4) * scan) * (1.0 - smoothstep(rp - 0.02, rp - 0.06, r) * 0.9);
  float light = (outline * 1.3 + body) * uGlow;
  gl_FragColor = vec4(uColor * light, 1.0);
}`;

export class HoloEye {
  /** The last camera that drew any eye (the game has one fixed camera). */
  static cam: THREE.Camera | null = null;
  readonly mesh: THREE.Mesh;
  readonly u = { uColor: { value: new THREE.Color() }, uGaze: { value: new THREE.Vector2() }, uPupil: { value: 0.18 }, uOpen: { value: 1 }, uGlow: { value: 1 }, uT: { value: 0 }, uAspect: { value: 0.62 } };
  private gx = new Spring(0);
  private gy = new Spring(0);
  private goal = new THREE.Vector2();
  private prev = new THREE.Vector2();
  private nextGlance = 0.5;
  private back = -1;

  constructor(color: THREE.Color, readonly width: number) {
    this.u.uColor.value.copy(color).multiplyScalar(1.5);
    const g = new THREE.PlaneGeometry(width, width * this.u.uAspect.value);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.mesh.renderOrder = 4;
    this.mesh.frustumCulled = false;
    const q = new THREE.Quaternion();
    this.mesh.onBeforeRender = (_r, _s, cam) => {
      HoloEye.cam = cam;
      // face the camera: undo the parent's world rotation, then take the camera's
      this.mesh.parent?.getWorldQuaternion(q);
      this.mesh.quaternion.copy(q.invert().multiply(cam.quaternion));
      this.mesh.updateMatrixWorld();
    };
  }

  /** Where the target sits in the eye's view plane, as a gaze offset (or null if it can't tell yet). */
  gazeAt(target: THREE.Vector3): THREE.Vector2 | null {
    const cam = HoloEye.cam;
    if (!cam) return null;
    const c = this.mesh.getWorldPosition(new THREE.Vector3());
    const dir = target.clone().sub(c);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const v = new THREE.Vector2(dir.dot(right), dir.dot(up));
    return v.lengthSq() > 1e-6 ? v.normalize().multiplyScalar(0.42) : v;
  }

  /** The pupil's world position (where the read strand starts and the digits go). */
  pupilWorld(): THREE.Vector3 {
    const c = this.mesh.getWorldPosition(new THREE.Vector3());
    const cam = HoloEye.cam;
    if (!cam) return c;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const s = this.width / 2 / 1.25;
    return c.addScaledVector(right, this.u.uGaze.value.x * s).addScaledVector(up, this.u.uGaze.value.y * s * 1);
  }

  /** alert: 0 idle .. 1 hostile near; focus: 0..1 locked; target: what it's locked on, if any. */
  update(dt: number, t: number, alert: number, focus: number, target: THREE.Vector3 | null, glow: number): void {
    this.u.uT.value = t;
    if (target && focus > 0.3) {
      const g = this.gazeAt(target);
      if (g) this.goal.copy(g);
      this.back = -1;
    } else {
      // nervous glances: quicker with a hostile near; now and then a double-take back to where it just was
      this.nextGlance -= dt * (1 + alert * 1.6);
      if (this.back > 0) { this.back -= dt; if (this.back <= 0) this.goal.copy(this.prev); }
      if (this.nextGlance <= 0) {
        this.prev.copy(this.goal);
        const a = Math.random() * Math.PI * 2, m = 0.2 + Math.random() * 0.22;
        this.goal.set(Math.cos(a) * m, Math.sin(a) * m * 0.7);
        if (target) { const g = this.gazeAt(target); if (g && Math.random() < 0.5) this.goal.copy(g); } // keeps checking the hostile
        this.nextGlance = 0.45 + Math.random() * 1.0;
        if (Math.random() < 0.25) this.back = 0.22; // the double-take
      }
    }
    const k = focus > 0.5 ? 160 : 420, c = focus > 0.5 ? 22 : 15; // snappy with overshoot when nervous, steady when locked
    this.u.uGaze.value.set(this.gx.step(this.goal.x, k, c, dt, false), this.gy.step(this.goal.y, k, c, dt, false));
    const wide = alert * (1 - focus);
    this.u.uOpen.value += ((1 + 0.18 * wide - 0.2 * focus) - this.u.uOpen.value) * Math.min(1, dt * 6);
    this.u.uPupil.value += ((0.17 + 0.07 * wide - 0.08 * focus) - this.u.uPupil.value) * Math.min(1, dt * 6);
    this.u.uGlow.value = glow;
  }
}
