/**
 * Immediate-mode effects: every frame the effects push line segments, soft glows, ground marks, shards and energy
 * panes, and each kind goes out in one draw call. Nothing is allocated per effect, so a Hive salvo costs the same
 * number of draw calls as an empty board.
 *
 * Everything is additive light that tests depth but never writes it, so effects sit in the scene (towers hide them)
 * without fighting it. Colors are linear and may go past 1 to bloom.
 */
import * as THREE from 'three';

type V3 = THREE.Vector3;

/** One draw call's worth of instances, filled from scratch each frame. */
export class Layer {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private attrs: THREE.InstancedBufferAttribute[] = [];
  n = 0;
  constructor(base: THREE.BufferGeometry, layout: [string, number][], readonly cap: number, mat: THREE.ShaderMaterial, order: number) {
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = base.index;
    for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
    for (const [name, size] of layout) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      this.attrs.push(a);
    }
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }
  /** Writes one instance; values are the attributes in layout order, flattened. */
  push(...v: number[]): void {
    if (this.n >= this.cap) return;
    let o = 0;
    for (const a of this.attrs) { const s = a.itemSize, arr = a.array as Float32Array, i = this.n * s; for (let k = 0; k < s; k++) arr[i + k] = v[o++]; }
    this.n++;
  }
  flush(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
    this.n = 0;
  }
}

const mat = (vs: string, fs: string, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });

/** Ground mark shapes. */
export const MARK = { ring: 0, disc: 1, square: 2, plate: 3, band: 4, arc: 5 } as const;

export class Batch {
  readonly group = new THREE.Group();
  private lines: Layer;
  private glows: Layer;
  /** Dims flashes when many go off at once, so a busy board never strobes. */
  gain = 1;
  /** Ground marks are cut off outside this (min x, min z, max x, max z). */
  readonly bounds = new THREE.Vector4(-1e3, -1e3, 1e3, 1e3);
  private marks: Layer;
  private shards: Layer;
  private panes: Layer;
  private u = { uT: { value: 0 } };

  constructor(scale = 1) {
    const cap = (n: number) => Math.round(n * scale);
    const tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    this.lines = new Layer(tube, [['iA', 3], ['iB', 3], ['iR', 3], ['iC', 4]], cap(3000), mat(/* glsl */`
      attribute vec3 iA; attribute vec3 iB; attribute vec3 iR; attribute vec4 iC;
      varying vec3 vN; varying vec4 vC; varying float vS;
      void main() {
        vec3 d = iB - iA; float l = max(length(d), 1e-5); d /= l;
        vec3 s = normalize(abs(d.y) > 0.9 ? cross(d, vec3(1.0, 0.0, 0.0)) : cross(d, vec3(0.0, 1.0, 0.0))), t = cross(s, d);
        float k = position.y + 0.5;
        vec3 n = s * position.x + t * position.z;
        vec3 p = mix(iA, iB, k) + n * mix(iR.x, iR.y, k);
        vN = normalize((viewMatrix * vec4(n, 0.0)).xyz); vC = iC; vS = iR.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`, /* glsl */`
      varying vec3 vN; varying vec4 vC; varying float vS;
      void main() { gl_FragColor = vec4(vC.rgb * vC.a * pow(max(vN.z, 0.0), vS), 1.0); }`), 6);

    const quad = new THREE.PlaneGeometry(1, 1);
    this.glows = new Layer(quad, [['iP', 3], ['iS', 2], ['iC', 4]], cap(700), mat(/* glsl */`
      attribute vec3 iP; attribute vec2 iS; attribute vec4 iC; varying vec2 vUv; varying vec4 vC;
      void main() {
        vUv = uv * 2.0 - 1.0; vC = iC;
        vec4 q = viewMatrix * vec4(iP, 1.0);
        q.xy += position.xy * iS; q.z += min(iS.x, iS.y) * 0.35;   // pulled toward the camera so the board doesn't slice it
        gl_Position = projectionMatrix * q;
      }`, /* glsl */`
      varying vec2 vUv; varying vec4 vC;
      void main() { float r = length(vUv); if (r > 1.0) discard; float g = exp(-r * r * 5.0) * (1.0 - r); gl_FragColor = vec4(vC.rgb * vC.a * g, 1.0); }`), 7);

    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    this.marks = new Layer(flat, [['iP', 3], ['iM', 4], ['iC', 4]], cap(260), mat(/* glsl */`
      attribute vec3 iP; attribute vec4 iM; attribute vec4 iC; varying vec2 vP; varying vec4 vC; varying vec4 vM; varying vec2 vW;
      void main() {
        vP = uv * 2.0 - 1.0; vC = iC; vM = iM;                     // iM: radius, line width (share of the radius), shape, yaw
        float c = cos(iM.w), s = sin(iM.w); vec2 q = position.xz * 2.0 * iM.x; q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
        vW = iP.xz + q; gl_Position = projectionMatrix * viewMatrix * vec4(iP + vec3(q.x, 0.0, q.y), 1.0);
      }`, /* glsl */`
      varying vec2 vP; varying vec4 vC; varying vec4 vM; varying vec2 vW; uniform vec4 uB;
      void main() {
        if (vW.x < uB.x || vW.y < uB.y || vW.x > uB.z || vW.y > uB.w) discard;   // ground marks stay on the ground
        float w = max(vM.y, 0.004), a = 0.0, r = length(vP), aa = fwidth(r) + 1e-4;
        if (vM.z < 0.5) { a = smoothstep(1.0, 1.0 - min(aa, w), r) * smoothstep(1.0 - w * 2.0, 1.0 - w * 0.4, r); }            // shock: sharp lead, soft tail
        else if (vM.z < 1.5) { a = (1.0 - smoothstep(0.0, 1.0, r)); a *= a; }                                               // soft disc
        else if (vM.z < 3.5) {
          vec2 q = abs(vP); float m = max(q.x, q.y), e = 1.0 - w;
          float edge = smoothstep(e - aa, e + aa, m) * (1.0 - smoothstep(1.0 - aa, 1.0, m));
          float corner = step(0.68, min(q.x, q.y));
          a = edge * mix(0.16, 1.0, corner);                                                                                 // square, corners lit
          if (vM.z > 2.5) a += 0.035 * (1.0 - smoothstep(0.98, 1.0, m));
        } else if (vM.z < 4.5) { a = smoothstep(1.0, 1.0 - aa, r) * smoothstep(1.0 - w - aa, 1.0 - w, r); }                 // even band
        else { a = smoothstep(1.0, 1.0 - aa, r) * smoothstep(0.84 - aa, 0.84, r) * step(fract(atan(vP.x, vP.y) / 6.2832 + 0.5), vM.y); } // arc: w = how much of the circle
        if (a < 0.002) discard;
        gl_FragColor = vec4(vC.rgb * vC.a * a, 1.0);
      }`), 4);

    (this.marks.mesh.material as THREE.ShaderMaterial).uniforms.uB = { value: this.bounds };

    const tet = new THREE.TetrahedronGeometry(1).toNonIndexed(); tet.computeVertexNormals();
    this.shards = new Layer(tet, [['iP', 3], ['iR', 4], ['iC', 4]], cap(900), mat(/* glsl */`
      attribute vec3 iP; attribute vec4 iR; attribute vec4 iC; varying float vL; varying vec4 vC;
      vec3 rot(vec3 p, vec3 a, float t) { float c = cos(t), s = sin(t); return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c); }
      void main() {                                                // iR: axis seed (2), angle, size
        vec3 ax = normalize(vec3(sin(iR.x), cos(iR.x * 1.7), sin(iR.y)) + 1e-3);
        vec3 n = rot(normal, ax, iR.z); vL = 0.45 + 0.55 * abs(n.y); vC = iC;
        gl_Position = projectionMatrix * viewMatrix * vec4(iP + rot(position, ax, iR.z) * iR.w, 1.0);
      }`, /* glsl */`
      varying float vL; varying vec4 vC;
      void main() { gl_FragColor = vec4(vC.rgb * vC.a * vL, 1.0); }`), 5);

    const cube = new THREE.BoxGeometry(1, 1, 1);
    this.panes = new Layer(cube, [['iP', 3], ['iS', 3], ['iO', 4], ['iC', 4]], cap(120), mat(/* glsl */`
      attribute vec3 iP; attribute vec3 iS; attribute vec4 iO; attribute vec4 iC;
      varying vec2 vUv; varying vec4 vC; varying vec4 vO; varying vec3 vW;
      void main() {                                                // iO: how far each wall stands off, yaw, cells across, crack
        vUv = uv; vC = iC; vO = iO;
        vec3 q = position * iS + normal * iO.x; float c = cos(iO.y), s = sin(iO.y);
        q = vec3(q.x * c - q.z * s, q.y, q.x * s + q.z * c);
        vW = q; gl_Position = projectionMatrix * viewMatrix * vec4(iP + q, 1.0);
      }`, /* glsl */`
      uniform float uT; varying vec2 vUv; varying vec4 vC; varying vec4 vO; varying vec3 vW;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      void main() {
        vec2 e = min(vUv, 1.0 - vUv); float m = min(e.x, e.y);
        float edge = 1.0 - smoothstep(0.0, 0.07, m);
        vec2 g = fract(vUv * vO.z), id = floor(vUv * vO.z); vec2 fw = fwidth(vUv * vO.z);
        float line = max(1.0 - smoothstep(fw.x, fw.x * 2.0, min(g.x, 1.0 - g.x)), 1.0 - smoothstep(fw.y, fw.y * 2.0, min(g.y, 1.0 - g.y)));
        float cell = 0.5 + 0.5 * h(id);                            // tiles of the wall, each a little brighter or dimmer
        if (vO.w > 0.0 && h(id + 7.0) < vO.w) discard;             // cracking: tiles drop out
        gl_FragColor = vec4(vC.rgb * vC.a * (edge * 0.55 + line * 0.16 * (1.0 - smoothstep(0.3, 0.7, max(fw.x, fw.y))) + 0.07 * cell), 1.0);
      }`, { side: THREE.DoubleSide, uniforms: this.u }), 5);
    this.group.add(this.marks.mesh, this.shards.mesh, this.panes.mesh, this.lines.mesh, this.glows.mesh);
  }

  /** A beam from `a` to `b`. `soft` 0.5 = a crisp rod, 2+ = a beam that fades toward its sides. `r2`: radius at `b`. */
  line(a: V3, b: V3, r: number, c: THREE.Color, k: number, soft = 0.6, r2 = r): void { if (k > 0.003) this.lines.push(a.x, a.y, a.z, b.x, b.y, b.z, r, r2, soft, c.r, c.g, c.b, k); }
  glow(p: V3, size: number, c: THREE.Color, k: number, w = size): void { k *= this.gain; if (k > 0.003) this.glows.push(p.x, p.y, p.z, w, size, c.r, c.g, c.b, k); }
  mark(x: number, z: number, r: number, width: number, shape: number, c: THREE.Color, k: number, y = 0.02, yaw = 0): void { if (k > 0.003) this.marks.push(x, y, z, r, width, shape, yaw, c.r, c.g, c.b, k); }
  shard(p: V3, seed: number, angle: number, size: number, c: THREE.Color, k: number): void { if (k > 0.003) this.shards.push(p.x, p.y, p.z, seed, seed * 2.31, angle, size, c.r, c.g, c.b, k); }
  /** An energy box: six walls standing `open` off their places, tiled `tiles` across, `crack` of them missing. */
  pane(p: V3, sx: number, sy: number, sz: number, open: number, yaw: number, c: THREE.Color, k: number, tiles = 6, crack = 0): void { k *= this.gain; if (k > 0.003) this.panes.push(p.x, p.y, p.z, sx, sy, sz, open, yaw, tiles, crack, c.r, c.g, c.b, k); }

  flush(t: number): void {
    this.u.uT.value = t;
    for (const l of [this.lines, this.glows, this.marks, this.shards, this.panes]) l.flush();
  }
}

/* ------------------------------------------------------------ wire shapes */

const V4: number[][] = [];
for (let i = 0; i < 16; i++) V4.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
const E4: [number, number][] = [];
for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) { const j = i ^ (1 << b); if (j > i) E4.push([i, j]); }
const E3 = E4.filter(([a, b]) => a < 8 && b < 8);
const P = V4.map(() => new THREE.Vector3());

/** A cube or tesseract drawn into the batch. `unfold` 0 = a plain cube, 1 = fully 4D. `r`: edge radius. */
export function wire(b: Batch, at: V3, size: number, o: { dims?: 3 | 4; xw?: number; zw?: number; yaw?: number; tilt?: number; unfold?: number; stretch?: V3; r?: number }, c: THREE.Color, k: number): void {
  const { dims = 4, xw = 0, zw = 0, yaw = 0, tilt = 0.5, unfold = 1, r = size * 0.035 } = o;
  const cx = Math.cos(xw), sx = Math.sin(xw), cz = Math.cos(zw), sz = Math.sin(zw), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const n = dims === 4 ? 16 : 8;
  for (let i = 0; i < n; i++) {
    let [x, y, z, w] = V4[i];
    const fx = x, fy = y, fz = z;
    let f = 0.62;
    if (dims === 4) {
      [x, w] = [x * cx - w * sx, x * sx + w * cx];
      [z, w] = [z * cz - w * sz, z * sz + w * cz];
      f = 0.62 + (1.6 / (2.6 - w) - 0.62) * unfold;
      x = fx + (x - fx) * unfold; y = fy; z = fz + (z - fz) * unfold;
    }
    [x, z] = [x * cy - z * sy, x * sy + z * cy];
    [y, z] = [y * ct - z * st, y * st + z * ct];
    P[i].set(x, y, z).multiplyScalar(f * size);
    if (o.stretch) P[i].addScaledVector(o.stretch, P[i].dot(o.stretch));
    P[i].add(at);
  }
  for (const [p, q] of dims === 4 ? E4 : E3) b.line(P[p], P[q], r, c, k);
}

/** An upright box's twelve edges (the frame of a containment cell). */
export function frame(b: Batch, at: V3, sx: number, sy: number, sz: number, yaw: number, r: number, c: THREE.Color, k: number): void {
  const cy = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < 8; i++) {
    const x = (i & 1 ? 0.5 : -0.5) * sx, z = (i & 4 ? 0.5 : -0.5) * sz;
    P[i].set(at.x + x * cy - z * s, at.y + (i & 2 ? 0.5 : -0.5) * sy, at.z + x * s + z * cy);
  }
  for (const [p, q] of E3) b.line(P[p], P[q], r, c, k);
}
