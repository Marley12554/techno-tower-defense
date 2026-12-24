/**
 * Everything travelling the route. Solid armored bodies on one ladder of six tiers (`tierOf`): maroon > dark red > red >
 * orange > yellow-orange > pale yellow. Each tier lost strips a piece of its structure, shrinks it and moves its color
 * down. No health bars.
 *
 *   worm      a chain of segments, one per tier; armored with a back ridge at IV
 *   spyware   a bug: a round body on legs; the shell comes off first, then the legs
 *   dropper   a bolted carrier: horns, then corner blocks, then plates come off until only the core is left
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
import type { Malware, Sim } from '../game/sim';
import type { MalwareKind } from '../game/types';
import { ROLE } from '../render3d/kit';
import { Layer, MARK, type Batch } from '../render3d/batch';
import type { ShotFx } from '../render3d/shots';

const HOT = ROLE.hot, AQUA = new THREE.Color('#00e4ff');
/** How high packets float above the board. */
export const FLY = 0.27;
const SLICES = 5;

/** The ramp, tier I to VI. */
const RAMP = ['#ffdc86', '#ffab24', '#ff6410', '#e6170c', '#86040c', '#480312'].map((c) => new THREE.Color(c));
/** How brightly each tier's edges are drawn against its body. Kept low: a hot outline makes a solid body read as a wireframe. */
const EDGE = [0.15, 0.2, 0.28, 0.4, 0.8, 1.7], BODY = [1.15, 1.1, 1.05, 1.0, 1.05, 1.25];

const S = { seg: 0, head: 1, segA: 2, headA: 3, bug1: 4, bug2: 5, bug3: 6, bug4: 7, core: 8, stone: 9, block: 10, plated: 11, bolted: 12, horned: 13 } as const;
interface Stage { shape: number; size: number }
/** What each kind looks like at tier I, II, III... */
const STAGES: Record<MalwareKind, Stage[]> = {
  worm: [{ shape: S.head, size: 0.115 }, { shape: S.head, size: 0.125 }, { shape: S.head, size: 0.138 }, { shape: S.headA, size: 0.142 }],
  spyware: [{ shape: S.bug1, size: 0.125 }, { shape: S.bug2, size: 0.145 }, { shape: S.bug3, size: 0.16 }, { shape: S.bug4, size: 0.175 }],
  dropper: [{ shape: S.core, size: 0.14 }, { shape: S.stone, size: 0.185 }, { shape: S.block, size: 0.235 }, { shape: S.plated, size: 0.275 }, { shape: S.bolted, size: 0.31 }, { shape: S.horned, size: 0.335 }],
};

const bare = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k); return q; };
function shapes(): THREE.BufferGeometry[] {
  const Y = new THREE.Vector3(0, 1, 0), all = (...g: THREE.BufferGeometry[]) => mergeGeometries(g);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => bare(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const along = (g: THREE.BufferGeometry, z = 0) => bare(g.rotateX(Math.PI / 2).translate(0, 0, z)); // +Y becomes the way it's heading
  /** A spike or strut from one point toward another. */
  const rod = (a: number[], b: number[], r0: number, r1: number, n = 4) => {
    const A = new THREE.Vector3(...(a as [number, number, number])), d = new THREE.Vector3(...(b as [number, number, number])).sub(A), l = d.length();
    return bare(new THREE.CylinderGeometry(r1, r0, l, n).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize())).translate(A.x, A.y, A.z));
  };
  const signs = [-1, 1], corners = signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x, y, z])));

  const seg = () => along(new THREE.CylinderGeometry(0.8, 0.95, 1.05, 6)), jaws = signs.map((x) => rod([x * 0.5, 0, 0.6], [x * 0.3, 0, 1.45], 0.24, 0.05));
  const head = () => all(along(new THREE.CylinderGeometry(0.66, 1.02, 1.2, 6)), ...jaws);
  const ridge = (z: number) => [along(new THREE.CylinderGeometry(1.2, 1.2, 0.42, 6), z), rod([0, 0.95, z], [0, 1.75, z - 0.45], 0.3, 0.02), ...signs.map((x) => rod([x * 0.95, 0.15, z], [x * 1.65, 0.3, z - 0.4], 0.26, 0.02))];

  const body = () => { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(0.92, 0.72, 1.05); return bare(g); }, eye = along(new THREE.CylinderGeometry(0.3, 0.44, 0.4, 6), 1.02);
  const legs = (zs: number[]) => zs.flatMap((z) => signs.flatMap((x) => { const k = [x * 1.55, 0.5, z * 1.5]; return [rod([x * 0.6, 0.05, z * 0.7], k, 0.17, 0.14), rod(k, [x * 2.0, -0.75, z * 2.0], 0.14, 0.04)]; }));
  const shell = () => { const g = new THREE.CylinderGeometry(0.55, 1.08, 0.5, 6); g.rotateY(Math.PI / 6); g.scale(1, 1, 1.15); return bare(g.translate(0, 0.52, -0.12)); };

  const cut: THREE.Vector3[] = corners.flatMap(([x, y, z]) => [new THREE.Vector3(x * 0.55, y * 0.9, z * 0.9), new THREE.Vector3(x * 0.9, y * 0.55, z * 0.9), new THREE.Vector3(x * 0.9, y * 0.9, z * 0.55)]);
  const plates = () => [box(1.4, 1.4, 1.4, 0, 0, 0), ...signs.flatMap((s) => [box(0.26, 1.06, 1.06, s * 0.78, 0, 0), box(1.06, 0.26, 1.06, 0, s * 0.78, 0), box(1.06, 1.06, 0.26, 0, 0, s * 0.78)])];
  const blocks = () => corners.map(([x, y, z]) => box(0.48, 0.48, 0.48, x * 0.68, y * 0.68, z * 0.68));
  const horns = () => corners.map(([x, y, z]) => rod([x * 0.8, y * 0.8, z * 0.8], [x * 1.28, y * 1.28, z * 1.28], 0.26, 0.02));
  return [
    seg(), head(), all(seg(), ...ridge(0)), all(head(), ...ridge(-0.25)),
    all(body(), eye), all(body(), eye, ...legs([-0.7, 0.7])), all(body(), eye, ...legs([-0.85, 0, 0.85])),
    all(body(), eye, ...legs([-0.85, 0, 0.85]), shell(), rod([0, 0.7, 0.1], [0, 1.45, -0.35], 0.26, 0.02), rod([0, 0.65, -0.5], [0, 1.2, -1.0], 0.22, 0.02)),
    new THREE.IcosahedronGeometry(1, 0), new THREE.DodecahedronGeometry(1, 0), new ConvexGeometry(cut),
    all(...plates()), all(...plates(), ...blocks()), all(...plates(), ...blocks(), ...horns()),
  ].map((g) => edged(bare(g)));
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
  uniform float uT; varying vec3 vE; varying vec3 vN; varying vec4 vC; varying vec4 vK; varying float vY; varying vec2 vCut;
  float h(float a) { return fract(sin(a * 12.9898) * 43758.5453); }
  vec3 spin(vec3 p, float y, float x) { float c = cos(x), s = sin(x); p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); c = cos(y); s = sin(y); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
  void main() {                                       // iS: size, yaw, tilt, half height; iK: body, edge, -, alpha; iG: slice lo, hi, shift, exposed
    vec3 q = position;
    float r = h(aF * 3.7 + iC.a * 17.0), j = h(aF + floor(uT * 14.0 + r * 5.0) * 1.31 + iC.a);
    q += normal * iG.w * (0.22 + 0.55 * r + 0.16 * j);
    vec3 p = spin(q * iS.x, iS.y, iS.z); vE = aE;
    vN = normalize(spin(normal, iS.y, iS.z)); vC = iC; vK = iK;
    vY = p.y / iS.w * 0.5 + 0.5;
    if (iG.w > 0.01) vY = clamp(vY, 0.0, 1.0);
    p.x += iG.z; vec3 w = iP + p;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    vCut = iG.xy;
  }`;
const FS = /* glsl */`
  varying vec3 vE; varying vec3 vN; varying vec4 vC; varying vec4 vK; varying float vY; varying vec2 vCut;
  void main() {
    if (vY < vCut.x || vY > vCut.y) discard;
    vec3 n = normalize(vN); float d0 = max(dot(n, normalize(vec3(-0.45, 0.8, 0.4))), 0.0), l = 0.22 + 0.78 * d0;
    float raw = min(vE.x, min(vE.y, vE.z)), w = min(fwidth(raw), 0.5), d = max(raw, 0.0); // clamped: multisampling reads past the edge of tiny triangles
    float edge = 1.0 - smoothstep(0.03, 0.03 + w * 1.4, d);
    if (vK.w < 0.01 && edge < 0.2) discard;           // a split-off color channel is only its outline
    vec3 col = vC.rgb * (vK.x * l + edge * vK.y) + vC.rgb * vK.x * 0.35 * d0 * d0 * d0 * d0;
    float a = vK.w;
    gl_FragColor = vec4(col, a);
  }`;

interface P {
  pos: THREE.Vector3; at: THREE.Vector3; shells: number; pop: number; hurt: number; spin: number; seed: number; yaw: number;
  jam: number; open: number; lag: number; burst: number; burstIn: number; reroll: number; cuts: number[]; off: number[]; shown: number;
  size: number; heat: number; ground: THREE.Vector3; tail: THREE.Vector3[]; col: THREE.Color;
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
  private u = { uT: { value: 0 } };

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

  /** Lets go of its graphics memory. */
  free(): void { for (const l of [this.shadow, ...this.shapes]) { l.mesh.geometry.dispose(); (l.mesh.material as THREE.Material).dispose(); } }

  /** Draws one hostile at the origin, for an icon. Returns how much room it needs. */
  sample(kind: MalwareKind, tier: number): number {
    const k = kind === 'worm' ? (tier - 1) * 0.09 : 0; // centered on its length, not its head
    const m = { kind, x: Math.sin(0.9) * k, y: Math.cos(0.9) * k, ox: 0, oy: 0, dir: 0, hp: 1, maxHp: 1, tier, slow: 0, amp: 1 } as unknown as Malware;
    const p = this.get(m), none = { mark() {}, line() {}, glow() {} } as unknown as Batch; p.shown = 1; p.seed = 0.31; p.spin = 0.5; p.yaw = 0.9; this.lit = tier > 4 ? 1.7 : 0.94;
    this.one(m, p, 0, 0.3, null as unknown as ShotFx, none); for (const s of this.shapes) s.flush();
    p.pos.set(0, FLY, 0);
    return kind === 'worm' ? 0.17 + tier * 0.055 : STAGES[kind][tier - 1].size * (kind === 'spyware' ? (tier > 1 ? 2 : 1.3) : 1.55);
  }

  private get(m: Malware): P {
    let p = this.state.get(m);
    if (!p) { const at = () => new THREE.Vector3(m.x + m.ox, FLY, m.y + m.oy + this.lean); this.state.set(m, (p = { pos: at(), at: at(), ground: at().setY(0), shells: 0, pop: 0, hurt: 0, spin: Math.random() * 6, seed: Math.random(), yaw: Math.atan2(DX[m.dir], DY[m.dir]), jam: 0, open: 0, lag: 0, burst: 0, burstIn: 0.1, reroll: 0, cuts: [0, 0.2, 0.4, 0.6, 0.8, 1], off: [0, 0, 0, 0, 0], tail: [], shown: 0, size: 0, heat: 0, col: new THREE.Color() })); }
    return p;
  }
  /** Where a packet is drawn: its persistent position vector (towers track packets by it). */
  at(m: Malware): THREE.Vector3 { return this.get(m).pos; }

  /** The spot on the board it's over (range and fields go by this). */
  ground(m: Malware): THREE.Vector3 { return this.get(m).ground; }

  hit(m: Malware, dmg: number): void { const p = this.state.get(m); if (p) p.hurt = Math.min(1, p.hurt + 0.25 + dmg / m.maxHp); }
  shatter(m: Malware, fx: ShotFx, b: Batch): void {
    const p = this.get(m), big = m.kind === 'dropper', at = p.pos.clone();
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
    const form = STAGES[m.kind], bobs = Math.sin(t * 2.6 + p.seed * 20) * 0.02;
    p.shown = Math.min(1, p.shown + dt * 4);
    p.ground.set(m.x + m.ox, 0, m.y + m.oy); p.at.set(p.ground.x, FLY + bobs, p.ground.z + this.lean);
    // its tier decides its form; losing one throws a piece off in its own color
    const want = Math.max(1, Math.ceil((m.hp / m.maxHp) * m.tier - 1e-6)), was = p.shells;
    if (was && want < was) { fx.shards(m.kind === 'worm' ? p.tail[was - 2] ?? p.pos : p.pos, m.kind === 'dropper' ? 14 : 6, 1.4, form[was - 1].size * 0.13, p.col, 1.6); p.pop = 1; }
    p.shells = want;
    const L = form[Math.min(want, form.length) - 1], ease = p.size ? 1 - Math.exp(-dt * 13) : 1;
    p.size += (L.size - p.size) * ease; p.heat += (want - 1 - p.heat) * ease;
    p.pop = Math.max(0, p.pop - dt * 4); p.hurt = Math.max(0, p.hurt - dt * 2.2);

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

    // attitude: worms and spyware point where they're going, Droppers turn over slowly
    const runs = m.kind !== 'dropper', layer = this.shapes[L.shape];
    let yaw = p.spin + t * 0.45, tilt = 0.42 + 0.12 * Math.sin(t * 0.8 + p.seed * 9);
    if (runs) { if (dt > 0) { let d = Math.atan2(DX[m.dir], DY[m.dir]) - p.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.yaw += d * Math.min(1, dt * 14); } yaw = p.yaw; tilt = m.kind === 'spyware' ? 0.06 * Math.sin(t * 9 + p.seed * 20) : 0; }

    const h0 = Math.min(4, Math.floor(p.heat)), hk = p.heat - h0, mix = (a: number[]) => a[h0] + (a[h0 + 1] - a[h0]) * hk;
    const c = p.col; c.copy(RAMP[h0]).lerp(RAMP[h0 + 1], hk);
    const size = p.size * p.shown * (1 + 0.14 * p.pop), half = size * 1.2;
    const put = (to: Layer, at: THREE.Vector3, r: number, y: number, col: THREE.Color, body: number, edge: number, alpha: number, seam: number, lo: number, hi: number, dx: number, open: number) =>
      to.push(at.x, at.y, at.z, r, y, tilt, r * 1.2, col.r, col.g, col.b, p.seed, body, edge, seam, alpha, lo, hi, dx, open);
    const lum = mix(BODY) * this.lit + 0.35 * p.hurt, rim = mix(EDGE) * this.lit ** 2;
    // a worm drags the rest of itself behind it, one segment per tier
    const links = runs && m.kind === 'worm' ? want - 1 : 0, gap = p.size * 1.08;
    let ahead = p.at, dir = yaw;
    for (let k = 0; k < links; k++) {
      const q = (p.tail[k] ??= new THREE.Vector3(ahead.x - Math.sin(dir) * gap, ahead.y, ahead.z - Math.cos(dir) * gap));
      _q.copy(ahead).sub(q).setY(0); const d = _q.length(); if (d > 1e-4) { dir = Math.atan2(_q.x, _q.z); q.copy(ahead).addScaledVector(_q, -gap / d); }
      q.y = FLY + Math.sin(t * 6 + p.seed * 20 - k * 1.1) * 0.012; ahead = q; TURN[k] = dir;
    }
    const body = (lo: number, hi: number, dx: number) => {
      if (ex > 0.05) put(layer, p.pos, size * 0.86, yaw, RAMP[0], 0.95, 0, 1, 0, lo, hi, dx, 0); // what's under the plates: solid too, so the gaps never look hollow
      put(layer, p.pos, size, yaw, c, lum, rim, 1, 0, lo, hi, dx, ex * 0.38);
      for (let k = 0; k < links; k++) { _p.copy(p.tail[k]).add(p.pos).sub(p.at); put(this.shapes[want > 3 ? S.segA : S.seg], _p, size * (0.92 - 0.12 * k), TURN[k], c, lum * 0.92, rim, 1, 0, lo, hi, dx, ex * 0.38); }
    };
    if (torn) for (let k = 0; k < SLICES; k++) body(p.cuts[k], p.cuts[k + 1], p.off[k]); else body(-9, 9, 0);
    if (p.jam > 0.05) { // the color channels come apart; in a snap the aqua one stays where the packet should be
      const s = inBurst ? 0.055 : 0.028;
      _p.copy(p.at); _p.x += s; put(layer, _p, size * 1.05, yaw, AQUA, 0, (inBurst ? 0.6 : 0.25 + 1.6 * lag) * p.jam, 0, 0, -9, 9, 0, 0);
      _p.copy(p.pos); _p.x -= s; put(layer, _p, size * 1.05, yaw, HOT, 0, (inBurst ? 0.55 : 0.22) * p.jam, 0, 0, -9, 9, 0, 0);
    }
    const gx = p.pos.x, gz = p.pos.z - this.lean; // the board under it, as seen
    this.shadow.push(gx + 0.03, 0.02, gz + this.lean * 0.6, half * 1.25, 0.8 * p.shown);
    b.mark(gx, gz, half * 1.9, 1, MARK.disc, c, (p.heat > 3.5 ? 0.42 : 0.18) * p.shown, 0.021);

    if (m.kind === 'spyware') { // light drawn off it as it runs
      _p.copy(p.pos); _q.copy(p.pos); _q.x -= DX[m.dir] * 0.5; _q.z -= DY[m.dir] * 0.5;
      b.line(_p, _q, 0.028, c, 0.7 * p.shown, 1.4, 0.003);
    }
  }
}
/** Headings of the worm segments being drawn. */
const TURN = [0, 0, 0, 0];
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
