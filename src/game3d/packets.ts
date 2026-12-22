/**
 * Everything travelling the route. Floating packets whose health is their layers: each hit strips a shell, so they
 * shrink and run hotter until the last one shatters. No health bars.
 *
 *   worm      a small octahedron, in swarms
 *   spyware   a thin dart lying along its path, trailing light
 *   trojan    a heavy cube, many shells; disguised, it is a friendly packet with a hairline red seam
 *   packet    a calm ice-blue cube: the player's own traffic
 *
 * Jammed traffic is torn: its body is cut into horizontal slices that jump sideways and re-cut, its color channels come
 * apart, and in bursts it snaps back along the route and rubber-bands forward. Traffic in an amplifying field is exposed:
 * its plates split apart and jitter so the core shows. All of it is motion; the light never flashes.
 *
 * One draw call per shape. Slicing is done per instance in the shader.
 */
import * as THREE from 'three';
import { DX, DY } from '../game/board';
import type { Malware, Sim } from '../game/sim';
import type { MalwareKind } from '../game/types';
import { ROLE } from '../render3d/kit';
import { Layer, MARK, type Batch } from '../render3d/batch';
import type { ShotFx } from '../render3d/shots';

const HOT = ROLE.hot, ICE = ROLE.ice, EMBER = new THREE.Color('#ffd9a8'), AQUA = new THREE.Color('#00e4ff');
const FLY = 0.27;
const SLICES = 5;

interface Look { layers: number; size: number; shape: number }
/** Shape 0 octahedron, 1 dart, 2 cube. */
const LOOK: Record<MalwareKind, Look> = {
  worm: { layers: 2, size: 0.17, shape: 0 }, spyware: { layers: 2, size: 0.2, shape: 1 }, trojan: { layers: 4, size: 0.215, shape: 2 }, packet: { layers: 2, size: 0.135, shape: 2 },
};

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
  }`.replace('varying float vSc;', 'varying float vSc; varying vec2 vCut;');
const FS = /* glsl */`
  varying vec3 vE; varying vec3 vN; varying vec4 vC; varying vec4 vK; varying float vY; varying vec3 vO; varying float vSc; varying vec2 vCut;
  uniform vec3 uHot;
  void main() {
    if (vY < vCut.x || vY > vCut.y) discard;
    vec3 n = normalize(vN); float l = 0.3 + 0.7 * max(dot(n, normalize(vec3(-0.45, 0.8, 0.4))), 0.0);
    float raw = min(vE.x, min(vE.y, vE.z)), w = min(fwidth(raw), 0.5), d = max(raw, 0.0); // clamped: multisampling reads past the edge of tiny triangles
    float edge = 1.0 - smoothstep(0.045, 0.045 + w * 1.4, d), halo = exp(-d * 9.0);
    vec3 col = vC.rgb * (vK.x * l + (edge + halo * 0.3) * vK.y);
    float a = clamp(vK.w + edge * 0.55 * step(0.01, vK.w), 0.0, 1.0);
    float s = abs(vO.y) , sw = fwidth(vO.y);           // the seam round its middle: a friendly packet's is dark, a disguised Trojan's is a hairline of red
    float seam = 1.0 - smoothstep(0.03, 0.03 + sw * 1.2, s);
    if (vK.z > 0.0) col = mix(col, vK.z > 1.5 ? uHot * 1.5 : vC.rgb * 0.12, seam * 0.9);
    gl_FragColor = vec4(col, a);
  }`;

interface P {
  pos: THREE.Vector3; at: THREE.Vector3; shells: number; pop: number; hurt: number; spin: number; seed: number; yaw: number;
  jam: number; open: number; lag: number; burst: number; burstIn: number; reroll: number; cuts: number[]; off: number[]; trail: THREE.Vector3[]; shown: number;
  mask: number;
}

export class Packets {
  readonly group = new THREE.Group();
  readonly state = new Map<Malware, P>();
  private shapes: Layer[];
  private shadow: Layer;
  private u = { uT: { value: 0 }, uHot: { value: HOT.clone() } };

  constructor() {
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const dart = new THREE.OctahedronGeometry(1, 0); dart.scale(0.42, 0.34, 1.15);
    const layout: [string, number][] = [['iP', 3], ['iS', 4], ['iC', 4], ['iK', 4], ['iG', 4]];
    this.shapes = [new THREE.OctahedronGeometry(1, 0), dart, new THREE.BoxGeometry(1.5, 1.5, 1.5)].map((g) => new Layer(edged(g), layout, 1600, mat, 5));
    const disc = new THREE.PlaneGeometry(1, 1); disc.rotateX(-Math.PI / 2);
    this.shadow = new Layer(disc, [['iP', 3], ['iR', 2]], 260, new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      vertexShader: 'attribute vec3 iP; attribute vec2 iR; varying vec2 vU; varying float vA; void main() { vU = uv * 2.0 - 1.0; vA = iR.y; gl_Position = projectionMatrix * viewMatrix * vec4(iP + position * iR.x * 2.0, 1.0); }',
      fragmentShader: 'varying vec2 vU; varying float vA; void main() { float r = 1.0 - min(1.0, length(vU)); gl_FragColor = vec4(0.0, 0.0, 0.0, vA * r * r * 1.4); }' }), 3);
    this.group.add(this.shadow.mesh, ...this.shapes.map((s) => s.mesh));
  }

  /** Draws one packet at the origin, for an icon. */
  sample(kind: MalwareKind): void {
    const m = { kind, x: 0, y: 0, ox: 0, oy: 0, dir: 0, hp: 1, maxHp: 1, slow: 0, amp: 1, friendly: kind === 'packet', disguised: false, ttl: 1, ttl0: 1, scan: 0 } as unknown as Malware;
    const p = this.get(m), none = { mark() {}, line() {}, glow() {} } as unknown as Batch; p.shown = 1; p.seed = 0.31; p.spin = 0.5;
    this.one(m, p, 0, 0.3, null as unknown as ShotFx, none); for (const s of this.shapes) s.flush();
    p.pos.set(0, FLY, 0);
  }

  private look(m: Malware): Look { return m.disguised ? LOOK.packet : LOOK[m.kind]; }
  private get(m: Malware): P {
    let p = this.state.get(m);
    if (!p) this.state.set(m, (p = { pos: new THREE.Vector3(m.x + m.ox, FLY, m.y + m.oy), at: new THREE.Vector3(m.x + m.ox, FLY, m.y + m.oy), shells: 0, pop: 0, hurt: 0, spin: Math.random() * 6, seed: Math.random(), yaw: 0, jam: 0, open: 0, lag: 0, burst: 0, burstIn: 0.1, reroll: 0, cuts: [0, 0.2, 0.4, 0.6, 0.8, 1], off: [0, 0, 0, 0, 0], trail: [], shown: 0, mask: 0 }));
    return p;
  }
  /** Where a packet is drawn: its persistent position vector (towers track packets by it). */
  at(m: Malware): THREE.Vector3 { return this.get(m).pos; }

  hit(m: Malware, dmg: number): void { const p = this.state.get(m); if (p) p.hurt = Math.min(1, p.hurt + 0.25 + dmg / m.maxHp); }
  /** The disguise coming off. */
  unmask(m: Malware, fx: ShotFx): void { const p = this.get(m); p.mask = 1; fx.shards(p.pos, 9, 1.1, 0.02, ICE, 1.1); }

  shatter(m: Malware, fx: ShotFx, b: Batch): void {
    const p = this.get(m), big = m.kind === 'trojan', at = p.pos.clone();
    fx.shards(at, big ? 26 : 8, big ? 2.2 : 1.5, big ? 0.03 : 0.02, HOT, 1.7); fx.shards(at, big ? 10 : 3, 1.2, 0.016, EMBER, 2);
    const s = big ? 0.7 : 0.34;
    fx.add(big ? 0.45 : 0.28, (_, k) => { b.mark(at.x, at.z, 0.06 + s * (1 - (1 - k) ** 3), 0.1, MARK.ring, HOT, 1.1 * (1 - k) ** 2, 0.03); b.glow(at, s * 1.5 * (1 - 0.4 * k), EMBER, 1.2 * (1 - k) ** 2.5); });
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
    const L = this.look(m), ice = m.friendly || m.disguised, bobs = Math.sin(t * 2.6 + p.seed * 20) * 0.02;
    p.shown = Math.min(1, p.shown + dt * 4);
    p.at.set(m.x + m.ox, FLY + bobs, m.y + m.oy);
    // how much shell it has left
    const want = ice ? L.layers : Math.max(1, Math.ceil((m.hp / m.maxHp) * L.layers - 1e-6));
    if (p.shells && want < p.shells) { fx.shards(p.pos, m.kind === 'trojan' ? 9 : 4, 1.3, L.size * 0.11, HOT, 1.6); p.pop = 1; }
    p.shells = want;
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

    // attitude: darts point where they're going, the rest tumble slowly, friendlies ride level
    const layer = this.shapes[L.shape];
    let yaw = p.spin + t * (m.kind === 'trojan' ? 0.7 : 1.5), tilt = L.shape === 0 ? 0.25 * Math.sin(t * 1.7 + p.seed * 9) : 0;
    if (L.shape === 1) { const g = Math.atan2(DX[m.dir], DY[m.dir]); let d = g - p.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.yaw += d * Math.min(1, dt * 14); yaw = p.yaw; tilt = 0.06 * Math.sin(t * 9 + p.seed * 20); }
    if (ice) { yaw = Math.PI / 4 + 0.25 * Math.sin(t * 0.9 + p.seed * 9); tilt = 0; }
    else if (m.kind === 'trojan') tilt = 0.35 + 0.2 * Math.sin(t * 0.9 + p.seed * 9);

    const f = p.shells / L.layers, heat = ice ? 0 : 1 - f;
    const late = m.friendly ? Math.min(1, Math.max(0, m.ttl / m.ttl0)) : 1;
    const grow = p.shown * (1 + 0.22 * p.pop), core = L.size * (ice ? 0.62 : 0.4) * grow, step = ice ? L.size * 0.38 : (L.size * 0.6) / L.layers;
    const c = _c.copy(ice ? ICE : HOT).lerp(EMBER, heat * 0.6); if (p.mask > 0) c.lerp(ICE, p.mask * 0.7);
    if (m.friendly) c.multiplyScalar(0.55 + 0.45 * Math.min(1, late * 2.5));
    const half = (core + step * p.shells) * (L.shape === 2 ? 1.05 : L.shape === 1 ? 0.5 : 1) * 1.15;
    const put = (at: THREE.Vector3, size: number, col: THREE.Color, body: number, edge: number, alpha: number, seam: number, lo: number, hi: number, dx: number, open: number) =>
      layer.push(at.x, at.y, at.z, size, yaw, tilt, half, col.r, col.g, col.b, p.seed, body, edge, seam, alpha, lo, hi, dx, open);
    const body = (lo: number, hi: number, dx: number) => {
      put(p.pos, core, c, ice ? 0.85 : 1.5 + heat * 0.9 + p.hurt * 0.5, ice ? 0.9 : 1.3, 1, m.disguised ? 2 : m.friendly ? 1 : 0, lo, hi, dx, 0);
      for (let k = 1; k <= (ice ? 1 : p.shells); k++) put(p.pos, (core + step * k) * (1 + 0.05 * p.hurt), c, (ice ? 0.1 : 0.2) + p.hurt * 0.15, (k === p.shells || ice ? (ice ? 0.75 : 1.15) : 0.4) + p.hurt * 0.5, ice ? 0.06 : 0.14, 0, lo, hi, dx, ex * 0.5);
    };
    if (torn) for (let k = 0; k < SLICES; k++) body(p.cuts[k], p.cuts[k + 1], p.off[k]); else body(-9, 9, 0);
    if (p.jam > 0.05) { // the color channels come apart; in a snap the aqua one stays where the packet should be
      const s = inBurst ? 0.055 : 0.028, out = (core + step * p.shells) * 1.03;
      _p.copy(p.at); _p.x += s; put(_p, out, AQUA, 0, (inBurst ? 0.9 : 0.45 + 2.4 * lag) * p.jam, 0, 0, -9, 9, 0, 0);
      _p.copy(p.pos); _p.x -= s; put(_p, out, HOT, 0, (inBurst ? 0.8 : 0.4) * p.jam, 0, 0, -9, 9, 0, 0);
    }
    this.shadow.push(p.pos.x + 0.03, 0.02, p.pos.z + 0.05, half * 1.25, 0.75 * p.shown);
    b.mark(p.pos.x, p.pos.z, half * 2.1, 1, MARK.disc, c, (ice ? 0.13 : 0.26) * p.shown, 0.021);

    if (m.kind === 'spyware') { // light drawn off it as it runs
      _p.copy(p.pos); _q.copy(p.pos); _q.x -= DX[m.dir] * 0.42; _q.z -= DY[m.dir] * 0.42;
      b.line(_p, _q, 0.028, HOT, 0.8 * p.shown, 1.4, 0.003);
    }
    if (m.friendly && late < 0.6) b.mark(p.pos.x, p.pos.z, 0.25, late / 0.6, MARK.arc, ICE, 0.8, 0.03, 0); // its deadline, once that starts to matter
    if (m.disguised && m.scan > 0) b.mark(p.pos.x, p.pos.z, 0.25, 0.1, MARK.band, ROLE.dmg, 0.5, 0.03);
  }
}
const _c = new THREE.Color(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
