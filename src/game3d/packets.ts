/**
 * Everything travelling the route. Solid bodies whose health is their layers: each one lost leaves a smaller, plainer
 * form in the next color down the ramp, dark red > red > orange > yellow-orange > pale yellow. No health bars.
 *
 *   worm      a chain of hex segments; it drops one per layer
 *   spyware   a swept-wing dart trailing light; stripped, only the needle is left
 *   trojan    a cube bolted over with armor plates, then a bare block, a rougher stone, a thin crystal and the core
 *   packet    a smooth blue sphere: the player's own traffic. Round and blue is yours, angular and hot isn't.
 *             A disguised Trojan is one of these with a red seam.
 *
 * Jammed traffic is torn: its body is cut into horizontal slices that jump sideways and re-cut, its color channels come
 * apart, and in bursts it snaps back along the route and rubber-bands forward. Traffic in an amplifying field is exposed:
 * its plates split apart and jitter so the core shows. All of it is motion; the light never flashes.
 *
 * One draw call per shape. Slicing is done per instance in the shader.
 */
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DX, DY } from '../game/board';
import { MALWARE } from '../game/data';
import type { Malware, Sim } from '../game/sim';
import type { MalwareKind } from '../game/types';
import { ROLE } from '../render3d/kit';
import { Layer, MARK, type Batch } from '../render3d/batch';
import type { ShotFx } from '../render3d/shots';

const HOT = ROLE.hot, AQUA = new THREE.Color('#00e4ff'), OURS = new THREE.Color('#1f6dff');
/** How high packets float above the board. */
export const FLY = 0.27;
const SLICES = 5;

/** The ramp, by layers left on the toughest hostile: 0 pale yellow (nearly dead) to 4 dark red (fully armored). */
const RAMP = ['#ffcf62', '#ff9c1f', '#ff5a0c', '#e01410', '#7a0410'].map((c) => new THREE.Color(c));
/** How brightly each step's edges are drawn against its body: armor is dark with hot edges, a bare core is plain light. */
const EDGE = [0.2, 0.35, 0.45, 0.6, 1.9], BODY = [1.2, 1.1, 1.05, 0.95, 0.8];

const S = { bead: 0, head: 1, wing: 2, needle: 3, plated: 4, block: 5, stone: 6, crystal: 7, core: 8, ball: 9 } as const;
interface Stage { shape: number; size: number; heat: number }
/** What each kind looks like with 1, 2, 3... layers left. */
const STAGES: Record<MalwareKind, Stage[]> = {
  worm: [{ shape: S.head, size: 0.105, heat: 0 }, { shape: S.head, size: 0.125, heat: 0.5 }, { shape: S.head, size: 0.145, heat: 1 }],
  spyware: [{ shape: S.needle, size: 0.2, heat: 0 }, { shape: S.wing, size: 0.27, heat: 1 }],
  trojan: [{ shape: S.core, size: 0.14, heat: 0 }, { shape: S.crystal, size: 0.21, heat: 1 }, { shape: S.stone, size: 0.24, heat: 2 }, { shape: S.block, size: 0.28, heat: 3 }, { shape: S.plated, size: 0.33, heat: 4 }],
  packet: [{ shape: S.ball, size: 0.14, heat: 0 }],
};

/** Triangles from corner points, wound outward. */
function solid(v: number[][], f: number[][]): THREE.BufferGeometry {
  const P = v.map((q) => new THREE.Vector3(...(q as [number, number, number]))), out: number[] = [];
  for (const [a, b, c] of f) {
    const n = P[b].clone().sub(P[a]).cross(P[c].clone().sub(P[a])), out1 = n.dot(P[a].clone().add(P[b]).add(P[c])) > 0;
    for (const i of out1 ? [a, b, c] : [a, c, b]) out.push(...v[i]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g;
}
const bare = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k); return q; };
function shapes(): THREE.BufferGeometry[] {
  const along = (g: THREE.BufferGeometry) => { g.rotateX(Math.PI / 2); return g; }; // +Y becomes the way it's heading
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return bare(g); };
  const plated = [box(1.4, 1.4, 1.4, 0, 0, 0)];
  for (const s of [-1, 1]) plated.push(box(0.26, 1.02, 1.02, s * 0.78, 0, 0), box(1.02, 0.26, 1.02, 0, s * 0.78, 0), box(1.02, 1.02, 0.26, 0, 0, s * 0.78));
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) plated.push(box(0.44, 0.44, 0.44, x * 0.66, y * 0.66, z * 0.66));
  const cut: THREE.Vector3[] = []; // a cube with its corners cut off
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) cut.push(new THREE.Vector3(x * 0.42, y * 0.78, z * 0.78), new THREE.Vector3(x * 0.78, y * 0.42, z * 0.78), new THREE.Vector3(x * 0.78, y * 0.78, z * 0.42));
  const crystal = new THREE.OctahedronGeometry(1, 0); crystal.scale(0.72, 1.15, 0.72);
  return [
    along(new THREE.CylinderGeometry(0.72, 1, 1.15, 6)), along(new THREE.CylinderGeometry(0.3, 1.05, 1.5, 6)),
    solid([[0, 0, 1.15], [-0.95, -0.05, -0.8], [0.95, -0.05, -0.8], [0, 0, -0.35], [0, 0.42, -0.25], [0, -0.22, -0.2]], [[0, 1, 4], [0, 2, 4], [1, 3, 4], [2, 3, 4], [0, 1, 5], [0, 2, 5], [1, 3, 5], [2, 3, 5]]),
    solid([[0, 0, 1.2], [-0.3, 0, -0.5], [0.3, 0, -0.5], [0, 0.28, -0.4], [0, -0.28, -0.4], [0, 0, -0.95]], [[0, 1, 3], [0, 2, 3], [0, 1, 4], [0, 2, 4], [5, 1, 3], [5, 2, 3], [5, 1, 4], [5, 2, 4]]),
    mergeGeometries(plated), new ConvexGeometry(cut), new THREE.DodecahedronGeometry(1, 0), crystal, new THREE.IcosahedronGeometry(1, 0),
  ].map((g) => edged(bare(g))).concat(round());
}
/** A smooth ball: no edges, so its rim is lit instead. */
function round(): THREE.BufferGeometry {
  const g = bare(new THREE.IcosahedronGeometry(1, 4)), n = g.attributes.position.count;
  g.setAttribute('normal', g.attributes.position.clone()); g.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(n * 3).fill(9), 3)); g.setAttribute('aF', new THREE.BufferAttribute(new Float32Array(n), 1));
  return g;
}

/** Non-indexed geometry with a distance-to-edge attribute, so edges light up without extra lines. */
function edged(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src; g.computeVertexNormals();
  const p = g.attributes.position, n = p.count, e = new Float32Array(n * 3), f = new Float32Array(n), v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
  const tri = Array.from({ length: n / 3 }, (_, t) => { const [a, b, c] = [v(t * 3), v(t * 3 + 1), v(t * 3 + 2)]; return { p: [a, b, c], n: b.clone().sub(a).cross(c.clone().sub(a)).normalize() }; });
  const same = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceToSquared(b) < 1e-8;
  tri.forEach((t, i) => {
    f[i * 3] = f[i * 3 + 1] = f[i * 3 + 2] = tri.findIndex((o) => o.n.dot(t.n) > 0.999); // faces, not triangles
    for (let k = 0; k < 3; k++) { // edge opposite corner k
      const a = t.p[(k + 1) % 3], b = t.p[(k + 2) % 3];
      const flat = tri.some((o, j) => j !== i && o.n.dot(t.n) > 0.999 && o.p.some((q) => same(q, a)) && o.p.some((q) => same(q, b)));
      const h = t.p[k].clone().sub(a).cross(b.clone().sub(a)).length() / a.distanceTo(b); // real distance, so lines are even
      for (let c = 0; c < 3; c++) e[(i * 3 + c) * 3 + k] = flat ? 9 : c === k ? h : 0;
    }
  });
  g.setAttribute('aE', new THREE.BufferAttribute(e, 3)); g.setAttribute('aF', new THREE.BufferAttribute(f, 1));
  return g;
}

const VS = /* glsl */`
  attribute vec3 aE; attribute float aF;
  attribute vec3 iP; attribute vec4 iS; attribute vec4 iC; attribute vec4 iK; attribute vec4 iG;
  uniform float uT; varying vec3 vE; varying vec3 vN; varying vec4 vC; varying vec4 vK; varying float vY; varying vec3 vO; varying float vSc;
  float h(float a) { return fract(sin(a * 12.9898) * 43758.5453); }
  vec3 spin(vec3 p, float y, float x) { float c = cos(x), s = sin(x); p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); c = cos(y); s = sin(y); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
  void main() {                                       // iS: size, yaw, tilt, half height; iK: body, edge, seam, alpha; iG: slice lo, hi, shift, exposed
    vec3 q = position;
    float r = h(aF * 3.7 + iC.a * 17.0), j = h(aF + floor(uT * 14.0 + r * 5.0) * 1.31 + iC.a);
    q += normal * iG.w * (0.22 + 0.55 * r + 0.16 * j);
    vec3 p = spin(q * iS.x, iS.y, iS.z); vO = position; vE = aE; vSc = iS.x;
    vN = normalize(spin(normal, iS.y, iS.z)); vC = iC; vK = iK;
    vY = p.y / iS.w * 0.5 + 0.5;
    if (iG.w > 0.01) vY = clamp(vY, 0.0, 1.0);
    p.x += iG.z; vec3 w = iP + p;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    vCut = iG.xy;
  }`.replace('varying float vSc;', 'varying float vSc; varying vec2 vCut; varying float vZ;').replace('vCut = iG.xy;', 'vCut = iG.xy; vZ = (viewMatrix * vec4(vN, 0.0)).z;');
const FS = /* glsl */`
  varying vec3 vE; varying vec3 vN; varying vec4 vC; varying vec4 vK; varying float vY; varying vec3 vO; varying float vSc; varying vec2 vCut; varying float vZ;
  uniform vec3 uHot;
  void main() {
    if (vY < vCut.x || vY > vCut.y) discard;
    vec3 n = normalize(vN); float d0 = max(dot(n, normalize(vec3(-0.45, 0.8, 0.4))), 0.0), l = 0.22 + 0.78 * d0;
    float raw = min(vE.x, min(vE.y, vE.z)), w = min(fwidth(raw), 0.5), d = max(raw, 0.0); // clamped: multisampling reads past the edge of tiny triangles
    float edge = raw > 8.0 ? smoothstep(0.5, 0.95, 1.0 - abs(vZ)) : 1.0 - smoothstep(0.032, 0.032 + w * 1.4, d); // a ball has no edges: its rim
    if (vK.w < 0.01 && edge < 0.2) discard;           // a split-off color channel is only its outline
    vec3 col = vC.rgb * (vK.x * l + edge * vK.y) + vC.rgb * vK.x * 0.35 * d0 * d0 * d0 * d0;
    float a = vK.w;
    float s = abs(vO.y) , sw = fwidth(vO.y);           // the seam round its middle: a friendly packet's is dark, a disguised Trojan's is a hairline of red
    float seam = 1.0 - smoothstep(vK.z > 1.5 ? 0.09 : 0.06, (vK.z > 1.5 ? 0.09 : 0.06) + sw * 1.2, s);
    if (vK.z > 0.0) col = mix(col, vK.z > 1.5 ? uHot * 1.6 : vC.rgb * 0.1, seam * 0.9);
    gl_FragColor = vec4(col, a);
  }`;

interface P {
  pos: THREE.Vector3; at: THREE.Vector3; shells: number; pop: number; hurt: number; spin: number; seed: number; yaw: number;
  jam: number; open: number; lag: number; burst: number; burstIn: number; reroll: number; cuts: number[]; off: number[]; shown: number;
  mask: number; size: number; heat: number; ground: THREE.Vector3; tail: THREE.Vector3[]; col: THREE.Color;
}

export class Packets {
  readonly group = new THREE.Group();
  readonly state = new Map<Malware, P>();
  private shapes: Layer[];
  private shadow: Layer;
  /** How far toward the camera packets are drawn, so that floating they still sit on screen exactly where they are on the board. */
  lean = 0;
  /** Icons are lit harder: they skip the board's exposure and glow. */
  private lit = 1;
  private u = { uT: { value: 0 }, uHot: { value: HOT.clone() } };

  constructor() {
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const layout: [string, number][] = [['iP', 3], ['iS', 4], ['iC', 4], ['iK', 4], ['iG', 4]];
    this.shapes = shapes().map((g) => new Layer(g, layout, 900, mat, 5));
    const disc = new THREE.PlaneGeometry(1, 1); disc.rotateX(-Math.PI / 2);
    this.shadow = new Layer(disc, [['iP', 3], ['iR', 2]], 260, new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      vertexShader: 'attribute vec3 iP; attribute vec2 iR; varying vec2 vU; varying float vA; void main() { vU = uv * 2.0 - 1.0; vA = iR.y; gl_Position = projectionMatrix * viewMatrix * vec4(iP + position * iR.x * 2.0, 1.0); }',
      fragmentShader: 'varying vec2 vU; varying float vA; void main() { float r = 1.0 - min(1.0, length(vU)); gl_FragColor = vec4(0.0, 0.0, 0.0, vA * r * r * 1.4); }' }), 3);
    this.group.add(this.shadow.mesh, ...this.shapes.map((s) => s.mesh));
  }

  /** Draws one packet at the origin, for an icon. */
  sample(kind: MalwareKind): void {
    const k = kind === 'worm' ? 0.17 : 0; // centered on its length, not its head
    const m = { kind, x: Math.sin(0.9) * k, y: Math.cos(0.9) * k, ox: 0, oy: 0, dir: 0, hp: 1, maxHp: 1, slow: 0, amp: 1, friendly: kind === 'packet', disguised: false, ttl: 1, ttl0: 1, scan: 0 } as unknown as Malware;
    const p = this.get(m), none = { mark() {}, line() {}, glow() {} } as unknown as Batch; p.shown = 1; p.seed = 0.31; p.spin = 0.5; p.yaw = 0.9; this.lit = 1.7;
    this.one(m, p, 0, 0.3, null as unknown as ShotFx, none); for (const s of this.shapes) s.flush();
    p.pos.set(0, FLY, 0);
  }

  private get(m: Malware): P {
    let p = this.state.get(m);
    if (!p) { const at = () => new THREE.Vector3(m.x + m.ox, FLY, m.y + m.oy + this.lean); this.state.set(m, (p = { pos: at(), at: at(), ground: at().setY(0), shells: 0, pop: 0, hurt: 0, spin: Math.random() * 6, seed: Math.random(), yaw: Math.atan2(DX[m.dir], DY[m.dir]), jam: 0, open: 0, lag: 0, burst: 0, burstIn: 0.1, reroll: 0, cuts: [0, 0.2, 0.4, 0.6, 0.8, 1], off: [0, 0, 0, 0, 0], tail: [], shown: 0, mask: 0, size: 0, heat: 0, col: new THREE.Color() })); }
    return p;
  }
  /** Where a packet is drawn: its persistent position vector (towers track packets by it). */
  at(m: Malware): THREE.Vector3 { return this.get(m).pos; }

  /** The spot on the board it's over (range and fields go by this). */
  ground(m: Malware): THREE.Vector3 { return this.get(m).ground; }

  hit(m: Malware, dmg: number): void { const p = this.state.get(m); if (p) p.hurt = Math.min(1, p.hurt + 0.25 + dmg / m.maxHp); }
  /** The disguise coming off. */
  unmask(m: Malware, fx: ShotFx): void { const p = this.get(m); p.mask = 1; fx.shards(p.pos, 9, 1.1, 0.02, OURS, 1.6); }

  shatter(m: Malware, fx: ShotFx, b: Batch): void {
    const p = this.get(m), big = m.kind === 'trojan', at = p.pos.clone();
    const c = p.col.clone();
    fx.shards(at, big ? 26 : 8, big ? 2.2 : 1.5, big ? 0.03 : 0.02, c, 1.7); if (big) fx.shards(at, 12, 1.6, 0.028, RAMP[3], 1.6);
    const s = big ? 0.7 : 0.34, z = at.z - this.lean;
    fx.add(big ? 0.45 : 0.28, (_, k) => { b.mark(at.x, z, 0.06 + s * (1 - (1 - k) ** 3), 0.1, MARK.ring, c, 1.0 * (1 - k) ** 2, 0.03); b.glow(at, s * 1.5 * (1 - 0.4 * k), c, 1.1 * (1 - k) ** 2.5); });
  }

  update(sim: Sim, dt: number, t: number, fx: ShotFx, b: Batch): void {
    this.u.uT.value = t;
    const live = new Set(sim.malware);
    for (const m of this.state.keys()) if (!live.has(m)) this.state.delete(m);
    const list = [...sim.malware].sort((a, c) => a.y - c.y); // far ones first
    for (const m of list) this.one(m, this.get(m), dt, t, fx, b);
    for (const s of this.shapes) s.flush();
    this.shadow.flush();
  }

  private one(m: Malware, p: P, dt: number, t: number, fx: ShotFx, b: Batch): void {
    const ice = m.friendly || m.disguised, form = STAGES[ice ? 'packet' : m.kind], full = ice ? 1 : MALWARE[m.kind].layers, bobs = Math.sin(t * 2.6 + p.seed * 20) * 0.02;
    p.shown = Math.min(1, p.shown + dt * 4);
    p.ground.set(m.x + m.ox, 0, m.y + m.oy); p.at.set(p.ground.x, FLY + bobs, p.ground.z + this.lean);
    // the layers it has left decide its form; losing one throws that layer off in its own color
    const want = ice ? 1 : Math.max(1, Math.ceil((m.hp / m.maxHp) * full - 1e-6)), was = p.shells;
    if (was && want < was) { fx.shards(m.kind === 'worm' ? p.tail[was - 2] ?? p.pos : p.pos, m.kind === 'trojan' ? 12 : 5, 1.4, form[was - 1].size * 0.13, p.col, 1.6); p.pop = 1; }
    p.shells = want;
    const L = form[Math.min(want, form.length) - 1], ease = p.size ? 1 - Math.exp(-dt * 13) : 1;
    p.size += (L.size - p.size) * ease; p.heat += (L.heat - p.heat) * ease;
    p.pop = Math.max(0, p.pop - dt * 4); p.hurt = Math.max(0, p.hurt - dt * 2.2); p.mask = Math.max(0, p.mask - dt * 1.4);

    // jammed and exposed
    const jam = m.slow > 0, ex = (p.open += ((m.amp > 1 ? 1 : 0) - p.open) * Math.min(1, dt * 4));
    p.jam += ((jam ? 1 : 0) - p.jam) * Math.min(1, dt * 5);
    p.lag *= Math.exp(-dt * 3.2);
    p.burstIn -= dt; p.burst -= dt;
    if (p.burstIn <= 0) {
      p.burst = 0.14 + Math.random() * 0.2 + 0.08 * ex; p.burstIn = p.burst + (0.3 + Math.random() * 0.7) * (1 - 0.5 * ex); p.reroll = 0;
      if (p.jam > 0.4) p.lag = (0.1 + Math.random() * 0.06) * (1 + 0.3 * ex);
    }
    const torn = p.jam > 0.4, inBurst = torn && p.burst > 0;
    if (torn && (p.reroll -= dt) <= 0) {
      p.reroll = inBurst ? 0.07 + Math.random() * 0.05 : 0.12 + Math.random() * 0.16;
      const c = [-1, 2]; for (let k = 1; k < SLICES; k++) c.push(0.12 + Math.random() * 0.76);
      p.cuts = c.sort((x, y) => x - y);
      p.off = p.off.map(() => { const d = Math.random() < 0.5 ? -1 : 1; return inBurst ? (Math.random() < 0.35 - 0.15 * ex ? 0 : d * (0.03 + Math.random() * 0.07) * (1 + 0.6 * ex)) : Math.random() < 0.5 - 0.2 * ex ? 0 : d * (0.014 + Math.random() * 0.022) * (1 + 0.5 * ex); });
    }
    const lag = p.lag * p.jam;
    p.pos.copy(p.at); p.pos.x -= DX[m.dir] * lag; p.pos.z -= DY[m.dir] * lag;
    if (ex > 0.02) { p.pos.x += Math.sin(t * 31 + p.seed * 40) * Math.sin(t * 13) * 0.012 * ex; p.pos.y += Math.sin(t * 27 + p.seed * 60) * 0.007 * ex; }

    // attitude: worms and spyware point where they're going, Trojans turn over slowly, friendlies ride level
    const runs = !ice && m.kind !== 'trojan', layer = this.shapes[L.shape];
    let yaw = p.spin + t * 0.45, tilt = 0.42 + 0.12 * Math.sin(t * 0.8 + p.seed * 9);
    if (runs) { if (dt > 0) { let d = Math.atan2(DX[m.dir], DY[m.dir]) - p.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.yaw += d * Math.min(1, dt * 14); } yaw = p.yaw; tilt = m.kind === 'spyware' ? 0.06 * Math.sin(t * 9 + p.seed * 20) : 0; }
    if (ice) { yaw = 0; tilt = 0.12 * Math.sin(t * 0.9 + p.seed * 9); }

    const late = m.friendly ? Math.min(1, Math.max(0, m.ttl / m.ttl0)) : 1, h0 = Math.min(3, Math.floor(p.heat)), hk = p.heat - h0, mix = (a: number[]) => a[h0] + (a[h0 + 1] - a[h0]) * hk;
    const c = p.col; if (ice) c.copy(OURS); else c.copy(RAMP[h0]).lerp(RAMP[h0 + 1], hk); if (p.mask > 0) c.lerp(OURS, p.mask * 0.6);
    if (m.friendly) c.multiplyScalar(0.5 + 0.5 * Math.min(1, late * 2.5));
    const size = p.size * p.shown * (1 + 0.14 * p.pop), half = size * 1.2;
    const put = (to: Layer, at: THREE.Vector3, r: number, y: number, col: THREE.Color, body: number, edge: number, alpha: number, seam: number, lo: number, hi: number, dx: number, open: number) =>
      to.push(at.x, at.y, at.z, r, y, tilt, r * 1.2, col.r, col.g, col.b, p.seed, body, edge, seam, alpha, lo, hi, dx, open);
    const lum = (ice ? 1.5 : mix(BODY)) * this.lit + 0.35 * p.hurt, rim = (ice ? 1.3 : mix(EDGE)) * this.lit ** 2;
    // a worm drags the rest of itself behind it, one segment per layer
    const links = runs && m.kind === 'worm' ? want - 1 : 0, gap = p.size * 1.32;
    let ahead = p.at, dir = yaw;
    for (let k = 0; k < links; k++) {
      const q = (p.tail[k] ??= new THREE.Vector3(ahead.x - Math.sin(dir) * gap, ahead.y, ahead.z - Math.cos(dir) * gap));
      _q.copy(ahead).sub(q).setY(0); const d = _q.length(); if (d > 1e-4) { dir = Math.atan2(_q.x, _q.z); q.copy(ahead).addScaledVector(_q, -gap / d); }
      q.y = FLY + Math.sin(t * 6 + p.seed * 20 - k * 1.1) * 0.012; ahead = q; TURN[k] = dir;
    }
    const body = (lo: number, hi: number, dx: number) => {
      if (ex > 0.05 && !ice) put(layer, p.pos, size * 0.68, yaw, RAMP[0], 1.7, 0.4, 1, 0, lo, hi, dx, 0); // the core, seen through the gaps
      put(layer, p.pos, size, yaw, c, lum, rim, 1, m.disguised ? 2 : m.friendly ? 1 : 0, lo, hi, dx, ice ? 0 : ex * 0.5);
      for (let k = 0; k < links; k++) { _p.copy(p.tail[k]).add(p.pos).sub(p.at); put(this.shapes[S.bead], _p, size * (0.92 - 0.12 * k), TURN[k], c, lum * 0.92, rim, 1, 0, lo, hi, dx, ex * 0.5); }
    };
    if (torn) for (let k = 0; k < SLICES; k++) body(p.cuts[k], p.cuts[k + 1], p.off[k]); else body(-9, 9, 0);
    if (p.jam > 0.05) { // the color channels come apart; in a snap the aqua one stays where the packet should be
      const s = inBurst ? 0.055 : 0.028;
      _p.copy(p.at); _p.x += s; put(layer, _p, size * 1.05, yaw, AQUA, 0, (inBurst ? 0.9 : 0.45 + 2.4 * lag) * p.jam, 0, 0, -9, 9, 0, 0);
      _p.copy(p.pos); _p.x -= s; put(layer, _p, size * 1.05, yaw, HOT, 0, (inBurst ? 0.8 : 0.4) * p.jam, 0, 0, -9, 9, 0, 0);
    }
    const gx = p.pos.x, gz = p.pos.z - this.lean; // the board under it, as seen
    this.shadow.push(gx + 0.03, 0.02, gz + this.lean * 0.6, half * 1.25, 0.8 * p.shown);
    b.mark(gx, gz, half * 1.9, 1, MARK.disc, c, (ice ? 0.2 : p.heat > 3 ? 0.5 : 0.18) * p.shown, 0.021);

    if (m.kind === 'spyware' && !ice) { // light drawn off it as it runs
      _p.copy(p.pos); _q.copy(p.pos); _q.x -= DX[m.dir] * 0.5; _q.z -= DY[m.dir] * 0.5;
      b.line(_p, _q, 0.028, c, 0.7 * p.shown, 1.4, 0.003);
    }
    if (m.friendly && late < 0.6) b.mark(gx, gz, 0.25, late / 0.6, MARK.arc, OURS, 1.6, 0.03, 0); // its deadline, once that starts to matter
    if (m.disguised && m.scan > 0) b.mark(gx, gz, 0.25, 0.1, MARK.band, ROLE.dmg, 0.5, 0.03);
  }
}
/** Headings of the worm segments being drawn. */
const TURN = [0, 0, 0, 0];
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
