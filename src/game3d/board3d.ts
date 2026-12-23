/**
 * The network the map is: the grid slab, racks and switches, ingress nodes, the Core, and the route.
 * World units are cells; a board position (x, y) sits at world (x, 0, y).
 */
import { mergeStatic } from '../render3d/merge';
import * as THREE from 'three';
import { BLOCK, CAP, type Board } from '../game/board';
import { GEN, ROLE, at, box, cyl, glow, prism } from '../render3d/kit';
import { MARK, type Batch } from '../render3d/batch';

const PPC = 72; // ground texture pixels per cell
const PALE = new THREE.MeshStandardMaterial({ color: '#aeb8c3', metalness: 0.15, roughness: 0.5 });
const ICE = ROLE.ice, HOT = ROLE.hot;

/** Route line in world space with its running length, corners rounded. */
interface Path { pts: THREE.Vector2[]; at: number[]; len: number }

function routePath(b: Board, cells: number[]): Path {
  const raw = cells.map((c) => new THREE.Vector2(b.cx(c) + 0.5, b.cy(c) + 0.5));
  // it comes out of the ingress node at the board's edge
  const pts: THREE.Vector2[] = [];
  const R = 0.3;
  raw.forEach((p, i) => {
    const a = raw[i - 1], z = raw[i + 1];
    if (!a || !z || (a.x === p.x && p.x === z.x) || (a.y === p.y && p.y === z.y)) { pts.push(p); return; }
    const u = a.clone().sub(p).setLength(R).add(p), v = z.clone().sub(p).setLength(R).add(p);
    for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(new THREE.Vector2((1 - t) ** 2 * u.x + 2 * t * (1 - t) * p.x + t * t * v.x, (1 - t) ** 2 * u.y + 2 * t * (1 - t) * p.y + t * t * v.y)); }
  });
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return { pts, at, len: at[at.length - 1] };
}

/** A flat ribbon along a path: uv.x = distance along it, uv.y = -1..1 across. */
function ribbon(paths: Path[], w: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], len: number[] = [], idx: number[] = [];
  for (const P of paths) {
    const n0 = pos.length / 3;
    P.pts.forEach((p, i) => {
      const a = P.pts[Math.max(0, i - 1)], b = P.pts[Math.min(P.pts.length - 1, i + 1)], d = b.clone().sub(a).normalize();
      pos.push(p.x - d.y * w, y, p.y + d.x * w, p.x + d.y * w, y, p.y - d.x * w);
      uv.push(P.at[i], 1, P.at[i], -1); len.push(P.len, P.len);
      if (i) { const k = n0 + i * 2; idx.push(k - 2, k, k - 1, k, k + 1, k - 1); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aLen', new THREE.Float32BufferAttribute(len, 1));
  g.setIndex(idx);
  return g;
}

function label(text: string, w: number, color: string, size = 44, align: CanvasTextAlign = 'center'): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  g.font = `600 ${size}px "IBM Plex Mono", monospace`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
  (g as unknown as { letterSpacing: string }).letterSpacing = '4px';
  g.fillText(text, align === 'center' ? 256 : 4, 34);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2;
  return m;
}

export class Board3D {
  readonly root = new THREE.Group();
  private ground: THREE.CanvasTexture;
  private g2: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private flow: THREE.Mesh | null = null;
  private flowMat: THREE.ShaderMaterial;
  private prev: THREE.Mesh | null = null;
  private prevMat: THREE.ShaderMaterial;
  private prevKey = '';
  private routeKey = '';
  private paths: Path[] = [];
  /** 0-1: how far the newest route has drawn itself in. */
  private reveal = 1;
  private gates: { mat: THREE.MeshStandardMaterial; x: number; z: number; hot: number }[] = [];
  private core!: { heart: THREE.Mesh; heartMat: THREE.MeshStandardMaterial; rings: THREE.Mesh[]; ringMat: THREE.MeshStandardMaterial; trim: THREE.MeshStandardMaterial; segs: THREE.MeshStandardMaterial[]; x: number; z: number };
  private hurt = 0;
  private fed = 0;
  coreX = 0; coreZ = 0;

  constructor(readonly b: Board) {
    const W = b.cols, H = b.rows;
    this.base = document.createElement('canvas'); this.base.width = W * PPC; this.base.height = H * PPC;
    this.drawBase();
    const c = document.createElement('canvas'); c.width = this.base.width; c.height = this.base.height;
    this.g2 = c.getContext('2d')!;
    this.ground = new THREE.CanvasTexture(c); this.ground.colorSpace = THREE.SRGBColorSpace; this.ground.anisotropy = 8;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: this.ground, metalness: 0.15, roughness: 0.62 }));
    top.rotation.x = -Math.PI / 2; top.position.set(W / 2, 0, H / 2); top.receiveShadow = true;
    this.root.add(top);
    // the chassis under it, running out past the screen on every side: panels, fading into the dark with distance
    const floor = document.createElement('canvas'); floor.width = floor.height = 256; const f = floor.getContext('2d')!;
    f.fillStyle = '#1a1f26'; f.fillRect(0, 0, 256, 256); f.fillStyle = '#0b0e12'; f.fillRect(0, 0, 256, 3); f.fillRect(0, 0, 3, 256); f.fillStyle = '#29313a'; f.fillRect(3, 3, 253, 2); f.fillRect(3, 3, 2, 253);
    f.strokeStyle = '#242c35'; f.lineWidth = 3; for (const [y, k] of [[70, 40], [92, 62], [114, 84]]) { f.beginPath(); f.moveTo(5, y); f.lineTo(120 - k, y); f.lineTo(200 - k, y + 80); f.lineTo(200 - k, 256); f.stroke(); }
    const fm = new THREE.CanvasTexture(floor); fm.colorSpace = THREE.SRGBColorSpace; fm.wrapS = fm.wrapT = THREE.RepeatWrapping; fm.repeat.set(20, 20); fm.anisotropy = 8;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: fm, color: '#8a8a8a', metalness: 0.1, roughness: 0.85 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(W / 2, -0.42, H / 2); apron.receiveShadow = true; this.root.add(apron);
    // the slab it's machined into: a rim standing just proud of the board, and a front face
    const rim = new THREE.MeshStandardMaterial({ color: '#2e3135', metalness: 0.5, roughness: 0.4 });
    const slab = new THREE.MeshStandardMaterial({ color: '#3a4149', metalness: 0.2, roughness: 0.6 });
    const add = (m: THREE.Mesh, x: number, y: number, z: number) => { at(m, x, y, z, this.root); m.castShadow = false; };
    add(box(W + 0.5, 0.36, H + 0.5, slab, 0.03), W / 2, -0.37, H / 2);
    for (const z of [-0.125, H + 0.125]) add(box(W + 0.5, 0.06, 0.25, rim, 0.02), W / 2, -0.03, z);
    for (const x of [-0.125, W + 0.125]) add(box(0.25, 0.06, H, rim, 0.02), x, -0.03, H / 2);
    // coordinates on the edges
    for (let x = 0; x < W; x += 1) { const l = label(String.fromCharCode(65 + x), 1.7, '#5c6875', 40); at(l, x + 0.5, 0.034, H + 0.13, this.root); }
    for (let y = 0; y < H; y += 1) { const l = label(String(y + 1).padStart(2, '0'), 1.7, '#5c6875', 40); at(l, W + 0.125, 0.034, y + 0.5, this.root); }

    this.infrastructure();
    b.spawns.forEach((s, i) => this.ingress(b.cx(s), b.cy(s), i));
    this.makeCore();

    const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    const vs = /* glsl */`attribute float aLen; varying vec2 vUv, vP; varying float vLen; void main() { vUv = uv; vLen = aLen; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
    // the live route: a thin red trace in the channel, with packets of light streaming to the Core
    this.flowMat = new THREE.ShaderMaterial({ ...common, uniforms: { uT: { value: 0 }, uReveal: { value: 1 }, uBusy: { value: 0 }, uDim: { value: 1 }, uC: { value: HOT.clone() }, uIce: { value: ICE.clone().multiplyScalar(0.8) }, uCore: { value: new THREE.Vector2() }, uWon: { value: -1 } }, vertexShader: vs, fragmentShader: /* glsl */`
      uniform float uT, uReveal, uBusy, uDim, uWon; uniform vec3 uC, uIce; uniform vec2 uCore; varying vec2 vUv, vP; varying float vLen;
      void main() {
        float d = vUv.x, head = uReveal * (vLen + 1.0);
        if (d > head) discard;
        float w = fwidth(vUv.y), a = abs(vUv.y);
        float line = 1.0 - smoothstep(0.05, 0.05 + w * 1.5, a);
        float glow = exp(-a * a * 9.0) * 0.16;
        float f = fract(d / 1.5 - uT * 0.75);                               // one packet every 1.5 cells, moving toward the Core
        float pk = smoothstep(0.72, 0.97, f) * (1.0 - smoothstep(0.97, 1.0, f));
        float body = 1.0 - smoothstep(0.075, 0.075 + w * 1.5, a);
        float front = exp(-(head - d) * 2.2) * step(uReveal, 0.999);
        float e = line * (0.62 + 0.25 * uBusy) + glow + pk * (body * 1.5 + glow * 2.0) + front * (line * 3.0 + glow * 4.0);
        gl_FragColor = vec4(mix(uIce, uC, smoothstep(uWon - 0.6, uWon, distance(vP, uCore))) * e * uDim, 1.0);  // won: the wave out of the Core takes the red with it
      }` });
    // where the route would go instead: pale chevrons, only where it differs, so it can't be mistaken for a second route
    this.prevMat = new THREE.ShaderMaterial({ ...common, uniforms: { uT: { value: 0 }, uC: { value: ICE.clone() } }, vertexShader: vs, fragmentShader: /* glsl */`
      uniform float uT; uniform vec3 uC; varying vec2 vUv; varying float vLen;
      void main() {
        float a = abs(vUv.y), f = fract((vUv.x + a * 0.14) / 0.34 - uT * 1.1), w = fwidth(vUv.x / 0.34) + 0.02;
        float ch = smoothstep(0.0, w, f) * (1.0 - smoothstep(0.3, 0.3 + w, f)) * (1.0 - smoothstep(0.8, 0.9, a));
        float rail = smoothstep(0.86, 0.92, a) * (1.0 - smoothstep(0.96, 1.0, a));
        gl_FragColor = vec4(uC * (ch * 0.5 + rail * 0.35), 1.0);
      }` });
  }

  /** The bare grid, drawn once: tiles with a machined joint between them, a node at each crossing. */
  private drawBase(): void {
    const { b } = this, g = this.base.getContext('2d')!, S = PPC, W = b.cols * S, H = b.rows * S;
    g.fillStyle = '#12161c'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) {
      const k = ((x * 7 + y * 13) % 5) / 5;
      g.fillStyle = (x + y) % 2 ? `rgb(${27 + k * 2},${29 + k * 2},${31 + k * 2})` : `rgb(${23 + k * 2},${25 + k * 2},${27 + k * 2})`;
      g.fillRect(x * S + 1.5, y * S + 1.5, S - 3, S - 3);
      g.fillStyle = 'rgba(190,215,240,0.055)'; g.fillRect(x * S + 1.5, y * S + 1.5, S - 3, 1.5);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x * S + 1.5, y * S + S - 3, S - 3, 1.5);
    }
    for (let y = 1; y < b.rows; y++) for (let x = 1; x < b.cols; x++) { g.fillStyle = '#454b52'; g.fillRect(x * S - 2, y * S - 2, 4, 4); g.fillStyle = '#0c0f13'; g.fillRect(x * S - 1, y * S - 1, 2, 2); }
    // the DMZ round the racks and the Core's isolated subnet: hatched ground
    const hatch = (x0: number, y0: number, x1: number, y1: number, col: string) => {
      g.save(); g.beginPath(); g.rect(x0 * S, y0 * S, (x1 - x0) * S, (y1 - y0) * S); g.clip();
      g.strokeStyle = col; g.lineWidth = 2; for (let q = -H; q < W + H; q += 14) { g.beginPath(); g.moveTo(q, 0); g.lineTo(q + H, H); g.stroke(); }
      g.restore(); g.strokeStyle = col; g.lineWidth = 2; g.strokeRect(x0 * S + 3, y0 * S + 3, (x1 - x0) * S - 6, (y1 - y0) * S - 6);
    };
    const cx = b.core.map((c) => b.cx(c)), cy = b.core.map((c) => b.cy(c));
    hatch(Math.min(...cx) - 0.0, Math.min(...cy), Math.max(...cx) + 1, Math.max(...cy) + 1, 'rgba(207,230,255,0.10)');
  }

  /** Redraws the ground with the channel cut for the current routes. */
  private carve(): void {
    const g = this.g2, S = PPC;
    g.drawImage(this.base, 0, 0);
    g.lineJoin = 'round'; g.lineCap = 'butt';
    const trace = () => { g.beginPath(); for (const P of this.paths) P.pts.forEach((p, i) => (i ? g.lineTo(p.x * S, p.y * S) : g.moveTo((p.x - 0.5) * S, p.y * S))); };
    const pass = (w: number, col: string, dy = 0) => { g.save(); g.translate(0, dy); g.strokeStyle = col; g.lineWidth = w * S; trace(); g.stroke(); g.restore(); };
    pass(0.72, '#05070a'); pass(0.7, '#474b4f'); pass(0.66, '#1c1e20'); // machined lip
    pass(0.6, '#010203'); // the wall in shadow
    pass(0.56, '#090b0e', S * 0.022); // the channel's floor, set lower
    this.ground.needsUpdate = true;
  }

  setRoutes(routes: number[][]): void {
    const key = routes.map((r) => r.join()).join('|');
    if (key === this.routeKey) return;
    this.routeKey = key;
    this.paths = routes.map((r) => routePath(this.b, r));
    this.carve();
    const geo = ribbon(this.paths, 0.26, 0.012);
    if (this.flow) { this.flow.geometry.dispose(); this.flow.geometry = geo; } else { this.flow = new THREE.Mesh(geo, this.flowMat); this.flow.renderOrder = 3; this.flow.frustumCulled = false; this.root.add(this.flow); }
    this.reveal = 0.001;
  }

  /** Whether these routes are different from the ones drawn. */
  differs(routes: number[][]): boolean { return routes.map((r) => r.join()).join('|') !== this.routeKey; }
  /** How tall the scenery on a cell is. */
  heightAt(x: number, y: number): number { const c = this.b.terrain[this.b.idx(x, y)]; return c === BLOCK ? 0.55 : c === CAP ? 0.3 : 0; }

  /** Shows where the route would run instead (only the cells that differ). Null hides it. */
  preview(routes: number[][] | null, now: number[][]): void {
    const cur = new Set(now.flat()), key = routes ? routes.map((r) => r.join()).join('|') : '';
    if (key === this.prevKey) return;
    this.prevKey = key;
    if (this.prev) { this.root.remove(this.prev); this.prev.geometry.dispose(); this.prev = null; }
    if (!routes || key === this.routeKey) return;
    const runs: Path[] = [], seen = new Set<string>();
    for (const r of routes) {
      let i = 0;
      while (i < r.length) {
        if (cur.has(r[i])) { i++; continue; }
        let j = i; while (j < r.length && !cur.has(r[j])) j++;
        const seg = r.slice(Math.max(0, i - 1), Math.min(r.length, j + 1)), k = seg.join();
        if (!seen.has(k)) { seen.add(k); runs.push(routePath(this.b, seg)); }
        i = j;
      }
    }
    if (!runs.length) return;
    this.prev = new THREE.Mesh(ribbon(runs, 0.2, 0.016), this.prevMat); this.prev.renderOrder = 4; this.prev.frustumCulled = false; this.root.add(this.prev);
  }

  /* ------------------------------------------------------------ equipment */

  /** Racks are scenery: matte and darker than the defenses, so towers stay the brightest things built on the board. */
  private static readonly RACK = new THREE.MeshStandardMaterial({ color: '#1a1d21', metalness: 0.25, roughness: 0.62 });
  private static readonly RACK_TOP = new THREE.MeshStandardMaterial({ color: '#202429', metalness: 0.25, roughness: 0.58 });
  private infrastructure(): void {
    const { b } = this, blocks: [number, number][] = [], caps: [number, number][] = [], infra = new THREE.Group(); this.root.add(infra);
    b.terrain.forEach((c, i) => { if (c === BLOCK) blocks.push([b.cx(i), b.cy(i)]); else if (c === CAP) caps.push([b.cx(i), b.cy(i)]); });
    const lamp = glow(ICE, 0.9), dim = glow(new THREE.Color('#5f86ab'), 0.55);
    const isB = (x: number, y: number) => blocks.some((p) => p[0] === x && p[1] === y);
    for (const [x, y] of blocks) {
      // racks: a sealed unit per cell, closed up against its neighbours, vented top, lit slots on the front
      const w = 0.94, g = new THREE.Group(); g.position.set(x + 0.5, 0, y + 0.5); infra.add(g);
      const jx = isB(x + 1, y) ? 0.03 : 0, h = 0.4 + (((x * 5 + y * 3) % 3) * 0.05);
      at(box(w + jx, 0.06, w, GEN.gunmetalDark, 0.01), 0, 0, 0, g);
      at(box(w - 0.06, h, w - 0.06, Board3D.RACK, 0.02), 0, 0.05, 0, g);
      at(box(w - 0.16, 0.02, w - 0.16, Board3D.RACK_TOP, 0.008), 0, h + 0.05, 0, g);
      for (let k = 0; k < 4; k++) at(box(w - 0.3, 0.012, 0.05, GEN.rubber, 0.004), 0, h + 0.066, -0.24 + k * 0.16, g);
      for (let k = 0; k < 3; k++) {
        at(box(w - 0.2, 0.07, 0.012, GEN.gunmetalDark, 0.004), 0, 0.11 + k * 0.1, w / 2 - 0.028, g);
        const lit = (x * 3 + y * 5 + k) % 4;
        at(box(0.09 + lit * 0.05, 0.016, 0.01, k === 1 ? lamp : dim, 0.003), -0.2 + lit * 0.04, 0.135 + k * 0.1, w / 2 - 0.02, g);
      }
    }
    for (const [x, y] of caps) {
      // switches: a low unit with a row of ports
      const g = new THREE.Group(); g.position.set(x + 0.5, 0, y + 0.5); infra.add(g);
      at(prism(8, 0.44, 0.05, GEN.gunmetalDark), 0, 0, 0, g);
      at(prism(8, 0.38, 0.2, GEN.gunmetal), 0, 0.05, 0, g);
      at(prism(8, 0.3, 0.03, GEN.armor), 0, 0.25, 0, g);
      at(cyl(0.14, 0.03, GEN.gunmetalDark, 20), 0, 0.27, 0, g); at(cyl(0.09, 0.02, lamp, 20), 0, 0.295, 0, g);
      for (let k = 0; k < 4; k++) at(box(0.05, 0.05, 0.02, k % 2 ? dim : lamp, 0.004), -0.105 + k * 0.07, 0.1, 0.345, g);
    }
    mergeStatic(infra);
  }

  /** Where traffic comes in from outside: a gate over the edge of the board, its throat lit red. */
  private ingress(cx: number, cy: number, i: number): void {
    const g = new THREE.Group(); g.position.set(cx + 0.02, 0, cy + 0.5); this.root.add(g);
    const mat = glow(HOT, 1.5);
    this.gates.push({ mat, x: cx + 0.3, z: cy + 0.5, hot: 0 });
    for (const s of [-1, 1]) {
      at(box(0.34, 0.42, 0.16, GEN.gunmetal, 0.02), 0, 0, s * 0.38, g);
      at(box(0.38, 0.05, 0.2, GEN.trim, 0.012), 0, 0, s * 0.38, g);
      at(box(0.02, 0.3, 0.03, mat, 0.004), 0.17, 0.08, s * 0.33, g);
    }
    at(box(0.4, 0.11, 0.94, GEN.armor, 0.025), 0, 0.42, 0, g);
    at(box(0.03, 0.03, 0.62, mat, 0.006), 0.19, 0.46, 0, g);
    at(box(0.24, 0.02, 0.5, GEN.gunmetalDark, 0.006), 0, 0.53, 0, g);
    at(box(0.02, 0.4, 0.6, GEN.rubber, 0.004), -0.14, 0.02, 0, g);
    const l = label(`WAN-${i + 1}`, 1.7, '#ff8a86', 38); at(l, cx + 0.62, 0.02, cy + (cy > 0 && cy < this.b.rows / 2 ? -0.02 : 1.03), this.root);
  }

  /** The Core: the server everything here protects. Integrity reads off the ring of cells round its heart. */
  private makeCore(): void {
    const { b } = this, xs = b.core.map((c) => b.cx(c)), ys = b.core.map((c) => b.cy(c));
    const x = (Math.min(...xs) + Math.max(...xs) + 1) / 2, z = (Math.min(...ys) + Math.max(...ys) + 1) / 2;
    this.coreX = x; this.coreZ = z;
    const g = new THREE.Group(); g.position.set(x, 0, z); this.root.add(g);
    const trim = glow(ICE, 1.3), heartMat = glow(ICE, 2.6), ringMat = glow(ICE, 1.6);
    const chamf = (s: number, h: number, m: THREE.Material, cut = 0.24) => {
      const q = s / 2, c = cut * s, sh = new THREE.Shape([[-q + c, -q], [q - c, -q], [q, -q + c], [q, q - c], [q - c, q], [-q + c, q], [-q, q - c], [-q, -q + c]].map(([a, d]) => new THREE.Vector2(a, d)));
      const e = new THREE.ExtrudeGeometry(sh, { depth: h - 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 }); e.rotateX(-Math.PI / 2); e.translate(0, 0.01, 0);
      const me = new THREE.Mesh(e, m); me.castShadow = me.receiveShadow = true; return me;
    };
    at(chamf(1.92, 0.1, GEN.gunmetalDark), 0, 0, 0, g); at(chamf(1.84, 0.014, trim), 0, 0.1, 0, g); at(chamf(1.8, 0.1, GEN.gunmetal), 0, 0.106, 0, g);
    at(chamf(1.42, 0.14, PALE), 0, 0.2, 0, g); at(chamf(1.3, 0.016, trim), 0, 0.34, 0, g); at(chamf(1.24, 0.06, GEN.gunmetalDark), 0, 0.34, 0, g);
    // four armored server blades standing round the heart, cards lit between them
    const segs: THREE.MeshStandardMaterial[] = [];
    for (let k = 0; k < 4; k++) {
      const p = new THREE.Group(); p.rotation.y = Math.PI / 4 + (k * Math.PI) / 2; g.add(p);
      at(box(0.34, 0.62, 0.17, PALE, 0.025), 0, 0.38, 0.52, p);
      at(box(0.26, 0.7, 0.09, GEN.armor, 0.018), 0, 0.38, 0.49, p);
      at(box(0.2, 0.02, 0.11, GEN.trim, 0.005), 0, 1.08, 0.49, p);
      for (let q = 0; q < 5; q++) { const m = glow(ICE, 1.3); segs.push(m); at(box(0.2, 0.05, 0.012, m, 0.004), 0, 0.46 + q * 0.09, 0.606, p); }
      at(box(0.03, 0.5, 0.03, trim, 0.005), 0, 0.42, 0.4, p);
    }
    const heart = at(new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), heartMat), 0, 0.86, 0, g);
    at(cyl(0.2, 0.1, GEN.gunmetal, 8, 0.12), 0, 0.4, 0, g); at(cyl(0.05, 0.12, trim, 12, 0.03), 0, 0.5, 0, g);
    const rings = [0.29, 0.36].map((r, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 40), ringMat); m.rotation.x = Math.PI / 2 + i * 0.4; return at(m, 0, 0.86, 0, g); });
    this.core = { heart, heartMat, rings, ringMat, trim, segs, x, z };
    const l = label('CORE · DC-01', 2.2, '#b9d3ee', 40); at(l, x, 0.02, z + 1.16, this.root);
  }

  /** The port that just let something in. */
  spawn(port: number): void { const g = this.gates[port]; if (g) g.hot = 1; }
  hitCore(): void { this.hurt = 1; }
  feedCore(): void { this.fed = 1; }
  /** The victory wave has cleared everything within `r` of the Core. */
  win(r: number): void { const U = this.flowMat.uniforms; U.uCore.value.set(this.coreX, this.coreZ); U.uWon.value = r; for (const g of this.gates) if (Math.hypot(g.x - this.coreX, g.z - this.coreZ) < r) g.mat.emissive.copy(ICE); }

  update(dt: number, t: number, o: { busy: boolean; integrity: number; dimRoute: boolean }, fx: Batch): void {
    this.reveal = Math.min(1, this.reveal + dt * 1.5);
    const U = this.flowMat.uniforms;
    U.uT.value = t; U.uReveal.value = this.reveal; U.uBusy.value += ((o.busy ? 1 : 0) - U.uBusy.value) * Math.min(1, dt * 2);
    U.uDim.value += ((o.dimRoute ? 0.35 : 1) - U.uDim.value) * Math.min(1, dt * 8);
    this.prevMat.uniforms.uT.value = t;
    for (const g of this.gates) {
      g.hot = Math.max(0, g.hot - dt * 1.8);
      g.mat.emissiveIntensity = 1.0 + 0.35 * U.uBusy.value + g.hot * 0.9;
      fx.mark(g.x + 0.15, g.z, 0.95, 1, MARK.disc, g.mat.emissive, 0.12 + 0.12 * U.uBusy.value + g.hot * 0.1, 0.014);
    }
    // the Core: calm and bright when whole; as it's breached its cells go dark and what's left burns red
    const c = this.core, low = 1 - o.integrity;
    this.hurt = Math.max(0, this.hurt - dt * 1.1); this.fed = Math.max(0, this.fed - dt * 1.6);
    const red = Math.min(1, this.hurt * 1.2 + (low > 0.65 ? 0.45 + 0.25 * Math.sin(t * 4) : 0));
    c.heart.rotation.y = t * 0.8; c.heart.position.y = 0.86 + Math.sin(t * 1.3) * 0.02 + this.hurt * 0.04 * Math.sin(t * 40);
    c.heart.scale.setScalar(1 + this.fed * 0.16 - this.hurt * 0.12);
    c.rings[0].rotation.z = t * 0.5; c.rings[1].rotation.set(Math.PI / 2 + 0.4 * Math.sin(t * 0.4), 0.4 * Math.cos(t * 0.4), -t * 0.35);
    for (const m of [c.heartMat, c.ringMat, c.trim]) m.emissive.copy(ICE).lerp(HOT, red);
    c.heartMat.emissiveIntensity = 2.0 + 0.3 * Math.sin(t * 1.8) + this.fed * 1.2;
    c.trim.emissiveIntensity = 1.1 + this.fed * 0.8; c.ringMat.emissiveIntensity = 1.3 + this.fed;
    const alive = o.integrity * c.segs.length;
    c.segs.forEach((m, i) => { const k = i % 5 * 4 + ((i / 5) | 0), a = Math.min(1, Math.max(0, alive - k)); m.emissive.copy(a > 0 ? ICE : HOT); m.emissiveIntensity = a > 0 ? 0.3 + 1.1 * a : 0.16 + this.hurt * 0.9; });
    fx.mark(c.x, c.z, 1.9, 1, MARK.disc, c.heartMat.emissive, 0.16 + this.fed * 0.15 + this.hurt * 0.25, 0.013);
    if (this.hurt > 0) fx.mark(c.x, c.z, 0.9 + (1 - this.hurt) * 1.5, 0.06, MARK.ring, HOT, 1.2 * this.hurt ** 2, 0.03);
    if (this.fed > 0) fx.mark(c.x, c.z, 0.95 + (1 - this.fed) * 0.5, 0.04, MARK.ring, ICE, 0.6 * this.fed ** 2, 0.03);
  }

  dispose(): void {
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const t = (m.material as THREE.MeshBasicMaterial | undefined)?.map; if (t) t.dispose(); });
  }
}
