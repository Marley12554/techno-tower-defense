/**
 * The game's 3D view. Reads the simulation, drains its events into effects, and never changes it.
 *
 * Fixed orthographic camera, tilted so the grid stays readable and the machines keep their volume. The towers are the Tower Lab's
 * own models, told by the simulation where to aim and when to fire.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { PlacementCheck, Malware, Sim, SimEvent, Tower } from '../game/sim';
import type { MalwareKind, TowerKind, TowerStats } from '../game/types';
import { MALWARE, TOWERS } from '../game/data';
import { ROLE } from '../render3d/kit';
import { JAMMER_COL } from '../render3d/jammer';
import { Batch, MARK, frame as boxFrame } from '../render3d/batch';
import { ShotFx } from '../render3d/shots';
import type { Tower3D } from '../render3d/core';
import type { Blockout } from '../render3d/blockouts';
import type { Sound } from '../ui/audio';
import { Board3D } from './board3d';
import { FLY, Packets } from './packets';
import { Tokens } from './tokens';
import { MODELS, buildModel, freeModel, hologram, modelKey, prepareModel } from './models';
import { computeLayout, type Layout } from './layout';

export interface Ghost { kind: TowerKind; x: number; y: number; cell: [number, number] | null; check: PlacementCheck | null }
export interface View { selected: Tower | null; preview: TowerStats | null; hoverTower: Tower | null; hoverCell: [number, number] | null; hoverPacket: Malware | null; ghost: Ghost | null;
  /** A defense is in the player's hand, over the board or not yet. */
  carrying?: TowerKind | null }

const ELEV = THREE.MathUtils.degToRad(50);
/** The victory: seconds of slow motion, when the Core lets go, and the notes the defenses answer with. */
const SLOW = 0.55, BLAST = 1.15, SCALE = [1, 1.122, 1.26, 1.5, 1.682, 2, 2.245, 2.52, 3];
interface Finale { t: number; lit: Set<Tower>; out: boolean }
/** The title's towers (`HeroDirector`), at their top tiers. */
export const HERO_CAST = ['i4', 'r2', 'j4', 'c2'].map((k) => modelKey(({ i: 'inspector', r: 'sandbox', j: 'jammer', c: 'sandbox' } as const)[k[0] as 'i'], k[0] === 'r' || k[0] === 'c' ? ['s2', k[0] + '1', k] : ['', '', k]));
export const COLOR: Record<TowerKind, THREE.Color> = { inspector: ROLE.dmg, jammer: JAMMER_COL, sandbox: ROLE.area };
const ICE = ROLE.ice, HOT = ROLE.hot;

/** The models are a little smaller than a tile; this makes them fill it. First tiers have narrower bases, so they're drawn larger. */
const FIT = 1.17;
const fitOf = (key: string): number => (key === 'jammer1' ? 1.28 : key.endsWith('1') && key.length > 2 ? 1.38 : FIT);

/** Pixels drawn per CSS pixel: the most, and the least when frames are slow. */
const SHARP = (): number => Math.min(2.5, devicePixelRatio || 1), BLURRY = 1.6;

interface TView { t: Tower; key: string; model: Tower3D; fired: boolean; age: number; up: number; far: THREE.Vector3 | null }

export class Renderer {
  L: Layout;
  now = 0;
  sound: Sound | null = null;
  readonly tokens: Tokens;
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private sun: THREE.DirectionalLight;
  private board: Board3D | null = null;
  private packets = new Packets();
  private batch = new Batch();
  private shots = new ShotFx(this.batch);
  private towers = new Map<Tower, TView>();
  private ghosts = new Map<TowerKind, ReturnType<typeof hologram>>();
  private gone: { model: Tower3D; t: number }[] = [];
  private frameNo = 0;
  /** How much has gone off in the last moments; blasts dim each other. */
  private flash = 0;
  private ratio = 2;
  /** Entry zoom: 1 = far in, 0 = the play view. */
  private intro = 0;
  private center: [number, number] = [9, 5];
  /** Menus: the board alone, no room kept for the console. */
  wide = false;
  /** Title: a low, close camera on one spot (world x, z), `rows` of board tall, the spot at `at` of the screen's width. */
  hero: { x: number; z: number; rows: number; at: number; elev: number } | null = null;
  /** The canvas changed size on screen since the last layout. */
  private stale = false;
  private icons = new Map<string, string>();
  private atmo: HTMLElement;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' }));
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; gl.localClippingEnabled = true;
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false; gl.info.autoReset = false;
    this.scene.background = new THREE.Color('#15191f'); // tone mapping takes it down to the UI's base
    this.lights();
    this.sun = this.scene.getObjectByName('sun') as THREE.DirectionalLight;
    this.scene.add(this.packets.group, this.batch.group);
    this.ratio = SHARP();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(gl, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.32, 0.95);
    // Bloom blurs across the whole picture, so one bad pixel (NaN, infinite, or such a pixel filtered into a huge number) would take the board with it: drop them here.
    // Tested on the bits, because GPU compilers may optimize isnan() away.
    const hp = this.bloom.materialHighPassFilter as THREE.ShaderMaterial, tap = 'vec4 texel = texture2D( tDiffuse, vUv );';
    if (!hp.fragmentShader.includes(tap)) console.warn('bloom guard not applied');
    hp.fragmentShader = hp.fragmentShader.replace(tap, `${tap}
      uvec3 bits = floatBitsToUint( texel.rgb ) & 0x7f800000u;
      if ( any( equal( bits, uvec3( 0x7f800000u ) ) ) || any( greaterThan( texel.rgb, vec3( 1000.0 ) ) ) ) texel = vec4( 0.0 );`);
    this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    const over = document.createElement('canvas'); over.id = 'over'; canvas.after(over);
    this.tokens = new Tokens(over);
    this.atmo = document.createElement('div'); this.atmo.id = 'atmo'; over.after(this.atmo);
    this.L = computeLayout(18, 10, ELEV, false, canvas);
    const stale = () => { this.stale = true; };
    new ResizeObserver(stale).observe(canvas); window.addEventListener('orientationchange', stale);
  }

  private lights(): void {
    const s = this.scene, env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 v; void main(){ float t = smoothstep(-0.35, 0.95, v.y); gl_FragColor = vec4(mix(vec3(0.0033, 0.0043, 0.0056), vec3(0.347, 0.491, 0.624), t * t), 1.0); }' })));
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.1, 3.3), side: THREE.DoubleSide })); panel.position.set(-6, 9, 4); panel.lookAt(0, 0, 0); env.add(panel);
    const pm = new THREE.PMREMGenerator(this.gl); s.environment = pm.fromScene(env, 0.05).texture; s.environmentIntensity = 0.8; pm.dispose();
    s.add(new THREE.HemisphereLight('#b8cbe0', '#0a0c10', 0.45));
    const key = new THREE.DirectionalLight('#f4f7ff', 3.0); key.name = 'sun'; key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.015; key.shadow.radius = 3;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight('#8fb4ff', 1.5); rim.position.set(4, 5, -9); s.add(rim);
  }

  /* --------------------------------------------------------------- layout */

  resize(sim: Sim): void {
    this.stale = false;
    const b = sim.board;
    if (!this.board || this.board.b !== b) this.load(sim);
    const L = (this.L = computeLayout(b.cols, b.rows, ELEV, this.wide, this.canvas));
    this.center = [b.cols / 2, b.rows / 2];
    this.size();
    this.tokens.resize(L.w, L.h);
    const S = this.sun, w = b.cols / 2 + 1.2; S.target.position.set(this.center[0], 0, this.center[1]); S.position.set(this.center[0] - 6, 11, this.center[1] + 6); S.target.updateMatrixWorld();
    Object.assign(S.shadow.camera, { left: -w, right: w, top: w * 0.75, bottom: -w * 0.75, near: 1, far: 30 }); S.shadow.camera.updateProjectionMatrix();
    this.gl.shadowMap.needsUpdate = true;
  }
  /** Asks for a new canvas size. Resizing a canvas wipes it, so it waits for the next draw: never between a frame and the screen. */
  private size(): void { this.resized = true; this.place(0, 0); }
  private resized = false;
  private applySize(): void {
    this.resized = false;
    const L = this.L;
    this.gl.setPixelRatio(this.ratio); this.gl.setSize(L.w, L.h, false);
    this.composer.setPixelRatio(this.ratio); this.composer.setSize(L.w, L.h);
    this.bloom.setSize((L.w * this.ratio) / 2, (L.h * this.ratio) / 2);
    this.place(0, 0);
  }
  private place(sx: number, sy: number): void {
    const L = this.L, c = this.camera, H = this.hero, e = this.intro, D = 30, el = H ? H.elev : ELEV;
    const z = H ? L.h / (H.rows * Math.sin(el)) : L.cell * (1 + 1.3 * e * e) * (1 + this.push), mx = H ? L.w * H.at : L.mx, my = H ? L.h * 0.54 : L.my;
    const [cx, cz] = this.center, bx = H ? H.x : this.board ? cx + (this.board.coreX - cx) * e * e : cx, bz = H ? H.z : this.board ? cz + (this.board.coreZ - cz) * e * e : cz;
    c.position.set(bx, Math.sin(el) * D, bz + Math.cos(el) * D); c.lookAt(bx, 0, bz);
    c.position.addScaledVector(_v.setFromMatrixColumn(c.matrix, 0), sx).addScaledVector(_w.setFromMatrixColumn(c.matrix, 1), sy);
    Object.assign(c, { left: -mx / z, right: (L.w - mx) / z, top: my / z, bottom: -(L.h - my) / z });
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  /** Screen position (CSS px) of a world point. */
  project(x: number, y: number, z: number): [number, number] { _v.set(x, y, z).project(this.camera); return [(_v.x * 0.5 + 0.5) * this.L.w, (-_v.y * 0.5 + 0.5) * this.L.h]; }
  /** Board position (cells, fractional) under a screen point. */
  boardAt(px: number, py: number): [number, number] {
    _v.set((px / this.L.w) * 2 - 1, -(py / this.L.h) * 2 + 1, -1).unproject(this.camera); this.camera.getWorldDirection(_w);
    const k = -_v.y / _w.y; return [_v.x + _w.x * k, _v.z + _w.z * k];
  }
  cellAt(px: number, py: number): [number, number] | null {
    const [x, y] = this.boardAt(px, py), cx = Math.floor(x), cy = Math.floor(y);
    return cx >= 0 && cy >= 0 && cx < this.L.cols && cy < this.L.rows ? [cx, cy] : null;
  }
  cellCenter(cx: number, cy: number): [number, number] { return this.project(cx + 0.5, 0, cy + 0.5); }
  /** The packet nearest a screen point, within `reach` px. */
  packetAt(px: number, py: number, reach: number): Malware | null {
    let best: Malware | null = null, bd = reach;
    for (const [m, p] of this.packets.state) { const [x, y] = this.project(p.pos.x, p.pos.y, p.pos.z), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = m; } }
    return best;
  }

  /* ----------------------------------------------------------------- map */

  private load(sim: Sim): void {
    this.fin = null; this.push = 0;
    if (this.board) { this.scene.remove(this.board.root); this.board.dispose(); }
    for (const v of this.towers.values()) this.discard(v.model);
    for (const g of this.gone) this.discard(g.model);
    this.towers.clear(); this.gone = []; this.packets.state.clear(); this.shots.clear(); this.tokens.clear();
    this.batch.bounds.set(-0.25, -0.25, sim.board.cols + 0.25, sim.board.rows + 0.25);
    this.board = new Board3D(sim.board); this.scene.add(this.board.root);
    this.center = [sim.board.cols / 2, sim.board.rows / 2];
    this.board.setRoutes(sim.routes);
  }

  /** Zooms out from the Core to the play view. */
  enter(): void { this.intro = 1; this.fresh(); }

  /** Works out one more model's recipe; call while idle. Returns false once all are ready. */
  warm(): boolean {
    const next = HERO_CAST.find((k) => !this.cast.has(k)); if (next) { this.stage(next); return true; }
    const k = MODELS[this.warmed]; if (!k) return false; prepareModel(k); this.warmed++; return true;
  }
  private warmed = 0;

  /* --------------------------------------------------------------- events */

  private at(m: Malware): THREE.Vector3 { return this.packets.at(m); }
  /** Takes a model off the board and frees its graphics memory. The title's cast is kept for next time. */
  private discard(m: Tower3D): void {
    this.scene.remove(m.root);
    for (const c of this.cast.values()) if (c === m) return;
    freeModel(m);
  }
  /** The title's towers, built before they're needed so putting one up costs nothing. */
  private cast = new Map<string, Tower3D>();
  /** Builds a model for the title and gets it onto the GPU. Call while nothing is moving. */
  private stage(key: string): void {
    const m = buildModel(key); this.scene.add(m.root);
    m.update(1 / 60, this.now, []); m.root.position.set(this.center[0], 0, this.center[1]); // drawn once, out of sight, so nothing is left to upload
    const out = new THREE.WebGLRenderTarget(8, 8); this.gl.shadowMap.needsUpdate = true; this.gl.setRenderTarget(out); this.gl.render(this.scene, this.camera); this.gl.setRenderTarget(null); out.dispose();
    this.gl.shadowMap.needsUpdate = true; this.scene.remove(m.root); this.cast.set(key, m);
  }
  /** Whether a tower can go up without a hitch. */
  ready(k: number): boolean { return this.cast.has(HERO_CAST[k]); }

  private view(t: Tower): TView {
    let v = this.towers.get(t);
    const key = modelKey(t.kind, t.path);
    if (v && v.key === key) return v;
    const model = (this.hero && this.cast.get(key)) || buildModel(key);
    model.root.position.set(t.cx + 0.5, 0, t.cy + 0.5);
    this.scene.add(model.root);
    if (v) { this.discard(v.model); model.alert = v.model.alert; v.model = model; v.key = key; } else this.towers.set(t, (v = { t, key, model, fired: false, age: 0, up: 0, far: null }));
    return v;
  }

  consume(sim: Sim, events: SimEvent[]): void {
    const S = this.shots, snd = this.sound;
    for (const e of events) switch (e.type) {
      case 'place': {
        this.view(e.tower); this.link(sim, e.tower); snd?.play('place'); this.gl.shadowMap.needsUpdate = true; break;
      }
      case 'upgrade': { const v = this.view(e.tower); if (v.age === 0) break; /* placed at this tier: it comes online once */ v.up = 1; if (v.age > 0.26) v.age = Math.max(v.age, 0.75); // one scan at a time
         snd?.play('upgrade'); this.link(sim, e.tower); break; }
      case 'sell': {
        const v = this.towers.get(e.tower); if (v) { this.towers.delete(e.tower); this.gone.push({ model: v.model, t: 0 }); }
        const x = e.tower.cx + 0.5, z = e.tower.cy + 0.5; S.shards(_v.set(x, 0.3, z), 16, 1.5, 0.02, COLOR[e.tower.kind], 1.3);
        const [px, py] = this.project(x, 0.4, z); this.tokens.bits(px, py, e.refund, 1); snd?.play('sell'); break;
      }
      case 'fire': this.fire(sim, e.tower, e.salvo); break;
      case 'read': this.packets.hit(e.m, e.tower.stats.damage); snd?.play('read', { pan: this.pan(e.tower.cx) }); break;
      case 'hit': this.packets.hit(e.m, e.dmg); break;
      case 'seal': {
        this.flash += e.kind === 'small' || e.kind === 'mine' ? 0.35 : 1;
        const dir = e.m && e.kind === 'rail' ? _w.copy(this.at(e.m)).sub(_v.set(e.tower.cx + 0.5, 0.3, e.tower.cy + 0.5)).normalize().clone() : undefined;
        const p = new THREE.Vector3(e.x, FLY, e.y + (e.kind === 'rail' ? this.packets.lean : 0)), late = e.tower.path.includes('r2');
        if (e.kind === 'rupture') { S.add(0.2, () => {}, () => S.rupture(p, e.r)); setTimeout(() => this.sound?.play('rupture', { pan: this.pan(e.x), rate: 1.25 - 0.35 * Math.min(1, e.r) }), 200); } else { S.seal(p, e.r, e.kind, dir, late); snd?.play(e.kind === 'small' || e.kind === 'mine' ? 'sealSmall' : 'seal', { pan: this.pan(e.x), rate: e.kind === 'rail' ? 1.2 : 1 }); }
        break;
      }
      case 'kill': {
        this.packets.shatter(e.m, S, this.batch);
        const p = this.at(e.m), [x, y] = this.project(p.x, p.y, p.z); this.tokens.bits(x, y, e.m.reward, this.L.cell * 1.5);
        snd?.play('kill', { pan: this.pan(p.x), rate: 0.9 + Math.random() * 0.3 }); break;
      }
      case 'burst': snd?.play('burst', { pan: this.pan(e.m.x) }); break;
      case 'leak': {
        this.board!.hitCore(); S.shake = Math.max(S.shake, 0.09); snd?.play(e.stole ? 'steal' : 'alarm');
        S.shards(this.at(e.m), 14, 2, 0.025, HOT, 1.6);
        if (e.stole) { const [x, y] = this.project(this.board!.coreX, 1.2, this.board!.coreZ); this.tokens.bits(x, y, e.stole, 1, true); }
        this.atmo.classList.remove('hit'); void this.atmo.offsetWidth; this.atmo.classList.add('hit'); break;
      }
      case 'spawn': this.board!.spawn(e.port); break;
      case 'route': this.board!.setRoutes(sim.routes); snd?.play('reroute'); break;
      case 'repair': { this.board!.feedCore(); const b = this.board!, C = new THREE.Vector3(b.coreX, 0, b.coreZ); S.add(0.9, (_, k) => boxFrame(this.batch, _v.copy(C).setY(0.05 + 1.1 * k), 1.9, 0.02, 1.9, 0, 0.008, ICE, 2 * (1 - k))); snd?.play('upgrade'); break; }
      case 'mine': if (!e.on) this.shots.shards(_v.set(e.mine.x, 0.16, e.mine.y), 3, 0.6, 0.012, ROLE.area, 1); break;
    }
  }
  private pan(x: number): number { return ((x / this.L.cols) * 2 - 1) * 0.6; }

  private fire(sim: Sim, t: Tower, salvo: number): void {
    const v = this.view(t), m = v.model as Blockout, big = t.path.includes('r2');
    v.fired = true;
    this.drive(v, 0);
    m.update(1e-4, this.now, []); m.root.updateMatrixWorld(true);
    const from = m.muzzles();
    if (t.stats.rail) {
      const r = sim.rails.filter((q) => q.from === t).pop();
      if (r) this.shots.rail(from[0], this.at(r.target), t.stats.flight, big);
      this.sound?.play('rail', { pan: this.pan(t.cx), rate: big ? 0.8 : 1.05 });
      return;
    }
    const cells = sim.shells.filter((q) => q.from === t && q.t <= 1 / 30 + 1e-6), half = cells.length;
    cells.forEach((q, i) => {
      const small = q.small, port = small ? from[(i + (salvo % 2) * half) % from.length] : from[0];
      this.shots.lob(port, new THREE.Vector3(q.x1, 0, q.y1), q.T, q.splash, { dims: small || !t.path.length ? 3 : 4, small });
    });
    this.sound?.play('thump', { pan: this.pan(t.cx), rate: cells.length > 1 ? 1.25 : 1 });
  }

  /** A new or upgraded tower joins the network: a pulse runs out through every defense touching it. */
  private link(sim: Sim, t: Tower): void {
    const c = COLOR[t.kind], seen = new Set<Tower>([t]);
    let ring = [t], step = 0;
    while (ring.length && step < 8) {
      const next: Tower[] = [];
      for (const a of ring) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const o = sim.towerAtCell(a.cx + dx, a.cy + dy); if (!o || seen.has(o)) continue;
        seen.add(o); next.push(o);
        const A = new THREE.Vector3(a.cx + 0.5, 0.05, a.cy + 0.5), B = new THREE.Vector3(o.cx + 0.5, 0.05, o.cy + 0.5), wait = 0.25 + step * 0.13;
        this.shots.add(wait + 0.5, (s) => { const k = (s - wait) / 0.5; if (k < 0) return; _v.copy(A).lerp(B, Math.min(1, k * 2)); this.batch.line(A, _v, 0.02, c, 2 * (1 - k), 0.8); this.batch.mark(B.x, B.z, 0.35 + 0.3 * k, 0.06, MARK.ring, c, 1.1 * (1 - k) * k * 3, 0.03); });
      }
      ring = next; step++;
    }
  }

  /** A ghost flying back to its card. */
  returnGhost(_k: TowerKind, x: number, y: number, bx: number, by: number): void { void bx; void by; const [wx, wz] = this.boardAt(x, y); this.shots.add(0.25, (_, k) => this.batch.mark(wx, wz, 0.5 * (1 - k * 0.5), 0.06, MARK.square, HOT, 1 - k, 0.03)); }

  /* ----------------------------------------------------------------- draw */

  private drive(v: TView, dt: number): void {
    const t = v.t, m = v.model as Blockout, target = t.reading[0];
    if (target) v.far = this.at(target);
    m.drive = { yaw: Math.PI / 2 - t.angle, until: t.volley > 0 ? t.volleyT : Math.max(dt, t.cd), fired: v.fired, target: target ? v.far : t.idle > 0.6 ? null : v.far };
  }

  draw(sim: Sim, view: View, realDt: number, paused: boolean, speed = 1): void {
    const F = this.fin; if (F && !paused) F.t += realDt;
    const dt = paused ? 0 : realDt * (F ? (F.t < SLOW ? 0.2 : 1) : speed); // effects run on game time, so they stay in step with the simulation at 2x
    this.now += dt; this.frameNo++;
    const B = this.batch, t = this.now;
    this.flash *= Math.exp(-dt * 2.2); B.gain = 1 / (1 + 0.55 * Math.max(0, this.flash - 0.9));
    if (this.stale) this.resize(sim);
    if (this.resized) this.applySize();
    if (this.intro > 0) this.intro = Math.max(0, this.intro - realDt / 1.5);
    this.packets.lean = FLY / Math.tan(this.hero ? this.hero.elev : ELEV);
    this.packets.update(sim, dt, t, this.shots, B);

    let landing = false;
    for (const tw of sim.towers) {
      const v = this.view(tw), M = v.model, x = tw.cx + 0.5, z = tw.cy + 0.5;
      v.age += realDt;
      let ts: THREE.Vector3[] = [];
      if (tw.kind === 'sandbox') this.drive(v, dt);
      else if (tw.kind === 'inspector') ts = tw.reading.map((m) => this.at(m));
      else { M.range = tw.stats.range / fitOf(v.key); for (const m of sim.malware) if (sim.inReach(tw, m)) ts.push(this.packets.ground(m)); }
      if (dt > 0) M.update(dt, t, ts);
      v.fired = false;
      if (tw.kind === 'sandbox' && tw.reading.length && dt > 0 && tw.volley <= 0) { // the charge gathering at the muzzle
        const T = 1 / tw.stats.rate, u = 1 - Math.min(1, Math.max(0, tw.cd) / Math.min(T, 1.1));
        if (u > 0) this.shots.charge((M as Blockout).muzzles()[0], u * (tw.stats.rail ? 1 : 0.55), t, tw.stats.rail ? 1 : 0.2);
      }
      // coming online: the machine drops in and seats itself, then a scan line climbs it
      landing ||= v.age < 0.3;
      const q = Math.min(1, v.age / 0.26), drop = (1 - q) ** 2;
      M.root.position.y = 0.55 * drop; M.root.scale.setScalar(fitOf(v.key) * (0.86 + 0.14 * q) * (1 + 0.05 * v.up * v.up));
      B.mark(x, z, 0.95, 1, MARK.disc, COLOR[tw.kind], 0.34 * q, 0.012); // its light pools on the board, so it stands apart from the hardware round it
      v.up = Math.max(0, v.up - realDt * 1.8);
      const scan = v.up > 0 ? 1 - v.up : v.age < 0.75 ? v.age / 0.75 : 1;
      if (scan < 1) { boxFrame(B, _v.set(x, 0.05 + 0.8 * scan, z), 0.94, 0.012, 0.94, 0, 0.007, COLOR[tw.kind], 2.4 * (1 - scan) ** 0.7); B.mark(x, z, 0.4 + 0.45 * scan, 0.07, MARK.ring, COLOR[tw.kind], 1.2 * (1 - scan) ** 1.5, 0.03); }
    }
    for (const g of this.gone) { g.t += realDt * 5; g.model.root.scale.setScalar(FIT * Math.max(0.01, 1 - g.t)); if (g.t >= 1) this.discard(g.model); }
    this.gone = this.gone.filter((g) => g.t < 1);
    for (const m of sim.mines) this.shots.mine(m.x, m.y, m.r, m.age, m.life / Math.max(0.01, m.life + m.age), m.id);

    this.marks(sim, view, t);
    if (F) this.finale(sim, F);
    this.board!.update(realDt * (paused ? 0.15 : 1), t, { busy: sim.malware.length > 0, integrity: sim.integrity / sim.maxIntegrity, dimRoute: !!view.ghost?.check?.routes }, B);
    this.shots.update(dt);
    B.flush(t);
    const k = this.shots.shake; this.place(k ? Math.sin(t * 61) * k : 0, k ? Math.sin(t * 47 + 1) * k : 0);
    if (this.frameNo % 3 === 0 || landing) this.gl.shadowMap.needsUpdate = true; // a tower dropping in keeps its shadow under it
    this.gl.info.reset();
    if (!this.blind) this.composer.render();
    this.tokens.draw(realDt, this.note(sim, view));
  }

  /** What's on screen, board and tokens, as a flat picture. Call right after `draw`, before the browser clears the canvas. */
  picture(): HTMLCanvasElement {
    const k = Math.min(1, 1.6 * innerWidth / this.canvas.width), c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = Math.max(1, Math.round(this.canvas.width * k)); c.height = Math.max(1, Math.round(this.canvas.height * k));
    for (const s of [this.canvas, this.tokens.canvas]) g.drawImage(s, 0, 0, c.width, c.height);
    return c;
  }

  /**
   * Winning: the last kill plays in slow motion, every defense pours what it has into the Core, and the Core lets it go as
   * one wave across the board. It turns the routes from red to ice and lights each defense as it reaches it. One swell of
   * light; nothing repeats.
   */
  victory(): void { this.fin = { t: 0, lit: new Set(), out: false }; }
  private fin: Finale | null = null;
  private push = 0;
  private finale(sim: Sim, F: Finale): void {
    const B = this.batch, S = this.shots, b = this.board!, x = b.coreX, z = b.coreZ, s = F.t - BLAST, smooth = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
    this.push = 0.07 * (s < 0 ? smooth(F.t / BLAST) : 1 - smooth(s / 0.7));
    if (s < 0) {
      const u = (F.t - SLOW) / (BLAST - SLOW); if (u < 0) return;
      b.feedCore();
      for (const t of sim.towers) { // out along the board, tower to Core
        _v.set(t.cx + 0.5, 0.12, t.cy + 0.5); _w.set(x, 0.5, z); const from = _v.clone().lerp(_w, smooth(u * 1.5 - 0.5)), to = _v.clone().lerp(_w, smooth(u * 1.5));
        B.line(from, to, 0.035, COLOR[t.kind], 2.2, 0.9);
      }
      for (let i = 0; i < 3; i++) { const q = (u * 1.4 + i / 3) % 1; B.mark(x, z, 0.8 + 3.4 * (1 - q), 0.05, MARK.ring, ROLE.dmg, 1.1 * q * u, 0.03); }
      return;
    }
    if (!F.out) { F.out = true; this.flash += 0.6; S.shake = 0.1; _v.set(x, 0.9, z); S.shards(_v, 70, 5, 0.04, ICE, 2); S.shards(_v, 30, 3, 0.03, ROLE.dmg, 1.8); }
    const r = 0.8 + s * 9.5, far = Math.max(0, 1 - r / 19);
    b.win(r);
    if (far > 0) { B.mark(x, z, r, 0.16 / r, MARK.band, ICE, 2.6 * far, 0.05); for (let i = 1; i < 18; i++) B.mark(x, z, Math.max(0.1, r - i * 0.13), Math.min(1, 0.7 / r), MARK.ring, ROLE.dmg, 0.17 * far * (1 - i / 18) ** 1.5, 0.03); B.mark(x, z, r * 0.8, 0.07 / r, MARK.band, ICE, 0.8 * far, 0.04); }
    if (s < 1.7) { // a column of light stands on the Core
      const k = 1 - s / 1.7; _v.set(x, 0.7, z); _w.set(x, 9, z); B.line(_v, _w, 0.05 + 0.2 * k * k, ICE, 2.4 * k, 1.2);
      for (let i = 0; i < 4; i++) { const q = s * 1.1 - i * 0.16; if (q > 0 && q < 1) boxFrame(B, _v.set(x, 0.3 + 4.5 * q, z), 1.7 * (1 - q * 0.5), 0.02, 1.7 * (1 - q * 0.5), q * 1.2, 0.012, ICE, 2 * (1 - q)); }
    } else { const q = ((s - 1.7) / 3.4) % 1; B.mark(x, z, 1 + 7 * q, 0.05, MARK.ring, ICE, 0.45 * (1 - q) ** 2 * Math.min(1, q * 8), 0.03); } // then it just breathes
    for (const t of sim.towers) {
      const cx = t.cx + 0.5, cz = t.cy + 0.5; if (F.lit.has(t) || Math.hypot(cx - x, cz - z) > r) continue;
      F.lit.add(t); this.view(t).up = 1; const c = COLOR[t.kind];
      S.shards(new THREE.Vector3(cx, 0.6, cz), 14, 2.2, 0.028, c, 1.8);
      S.add(0.7, (_, k) => B.mark(cx, cz, 0.45 + 0.75 * k, 0.07, MARK.ring, c, 1.8 * (1 - k) ** 2, 0.03));
      this.sound?.play('rise', { pan: this.pan(cx), rate: SCALE[Math.min(SCALE.length - 1, F.lit.size - 1)] });
    }
  }

  private note(sim: Sim, view: View): { x: number; y: number; text: string; tone: 'ok' | 'bad' } | null {
    const g = view.ghost; if (!g?.cell || !g.check) return null;
    const [x, y] = this.project(g.cell[0] + 0.5, 1.25, g.cell[1] + 0.5), c = g.check;
    if (!c.ok) return { x, y, text: c.reason, tone: 'bad' };
    if (!c.delta && c.routes && this.board && this.board.differs(c.routes)) return { x, y, text: 'New route, same length', tone: 'ok' };
    if (sim.board.fixed) { // what matters on a fixed route is how much of it this spot reaches
      const s = TOWERS[g.kind].base, b = sim.board; let n = 0;
      for (const r of sim.routes) for (const q of r) { const d = Math.hypot(b.cx(q) - g.cell[0], b.cy(q) - g.cell[1]); if (d <= s.range + 0.2 && d >= s.minRange - 0.2) n++; }
      return { x, y, text: `Covers ${n}`, tone: 'ok' };
    }
    return { x, y, text: c.delta ? `Route ${c.delta > 0 ? '+' : ''}${c.delta}` : 'Route unchanged', tone: 'ok' };
  }

  /** Selection, ranges, the ghost, focus brackets. */
  private marks(sim: Sim, view: View, t: number): void {
    const B = this.batch;
    for (const h of this.ghosts.values()) h.root.visible = false;
    const range = (x: number, z: number, s: TowerStats, c: THREE.Color, k = 1) => {
      B.mark(x, z, s.range, 0.022 / s.range * 1.6, MARK.band, c, 0.75 * k, 0.028); B.mark(x, z, s.range, 1, MARK.band, c, 0.028 * k, 0.018);
      if (s.minRange) B.mark(x, z, s.minRange, 0.02, MARK.band, HOT, 0.5 * k, 0.028);
    };
    const sel = view.selected;
    if (sel) {
      const x = sel.cx + 0.5, z = sel.cy + 0.5, c = COLOR[sel.kind];
      range(x, z, sel.stats, c); if (view.preview && view.preview.range !== sel.stats.range) range(x, z, view.preview, ICE, 0.8);
      B.mark(x, z, 0.53 + 0.012 * Math.sin(t * 4), 0.07, MARK.square, ICE, 1.1, 0.03);
      if (sel.focus) this.bracket(this.at(sel.focus), ICE, 0.3, t);
    } else if (view.hoverTower) B.mark(view.hoverTower.cx + 0.5, view.hoverTower.cy + 0.5, 0.53, 0.06, MARK.square, ICE, 0.6, 0.03);
    if (view.hoverPacket && sel && sel.kind !== 'jammer') this.bracket(this.at(view.hoverPacket), COLOR[sel.kind], 0.34, t);

    if (view.carrying) { // the board answers: this is where it goes
      const [W, H] = [this.L.cols, this.L.rows], c = COLOR[view.carrying], P = [[0, 0], [W, 0], [W, H], [0, H]];
      P.forEach(([x, z], i) => { const [x2, z2] = P[(i + 1) % 4]; B.line(_v.set(x, 0.04, z), _w.set(x2, 0.04, z2), 0.022, c, 0.9, 0.6); });
    }
    const g = view.ghost, routes = g?.check?.legal && g.check.delta !== undefined ? g.check.routes : null;
    this.board!.preview(routes ?? null, sim.routes);
    if (g?.cell) {
      let h = this.ghosts.get(g.kind);
      if (!h) { h = hologram(modelKey(g.kind, [])); h.root.scale.setScalar(fitOf(modelKey(g.kind, []))); this.scene.add(h.root); this.ghosts.set(g.kind, h); }
      const ok = !!g.check?.ok, c = ok ? COLOR[g.kind] : HOT, x = g.cell[0] + 0.5, z = g.cell[1] + 0.5;
      h.root.visible = true; h.root.position.set(x, 0.04 + 0.015 * Math.sin(t * 5) + (g.check && !g.check.legal ? this.board!.heightAt(g.cell[0], g.cell[1]) : 0), z); h.color.copy(c);
      B.mark(x, z, 0.5, 0.07, MARK.plate, c, 1.3, 0.03);
      if (g.check?.legal) range(x, z, TOWERS[g.kind].base, c, 0.9);
      // a crosshair along the row and column: under a finger it's how you see where you are
      const [W, H] = [this.L.cols, this.L.rows];
      B.line(_v.set(0, 0.03, z), _w.set(W, 0.03, z), 0.012, c, 0.3, 0.8); B.line(_v.set(x, 0.03, 0), _w.set(x, 0.03, H), 0.012, c, 0.3, 0.8);
    }
  }
  private bracket(p: THREE.Vector3, c: THREE.Color, s: number, t: number): void {
    const r = _r.setFromMatrixColumn(this.camera.matrixWorld, 0), u = _u.setFromMatrixColumn(this.camera.matrixWorld, 1), q = s * (1 + 0.05 * Math.sin(t * 5)) * 0.7, l = q * 0.4;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      _v.copy(p).addScaledVector(r, a * q).addScaledVector(u, b * q);
      this.batch.line(_v, _w.copy(_v).addScaledVector(r, -a * l), 0.009, c, 2.2, 0.5); this.batch.line(_v, _w.copy(_v).addScaledVector(u, -b * l), 0.009, c, 2.2, 0.5);
    }
  }

  /* ---------------------------------------------------------------- icons */

  /** A tower, or a hostile at a tier ('worm:3'; no tier means its highest), rendered alone as an image for the UI. */
  icon(key: string): string {
    const had = this.icons.get(key); if (had) return had;
    const gl = this.gl, S = new THREE.Scene(), size = 160, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40), bg = this.scene.background;
    S.environment = this.scene.environment; S.environmentIntensity = 1.1;
    const k = new THREE.DirectionalLight('#f4f7ff', 3.4); k.position.set(-4, 7, 6); S.add(k, new THREE.HemisphereLight('#b8cbe0', '#0a0c10', 0.8));
    let y = 0.42, r = 0.68;
    const [name, tier] = key.split(':'), foe = MALWARE[name as MalwareKind], pk = foe ? new Packets() : null; let model: Tower3D | null = null;
    if (pk) { r = pk.sample(foe.kind, tier ? +tier : foe.maxTier); S.add(pk.group); y = FLY; } else {
      const m = (model = buildModel(key)); m.root.rotation.y = 0;
      for (let i = 0; i < 40; i++) m.update(1 / 20, i / 20, []);
      m.root.traverse((o) => { const q = (o as THREE.Mesh).material as THREE.Material | undefined; if (q && !Array.isArray(q) && q.type === 'ShaderMaterial' && key.startsWith('jammer')) o.visible = false; });
      S.add(m.root); m.root.updateMatrixWorld(true);
      const box = new THREE.Box3(), q = new THREE.Box3(); // solid parts only: light and fields reach far past the machine
      m.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.castShadow && o.visible) box.union(q.setFromObject(o)); });
      const w = (box.max.x - box.min.x) / 2, top = Math.cos(0.72) * box.max.y - Math.sin(0.72) * Math.max(0, w * 0.5), bot = -Math.sin(0.72) * w; r = Math.max(w, (top - bot) / 2) * 1.08; y = (top + bot) / 2 / Math.cos(0.72);
    }
    cam.position.set(0, y + Math.sin(0.72) * 10, Math.cos(0.72) * 10); cam.lookAt(0, y, 0); Object.assign(cam, { left: -r, right: r, top: r, bottom: -r }); cam.updateProjectionMatrix();
    const old = gl.getPixelRatio(); gl.setPixelRatio(1); gl.setSize(size, size, false); gl.setRenderTarget(null); gl.setClearColor(0, 0); this.scene.background = bg;
    gl.clear(); gl.render(S, cam);
    const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d')!.drawImage(gl.domElement, 0, 0);
    gl.setPixelRatio(old); gl.setSize(this.L.w, this.L.h, false); this.resized = true;
    if (this.board) queueMicrotask(() => { if (this.resized) { this.applySize(); this.composer.render(); } }); // this used the game's canvas: put the picture back before it's shown
    if (model) freeModel(model); pk?.free();
    const url = c.toDataURL(); this.icons.set(key, url);
    return url;
  }

  /* ----------------------------------------------------------------- perf */

  /** Test hook: run everything but the picture. */
  blind = false;
  private slow = { dt: [] as number[], last: 0, stuck: false };
  /** The typical frame time lately, in seconds. */
  pace = 0;
  /** Back to full sharpness: each map judges the phone for itself (the title's battle is heavier than a map's start). */
  private fresh(): void { this.slow = { dt: [], last: 0, stuck: false }; if (this.ratio !== SHARP()) { this.ratio = SHARP(); this.size(); } }
  /**
   * Lowers the resolution if frames stay slow, unless that doesn't help (a 30 FPS cap, as in Low Power Mode).
   * Goes by the median, so loading hitches don't count, and never below BLURRY: past that the towers lose their detail.
   */
  watchPerf(dt: number): void {
    const s = this.slow; if (document.hidden) return;
    s.dt.push(dt); if (s.dt.length < 120) return;
    const mid = (this.pace = s.dt.sort((a, b) => a - b)[60]); s.dt = [];
    if (s.stuck) return;
    if (s.last && mid > s.last * 0.93) { this.ratio = Math.min(SHARP(), this.ratio / 0.85); s.stuck = true; this.size(); return; }
    const low = Math.min(BLURRY, SHARP());
    if (mid > 1 / 48 && this.ratio > low) { s.last = mid; this.ratio = Math.max(low, this.ratio * 0.85); this.size(); } else s.last = 0;
  }
  get stats(): { calls: number; tris: number; ratio: number } { return { calls: this.gl.info.render.calls, tris: this.gl.info.render.triangles, ratio: this.ratio }; }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
