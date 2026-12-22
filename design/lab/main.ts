/**
 * Tower Lab: one tower lineage at a time in live 3D, with invincible test packets
 * looping past so you can watch each tower's personality: idle, waking up,
 * tracking, firing. The far side of the loop runs through a covered tunnel
 * behind a wall, out of sight. Design review tool; models live in src/render3d.
 *
 *   ?lineage=inspector|throttler|sandbox   ?check   (logs clipping parts)
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildTower, type FireEvent, type Stage } from '../../src/render3d/towers';
import { DeadlockGovernor, DeadlockHourglass } from '../../src/render3d/deadlock-concepts';
import { ThrottlerHourglass } from '../../src/render3d/hourglass';
import { Jammer, JAMMER_COL } from '../../src/render3d/jammer';
import { JammerR43 } from '../../src/render3d/legacy/r43-jammer';
import { JammerR46 } from '../../src/render3d/legacy/r46-jammer';
import { JammerR54 } from '../../src/render3d/legacy/r54-jammer';
{ const j = new URLSearchParams(location.search).get('jcol'); if (j && /^[0-9a-f]{6}$/i.test(j)) JAMMER_COL.set('#' + j); } // ?jcol=00e5ff: try a Jammer shade
import { ThrottlerR10 } from '../../src/render3d/legacy/r10-throttler';
import { ThrottlerR11 } from '../../src/render3d/legacy/r11-throttler';
import { SandboxR10 } from '../../src/render3d/legacy/r10-sandbox';
import { SandboxR11 } from '../../src/render3d/legacy/r11-sandbox';
import { SandboxR12 } from '../../src/render3d/legacy/r12-sandbox';
import { SandboxR13 } from '../../src/render3d/legacy/r13-sandbox';
import { SandboxR14 } from '../../src/render3d/legacy/r14-sandbox';
import { SandboxMonolith } from '../../src/render3d/legacy/r15-sandbox-b';
import { SandboxR15A } from '../../src/render3d/legacy/r15-sandbox-a';
import { SandboxR16 } from '../../src/render3d/legacy/r16-sandbox';
import { SandboxR17 } from '../../src/render3d/legacy/r17-sandbox';
import { SandboxR18 } from '../../src/render3d/legacy/r18-sandbox';
import { HiveBlockout, BreachBlockout, PanopticonBlockout, DeadlockBlockout, SandboxMortar, RemoteRailgun } from '../../src/render3d/blockouts';
import { SandboxLobber as LobberR24, BreachBlockout as BreachR24 } from '../../src/render3d/legacy/r24-blockouts';
import { SandboxMortar as MortarR25, RemoteRailgun as RailgunR25 } from '../../src/render3d/legacy/r25-blockouts';
import { HiveR22, BreachR22 } from '../../src/render3d/legacy/r22-blockouts';
import { buildTower as buildR6 } from '../../src/render3d/legacy/r6';
import { InspectorCamera } from '../../src/render3d/legacy/r8-camera';
import { InspectorRobot } from '../../src/render3d/legacy/r8-robot';
import { buildTower as buildR5 } from '../../src/render3d/legacy/r5';
import { buildTower as buildR4 } from '../../src/render3d/legacy/r4';
import { buildPrev } from '../../src/render3d/legacy/r7';
import { Tesseract } from '../../src/render3d/tesseract';
import { GEN, ROLE, box, contactShadow, findClipping, findFloating, glow, lightPool } from '../../src/render3d/kit';
import { showCompromised } from '../../src/ui/compromised';
import { Batch } from '../../src/render3d/batch';
import { ShotFx } from '../../src/render3d/shots';

type Lineage = 'inspector' | 'throttler' | 'sandbox';
const LINEAGES: Record<Lineage, { label: string; color: string; redone: boolean; stages: [Stage, string, string][] }> = {
  inspector: { label: 'INSPECTOR', color: '#46c8ff', redone: true, stages: [['mk1', 'INSPECTOR I', ''], ['mk2', 'INSPECTOR II', ''], ['mk3', 'INSPECTOR III', ''], ['mk4', 'INSPECTOR IV · PANOPTICON', '']] },
  throttler: { label: 'JAMMER', color: '#00e4ff', redone: true, stages: [['mk1', 'JAMMER I', ''], ['mk2', 'JAMMER II', ''], ['mk3', 'JAMMER III', ''], ['mk4', 'JAMMER IV · DEADLOCK', '']] },
  // branch tier IIs are apex tiers, built later with the Inspector and Throttler Mk IVs
  sandbox: { label: 'SANDBOX', color: '#35e0b2', redone: true, stages: [['mk1', 'SANDBOX I', ''], ['mk2', 'SANDBOX II', ''], ['cluster1', 'CLUSTER I', ''], ['cluster2', 'CLUSTER II · HIVE', ''], ['remote1', 'REMOTE I', ''], ['remote2', 'REMOTE II · BREACH', '']] },
};
/* Older rounds stay viewable for comparison, behind the ⋯ menu. */
type Version = 'chunky' | 'r46' | 'r43' | 'hg' | 'current' | 'apex' | 'dlk' | 'r32' | 'r25' | 'r24' | 'r22' | 'r18' | 'r17' | 'r16' | 'r15' | 'r14' | 'r13' | 'r12' | 'r11' | 'r10' | 'r8a' | 'r8b' | 'r7' | 'r6' | 'r5' | 'r4';
const VERSIONS: Record<Lineage, { id: Version | '2d'; label: string }[]> = {
  inspector: [{ id: 'current', label: 'Current (round 10 · v3 Array lineage)' }, { id: 'r8a', label: 'Round 8 A · camera on a yoke' }, { id: 'r8b', label: 'Round 8 B · anxious robot' }, { id: 'r6', label: 'Round 6 · eye in a socket' }, { id: 'r5', label: 'Round 5 · camera on a yoke' }, { id: 'r4', label: 'Round 4 · first 3D' }, { id: '2d', label: 'Original 2D frames' }],
  throttler: [{ id: 'dlk', label: 'Deadlock concepts (round 33) · A hourglass, B governor, beside Panopticon and Breach' }, { id: 'current', label: 'Current (round 55 · portable jammer, field unit, EW station, phased array)' }, { id: 'chunky', label: 'Round 54 · the lattice mast, for comparison' }, { id: 'r46', label: 'Round 46 · one straight taper, range edge and rings' }, { id: 'r43', label: 'Round 43 · the first Jammer (case with a telescoping mast)' }, { id: 'hg', label: 'Round 42 · lag machine with the hourglass (Throttler)' }, { id: 'r32', label: 'Round 32 · optical barrel (the pot)' }, { id: 'r11', label: 'Round 11 · core on a rod' }, { id: 'r10', label: 'Round 10 · flat iris' }, { id: 'r7', label: 'Previous 3D (rounds 4-7)' }, { id: '2d', label: 'Original 2D frames' }],
  sandbox: [{ id: 'current', label: 'Current (round 26 · loader cradle, artillery pods)' }, { id: 'r25', label: 'Round 25 · gatling clusters' }, { id: 'apex', label: 'The four tier IV apexes side by side' }, { id: 'r24', label: 'Round 24 · lobber line (frogs)' }, { id: 'r22', label: 'Round 22 · Hive and Breach beside the III towers' }, { id: 'r18', label: 'Round 18 · box body, all tiers' }, { id: 'r17', label: 'Round 17 · mounted capsule' }, { id: 'r16', label: 'Round 16 · bare capsule' }, { id: 'r15', label: 'Round 15 · concepts A and B' }, { id: 'r14', label: 'Round 14 · glass prism' }, { id: 'r13', label: 'Round 13 · emitter-post rig' }, { id: 'r12', label: 'Round 12 · golem' }, { id: 'r11', label: 'Round 11 · pods and crown' }, { id: 'r10', label: 'Round 10 · first tetromino vault' }, { id: 'r7', label: 'Previous 3D (rounds 4-7)' }, { id: '2d', label: 'Original 2D frames' }],
};
let version: Version = 'current';
/** What the lab needs from any tower, whichever round it comes from. */
interface LabTower { root: THREE.Group; range: number; locks: THREE.Vector3[]; onFire: ((e: FireEvent) => void) | null; update(dt: number, t: number, targets: THREE.Vector3[]): void }
function makeTower(kind: Lineage, stage: Stage): LabTower {
  if (stage === 'mk4') return (kind === 'inspector' ? new PanopticonBlockout() : version === 'r32' ? new DeadlockBlockout() : version === 'hg' ? new ThrottlerHourglass(4) : version === 'r43' ? new JammerR43(4) : version === 'r46' ? new JammerR46(4) : (version === 'chunky' ? new JammerR54(4) : new Jammer(4))) as unknown as LabTower; // apexes
  const tier = (stage === 'mk1' ? 1 : stage === 'mk2' ? 2 : 3) as 1 | 2 | 3;
  if (version === 'current' && kind === 'throttler') return new Jammer(tier) as unknown as LabTower;
  if (version === 'hg' && kind === 'throttler') return new ThrottlerHourglass(tier) as unknown as LabTower;
  if (version === 'r43' && kind === 'throttler') return new JammerR43(tier) as unknown as LabTower;
  if (version === 'r46' && kind === 'throttler') return new JammerR46(tier) as unknown as LabTower;
  if (version === 'chunky' && kind === 'throttler') return new JammerR54(tier) as unknown as LabTower;
  if (version === 'r8a' && kind === 'inspector') return new InspectorCamera(tier) as unknown as LabTower;
  if (version === 'r8b' && kind === 'inspector') return new InspectorRobot(tier) as unknown as LabTower;
  if (version === 'r11' && kind === 'throttler') return new ThrottlerR11(tier) as unknown as LabTower;
  if (version === 'r10' && kind === 'throttler') return new ThrottlerR10(tier) as unknown as LabTower;
  if (version === 'current' && kind === 'sandbox') {
    if (stage === 'remote1' || stage === 'remote2') return new RemoteRailgun(stage === 'remote1' ? 1 : 2) as unknown as LabTower;
    return new SandboxMortar(stage as 'mk1' | 'mk2' | 'cluster1' | 'cluster2') as unknown as LabTower;
  }
  if (version === 'r25' && kind === 'sandbox') {
    if (stage === 'remote1' || stage === 'remote2') return new RailgunR25(stage === 'remote1' ? 1 : 2) as unknown as LabTower;
    return new MortarR25(stage as 'mk1' | 'mk2' | 'cluster1' | 'cluster2') as unknown as LabTower;
  }
  if (version === 'r24' && kind === 'sandbox') {
    if (stage === 'remote1' || stage === 'remote2') return new BreachR24(stage === 'remote1' ? 1 : 2) as unknown as LabTower;
    return new LobberR24(stage as 'mk1' | 'mk2' | 'cluster1' | 'cluster2') as unknown as LabTower;
  }
    if (version === 'r18' && kind === 'sandbox') return new SandboxR18(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r17' && kind === 'sandbox') return new SandboxR17(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r16' && kind === 'sandbox') return new SandboxR16(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r14' && kind === 'sandbox') return new SandboxR14(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r13' && kind === 'sandbox') return new SandboxR13(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r12' && kind === 'sandbox') return new SandboxR12(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r11' && kind === 'sandbox') return new SandboxR11(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  if (version === 'r10' && kind === 'sandbox') return new SandboxR10(stage as Exclude<Stage, 'mk3'>) as unknown as LabTower;
  const old = kind === 'throttler' ? 'limiter' : kind; // older rounds still call it the limiter
  if (version === 'r7' && kind !== 'inspector') return buildPrev(old as 'limiter' | 'sandbox', stage) as unknown as LabTower;
  const st = stage as Exclude<Stage, 'mk4'>;
  if (version === 'r6') return buildR6(old, st) as unknown as LabTower;
  if (version === 'r5') return buildR5(old, st) as unknown as LabTower;
  if (version === 'r4') {
    const r4 = buildR4(old, st);
    const w: LabTower = { root: r4.root, range: r4.range, locks: [], onFire: null, update: (dt, t, ts) => r4.update(dt, t, ts[0] ?? null) };
    r4.onFire = (e) => w.onFire?.(e);
    return w;
  }
  return buildTower(kind, stage) as unknown as LabTower;
}
const params = new URLSearchParams(location.search);
let lineage: Lineage = (params.get('lineage') as Lineage) || 'inspector';
const CHECK = params.has('check');

/* ------------------------------------------------------------------ setup */
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.localClippingEnabled = true; // jammed packets tear into clipped slices
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// tone mapping: ACES (the default so far) compresses bright saturated colors toward white, so lit cyan and green
// both wash out to pale mint; ?tm=neutral or ?tm=agx compare curves that keep color truer
const TM = new URLSearchParams(location.search).get('tm');
renderer.toneMapping = TM === 'neutral' ? THREE.NeutralToneMapping : TM === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = TM === 'neutral' ? 1.0 : TM === 'agx' ? 1.25 : 1.15;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0a0c0f');
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
const pmrem = new THREE.PMREMGenerator(renderer);
// a soft studio environment so metal and glass have something to reflect
{
  const env = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  const geo = sky.geometry as THREE.BufferGeometry;
  const cols: number[] = [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 10; const c = new THREE.Color('#0b0e12').lerp(new THREE.Color('#9fb6cf'), Math.max(0, y) ** 1.5); cols.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  env.add(sky);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(6, 2), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  panel.position.set(-4, 6, 4); panel.lookAt(0, 0, 0); env.add(panel);
  scene.environment = pmrem.fromScene(env, 0.04).texture;
  scene.environmentIntensity = 0.8;
}
scene.add(new THREE.HemisphereLight('#b8cbe0', '#0a0c10', 0.45));
const key = new THREE.DirectionalLight('#f4f7ff', 3.0);
key.position.set(-6, 11, 6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6, near: 1, far: 40 });
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.02;
scene.add(key);
const rim = new THREE.DirectionalLight('#8fb4ff', 1.6); // cool rim from behind: separates silhouettes from the board
rim.position.set(4, 5, -9);
scene.add(rim);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.4, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ------------------------------------------------------- per-lineage world */
let world = new THREE.Group();
scene.add(world);
interface Slot { tower: LabTower; name: string; nick: string; x: number; z: number }
let slots: Slot[] = [];
let BW = 9, BD = 5.4;
const TRACK_Z = 1.45, WALL_Z = -1.2, TUNNEL_Z = -2.05;
let route: THREE.Vector2[] = [];
let segLen: number[] = [];
let total = 1;

function dotTexture(w: number, d: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#141a21'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(210,225,240,0.22)'; g.fillRect(0, 0, 3, 3);
  g.strokeStyle = 'rgba(210,225,240,0.035)'; g.strokeRect(0.5, 0.5, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w, d);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function along(d: number, out: THREE.Vector3): THREE.Vector3 {
  d = ((d % total) + total) % total;
  for (let i = 0; i < route.length; i++) {
    if (d <= segLen[i]) { const a = route[i], b = route[(i + 1) % route.length]; const k = d / segLen[i]; return out.set(a.x + (b.x - a.x) * k, 0, a.y + (b.y - a.y) * k); }
    d -= segLen[i];
  }
  return out.set(route[0].x, 0, route[0].y);
}
function strip(width: number, y: number, mat: THREE.Material, parent: THREE.Object3D): void {
  for (let i = 0; i < route.length; i++) {
    const a = route[i], b = route[(i + 1) % route.length];
    const len = a.distanceTo(b);
    const geo = new THREE.PlaneGeometry(len + width * 0.42, width);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((a.x + b.x) / 2, y, (a.y + b.y) / 2);
    m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    m.receiveShadow = true;
    parent.add(m);
  }
}
function inTunnel(p: THREE.Vector3): boolean { return p.z < WALL_Z - 0.35 && Math.abs(p.x) < BW / 2 - 0.9; }

function buildWorld(): void {
  scene.remove(world);
  world.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
  world = new THREE.Group();
  scene.add(world);
  const L = LINEAGES[lineage];
  const n = lineage === 'throttler' && version === 'dlk' ? 4 : lineage === 'sandbox' && (version === 'r17' || version === 'r16' || version === 'r13' || version === 'r14') ? 2 : lineage === 'sandbox' && (version === 'r18' || version === 'current' || version === 'r24' || version === 'r25') ? 6 : lineage === 'sandbox' ? 4 : L.stages.filter(([st]) => st !== 'mk4' || version === 'current' || version === 'r32' || version === 'hg' || version === 'r43' || version === 'r46' || version === 'chunky').length;
  const spacing = n > 3 ? 1.85 : 2.3;
  BW = Math.max(8.4, n * spacing + 1.6);
  BD = 5.6;
  const board = new THREE.Mesh(new THREE.BoxGeometry(BW, 0.3, BD), [
    new THREE.MeshStandardMaterial({ color: '#0c0f13' }), new THREE.MeshStandardMaterial({ color: '#0c0f13' }),
    new THREE.MeshStandardMaterial({ map: dotTexture(BW, BD), metalness: 0.25, roughness: 0.85 }), new THREE.MeshStandardMaterial({ color: '#08090c' }),
    new THREE.MeshStandardMaterial({ color: '#0e1216' }), new THREE.MeshStandardMaterial({ color: '#0e1216' }),
  ]);
  board.position.set(0, -0.15, -0.35);
  board.receiveShadow = true;
  world.add(board);
  // loop: front straight (visible), down the sides, back through the tunnel
  const xe = BW / 2 - 0.55, c = 0.45;
  const corners = [new THREE.Vector2(-xe, TRACK_Z), new THREE.Vector2(xe, TRACK_Z), new THREE.Vector2(xe, TUNNEL_Z), new THREE.Vector2(-xe, TUNNEL_Z)];
  route = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[(i + 3) % 4], p = corners[i], b = corners[(i + 1) % 4];
    route.push(p.clone().add(a.clone().sub(p).normalize().multiplyScalar(c)), p.clone().add(b.clone().sub(p).normalize().multiplyScalar(c)));
  }
  segLen = route.map((p, i) => p.distanceTo(route[(i + 1) % route.length]));
  total = segLen.reduce((a, b) => a + b, 0);
  strip(0.6, 0.0012, new THREE.MeshStandardMaterial({ color: '#1a2028', roughness: 0.6, metalness: 0.4 }), world);
  strip(0.52, 0.0025, new THREE.MeshStandardMaterial({ color: '#040506', roughness: 0.95, metalness: 0.05 }), world);
  strip(0.03, 0.008, new THREE.MeshBasicMaterial({ color: '#ff4d4f', transparent: true, opacity: 0.6, depthWrite: false }), world);
  strip(0.2, 0.006, new THREE.MeshBasicMaterial({ color: '#ff2a3a', transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false }), world);
  // wall between the towers and the far track, with a light line along its top
  const wall = box(BW - 0.5, 0.3, 0.1, GEN.armor, 0.02);
  wall.position.set(0, 0, WALL_Z);
  world.add(wall);
  const line = new THREE.Mesh(new THREE.BoxGeometry(BW - 0.6, 0.006, 0.012), glow(ROLE.ice, 0.5));
  line.position.set(0, 0.303, WALL_Z + 0.04);
  world.add(line);
  // covered tunnel over the far straight
  const tunnel = box(BW - 1.7, 0.16, 0.72, GEN.gunmetal, 0.03);
  tunnel.position.set(0, 0, TUNNEL_Z);
  world.add(tunnel);
  for (const sx of [-1, 1]) { const mouth = box(0.08, 0.2, 0.8, GEN.trim, 0.01); mouth.position.set(sx * (BW / 2 - 0.85), 0, TUNNEL_Z); world.add(mouth); }
  // towers
  slots.forEach((s) => s.tower.root.parent?.remove(s.tower.root));
  // round 15 compares two Sandbox body concepts side by side (A, B at Mk I and Mk II); rounds 13-14 have Mk I-II only
  const concepts = lineage === 'sandbox' && version === 'r15';
  const apexes = lineage === 'sandbox' && version === 'apex';
  const dlk = lineage === 'throttler' && version === 'dlk';
  const blockouts = lineage === 'sandbox' && (version === 'apex' || version === 'r22');
  const stages: [Stage, string, string][] = dlk
    ? [['mk4', 'INSPECTOR IV · PANOPTICON', 'FOR COMPARISON'], ['mk4', 'A · HOURGLASS', 'DEADLOCK CONCEPT'], ['mk4', 'B · GOVERNOR', 'DEADLOCK CONCEPT'], ['remote2', 'REMOTE II · BREACH', 'FOR COMPARISON']]
    : apexes
    ? [['mk3', 'INSPECTOR IV · PANOPTICON', 'BLOCK-OUT'], ['mk3', 'THROTTLER IV · DEADLOCK', 'BLOCK-OUT'], ['cluster2', 'CLUSTER II · HIVE', 'BLOCK-OUT'], ['remote2', 'REMOTE II · BREACH', 'BLOCK-OUT']]
    : blockouts
    ? [['mk3', 'INSPECTOR III', 'FOR COMPARISON'], ['mk3', 'THROTTLER III', 'FOR COMPARISON'], ['cluster2', 'CLUSTER II · HIVE', 'BLOCK-OUT'], ['remote2', 'REMOTE II · BREACH', 'BLOCK-OUT']]
    : concepts
    ? [['mk1', 'A · SANDBOX I', 'OCTANT CAPSULE'], ['mk2', 'A · SANDBOX II', 'OCTANT CAPSULE'], ['mk1', 'B · SANDBOX I', 'SPLIT MONOLITH'], ['mk2', 'B · SANDBOX II', 'SPLIT MONOLITH']]
    : lineage === 'sandbox' && (version === 'r17' || version === 'r16' || version === 'r13' || version === 'r14') ? L.stages.slice(0, 2) : version === 'r18' || (lineage === 'sandbox' && (version === 'current' || version === 'r24' || version === 'r25')) ? L.stages : L.stages.filter(([st]) => (!st.endsWith('2') || st === 'mk2') && (st !== 'mk4' || version === 'current' || version === 'r32' || version === 'hg' || version === 'r43' || version === 'r46' || version === 'chunky'));
  slots = stages.map(([stage, name, nick], i) => {
    const tower = dlk ? ([() => new PanopticonBlockout(), () => new DeadlockHourglass(), () => new DeadlockGovernor(), () => new BreachBlockout()][i]() as unknown as LabTower) : apexes ? ([() => new PanopticonBlockout(), () => new Jammer(4), () => new HiveBlockout(), () => new BreachBlockout()][i]() as unknown as LabTower) : blockouts ? ([() => buildTower('inspector', 'mk3'), () => buildTower('throttler', 'mk3'), () => new HiveR22(), () => new BreachR22()][i]() as unknown as LabTower) : concepts ? (i >= 2 ? new SandboxMonolith(stage as Exclude<Stage, 'mk3'>) : new SandboxR15A(stage as Exclude<Stage, 'mk3'>)) as unknown as LabTower : makeTower(lineage, stage);
    const x = (i - (n - 1) / 2) * spacing;
    tower.root.position.set(x, 0, 0);
    world.add(tower.root);
    tower.onFire = onFire;
    return { tower, name, nick, x, z: 0 };
  });
  // labels
  labelsEl.innerHTML = '';
  labelEls = slots.map((s, i) => {
    const el = document.createElement('div');
    el.className = 'lbl';
    el.innerHTML = `<b style="color:${L.color}">${s.name}</b><span>${s.nick}</span>`;
    labelsEl.append(el);
    return el;
  });
  solo = null;
  updateNote();
  renderVersionMenu();
  packets[0].dist = 0;
  focusGoal.copy(HOME); zoomGoal = 1;
  resize();
  if (CHECK) {
    const report = slots.map((s) => ({ tower: `${L.label} ${s.name}`, clips: findClipping(s.tower.root) }));
    console.log('CLIPCHECK ' + JSON.stringify(report));
    console.log('FLOATCHECK ' + JSON.stringify(slots.map((s) => ({ tower: `${L.label} ${s.name}`, floating: findFloating(s.tower.root) }))));
  }
}

/* ---------------------------------------------------------- test packets */
// Each shell face carries its own outward direction and a random seed, so exposed shells can split apart face by face.
function faceted(geo: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo, pos = g.getAttribute('position'), n = pos.count;
  const dir = new Float32Array(n * 3), seed = new Float32Array(n), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < n; f += 3) {
    a.fromBufferAttribute(pos, f); b.fromBufferAttribute(pos, f + 1); c.fromBufferAttribute(pos, f + 2);
    const d = a.add(b).add(c).normalize(), r = Math.abs(Math.sin((f + 1) * 12.9898 + k * 78.233) * 43758.5453) % 1;
    for (let v = 0; v < 3; v++) { dir.set([d.x, d.y, d.z], (f + v) * 3); seed[f + v] = r; }
  }
  g.setAttribute('aFace', new THREE.BufferAttribute(dir, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  return g;
}
// Exposed (in an amplifying field, Jammer III on; user, round 49: lit edges made it look armored): the shell plates
// split apart from each other and jitter, uneven, so the core shows through the gaps.
function exposable(m: THREE.MeshStandardMaterial, u: { uOpen: { value: number }; uT: { value: number } }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOpen = u.uOpen; sh.uniforms.uT = u.uT;
    sh.vertexShader = 'attribute vec3 aFace; attribute float aSeed; uniform float uOpen; uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float jt = sin(uT * 29.0 + aSeed * 40.0) * sin(uT * 17.0 + aSeed * 13.0);
      transformed += aFace * uOpen * (0.025 + 0.045 * aSeed + 0.012 * jt);`);
  };
  m.customProgramCacheKey = () => 'exposable';
}

// Invincible: hits strip layers, layers regrow, nothing dies. Shows layered health without emptying the board.
interface Packet { g: THREE.Group; core: THREE.Mesh; coreMat: THREE.MeshStandardMaterial; shells: THREE.Mesh[]; mats: THREE.MeshStandardMaterial[]; expose: { uOpen: { value: number }; uT: { value: number } }; exposed: number; lag: number; jit: THREE.Vector3; ghost: THREE.LineSegments; ghostR: THREE.LineSegments; jam: number; slices: Slice[]; cuts: number[]; burst: number; burstIn: number; reroll: number; shadow: THREE.Mesh; pool: THREE.Mesh; layers: number; hits: number; regrow: number; dist: number; pos: THREE.Vector3 }
interface Slice { g: THREE.Group; meshes: THREE.Mesh[]; lo: THREE.Plane; hi: THREE.Plane; off: number }
const packets: Packet[] = [];
const SLICES = 5;
const camRight = new THREE.Vector3(), _gv = new THREE.Vector3();
for (let i = 0; i < 4; i++) { // packet 0 alone, or a convoy of four with SWARM on
  const g = new THREE.Group();
  const coreMat = glow(ROLE.hot, 3.2);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055, 0), coreMat);
  g.add(core);
  const shells: THREE.Mesh[] = [], mats: THREE.MeshStandardMaterial[] = [];
  const expose = { uOpen: { value: 0 }, uT: { value: 0 } };
  for (let k = 0; k < 3; k++) {
    const m = new THREE.MeshStandardMaterial({ color: '#2a0b0d', emissive: ROLE.hot, emissiveIntensity: 0.9 - k * 0.2, transparent: true, opacity: 0.42 - k * 0.08, metalness: 0.2, roughness: 0.3, depthWrite: false });
    exposable(m, expose);
    const s = new THREE.Mesh(faceted(new THREE.OctahedronGeometry(0.1 + k * 0.055, 0), k), m);
    mats.push(m); shells.push(s); g.add(s);
  }
  // jammed by a Jammer: a ghost of the outer shell splits off sideways in the Jammer's color (signal interference)
  const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(shells[2].geometry), new THREE.LineBasicMaterial({ color: JAMMER_COL.clone().multiplyScalar(1.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(ghost);
  // and a red one splits off the other way: the color channels coming apart
  const ghostR = new THREE.LineSegments(ghost.geometry, new THREE.LineBasicMaterial({ color: ROLE.hot.clone().multiplyScalar(1.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(ghostR);
  // torn apart: copies of the body, each clipped to one horizontal slice, shown instead of it during a glitch burst
  const slices: Slice[] = [];
  for (let k = 0; k < SLICES; k++) {
    const lo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hi = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const sg = new THREE.Group(); sg.visible = false;
    const meshes = [core, ...shells].map((m) => {
      const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.clippingPlanes = [lo, hi];
      if (m !== core) exposable(mat, expose);
      const c = new THREE.Mesh(m.geometry, mat); sg.add(c); return c;
    });
    scene.add(sg); slices.push({ g: sg, meshes, lo, hi, off: 0 });
  }
  const shadow = contactShadow(0.16), pool = lightPool(ROLE.hot, 0.5);
  scene.add(g, shadow, pool);
  packets.push({ g, core, coreMat, shells, mats, expose, exposed: 0, lag: 0, jit: new THREE.Vector3(), ghost, ghostR, jam: 0, slices, cuts: [0, 0.2, 0.4, 0.6, 0.8, 1], burst: 0, burstIn: Math.random(), reroll: 0, shadow, pool, layers: 3, hits: 0, regrow: 0, dist: 0, pos: g.position });
}

/* ----------------------------------------------------------------- effects */
interface Fx { obj: THREE.Object3D; t: number; T: number; update: (k: number) => void }
const fx: Fx[] = [];
function addFx(obj: THREE.Object3D, T: number, update: (k: number) => void): void { scene.add(obj); fx.push({ obj, t: 0, T, update }); }
const additive = (color: THREE.Color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
function nearestPacket(p: THREE.Vector3): Packet | null {
  let best: Packet | null = null, bd = 0.6;
  for (const k of packets) { const d = k.pos.distanceTo(p); if (d < bd) { bd = d; best = k; } }
  return best;
}
const batch = new Batch();
scene.add(batch.group);
const shots = new ShotFx(batch);
/** The Sandbox line's shots, drawn by the same module the game uses. */
function onShot(e: FireEvent): void {
  const from = e.muzzles ?? [e.from], strike = (p: THREE.Vector3, n: number) => { const k = nearestPacket(p); if (k) hit(k, n); };
  if (e.kind === 'rail') {
    const at = nearestPacket(e.to)?.pos.clone() ?? e.to.clone();
    shots.rail(from[0], at, 0.09, !!e.big);
    shots.add(0.09, () => {}, () => { strike(at, 6); shots.seal(at, 0.4, 'rail', at.clone().sub(from[0]).normalize(), e.big); if (e.big) shots.add(0.22, () => {}, () => shots.rupture(at, 0.9)); });
  } else if (e.kind === 'lob') {
    const z = e.to.clone().setY(0);
    shots.lob(from[0], z, 0.85, 0.8, { dims: 4 }, () => { shots.seal(z, 0.8, 'cell'); strike(z.setY(0.28), 3); });
  } else {
    const n = from.length, zs = Array.from({ length: n }, (_, i) => e.to.clone().add(new THREE.Vector3((i - (n - 1) / 2) * 0.5, 0, 0)).setY(0));
    shots.salvo(from, zs, zs.map((_, i) => 0.85 + i * 0.07), 0.5, (i) => { shots.seal(zs[i], 0.5, 'small'); strike(zs[i].clone().setY(0.28), 1); });
  }
}
function onFire(e: FireEvent): void {
  if (e.kind === 'lob' || e.kind === 'salvo' || e.kind === 'rail') return onShot(e);
  const to = e.to.clone();
  const pk = nearestPacket(to);
  if (e.kind === 'field') {
    if (pk) { hit(pk, 1); burstShards(pk.pos, (e.tier ?? 1) + 1); }
    return;
  }
  if (e.kind === 'beam') {
    const len = e.from.distanceTo(to);
    const m = additive(e.color.clone().multiplyScalar(2.2));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, len, 6), m);
    beam.position.copy(e.from).add(to).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(e.from).normalize());
    addFx(beam, 0.1, (k) => { m.opacity = 1 - k; beam.scale.set(1 + k * 1.5, 1, 1 + k * 1.5); });
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), additive(e.color.clone().multiplyScalar(2)));
    spark.position.copy(to);
    addFx(spark, 0.15, (k) => { (spark.material as THREE.MeshBasicMaterial).opacity = 1 - k; spark.scale.setScalar(1 + k * 2); });
    if (pk) hit(pk, 1);
  } else {
    // Sandbox: a tesseract cage forms around the target, then folds in on itself
    cage(to, 0.16, e.tier === 1 ? 3 : 4, 0);
    for (let i = 0; i < (e.bomblets ?? 0); i++) {
      const a = (i / (e.bomblets ?? 1)) * Math.PI * 2 + 0.4;
      cage(to.clone().add(new THREE.Vector3(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32)), 0.07, 3, 0.12 + i * 0.05);
      if (pk) hit(pk, 1);
    }
    if (pk) hit(pk, 3);
  }
}
function cage(at: THREE.Vector3, size: number, dims: 3 | 4, delay: number): void {
  const tz = new Tesseract(ROLE.area, size, dims, 1.4);
  tz.group.position.copy(at);
  tz.setOpacity(0);
  const T = 0.75 + delay, d0 = delay / T;
  addFx(tz.group, T, (k) => {
    const u = Math.max(0, (k - d0) / (1 - d0));
    // forms over the first 40% (opacity eases in, no pop), then folds in and fades
    tz.scale = u < 0.4 ? 1.35 - (u / 0.4) * 0.35 : 1 - ((u - 0.4) / 0.6) ** 1.5 * 0.95;
    tz.setOpacity(u <= 0 ? 0 : u < 0.4 ? u / 0.4 : 1 - ((u - 0.4) / 0.6) ** 2);
    tz.xw = u * 7; tz.zw = u * 4.5; tz.tumble = u * 2;
    tz.update();
    if (k >= 1) tz.dispose();
  });
}
function hit(p: Packet, n: number): void {
  p.hits += n;
  p.regrow = 1.8;
  for (const m of p.mats) m.emissiveIntensity = Math.min(2.2, m.emissiveIntensity + 0.3); // heat builds under fire, no per-hit flash
  if (p.hits >= 5) {
    p.hits = 0;
    if (p.layers > 1) { p.layers--; burstShards(p.pos, 6); }
    else burstShards(p.pos, 3);
  }
}
function burstShards(c0: THREE.Vector3, n: number): void {
  const c = c0.clone();
  for (let i = 0; i < n; i++) {
    const f = new THREE.Mesh(new THREE.TetrahedronGeometry(0.025 + Math.random() * 0.015), additive(new THREE.Color('#ffb08a')));
    const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.3 + 0.3, (Math.random() - 0.5) * 2);
    addFx(f, 0.5, (k) => { f.position.set(c.x + v.x * k * 0.6, c.y + v.y * k * 0.6 - 0.6 * k * k, c.z + v.z * k * 0.6); f.rotation.set(k * 9, k * 7, 0); (f.material as THREE.MeshBasicMaterial).opacity = 1 - k; });
  }
}
/* Target brackets: four corners that face the camera, wherever a tower is locked on. */
const brackets: THREE.LineSegments[] = [];
function bracket(): THREE.LineSegments {
  const s = 0.17, k = 0.07, p: number[] = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.push(sx * s, sy * s, 0, sx * s, sy * (s - k), 0, sx * s, sy * s, 0, sx * (s - k), sy * s, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: ROLE.dmg.clone().multiplyScalar(1.8), transparent: true, depthTest: false }));
  l.renderOrder = 10;
  scene.add(l);
  return l;
}

/* ------------------------------------------------------------------ camera */
let azim = 0, elev = THREE.MathUtils.degToRad(48), turntable = false, slow = false, hostiles = true, swarm = false;
const HOME = new THREE.Vector3(0, 0.3, -0.1);
const focus = HOME.clone(), focusGoal = HOME.clone();
let zoom = 1, zoomGoal = 1;
function placeCamera(): void {
  const d = 30;
  camera.position.set(focus.x + Math.sin(azim) * Math.cos(elev) * d, focus.y + Math.sin(elev) * d, focus.z + Math.cos(azim) * Math.cos(elev) * d);
  camera.lookAt(focus);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
}
function resize(): void {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  const aspect = w / h;
  let halfW = BW / 2 + 0.2, halfH = halfW / aspect;
  if (halfH < 2.75) { halfH = 2.75; halfW = halfH * aspect; }
  Object.assign(camera, { left: -halfW, right: halfW, top: halfH, bottom: -halfH });
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// One finger / left mouse: pan. Two fingers / right mouse / shift: rotate. Pinch / wheel: zoom.
// Tap a tower: zoom in and solo it (only it engages). Tap empty board: back to the full view.
let drag: { x: number; y: number; lx: number; ly: number; rotate: boolean; moved: boolean } | null = null;
const touches = new Map<number, { x: number; y: number }>();
let pinch0 = 0, pinchZoom = 1, mid0 = { x: 0, y: 0 }, azim0 = 0, elev0 = 0;
let solo: number | null = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    pinch0 = Math.hypot(a.x - b.x, a.y - b.y); pinchZoom = zoomGoal;
    mid0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; azim0 = azim; elev0 = elev;
    drag = null;
    return;
  }
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, rotate: e.button === 2 || e.shiftKey, moved: false };
});
function pan(dx: number, dy: number): void {
  const upp = (camera.top - camera.bottom) / camera.zoom / innerHeight;
  const rx = Math.cos(azim), rz = -Math.sin(azim), fx = -Math.sin(azim), fz = -Math.cos(azim);
  const k = upp / Math.max(0.3, Math.sin(elev));
  focusGoal.x += -rx * dx * upp + fx * dy * k;
  focusGoal.z += -rz * dx * upp + fz * dy * k;
  focusGoal.x = THREE.MathUtils.clamp(focusGoal.x, -BW / 2, BW / 2);
  focusGoal.z = THREE.MathUtils.clamp(focusGoal.z, -BD / 2, BD / 2);
  focus.copy(focusGoal);
}
canvas.addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    zoomGoal = THREE.MathUtils.clamp(pinchZoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch0, 0.8, 6);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    azim = azim0 - (mx - mid0.x) * 0.008;
    elev = THREE.MathUtils.clamp(elev0 + (my - mid0.y) * 0.006, THREE.MathUtils.degToRad(15), THREE.MathUtils.degToRad(85));
    return;
  }
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) drag.moved = true;
  const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
  drag.lx = e.clientX; drag.ly = e.clientY;
  if (!drag.moved) return;
  if (drag.rotate) { azim -= dx * 0.008; elev = THREE.MathUtils.clamp(elev + dy * 0.006, THREE.MathUtils.degToRad(15), THREE.MathUtils.degToRad(85)); }
  else pan(dx, dy);
});
const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
canvas.addEventListener('pointerup', (e) => {
  touches.delete(e.pointerId);
  if (drag && !drag.moved) {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
    if (ray.ray.intersectPlane(ground, hitP)) {
      let best = -1, bd = 0.95;
      slots.forEach((sl, i) => { const d = Math.hypot(hitP.x - sl.x, hitP.z - sl.z); if (d < bd) { bd = d; best = i; } });
      setSolo(best >= 0 ? best : null);
    }
  }
  drag = null;
});
canvas.addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); drag = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomGoal = THREE.MathUtils.clamp(zoomGoal * Math.pow(1.0015, -e.deltaY), 0.8, 6); }, { passive: false });
function setSolo(i: number | null): void {
  solo = i;
  if (i === null) { focusGoal.copy(HOME); zoomGoal = 1; }
  else { focusGoal.set(slots[i].x, 0.35, slots[i].z); zoomGoal = Math.max(zoomGoal, 2.4); }
  updateNote();
}

const $ = (id: string) => document.getElementById(id)!;
$('swarm').addEventListener('click', () => { swarm = !swarm; $('swarm').classList.toggle('on', swarm); });
$('hostiles').addEventListener('click', () => { hostiles = !hostiles; $('hostiles').classList.toggle('on', hostiles); });
$('turn').addEventListener('click', () => { turntable = !turntable; $('turn').classList.toggle('on', turntable); if (!turntable) { azim = 0; elev = THREE.MathUtils.degToRad(48); } });
$('slow').addEventListener('click', () => { slow = !slow; $('slow').classList.toggle('on', slow); });
$('gameover').addEventListener('click', () => showCompromised({ waves: 9, of: 15, vector: 'WAN-2 · SPYWARE', kills: 214, earned: 1260, onRetry: () => {}, onMenu: () => {} }));
document.querySelectorAll<HTMLButtonElement>('[data-lineage]').forEach((b) => {
  b.classList.toggle('on', b.dataset.lineage === lineage);
  b.addEventListener('click', () => {
    lineage = b.dataset.lineage as Lineage;
    version = 'current';
    document.querySelectorAll('[data-lineage]').forEach((x) => x.classList.toggle('on', x === b));
    buildWorld();
  });
});

function updateNote(): void {
  const L = LINEAGES[lineage];
  const vLabel = VERSIONS[lineage].find((x) => x.id === version)?.label ?? '';
  const parts: string[] = [];
  if (version !== 'current') parts.push(`COMPARING · ${vLabel.toUpperCase()}`);
  else if (!L.redone) parts.push('NOT REDONE YET · OLD MODELS');
  if (solo !== null && slots[solo]) parts.push(`SOLO · ${slots[solo].name} · TAP EMPTY BOARD TO EXIT`);
  document.getElementById('note')!.textContent = parts.join('   ');
}

/* ------------------------------------------------------------ compare menu */
const menu = $('vermenu');
$('more').addEventListener('click', (e) => { e.stopPropagation(); menu.classList.toggle('open'); });
addEventListener('click', () => menu.classList.remove('open'));
menu.addEventListener('click', (e) => e.stopPropagation());
function renderVersionMenu(): void {
  menu.innerHTML = `<div class="vm-h">COMPARE ${LINEAGES[lineage].label} MODELS</div>`;
  for (const v of VERSIONS[lineage]) {
    const b = document.createElement('button');
    b.className = `vm-i${v.id === version ? ' on' : ''}`;
    b.textContent = v.label;
    b.addEventListener('click', () => {
      menu.classList.remove('open');
      if (v.id === '2d') { open2d(); return; }
      version = v.id;
      buildWorld();
    });
    menu.append(b);
  }
}
$('close2d').addEventListener('click', () => $('frames2d').classList.remove('open'));
/** The 2D sheet is drawn for 1280x720; scale it to fit whatever screen this is. */
function open2d(): void {
  const f = $('frames2d').querySelector('iframe') as HTMLIFrameElement;
  const k = Math.min(innerWidth / 1280, innerHeight / 720);
  Object.assign(f.style, { width: '1280px', height: '720px', transform: `scale(${k})`, transformOrigin: '0 0', position: 'absolute', left: `${(innerWidth - 1280 * k) / 2}px`, top: `${(innerHeight - 720 * k) / 2}px` });
  $('frames2d').classList.add('open');
}

/* ------------------------------------------------------------------ labels */
const labelsEl = $('labels');
let labelEls: HTMLElement[] = [];
const v = new THREE.Vector3();
function placeLabels(): void {
  slots.forEach((s, i) => {
    v.set(s.x, 0, s.z + 0.62).project(camera);
    labelEls[i].style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`;
    labelEls[i].style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
  });
}

/* -------------------------------------------------------------------- loop */
buildWorld();
let last = performance.now(), tAcc = 0, frames = 0, fpsAt = performance.now();
const fpsEl = $('fps');
function frame(now: number): void {
  if (!stepping) requestAnimationFrame(frame);
  const realDt = stepping ? stepDt : Math.min(0.05, (now - last) / 1000);
  last = now;
  const dt = slow ? realDt * 0.3 : realDt;
  tAcc += dt;
  if (turntable && !drag) azim += realDt * 0.35;
  focus.lerp(focusGoal, Math.min(1, realDt * 5));
  zoom += (zoomGoal - zoom) * Math.min(1, realDt * 5);
  placeCamera();

  const visible: Packet[] = [];
  packets.forEach((p, i) => {
    p.dist = i === 0 ? p.dist + dt * 1.15 : packets[0].dist - i * 0.55; // the convoy follows packet 0
    along(p.dist - p.lag * p.jam, p.pos); // jammed: snapped back in a glitch burst, then rubber-bands forward
    p.pos.y = 0.28 + Math.sin(tAcc * 3 + p.dist) * 0.025;
    const show = hostiles && (swarm || i === 0) && !inTunnel(p.pos);
    p.g.visible = p.shadow.visible = p.pool.visible = show;
    if (show) visible.push(p);
    p.regrow -= dt;
    if (p.regrow <= 0 && p.layers < 3) { p.layers++; p.regrow = 1.2; }
    p.shells.forEach((s, k) => { s.visible = k < p.layers; s.rotation.y += dt * (0.8 + k * 0.5); s.rotation.x += dt * 0.4; });
    p.g.scale.setScalar(0.7 + 0.3 * (p.layers / 3));
    p.coreMat.emissive.copy(ROLE.hot).lerp(new THREE.Color('#ffd9a8'), 1 - p.layers / 3);
    for (const m of p.mats) m.emissiveIntensity += (0.8 - m.emissiveIntensity) * Math.min(1, dt * 1.5);
    p.shadow.position.set(p.pos.x, 0.003, p.pos.z);
    p.pool.position.set(p.pos.x, 0.004, p.pos.z);
  });
  // towers see hostiles in range and in front of the wall, nearest first
  const lockSet = new Set<THREE.Vector3>();
  for (const s of slots) {
    const ts = visible
      .filter((p) => p.pos.z > WALL_Z && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) <= s.tower.range)
      .sort((a, b) => Math.hypot(a.pos.x - s.x, a.pos.z - s.z) - Math.hypot(b.pos.x - s.x, b.pos.z - s.z))
      .map((p) => p.pos);
    if (pinned === slots.indexOf(s)) ts.unshift(pinPos.set(s.x + 0.9, 0.12, s.z + 0.9));
    s.tower.update(dt, tAcc, solo === null || slots[solo] === s ? ts : []);
    for (const l of s.tower.locks) lockSet.add(l);
  }
  // malware inside an amplifying field (Jammer III on) is exposed: its shell plates split apart and jitter
  for (const p of packets) {
    const amp = slots.some((s) => (s.tower as unknown as { amplifies?: boolean; alert: number }).amplifies && (s.tower as unknown as { alert: number }).alert > 0.5 && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) <= s.tower.range && (solo === null || slots[solo] === s));
    p.exposed += ((amp ? 1 : 0) - p.exposed) * Math.min(1, dt * 3);
    p.expose.uOpen.value = p.exposed; p.expose.uT.value = tAcc;
  }
  // malware inside a Jammer's field glitches (user, round 49: the old snaps only read as rubber banding): in bursts its
  // body tears into horizontal slices that jump sideways and re-cut a few times, and its color channels come apart (an
  // aqua and a red outline split off either side; faint all the time inside the field, wide in a burst). Motion, never
  // a brightness flash: the slices hold the body's light, only displaced.
  camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  for (const [i, p] of packets.entries()) {
    const jammed = slots.some((s) => (s.tower as unknown as { jams?: boolean }).jams && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) <= s.tower.range && (solo === null || slots[solo] === s));
    p.jam += ((jammed ? 1 : 0) - p.jam) * Math.min(1, dt * 4);
    const ex = p.exposed;
    p.burstIn -= dt; p.burst -= dt;
    p.lag *= Math.exp(-dt * 3.2); // rubber-bands back up to where it should be
    if (p.burstIn <= 0) {
      p.burst = 0.14 + Math.random() * 0.2 + 0.08 * ex; p.burstIn = p.burst + (0.3 + Math.random() * 0.7) * (1 - 0.5 * ex); p.reroll = 0;
      if (p.jam > 0.4) p.lag = (0.1 + Math.random() * 0.06) * (1 + 0.3 * ex); // the snap back, inside the burst
    }
    const inBurst = p.burst > 0 && p.jam > 0.4 && p.g.visible;
    // exposed traffic jitters all the time
    if (ex > 0.01) { p.jit.set(Math.sin(tAcc * 31 + i * 3) * Math.sin(tAcc * 13 + i), Math.sin(tAcc * 27 + i * 5) * 0.5, Math.sin(tAcc * 23 + i * 7) * Math.sin(tAcc * 11)); p.pos.addScaledVector(p.jit, 0.012 * ex * p.jam); }
    // jammed at every tier, it stays torn: small slice shifts the whole time it's in the field, big tears in a burst
    const torn = p.jam > 0.4 && p.g.visible;
    if (torn && !inBurst && p.slices.some((sl) => Math.abs(sl.off) > 0.04)) p.reroll = 0; // a burst just ended
    if (torn && (p.reroll -= dt) <= 0) { // re-cut: uneven slices, some thrown sideways, some left in place
      p.reroll = inBurst ? 0.07 + Math.random() * 0.05 : 0.12 + Math.random() * 0.16;
      const c = [0, 1]; for (let k = 1; k < SLICES; k++) c.push(0.1 + Math.random() * 0.8);
      p.cuts = c.sort((a, b) => a - b);
      for (const sl of p.slices) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        sl.off = inBurst
          ? (Math.random() < 0.35 - 0.15 * ex ? 0 : dir * (0.03 + Math.random() * 0.07) * (1 + 0.6 * ex))
          : (Math.random() < 0.5 - 0.2 * ex ? 0 : dir * (0.012 + Math.random() * 0.02) * (1 + 0.5 * ex));
      }
    }
    p.core.visible = !torn;
    if (torn) for (const sh of p.shells) sh.visible = false;
    const sc = p.g.scale.x, cy = p.pos.y, half = 0.23 * sc;
    p.slices.forEach((sl, k) => {
      sl.g.visible = torn;
      if (!torn) return;
      sl.g.position.copy(p.pos).addScaledVector(camRight, sl.off * sc);
      sl.g.scale.setScalar(sc);
      sl.lo.constant = k === 0 ? 100 : -(cy - half + p.cuts[k] * 2 * half);
      sl.hi.constant = k === SLICES - 1 ? 100 : cy - half + p.cuts[k + 1] * 2 * half;
      sl.meshes.forEach((m, j) => {
        const src = j === 0 ? p.core : p.shells[j - 1];
        m.rotation.copy(src.rotation); m.visible = j === 0 || j - 1 < p.layers;
        const a = src.material as THREE.MeshStandardMaterial, b = m.material as THREE.MeshStandardMaterial;
        b.emissive.copy(a.emissive); b.emissiveIntensity = a.emissiveIntensity; b.opacity = a.opacity;
      });
    });
    // the color channels come apart; in a burst the aqua one is left behind where the packet should be (the
    // afterimage it was snapped back from), so the rubber band reads as the glitch it is
    const split = (inBurst ? 0.05 + 0.025 * Math.sin(tAcc * 9 + i) : 0.025) / sc;
    p.ghostR.position.copy(camRight).multiplyScalar(-split);
    p.ghost.position.copy(camRight).multiplyScalar(split);
    if (p.lag * p.jam > 0.005) { along(p.dist, _gv); _gv.y = p.pos.y; p.ghost.position.add(_gv.sub(p.pos).divideScalar(sc)); }
    (p.ghost.material as THREE.LineBasicMaterial).opacity = (inBurst ? 0.65 : 0.3 + 0.35 * Math.min(1, p.lag * 8)) * p.jam;
    (p.ghostR.material as THREE.LineBasicMaterial).opacity = (inBurst ? 0.5 : 0.22) * p.jam;
    p.ghost.rotation.copy(p.shells[2].rotation); p.ghostR.rotation.copy(p.shells[2].rotation);
  }
  const locks = [...lockSet];
  while (brackets.length < locks.length) brackets.push(bracket());
  brackets.forEach((b, i) => {
    b.visible = i < locks.length;
    if (b.visible) { b.position.copy(locks[i]); b.quaternion.copy(camera.quaternion); b.scale.setScalar(1 + 0.08 * Math.sin(tAcc * 12)); }
  });
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    const k = Math.min(1, f.t / f.T);
    f.update(k);
    if (k >= 1) { scene.remove(f.obj); fx.splice(i, 1); }
  }
  shots.update(dt);
  batch.flush(tAcc);
  if (shots.shake > 0) { camera.position.x += (Math.random() - 0.5) * shots.shake * 0.5; camera.position.y += (Math.random() - 0.5) * shots.shake * 0.5; }
  placeLabels();
  composer.render();
  frames++;
  if (now - fpsAt > 1000) { fpsEl.textContent = `${Math.round((frames * 1000) / (now - fpsAt))} FPS`; frames = 0; fpsAt = now; }
}
let stepping = false, stepDt = 1 / 30;
let pinned: number | null = null;
const pinPos = new THREE.Vector3();
requestAnimationFrame(frame);
(window as unknown as { __lab: unknown }).__lab = {
  /** Test hook: stops the clock and renders `n` frames of `dt` seconds, so slow renderers can film real motion. */
  step: (n: number, dt = 1 / 30) => { stepping = true; stepDt = dt; for (let i = 0; i < n; i++) frame(performance.now()); },
  shots, batch,
  three: THREE, // for test scripts (the moving-parts clip sweep)
  get slots() { return slots; },
  get packets() { return packets; }, // test hook: jam / exposed state
  focusOn: (i: number, z = 2.6, y?: number) => { setSolo(i); zoomGoal = z; if (y !== undefined) focusGoal.y = y; },
  unsolo: () => setSolo(null),
  setVersion: (v: Version) => { version = v; buildWorld(); },
  setView: (a: number, el: number) => { azim = a; elev = el; },
  setLineage: (l: Lineage) => { lineage = l; buildWorld(); },
  /** Test hook: feeds tower i a fixed target in front of it (null to stop), so slow screenshots can catch any state. */
  pin: (i: number | null) => { pinned = i; },
  setSwarm: (on: boolean) => { swarm = on; $('swarm').classList.toggle('on', swarm); },
  /** Test hook: puts the hostile on the front straight just before tower i. */
  parkNear: (i: number) => {
    const v = new THREE.Vector3();
    let best = 0, bd = 1e9;
    for (let d = 0; d < total; d += 0.05) { along(d, v); if (v.z <= WALL_Z) continue; const dd = Math.hypot(v.x - slots[i].x, v.z - slots[i].z); if (dd < bd) { bd = dd; best = d; } }
    packets[0].dist = best - 0.5;
  },
};
document.body.dataset.ready = '1';
