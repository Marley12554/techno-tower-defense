/**
 * The Inspector's holographic eye: an almond of light with an iris and a pupil, no eyelids,
 * projected above the tower by the machine. It always faces the camera (a flat hologram turned
 * edge-on would vanish), and shows where it's looking by where its iris sits.
 *
 * The eye itself matures tier by tier (the same eye further along in time, nothing bolted round it):
 *   I   a small plain almond, a hollow iris ring, a pupil
 *   II  the corners sweep out into wings; the iris fills in, fibrous
 *   III a second lid layer round the first with bold lashes top and bottom; a bright segmented
 *       ring turns inside the iris
 *   IV  a third layer and a sunburst of long rays all round, diamond nodes, a counter-turning
 *       ring, a calm light in the pupil, a soft aura
 *
 * Personality (the anxious bouncer): idle, the gaze snaps from place to place with overshoot and
 * double-takes; with a hostile near it widens and the pupil dilates; locked on, it narrows, the
 * pupil tightens and the gaze holds on the target (III flicks between its targets; IV settles into a
 * calm trance that takes in all of them). Everything moves; nothing blinks or flashes
 * (photosensitivity rule).
 */
import * as THREE from 'three';
import { Spring } from './core';

const VS = `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `
uniform vec3 uColor; uniform vec2 uGaze; uniform float uPupil; uniform float uOpen; uniform float uGlow; uniform float uT; uniform float uAspect;
uniform float uTier; uniform float uM;
varying vec2 vUv;
const float TAU = 6.2831853;
float line(float x, float w) { return smoothstep(w, 0.0, abs(x)); }
/** Signed distance (>0 inside) to an almond of half-width w and half-height h: the overlap of two circles. */
float almond(vec2 p, float w, float h) {
  p.x /= w; h /= w;
  float d = (1.0 - h * h) / (2.0 * h), R = h + d;
  return min(R - length(p - vec2(0.0, -d)), R - length(p - vec2(0.0, d))) * w;
}
/** A swept wing flicking up and out from the almond's corner (x from x0, length L, rise k). */
float wing(vec2 p, float x0, float L, float k, float w) {
  float ax = abs(p.x), u = ax - x0;
  float f = k * u * u, slope = 2.0 * k * u;
  float dist = abs(p.y - f) / sqrt(1.0 + slope * slope);
  float along = step(0.0, u) * smoothstep(L, L * 0.55, u);  // tapers off at its tip
  return line(dist, w * (1.0 - 0.6 * clamp(u / L, 0.0, 1.0))) * along;
}
void main() {
  float t2 = step(1.5, uTier), t3 = step(2.5, uTier), t4 = step(3.5, uTier);
  // the plane is wider than the almond; p is in almond units (x: -1..1), the same scale across and up
  vec2 p = vec2(vUv.x * uM, vUv.y * uM * uAspect);
  float h = 0.5 * uOpen;
  float e = almond(p, 1.0, h);
  float inside = step(0.0, e), outside = 1.0 - inside;
  float pa = atan(p.y, p.x), up = abs(sin(pa));

  /* ------------------------------------------------- the eye's shape, by tier */
  // I: a plain almond
  float shape = line(e, 0.07) + 0.4 * exp(-max(-e, 0.0) * 9.0) * outside;
  // II: the corners sweep out into wings (it gains definition)
  shape += t2 * wing(p, 0.97, 0.5 + 0.15 * t3, 1.1 - 0.35 * t4, 0.055); // IV: flatter, so they never read as horns
  // III: a second, larger lid layer round the first, with bold lashes radiating off it top and bottom
  float e2 = almond(p, 1.2, h + 0.17);
  shape += t3 * line(e2, 0.045) * smoothstep(1.24, 1.12, abs(p.x));
  float nl = 14.0, lf = fract(pa / TAU * nl);
  float lash = smoothstep(0.0, 0.08, lf) * smoothstep(0.42, 0.3, lf) * smoothstep(0.35, 0.55, up);
  shape += t3 * (1.0 - t4) * lash * smoothstep(-0.02, 0.0, -e2) * smoothstep(-0.2, -0.13, e2);
  // IV: a third layer and a sunburst of long rays all round (the radiant, all-seeing eye), diamond nodes
  float e3 = almond(p, 1.42, h + 0.36);
  shape += t4 * 0.8 * line(e3, 0.035) * smoothstep(1.46, 1.34, abs(p.x));
  float nr = 32.0, rf = fract(pa / TAU * nr), longRay = step(0.5, fract(floor(pa / TAU * nr) * 0.5));
  float ray = smoothstep(0.0, 0.1, rf) * smoothstep(0.4, 0.28, rf);
  float reach = mix(0.16, 0.36, longRay);
  shape += t4 * ray * smoothstep(-0.02, 0.0, -e3) * smoothstep(-reach - 0.02, -reach * 0.5, e3) * 0.9;
  float nd = min(min(abs(p.x - 1.0) + abs(p.y), abs(p.x + 1.0) + abs(p.y)), min(abs(p.x) + abs(p.y - h - 0.17), abs(p.x) + abs(p.y + h + 0.17)));
  shape += t4 * smoothstep(0.075, 0.05, nd) * 1.2;
  shape += t4 * 0.1 * exp(-max(-e3, 0.0) * 4.0) * step(e3, 0.0);

  /* ----------------------------------------------------------------- the iris */
  vec2 q = p - uGaze;
  float r = length(q), a = atan(q.y, q.x);
  float ri = 0.44 + 0.05 * t4, rp = uPupil;
  float ring = line(r - ri, 0.065 - 0.015 * t2);
  float fiber = 0.5 + 0.5 * sin(a * 26.0);
  float fiber2 = 0.5 + 0.5 * sin(a * 54.0 - uT * 0.35);
  // I: a hollow ring; II on: a solid, fibrous iris; IV: a second weave turning the other way
  float irisFill = smoothstep(ri, ri - 0.02, r) * smoothstep(rp, rp + 0.04, r) * mix(0.12, 0.42 + 0.4 * fiber + t4 * 0.2 * fiber2, t2);
  float pupilRim = line(r - rp, 0.055);
  // III: a bright segmented ring inside the iris that turns slowly; IV: a counter-turning one too
  float seg = smoothstep(0.7, 0.62, fract(a / TAU * 6.0 + uT * 0.04));
  float inner = t3 * line(r - 0.32, 0.035) * seg;
  float seg3 = smoothstep(0.6, 0.52, fract(a / TAU * 9.0 - uT * 0.05));
  float outer = t4 * line(r - 0.24, 0.025) * seg3;
  float core = t4 * smoothstep(rp * 0.6, 0.0, r) * 0.9;             // IV: a calm light in the pupil

  float scan = 0.82 + 0.18 * sin((p.y + uT * 0.12) * 90.0);
  float pupilDark = 1.0 - smoothstep(rp - 0.02, rp - 0.06, r) * 0.9;
  float body = inside * ((0.1 + (ring * 1.2 + irisFill * 1.1 + pupilRim * 1.4 + inner * 1.2 + outer * 1.0) * scan) * pupilDark + core);
  float edge = smoothstep(1.0, 0.85, abs(vUv.x)) * smoothstep(1.0, 0.85, abs(vUv.y)); // no visible plane edge
  float light = (shape * 1.3 + body) * uGlow * edge;
  gl_FragColor = vec4(uColor * light, 1.0);
}`;

export class HoloEye {
  /** The last camera that drew any eye (the game has one fixed camera). */
  static cam: THREE.Camera | null = null;
  readonly mesh: THREE.Mesh;
  readonly u = {
    uColor: { value: new THREE.Color() }, uGaze: { value: new THREE.Vector2() }, uPupil: { value: 0.18 }, uOpen: { value: 1 },
    uGlow: { value: 1 }, uT: { value: 0 }, uAspect: { value: 0.62 }, uTier: { value: 1 }, uM: { value: 1.25 },
  };
  private gx = new Spring(0);
  private gy = new Spring(0);
  private goal = new THREE.Vector2();
  private prev = new THREE.Vector2();
  private nextGlance = 0.5;
  private back = -1;
  private look = 0;
  private lookT = 0;

  /** `width`: the eye's size (the almond spans width / 1.25); `tier`: 1..4, how far it has matured. */
  constructor(color: THREE.Color, readonly width: number, readonly tier: 1 | 2 | 3 | 4) {
    this.u.uColor.value.copy(color).multiplyScalar(1.5);
    this.u.uTier.value = tier;
    const M = this.u.uM.value = [1.25, 1.6, 1.75, 2.15][tier - 1]; // room for the wings, lid layers and rays
    const w = (width * M) / 1.25;
    const g = new THREE.PlaneGeometry(w, w * this.u.uAspect.value);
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

  /** The target's direction in the eye's view plane (unit length), or null if it can't tell yet. */
  private dirTo(target: THREE.Vector3): THREE.Vector2 | null {
    const cam = HoloEye.cam;
    if (!cam) return null;
    const c = this.mesh.getWorldPosition(new THREE.Vector3());
    const dir = target.clone().sub(c);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const v = new THREE.Vector2(dir.dot(right), dir.dot(up));
    return v.lengthSq() > 1e-6 ? v.normalize() : v;
  }
  /** Where the iris sits to look at the target. */
  gazeAt(target: THREE.Vector3): THREE.Vector2 | null {
    // the almond has less room up and down: the iris stops short of the lids instead of rolling under them
    const d = this.dirTo(target);
    return d ? d.set(d.x * 0.42, d.y * 0.2) : null;
  }

  /** A point in the eye's plane (almond units) in world space. */
  private pointWorld(v: THREE.Vector2): THREE.Vector3 {
    const c = this.mesh.getWorldPosition(new THREE.Vector3());
    const cam = HoloEye.cam;
    if (!cam) return c;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const s = this.width / 2 / 1.25;
    return c.addScaledVector(right, v.x * s).addScaledVector(up, v.y * s);
  }
  /** The pupil's world position (where read strands start and the digits go, tiers I-III). */
  pupilWorld(): THREE.Vector3 { return this.pointWorld(this.u.uGaze.value); }
  /** The point on the iris rim facing the target (Panopticon's strands radiate from the rim). */
  rimWorld(target: THREE.Vector3): THREE.Vector3 {
    const d = this.dirTo(target) ?? new THREE.Vector2();
    return this.pointWorld(d.multiplyScalar(this.tier === 4 ? 0.49 : 0.44).add(this.u.uGaze.value));
  }

  /**
   * alert: 0 idle .. 1 hostile near; focus: 0..1 locked; near: the nearest hostile, if any;
   * reads: what it's reading right now (I-II one, III up to three, IV everything in range).
   */
  update(dt: number, t: number, alert: number, focus: number, near: THREE.Vector3 | null, reads: THREE.Vector3[], glow: number): void {
    this.u.uT.value = t;
    const trance = this.tier === 4;
    let k = 420, c = 15; // snappy with overshoot when nervous
    if (reads.length && focus > 0.3) {
      if (trance) {
        // IV: a calm trance that takes them all in; the gaze settles on where they are as a group
        const sum = new THREE.Vector2();
        for (const r of reads) { const g = this.gazeAt(r); if (g) sum.add(g); }
        this.goal.copy(sum.multiplyScalar(1 / reads.length));
        k = 70; c = 17;
      } else {
        // III: the pupil flicks from target to target, checking each in turn
        this.lookT -= dt;
        if (this.lookT <= 0 || this.look >= reads.length) { this.look = (this.look + 1) % reads.length; this.lookT = 0.38 + Math.random() * 0.2; }
        const g = this.gazeAt(reads[this.look]);
        if (g) this.goal.copy(g);
        k = reads.length > 1 ? 300 : 160; c = reads.length > 1 ? 30 : 22;
      }
      this.back = -1;
    } else {
      // nervous glances: quicker with a hostile near; now and then a double-take back to where it just was
      this.nextGlance -= dt * (1 + alert * 1.6) * (trance ? 0.75 : 1);
      if (this.back > 0) { this.back -= dt; if (this.back <= 0) this.goal.copy(this.prev); }
      if (this.nextGlance <= 0) {
        this.prev.copy(this.goal);
        const a = Math.random() * Math.PI * 2, m = 0.2 + Math.random() * 0.22;
        this.goal.set(Math.cos(a) * m, Math.sin(a) * m * 0.7);
        if (near) { const g = this.gazeAt(near); if (g && Math.random() < 0.5) this.goal.copy(g); } // keeps checking the hostile
        this.nextGlance = 0.45 + Math.random() * 1.0;
        if (Math.random() < 0.25) this.back = 0.22; // the double-take
      }
    }
    this.u.uGaze.value.set(this.gx.step(this.goal.x, k, c, dt, false), this.gy.step(this.goal.y, k, c, dt, false));
    const wide = alert * (1 - focus);
    const narrow = trance ? 0.06 : 0.13; // the trance stays open and calm rather than squinting
    this.u.uOpen.value += ((1 + 0.18 * wide - narrow * focus) - this.u.uOpen.value) * Math.min(1, dt * 6);
    this.u.uPupil.value += ((0.17 + 0.07 * wide - 0.08 * focus) - this.u.uPupil.value) * Math.min(1, dt * 6);
    this.u.uGlow.value = glow * [1, 0.95, 0.85, 0.7][this.tier - 1]; // more light in the shape, so less per line: glow parity
  }
}
