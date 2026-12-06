/**
 * Jammer (round 47; it replaces the Throttler and its hourglass): equipment built to jam. It makes everything near it
 * lag, the player's own traffic included. Aqua.
 *
 * Personality (user): none, on purpose. A passive sentry running its program: always on, never turning toward
 * anything. Its activity shows as broadcast swells rolling out over the ground (round 50) that break into a jagged
 * waveform where they cross the traffic it's jamming, as waveforms between its whips from III, and on the jammed
 * traffic itself (torn slices, split color channels, a snap back).
 *
 * Body: a lattice radio mast (three legs, cross bracing, open) with a cabinet at its foot. The structure is true; the
 * mess lives in the gear and cabling.
 *
 * Growth (round 47, user: tiers had read as "25% of a static final form", tier I as the apex sawed off). Each tier is
 * its own complete tower: its own mast profile tapering to its own antenna head, linked to the others by systems that
 * are upgraded (a part may be rebuilt as the next generation of the same part; never swapped for an unrelated product,
 * never kept unchanged just because tier I had it).
 *   base      I two-layer plinth, bolted foot plates / II a third layer, inlays, gussets / III pier footings under the
 *             legs with lit bands, a wider top deck / IV an armored skirt with vents round the middle layer, anchor
 *             the rank crests on the bottom layer's corners at every tier (shared; see rankCrest)
 *   mast      I two bays, steep taper, zigzag lacing / II three bays, X braces, splice plates / III four bays, a
 *             walkway / IV five bays, armored leg sleeves, a railing on the walkway
 *   head      the focus. A cap plate, a pipe mast and three sidearms carrying the whips. I short arms, stub whips (one
 *             bent), the lamp on the pipe / II knee-braced arms, straight whips with loading coils, a short omni with
 *             the lamp on its tip / III a lit frame ring joining the arm ends, sleeved whips with lit tips, a taller
 *             omni with lit rings / IV armored arms and mounts, a rotator turning a Yagi, the omni above it, a beacon
 *   waves     swells on the ground at every tier, a little stronger and quicker each tier (I sags) / waveforms between
 *             the whips from III (antennas activated), IV taller, denser, two layered voices. II's loading coils light
 *             up instead.
 *   panels, cabinet, brick, amps, cables: as round 45-46, refitted to each tier's mast.
 * Grind (IV) shows as load: the amps' heat glow builds, the fans spin faster, the ping readout climbs, the waves run louder and quicker.
 *
 * Photosensitivity: the waves change height, never brightness; bars rise and fall smoothly (beats around 1 Hz).
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint, rankCrest, ring, strut } from './kit';
import { Tower3D } from './core';

const D = Math.PI / 180;
export const JAMMER_COL = new THREE.Color('#00e4ff'); // aqua, the user's pick (round 44): bluer than the target swatch on purpose, so it reads as aqua on the navy board
const COL = JAMMER_COL;
/** The triangle is this tower's shape (user, round 46: three legs, three faces). Corners of a triangle of inradius
 *  `inr` with a corner at angle 0 (toward the camera, where leg 0 stands), each corner cut back by `cut` of the side. */
function triPts(inr: number, cut = 0.1): THREE.Vector2[] {
  const R = inr * 2, side = R * Math.sqrt(3), c = side * cut, out: THREE.Vector2[] = [];
  const v = (k: number) => new THREE.Vector2(Math.sin((k * 120 * Math.PI) / 180) * R, Math.cos((k * 120 * Math.PI) / 180) * R);
  for (let k = 0; k < 3; k++) {
    const p = v(k), prev = v(k + 2), next = v(k + 1);
    out.push(p.clone().add(prev.clone().sub(p).setLength(c)), p.clone().add(next.clone().sub(p).setLength(c)));
  }
  return out;
}
/** A flat slab (or ring, with `hole`) on the triangle, thickness h, origin at its bottom center. */
function tri(inr: number, h: number, mat: THREE.Material, hole = 0, cut = 0.1): THREE.Mesh {
  const s = new THREE.Shape(triPts(inr, cut));
  if (hole > 0) s.holes.push(new THREE.Path(triPts(hole, cut).reverse()));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, h, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** A thin closed outline along a triangle of inradius `inr` (lit rims, rails), tube radius `tr`. */
function triLoop(inr: number, tr: number, mat: THREE.Material, cut = 0.1): THREE.Mesh {
  const pts = triPts(inr, cut).map((q) => new THREE.Vector3(q.x, 0, q.y));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.05);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 60, tr, 6, true), mat);
}
/** Coax jacket: near black, so the leads read against the pale mast. */
const SHEATH = new THREE.MeshStandardMaterial({ color: '#16191e', metalness: 0.1, roughness: 0.6 });
/** Galvanized steel for the lattice: a pale, matte value so the open frame keeps a clear shape (round 46). */
const GALV = new THREE.MeshStandardMaterial({ color: '#b3bdc7', metalness: 0.3, roughness: 0.5 });
/** Radome: pale fiberglass over the panels, whips and the omni. */
const GLASSFIBER = new THREE.MeshStandardMaterial({ color: '#9aa6b2', metalness: 0.05, roughness: 0.5 });
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const _p = new THREE.Vector3();

/** A cable from a to b that sags under its own weight by `droop`; its ends are recorded for the floating check. */
function cable(a: THREE.Vector3, b: THREE.Vector3, droop: number, r: number, mat: THREE.Material, push?: THREE.Vector3): THREE.Mesh {
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= droop;
  if (push) mid.add(push); // keeps the slack clear of whatever it hangs in front of
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, r, 6), mat);
  m.castShadow = true; m.userData.joint = true; m.userData.ends = [a.clone(), b.clone()];
  return m;
}

/* -------------------------------------------------------------------- waves */
// A real waveform (user, round 48-49: "VOCAL WAVES"; "don't try to mimic one, BE one"): dense, thin vertical lines,
// symmetric round a bright center line, each line's height jagged against its neighbors like audio samples, gathered
// into louder passages, the tips fading, colored in a cool gradient along its length (aqua, blue, a touch of
// violet). It sits in place (user): no line moves sideways; heights change smoothly every frame. Idle it murmurs
// (low, jagged noise); with traffic it spikes and reacts. Used twice: hung between the whips (III on), and laid round
// the range on the ground (every tier, always on).
const WAVE_LIB = `
  float h11(float n){ return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
  float sn(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
  // a value that drifts smoothly from one random level to the next, out of step with its neighbors
  float tn(float k, float t){ float s = t + h11(k * 7.13) * 9.0, i = floor(s), f = fract(s); f = f * f * (3.0 - 2.0 * f);
    return mix(h11(k * 1.37 + i * 17.17), h11(k * 1.37 + (i + 1.0) * 17.17), f); }
  // loud passages along the wave: a profile that slowly morphs into the next (it never travels)
  float prof(float c, float clock, float seed){ float s = clock * 0.22 + seed, i = floor(s), f = fract(s); f = f * f * (3.0 - 2.0 * f);
    float a = sn(c * 5.0 + i * 13.1) * 0.75 + sn(c * 13.0 + i * 7.7) * 0.25;
    float b = sn(c * 5.0 + (i + 1.0) * 13.1) * 0.75 + sn(c * 13.0 + (i + 1.0) * 7.7) * 0.25;
    return mix(a, b, f); }
  // one line's height, 0..1: idle murmur, or speech when busy
  float lineH(float k, float c, float clock, float level, float seed){
    float j = tn(k + seed * 101.0, clock * (2.2 + 2.8 * level));
    float j2 = tn(k * 3.1 + seed * 57.0, clock * (3.5 + 3.0 * level));
    float idle = 0.05 + 0.4 * j * (0.35 + 0.65 * j2);
    float e = prof(c, clock, seed); e = smoothstep(0.25, 0.95, e);
    float speech = e * (0.2 + 0.8 * j * j2 * 1.6);
    return min(1.0, mix(idle, idle * 0.6 + speech, level));
  }
  vec3 pal(float s){
    vec3 v = vec3(0.42, 0.36, 1.0), b = vec3(0.16, 0.5, 1.0), a = vec3(0.0, 0.88, 1.0), m = vec3(0.25, 1.0, 0.88);
    return s < 0.3 ? mix(v, b, s / 0.3) : s < 0.65 ? mix(b, a, (s - 0.3) / 0.35) : mix(a, m, (s - 0.65) / 0.35 * 0.5);
  }
  // u: position in lines (continuous); pxu: lines per pixel; y: -1..1 across the wave; py: y per pixel
  vec3 wave(float u, float pxu, float y, float py, float N, float pin, float clock, float level, float seed, float cs, float lineK, float haloK){
    float k = floor(u), c = (k + 0.5) / N;
    float h = pin * lineH(k, c, clock, level, seed);
    float bw = 0.17, d = abs(fract(u) - 0.5);
    float cov = 1.0 - smoothstep(bw - pxu * 0.5, bw + pxu * 0.5, d);
    cov = mix(cov, 0.4, smoothstep(0.3, 0.6, pxu));                 // lines closer than ~2px blend into a fill
    float ay = abs(y), hh = max(h, py);
    float vert = 1.0 - smoothstep(hh - py, hh + py, ay);
    float fade = mix(1.0, 0.3, clamp(ay / hh, 0.0, 1.0));
    vec3 col = pal(clamp(sn(c * cs + seed * 3.0) * 1.15 - 0.05, 0.0, 1.0));
    float lw = max(0.02, py * 0.6);
    float line = (1.0 - smoothstep(lw, lw + py * 1.5, ay)) * pin;
    float halo = exp(-ay * ay / 0.06) * haloK * pin * (0.4 + h);
    return col * (cov * vert * fade * 1.25 + halo + line * lineK);
  }`;

// between two whips: an upright ribbon (a curtain hung between them, so the lines stand vertical like the antennas)
const WAVE_VS = `uniform vec3 uA; uniform vec3 uB; uniform float uW; varying vec2 vUv;
  void main(){
    vec3 p = mix(uA, uB, position.x); p.y += position.y * uW;
    vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
const WAVE_FS = `uniform float uClock; uniform float uLevel; uniform float uSeed; uniform float uBars; uniform float uStr; uniform float uLayers;
  varying vec2 vUv;
  ${WAVE_LIB}
  void main(){
    float x = vUv.x, y = vUv.y, py = fwidth(y);
    float u = x * uBars, pxu = fwidth(u);
    float pin = pow(sin(3.14159 * x), 0.6);
    vec3 col = wave(u, pxu, y, py, uBars, pin, uClock, uLevel, uSeed, 2.0, 0.5, 0.1);
    if (uLayers > 1.5) { float u2 = x * uBars * 1.37 + 0.31; col += 0.45 * wave(u2, fwidth(u2), y, py, uBars * 1.37, pin, uClock * 1.1, uLevel, uSeed + 4.1, 2.6, 0.0, 0.0); }
    gl_FragColor = vec4(col * uStr, 1.0);
  }`;
const WAVE_GEO = (() => { const g = new THREE.PlaneGeometry(1, 2, 1, 1); g.translate(0.5, 0, 0); return g; })();
type WaveU = { uA: { value: THREE.Vector3 }; uB: { value: THREE.Vector3 }; uW: { value: number }; uClock: { value: number }; uLevel: { value: number }; uSeed: { value: number }; uBars: { value: number }; uStr: { value: number }; uLayers: { value: number } };
function waveBand(a: THREE.Vector3, b: THREE.Vector3, o: { w: number; bars: number; str: number; layers: number; seed: number }): { m: THREE.Mesh; u: WaveU } {
  const u: WaveU = {
    uA: { value: a.clone() }, uB: { value: b.clone() }, uW: { value: o.w }, uClock: { value: o.seed * 5 }, uLevel: { value: 0 },
    uSeed: { value: o.seed }, uBars: { value: o.bars }, uStr: { value: o.str }, uLayers: { value: o.layers },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: WAVE_VS, fragmentShader: WAVE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const m = new THREE.Mesh(WAVE_GEO, mat); m.frustumCulled = false; m.renderOrder = 3;
  return { m, u };
}

// The broadcast on the ground (user, round 50): soft swells roll out from the mast at a steady cadence, two or three
// in flight so it reads as a constant broadcast, not a ping; each is a wide, faint band (a sharper leading edge, a
// long soft tail), and each dies out exactly at the range, so the range shows by where the swells fade (no drawn edge;
// the full edge is game UI, shown when selected or placing). Where a swell passes over traffic it's jamming it comes
// alive: the front wobbles and breaks into the jagged waveform around the packet. More traffic, quicker swells.
const MAX_HITS = 8;
const SWELL_FS = `uniform float uClock; uniform float uLevel; uniform float uSeed; uniform float uR; uniform float uR0; uniform float uPhase;
  uniform float uFlight; uniform float uSpace; uniform float uStr; uniform float uN; uniform vec3 uHit[${MAX_HITS}];
  varying vec2 vP;
  ${WAVE_LIB}
  void main(){
    float d = length(vP), ang = atan(vP.y, vP.x);
    float x = (d - uR0) / (uR - uR0);
    if (x <= 0.0 || x >= 1.0) discard;
    // traffic nearby: how close this spot is to a jammed packet
    float q = 0.0;
    for (int i = 0; i < ${MAX_HITS}; i++) {
      if (float(i) >= uN) break;
      vec2 dv = vP - uHit[i].xy;
      q = max(q, uHit[i].z * exp(-dot(dv, dv) / 0.12));
    }
    // where this spot sits relative to the swells; near traffic the front wobbles, jagged
    float s = x * uFlight - uPhase;
    s += q * 0.16 * (sn(ang * 18.0 + uClock * 2.3 + uSeed) - 0.5);
    float f = fract(s);
    float lead = exp(-pow((f - 0.5) / 0.07, 2.0)), tail = exp(-pow((f - 0.5) / 0.22, 2.0));
    float band = f > 0.5 ? lead : tail;
    float fade = (1.0 - smoothstep(0.72, 1.0, x)) * smoothstep(0.0, 0.08, x) * mix(1.0, 0.65, x);   // dies at the range
    vec3 tint = vec3(0.05, 0.75, 1.0);
    vec3 col = tint * band * fade * (1.0 - 0.6 * q) * (1.0 + 0.35 * uLevel) * uStr;
    // alive: the waveform where the swell crosses the traffic, lines standing across the front
    if (q > 0.01) {
      float N = floor(6.2832 * uR / uSpace);
      float u = (ang / 6.2832 + 0.5) * N;
      float pxw = length(fwidth(vP)), pxu = pxw / (6.2832 * max(d, 0.05) / N);
      float y = (f - 0.5) / 0.2, py = fwidth(s) / 0.2;
      col += wave(u, pxu, y, py, N, 1.0, uClock, q, uSeed, 7.0, 0.0, 0.0) * q * fade * 0.9;
    }
    gl_FragColor = vec4(col, 1.0);
  }`;
type SwellU = { uClock: { value: number }; uLevel: { value: number }; uSeed: { value: number }; uR: { value: number }; uR0: { value: number }; uPhase: { value: number }; uFlight: { value: number }; uSpace: { value: number }; uStr: { value: number }; uN: { value: number }; uHit: { value: THREE.Vector3[] } };

export class Jammer extends Tower3D {
  readonly amplifies: boolean;
  /** The lab glitches packets inside a Jammer's field. */
  readonly jams = true;
  private fans: THREE.Object3D[] = [];
  private heat: THREE.MeshStandardMaterial;
  private yagi: THREE.Object3D | null = null;
  private grind = 0;
  private ping = 14;
  private pingShown = -1;
  private pingTex!: THREE.CanvasTexture;
  private pingCtx!: CanvasRenderingContext2D;
  private waves: WaveU[] = [];
  private ring!: SwellU;
  private period: number;
  private clock = 0;
  private sput = 1;
  private level = 0;

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, r = this.root;
    this.amplifies = T >= 3;
    // always on, so its lights hold one level; only the amplifiers' heat glow rises, with load
    const inlay = this.addGlow(COL, 1.25, 1.25);
    const lit = this.addGlow(COL, 1.6, 1.6);
    this.heat = this.addGlow(COL, 0.6, 0.9);
    this.base(COL, [0.45, 0.6, 0.7, 0.8][T - 1], [0.32, 0.4, 0.44, 0.46][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* ---------------------------------------------------------------- base */
    // It reforms every tier (user, round 47: it used to gain one layer at II and then never change).
    let yDeck: number, lowDeck: number;
    if (T === 1) {
      at(tri(0.24, 0.045, GEN.gunmetal), 0, 0, 0, r);
      joint(at(tri(0.242, 0.004, inlay), 0, 0.02, 0, r));
      at(tri(0.175, 0.04, GEN.armor), 0, 0.045, 0, r);
      yDeck = 0.085; lowDeck = 0.045;
    } else {
      at(tri(0.275, 0.03, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(tri(0.277, 0.004, inlay), 0, 0.012, 0, r));
      at(tri(0.23, 0.045, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(tri(0.232, 0.004, inlay), 0, 0.05, 0, r));
      at(tri(T >= 3 ? 0.19 : 0.175, 0.04, GEN.armor), 0, 0.075, 0, r); // III on: a wider top deck for the piers
      yDeck = 0.115; lowDeck = 0.075;
    }
    if (T === 4) {
      // an armored skirt leaning against each face of the middle layer, with vents and a lit strip
      for (const fa of [60 * D, 180 * D, 300 * D]) {
        const g = at(new THREE.Group(), Math.sin(fa) * 0.247, 0.03, Math.cos(fa) * 0.247, r); g.rotation.y = fa;
        const pl = joint(at(box(0.3, 0.05, 0.012, GEN.armor, 0.003), 0, 0, 0, g)); pl.rotation.x = -0.42;
        for (let k = 0; k < 5; k++) joint(at(box(0.026, 0.006, 0.004, GEN.rubber, 0.001), -0.1 + k * 0.05, 0.018, 0.012, pl));
        joint(at(box(0.22, 0.004, 0.003, lit, 0.001), 0, 0.037, 0.0065, pl));
      }
    }
    // the rank crests on the bottom layer's three corners (shared by every tower; see rankCrest)
    for (let k = 0; k < 3; k++) {
      const a = k * 120 * D, cr = at(rankCrest(T, lit, lit), Math.sin(a) * (T === 1 ? 0.385 : 0.44), T === 1 ? 0.045 : 0.03, Math.cos(a) * (T === 1 ? 0.385 : 0.44), r);
      cr.rotation.y = a;
    }

    /* ------------------------------------------------------------- the mast */
    // Each tier has its own profile: the legs taper from a wide foot to a narrow top where the head sits, so every
    // tier ends in a finished mast head (round 46's one straight taper, cut off at each tier's height, left tier I
    // with a wide, flat, unfinished top).
    const P = [
      { H: 0.24, nB: 2, R0: 0.15, Rt: 0.05 },
      { H: 0.36, nB: 3, R0: 0.16, Rt: 0.046 },
      { H: 0.48, nB: 4, R0: 0.17, Rt: 0.044 },
      { H: 0.54, nB: 5, R0: 0.18, Rt: 0.044 },
    ][T - 1];
    const pier = T >= 3 ? 0.022 : 0;
    const y0 = yDeck + pier, top = y0 + P.H, bay = P.H / P.nB;
    const R = (y: number) => P.R0 - ((P.R0 - P.Rt) * (y - y0)) / P.H;
    const LEGS = [0, 120 * D, 240 * D];
    const leg = (a: number, y: number, out = 0) => V(Math.sin(a) * (R(y) + out), y, Math.cos(a) * (R(y) + out));
    /** Center of the face between legs a - 60 and a + 60 (faces at 60, 180, 300 degrees), pushed out by `out`. */
    const face = (fa: number, y: number, out = 0) => V(Math.sin(fa) * (R(y) * 0.5 + out), y, Math.cos(fa) * (R(y) * 0.5 + out));
    const FACES = [60 * D, 180 * D, 300 * D];
    const BAY = 60 * D; // the cabinet's door faces out through this face's open bottom bay
    const legR = [0.0145, 0.016, 0.0175, 0.019][T - 1];
    const braceR = T === 1 ? 0.0055 : T === 4 ? 0.007 : 0.0065;
    const addStrut = (a: THREE.Vector3, b: THREE.Vector3, rad: number, mat: THREE.Material) => { const m = strut(a, b, rad, mat); joint(m); r.add(m); return m; };
    for (const a of LEGS) {
      addStrut(leg(a, y0), leg(a, top), legR, GALV);
      const f = leg(a, y0);
      if (pier) { // III on: a pier footing under each leg, with a lit band on its outer face
        const pg = at(new THREE.Group(), f.x, yDeck, f.z, r); pg.rotation.y = a;
        joint(at(box(0.062, pier, 0.062, GEN.gunmetal, 0.004), 0, 0, 0, pg));
        joint(at(box(0.04, 0.004, 0.003, lit, 0.001), 0, pier * 0.45, 0.031, pg));
      }
      // foot plate and anchor bolts; II on, gussets either side of the leg
      const fp = joint(at(box(0.05, 0.008, 0.05, GEN.gunmetalDark, 0.002), f.x, y0, f.z, r)); fp.rotation.y = a;
      for (const [bx, bz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const o = V(bx * 0.017, 0, bz * 0.017).applyAxisAngle(V(0, 1, 0), a);
        joint(at(cyl(0.004, 0.012, GEN.trim, 6), f.x + o.x, y0 + 0.004, f.z + o.z, r));
      }
      if (T >= 2) for (const sd of [-1, 1]) {
        const g = joint(at(box(0.004, 0.03, 0.022, GEN.gunmetal, 0.001), f.x, y0 + 0.006, f.z, r));
        g.rotation.y = a; g.position.add(V(Math.cos(a) * sd * 0.0095, 0, -Math.sin(a) * sd * 0.0095));
      }
      if (T === 4) { // armored sleeves round the leg feet, each with a lit band
        addStrut(leg(a, y0 + 0.004), leg(a, y0 + 0.085), 0.021, GEN.armor);
        addStrut(leg(a, y0 + 0.06), leg(a, y0 + 0.068), 0.0225, lit);
      }
    }
    for (let s = 0; s < P.nB; s++) {
      const yb = y0 + s * bay, yt = yb + bay;
      for (const fa of FACES) {
        const a1 = fa - 60 * D, a2 = fa + 60 * D;
        if (s > 0 || fa !== BAY) {
          if (T === 1) { // flat zigzag lacing, the cheapest bracing there is
            addStrut(leg(a1, yb + 0.012), leg(a2, yb + bay / 2), braceR, GALV);
            addStrut(leg(a2, yb + bay / 2), leg(a1, yt), braceR, GALV);
          } else { // X braces, crossing at the face center
            addStrut(leg(a1, yb + (s === 0 ? 0.015 : 0)), leg(a2, yt), braceR, GALV);
            addStrut(leg(a2, yb + (s === 0 ? 0.015 : 0)), leg(a1, yt), braceR, GALV);
          }
        }
        addStrut(leg(a1, yt), leg(a2, yt), braceR + 0.0005, GALV); // the horizontal at the bay's top
        if (s < P.nB - 1) addStrut(leg(a1, yt).add(V(0, -0.009, 0)), leg(a2, yt).add(V(0, -0.011, 0)), 0.0048, lit); // a lit conduit under it
        if (s === 0 && fa === BAY) addStrut(leg(a1, y0 + 0.135), leg(a2, y0 + 0.135), braceR + 0.001, GALV); // the bay header over the cabinet
      }
      if (T >= 2 && s < P.nB - 1) for (const a of LEGS) { // splice plates where the bays bolt together
        const p = leg(a, yt); const sp = joint(at(box(0.024, 0.03, 0.024, GEN.gunmetal, 0.003), p.x, yt - 0.015, p.z, r)); sp.rotation.y = a;
      }
    }

    /* ------------------------------------------------------------- the head */
    // Every tier ends in a finished mast head: a cap plate, a pipe mast, three sidearms carrying the whips, and the
    // main antenna on the pipe. It's the tower's focus and the part that matures most.
    {
      const g = new THREE.CylinderGeometry(R(top) + 0.022, R(top) + 0.022, 0.012, 3); g.translate(0, 0.006, 0);
      joint(at(new THREE.Mesh(g, T === 4 ? GEN.armor : GEN.gunmetal), 0, top - 0.004, 0, r));
      if (T >= 3) joint(at(triLoop((R(top) + 0.022) * 0.5, 0.0025, lit, 0), 0, top + 0.004, 0, r));
    }
    const pipeH = [0.05, 0.07, 0.08, 0.2][T - 1]; // IV: a telescoped pipe lifts the Yagi's sweep clear above the whips
    const pipeR = T === 1 ? 0.009 : 0.011;
    at(cyl(pipeR, pipeH + 0.008, GEN.trim, 12), 0, top + 0.004, 0, r);
    const pipeTop = top + 0.004 + pipeH;
    if (T >= 2) joint(at(cyl(pipeR + 0.006, 0.016, GEN.gunmetal, 12), 0, top + 0.012, 0, r)); // clamp collar
    if (T === 4) { joint(at(cyl(pipeR + 0.004, 0.1, GEN.trim, 12), 0, top + 0.028, 0, r)); joint(at(cyl(pipeR + 0.007, 0.012, GEN.gunmetal, 12), 0, top + 0.122, 0, r)); joint(at(cyl(pipeR + 0.0075, 0.004, lit, 12), 0, top + 0.126, 0, r)); } // the heavier lower stage and its lock collar
    // sidearms out over each leg, the whips at their ends
    const armY = top + 0.02, reach = [0.075, 0.095, 0.11, 0.125][T - 1];
    const whipLen = [[0.1, 0.12, 0.11], [0.13, 0.15, 0.14], [0.15, 0.17, 0.16], [0.16, 0.18, 0.17]][T - 1];
    const tips: { base: THREE.Vector3; dir: THREE.Vector3; len: number }[] = [];
    const armEnd = (a: number) => V(Math.sin(a) * reach, armY, Math.cos(a) * reach);
    LEGS.forEach((a, i) => {
      const e = armEnd(a);
      const ar = addStrut(V(Math.sin(a) * pipeR, armY, Math.cos(a) * pipeR), e, T === 4 ? 0.007 : 0.0055, T === 4 ? GEN.armor : GEN.gunmetal);
      ar.castShadow = true;
      if (T >= 2) addStrut(leg(a, top - 0.035), e.clone().add(V(-Math.sin(a) * 0.012, -0.004, -Math.cos(a) * 0.012)), 0.0035, GEN.gunmetal); // knee brace up from the leg
      const g = at(new THREE.Group(), e.x, armY, e.z, r); g.rotation.y = a;
      joint(at(box(0.024, 0.016, 0.024, GEN.gunmetal, 0.003), 0, -0.008, 0, g)); // the mount clamped on the arm end
      let by = 0.008;
      if (T === 4) { joint(at(cyl(0.014, 0.026, GEN.armor, 14), 0, by, 0, g)); joint(at(ring(0.0145, 0.003, lit, 14), 0, by + 0.019, 0, g)); by += 0.026; }
      joint(at(cyl(0.01, 0.01, GEN.trim, 10), 0, by, 0, g)); // screw-on base
      by += 0.01;
      const shaft = at(new THREE.Group(), 0, by, 0, g);
      shaft.rotation.x = T === 1 && i === 2 ? 0.4 : 0.08; // splayed a little; on I one got knocked
      const len = whipLen[i], wr = T === 1 ? 0.0045 : 0.0055;
      at(cyl(wr, len, GEN.gunmetalDark, 8), 0, 0, 0, shaft);
      if (T >= 2) { joint(at(cyl(wr + 0.0035, 0.026, GEN.gunmetal, 10), 0, 0, 0, shaft)); joint(at(cyl(wr + 0.006, 0.024, GEN.trim, 12), 0, len * 0.42, 0, shaft)); } // ferrule, loading coil
      if (T >= 2) joint(at(cyl(wr + 0.0068, 0.007, inlay, 12), 0, len * 0.42 + 0.0085, 0, shaft)); // the coil's winding, lit (energized, II on)
      if (T >= 3) joint(at(cyl(wr + 0.0025, len * 0.34, GLASSFIBER, 10), 0, 0.026, 0, shaft)); // fiberglass sleeve
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(wr + 0.003, 10, 8), T >= 3 ? lit : GEN.trim), 0, len, 0, shaft));
      shaft.updateMatrixWorld(true);
      const b0 = shaft.localToWorld(V(0, 0, 0)).sub(r.position), b1 = shaft.localToWorld(V(0, 1, 0)).sub(r.position);
      tips.push({ base: b0, dir: b1.sub(b0).normalize(), len });
    });
    // III on: a frame ring joining the arm ends, with a lit edge
    if (T >= 3) for (let i = 0; i < 3; i++) {
      const e1 = armEnd(LEGS[i]), e2 = armEnd(LEGS[(i + 1) % 3]);
      e1.add(V(0, -0.012, 0)); e2.add(V(0, -0.012, 0));
      addStrut(e1, e2, T === 4 ? 0.0055 : 0.0045, T === 4 ? GEN.armor : GEN.gunmetal);
      addStrut(e1.clone().add(V(0, -0.006, 0)), e2.clone().add(V(0, -0.006, 0)), 0.0022, lit);
    }
    // the main antenna on the pipe: I the lamp alone / II a short omni with the lamp on its tip / III a taller omni with
    // lit rings / IV a rotator turning a Yagi, the omni rising above it, the beacon on top
    const lamp = (y: number, parent: THREE.Object3D) => {
      joint(at(cyl(0.014, 0.01, GEN.gunmetalDark, 12), 0, y, 0, parent));
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit), 0, y + 0.01, 0, parent));
    };
    const omni = (y: number, h: number, rings: number, parent: THREE.Object3D) => {
      joint(at(cyl(0.009, h, GLASSFIBER, 12), 0, y, 0, parent));
      for (let k = 0; k < rings; k++) joint(at(cyl(0.0105, 0.006, lit, 12), 0, y + (h * (k + 1)) / (rings + 1), 0, parent));
      lamp(y + h, parent);
      return y + h + 0.022;
    };
    let headTop = pipeTop;
    if (T === 1) { lamp(pipeTop, r); headTop = pipeTop + 0.022; }
    else if (T === 2) headTop = omni(pipeTop, 0.085, 1, r);
    else if (T === 3) headTop = omni(pipeTop, 0.12, 2, r);
    else {
      at(cyl(0.026, 0.036, GEN.armor, 16), 0, pipeTop, 0, r); // the rotator (round: it turns)
      joint(at(ring(0.027, 0.003, lit, 16), 0, pipeTop + 0.026, 0, r));
      const head = at(new THREE.Group(), 0, pipeTop + 0.036, 0, r);
      joint(at(cyl(0.008, 0.05, GEN.trim, 10), 0, 0, 0, head)); // the pole
      joint(at(box(0.02, 0.02, 0.32, GEN.gunmetal, 0.004), 0, 0.022, 0.02, head)); // the boom
      for (let e = 0; e < 7; e++) { // the elements, longest at the back (reflector) to shortest at the front
        const ez = -0.12 + e * 0.047, len = 0.19 - e * 0.015;
        joint(at(box(len, 0.007, 0.007, GEN.trim, 0.002), 0, 0.029, ez, head));
        for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 6), lit), sx * len / 2, 0.0325, ez, head));
      }
      headTop = omni(0.05, 0.09, 2, head) + pipeTop + 0.036;
      this.yagi = head;
    }
    void headTop;

    /* --------------------------------------------------------- the cabinet */
    // At the mast's foot inside the legs, its door looking out through the open bottom bay.
    const cg = at(new THREE.Group(), 0, yDeck, 0, r); cg.rotation.y = BAY;
    const cw = 0.1, ch = 0.105, cd = 0.072, cz = 0.002;
    at(box(cw, ch, cd, T >= 3 ? GEN.gunmetalDark : GEN.gunmetal, 0.006), 0, 0, cz, cg);
    const door = cz + cd / 2;
    if (T === 1) for (const [sx, sy] of [[-1, 0.015], [1, 0.015], [-1, ch - 0.015], [1, ch - 0.015]]) // bare screws
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8).rotateX(Math.PI / 2), GEN.trim), sx * (cw / 2 - 0.012), sy, door + 0.002, cg));
    if (T >= 2) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) joint(at(box(0.014, ch - 0.01, 0.014, GEN.rubber, 0.004), sx * (cw / 2), 0.005, cz + sz * (cd / 2), cg)); // bumpers
      for (const sx of [-1, 1]) joint(at(box(0.012, 0.022, 0.008, GEN.trim, 0.002), sx * (cw / 2 + 0.004), ch * 0.55, cz + 0.01, cg)); // latches
      const hood = joint(at(box(cw + 0.014, 0.006, cd + 0.03, GEN.armor, 0.002), 0, ch, cz + 0.012, cg)); hood.rotation.x = 0.06; // sun hood
    }
    if (T >= 3) { // machined door with light in its seams, louvres on the sides
      for (const [w, h, x, yy] of [[cw - 0.02, 0.003, 0, 0.01], [cw - 0.02, 0.003, 0, ch - 0.013], [0.003, ch - 0.02, -(cw / 2 - 0.01), 0.01], [0.003, ch - 0.02, cw / 2 - 0.01, 0.01]] as number[][])
        joint(at(box(w, h, 0.003, lit, 0.001), x, yy, door + 0.0005, cg));
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) joint(at(box(0.004, 0.006, cd * 0.6, GEN.trim, 0.001), sx * (cw / 2 + 0.001), 0.025 + k * 0.016, cz, cg));
    }
    if (T === 4) { // an armored door plate (the readout looks through it) and fins on the sides
      joint(at(box(cw - 0.03, ch * 0.32, 0.008, GEN.armor, 0.003), 0, 0.016, door + 0.003, cg));
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) joint(at(box(0.012, ch * 0.7, 0.003, GEN.fin, 0.001), sx * (cw / 2 + 0.006), 0.016, cz - 0.03 + k * 0.016, cg));
    }
    // the ping readout: the latency it's inflicting (I taped on, II a bezel, III a lit inset, IV an armored frame)
    {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
      this.pingCtx = cv.getContext('2d')!;
      this.pingTex = new THREE.CanvasTexture(cv);
      const w = 0.062, h = 0.026, py = ch * 0.68;
      if (T === 1) { joint(at(box(w + 0.006, h + 0.006, 0.004, GEN.gunmetalDark, 0.001), 0, py - (h + 0.006) / 2, door + 0.001, cg)); for (const sx of [-1, 1]) joint(at(box(0.012, 0.03, 0.002, SHEATH, 0.0005), sx * (w / 2 + 0.001), py - 0.015, door + 0.0035, cg)).rotation.z = sx * 0.3; } // taped on
      else { joint(at(box(w + 0.014, h + 0.014, 0.006, T === 4 ? GEN.armor : GEN.gunmetalDark, 0.002), 0, py - (h + 0.014) / 2, door + 0.001, cg)); }
      if (T >= 3) joint(at(box(w + 0.006, 0.002, 0.002, lit, 0.0005), 0, py - h / 2 - 0.005, door + 0.0045, cg));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.pingTex, toneMapped: false }));
      at(scr, 0, py, door + (T === 1 ? 0.0032 : 0.0042), cg);
      this.drawPing();
    }
    joint(at(box(0.016, 0.005, 0.003, lit, 0.001), cw / 2 - 0.02, ch * 0.2, door + 0.0015, cg)); // status strip
    cg.updateMatrixWorld(true);
    const cabPt = (x: number, yy: number, z: number) => cg.localToWorld(V(x, yy, z)).sub(r.position);

    /* ------------------------------------------------------- the power brick */
    // Same spot every tier, on the lower plinth layer in front of the bay.
    {
      const ba = 15 * D, br = 0.29;
      const bg = at(new THREE.Group(), Math.sin(ba) * br, lowDeck, Math.cos(ba) * br, r); bg.rotation.y = ba + (T === 1 ? 0.35 : 0) + Math.PI / 2;
      let by = 0;
      if (T >= 2) { joint(at(box(0.1, 0.006, 0.062, GEN.gunmetalDark, 0.002), 0, 0, 0, bg)); by = 0.006; } // mounting plate
      if (T === 4) { joint(at(box(0.09, 0.05, 0.056, GEN.armor, 0.006), 0, by, 0, bg)); joint(at(box(0.05, 0.004, 0.003, lit, 0.001), 0, by + 0.035, 0.0285, bg)); } // armored housing
      else {
        joint(at(box(0.075, 0.04, 0.048, GEN.gunmetalDark, 0.007), 0, by, 0, bg));
        joint(at(box(0.01, 0.005, 0.003, lit, 0.001), 0.022, by + 0.025, 0.0245, bg)); // its LED
        if (T >= 2) for (const sx of [-1, 1]) joint(at(box(0.008, 0.044, 0.052, GEN.trim, 0.002), sx * 0.024, by - 0.001, 0, bg)); // straps
        if (T === 3) for (let k = 0; k < 6; k++) joint(at(box(0.004, 0.012, 0.04, GEN.fin, 0.001), -0.03 + k * 0.011, by + 0.04, 0, bg)); // heat sink
      }
      if (T >= 2) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10).rotateZ(Math.PI / 2), GEN.trim), -0.048, by + 0.02, 0, bg)); // connector
      bg.updateMatrixWorld(true);
      const end = bg.localToWorld(V(T >= 2 ? -0.054 : -0.036, by + 0.02, 0)).sub(r.position);
      const into = cabPt(-cw * 0.25, 0.018, door - 0.004);
      r.add(cable(end, into, 0.025, 0.006, SHEATH, V(0, 0.02, 0)));
      if (T === 1) { const tp = cabPt(-cw * 0.25, 0.018, door + 0.004); joint(at(box(0.016, 0.014, 0.006, SHEATH, 0.002), tp.x, tp.y - 0.007, tp.z, r)).rotation.y = BAY; } // the tape over the hole
    }

    /* -------------------------------------------------------------- the amps */
    const amps: THREE.Group[] = [];
    const ampOnLeg = (a: number, yb: number, w: number, h: number, crooked: number) => {
      const p = leg(a, yb + h / 2);
      const g = at(new THREE.Group(), p.x, yb, p.z, r); g.rotation.y = a; g.rotation.z = crooked;
      joint(at(box(0.022, h * 0.7, 0.026, GEN.gunmetal, 0.003), 0, h * 0.15, 0.008, g)); // the bracket, strapped over the leg
      for (const yy of [h * 0.25, h * 0.75]) joint(at(ring(legR + 0.0025, 0.0022, GEN.trim, 12), 0, yy, 0, g)); // hose clamps
      at(box(w, h, 0.042, GEN.armor, 0.006), 0, 0, 0.042, g);
      for (let k = 0; k < 6; k++) joint(at(box(0.0035, h - 0.014, 0.014, GEN.trim, 0.001), (k - 2.5) * (w / 7), 0.007, 0.068, g)); // fins
      joint(at(box(w * 0.7, 0.005, 0.003, this.heat, 0.001), 0, h - 0.014, 0.0635, g)); // heat glow
      if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.006, h + 0.006, 0.05, GEN.gunmetalDark, 0.002), sx * (w / 2 + 0.004), -0.003, 0.046, g)); // heat shroud cheeks
      amps.push(g);
      return g;
    };
    if (T >= 2) {
      const a1 = ampOnLeg(120 * D, y0 + 0.11, 0.064, 0.075, T === 2 ? 0.06 : 0);
      if (T >= 3) { // a fan bolted on top of the first amp
        at(box(0.05, 0.02, 0.04, GEN.gunmetalDark, 0.004), 0, 0.075, 0.042, a1);
        const rotor = at(new THREE.Group(), 0, 0.0955, 0.042, a1);
        for (let k = 0; k < 4; k++) joint(at(box(0.04, 0.003, 0.008, GEN.trim, 0.001), 0, 0, 0, rotor)).rotation.y = (k * Math.PI) / 4;
        this.fans.push(rotor);
        ampOnLeg(240 * D, y0 + 0.2, 0.05, 0.06, -0.04); // a second, smaller amp, higher on the other back leg
      }
      if (T === 4) ampOnLeg(120 * D, y0 + 0.24, 0.056, 0.06, 0.03); // a third, stacked over the first amp's fan
    }

    /* ------------------------------------------------------------ the panels */
    // Sector panels on standoff arms at a face's X brace crossing, one per face from III (three sectors).
    const panelOn = (fa: number, yc: number, crooked: number) => {
      const c = face(fa, yc);
      const g = at(new THREE.Group(), c.x, yc, c.z, r); g.rotation.y = fa;
      joint(at(box(0.03, 0.03, 0.004, GEN.gunmetal, 0.001), 0, -0.015, 0, g)); // gusset at the crossing
      joint(at(box(0.016, 0.016, 0.06, GEN.gunmetal, 0.003), 0, -0.008, 0.026, g)); // standoff arm
      joint(at(cyl(0.007, 0.17, GEN.trim, 10), 0, -0.085, 0.06, g)); // mounting pipe
      const pg = at(new THREE.Group(), 0, 0, 0.082, g); pg.rotation.z = crooked; pg.rotation.x = 0.07;
      const pw = 0.052, ph = 0.13;
      for (const yy of [-0.04, 0.04]) {
        if (T === 2) joint(at(ring(0.009, 0.0022, GEN.trim, 12), 0, yy, -0.022, pg)); // hose clamps round the pipe
        else joint(at(box(0.026, 0.012, 0.03, GEN.gunmetal, 0.003), 0, yy - 0.006, -0.016, pg)); // U-clamps
      }
      if (T === 4) for (let k = 0; k < 4; k++) joint(at(box(pw * 0.8, 0.003, 0.012, GEN.fin, 0.001), 0, -0.05 + k * 0.03, -0.015, pg)); // heat sink behind
      at(box(pw, ph, 0.02, T === 4 ? GEN.gunmetalDark : GEN.gunmetal, 0.005), 0, -ph / 2, -0.008, pg);
      if (T >= 3) joint(at(box(pw - 0.006, ph - 0.01, 0.01, GLASSFIBER, 0.005), 0, -ph / 2 + 0.005, 0.008, pg)); // radome
      for (const sx of [-1, 0, 1]) joint(at(box(0.0045, ph * 0.74, 0.003, inlay, 0.001), sx * pw * 0.26, -ph * 0.37 - 0.008, T >= 3 ? 0.0135 : 0.0035, pg)); // emitter strips
      if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.008, ph + 0.008, 0.03, GEN.armor, 0.002), sx * (pw / 2 + 0.003), -ph / 2 - 0.004, -0.004, pg)); // armored edges
      g.updateMatrixWorld(true);
      return { g, back: (x: number, yy: number) => g.localToWorld(V(x, yy, 0.06)).sub(r.position) };
    };
    const panels: ReturnType<typeof panelOn>[] = [];
    const panelY = y0 + [0, 0.25, 0.29, 0.29][T - 1];
    if (T >= 2) panels.push(panelOn(300 * D, panelY, T === 2 ? 0.08 : 0));
    if (T >= 3) { panels.push(panelOn(60 * D, panelY, 0)); panels.push(panelOn(180 * D, panelY, 0)); }

    /* ------------------------------------------------- walkway and ladder */
    const walkY = y0 + (T === 4 ? 0.33 : 0.32);
    if (T >= 3) {
      // a triangular grating platform; the legs pass up through its corners
      const oa = T === 4 ? 0.118 : 0.108, ia = T === 4 ? 0.054 : 0.05;
      joint(at(tri(oa, 0.01, GEN.gunmetal, ia, 0.06), 0, walkY - 0.01, 0, r));
      for (let k = 0; k < 3; k++) for (const t of [-0.5, 0, 0.5]) { // grating ribs across each side
        const fa = (k * 120 + 60) * D, ta = fa + Math.PI / 2, mr = (oa + ia) / 2;
        const rib = joint(at(box(0.004, 0.003, oa - ia - 0.008, GEN.trim, 0.001), Math.sin(fa) * mr + Math.sin(ta) * t * 0.1, walkY, Math.cos(fa) * mr + Math.cos(ta) * t * 0.1, r)); rib.rotation.y = fa;
      }
      joint(at(triLoop(oa + 0.001, 0.003, lit, 0.06), 0, walkY - 0.005, 0, r)); // lit rim
      if (T === 4) { // the railing
        const rr = oa - 0.006;
        for (const q of triPts(rr, 0.06)) joint(at(cyl(0.0028, 0.05, GEN.trim, 6), q.x, walkY, q.y, r));
        for (const yy of [0.05, 0.026]) joint(at(triLoop(rr, 0.0026, GEN.trim, 0.06), 0, walkY + yy, 0, r));
      }
      // the cable ladder up the front leg
      const out = 0.026, side = V(1, 0, 0);
      for (const sx of [-1, 1]) addStrut(leg(0, y0).add(V(0, 0, out)).addScaledVector(side, sx * 0.013), leg(0, walkY - 0.01).add(V(0, 0, out)).addScaledVector(side, sx * 0.013), 0.003, GEN.trim);
      for (let yy = y0 + 0.03; yy < walkY - 0.02; yy += 0.034) addStrut(leg(0, yy).add(V(0, 0, out)).addScaledVector(side, -0.013), leg(0, yy).add(V(0, 0, out)).addScaledVector(side, 0.013), 0.0024, GEN.trim);
      for (const yy of [y0 + 0.07, y0 + 0.2]) addStrut(leg(0, yy), leg(0, yy).add(V(0, 0, out)), 0.003, GEN.gunmetal); // standoffs
    }

    /* ------------------------------------------- cable management: none */
    // Leads nobody tidied, each connecting two real things. Where a lead is zip-tied along a leg it runs straight and
    // tight against the steel; the mess is in the free spans, which hang in loose loops between the mast and the gear.
    const cab = [0.009, 0.0095, 0.01, 0.011][T - 1];
    const tie = (p: THREE.Vector3, a: number) => { const t = joint(at(box(0.02, 0.007, 0.02, GEN.rubber, 0.002), p.x, p.y - 0.0035, p.z, r)); t.rotation.y = a; };
    const hang = (a: THREE.Vector3, b: THREE.Vector3, rad = cab, push?: THREE.Vector3, sag = 0.32) => r.add(cable(a, b, a.distanceTo(b) * sag, rad, SHEATH, push));
    const along = (la: number, y1: number, y2: number, rad = cab, side = 0) => {
      const n = Math.max(1, Math.round(Math.abs(y2 - y1) / 0.07));
      const p = (y: number) => { const q = leg(la, y, legR + rad * 0.9); return q.add(V(Math.cos(la) * side, 0, -Math.sin(la) * side)); };
      for (let i = 0; i < n; i++) {
        const ya = y1 + ((y2 - y1) * i) / n, yb = y1 + ((y2 - y1) * (i + 1)) / n;
        r.add(cable(p(ya), p(yb), 0.0015, rad, SHEATH));
        tie(p(ya), la);
      }
      return { a: p(y1), b: p(y2) };
    };
    const cabTop = (x: number) => cabPt(x, ch - 0.01, cz);
    const wb = (i: number) => { const e = armEnd(LEGS[i]).multiplyScalar(0.72); e.y = armY - 0.007; return e; }; // clipped up under a sidearm
    if (T <= 2) {
      const run = along(0, y0 + 0.15, top - 0.04);
      hang(cabTop(0.02), run.a, cab, V(0, 0, 0.03));
      hang(run.b, wb(0), cab, V(0, 0, 0.02), 0.3);
    } else {
      // the bundle: three leads side by side up the ladder, tied at the rungs
      const out = 0.026, yA = y0 + 0.05, yB = walkY - 0.02;
      [-0.008, 0, 0.008].forEach((dx, j) => {
        const pa = leg(0, yA).add(V(dx, 0, out)), pb = leg(0, yB).add(V(dx, 0, out));
        r.add(cable(pa, pb, 0.002, cab, SHEATH));
        hang(cabTop(-0.03 + j * 0.03), pa, cab, V(0, 0, 0.025 + j * 0.01), 0.4);
      });
      for (let yy = yA + 0.07; yy < yB; yy += 0.07) tie(leg(0, yy).add(V(0, 0, out)), 0);
      const up = along(0, walkY + 0.02, top - 0.04);
      hang(up.b, wb(0), cab, V(0, 0, 0.02), 0.3);
      // a slack coil hung on a hook under the walkway's front-left edge
      const ha = 330 * D, hr = T === 4 ? 0.125 : 0.115, hp = V(Math.sin(ha) * hr, walkY - 0.01, Math.cos(ha) * hr);
      joint(at(box(0.008, 0.02, 0.008, GEN.trim, 0.002), hp.x, hp.y - 0.02, hp.z, r));
      for (const k of [0, 1, 2]) {
        const c2 = joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.03 + k * 0.004, cab, 6, 20), SHEATH), hp.x, hp.y - 0.05 - k * 0.004, hp.z, r));
        c2.rotation.y = ha + Math.PI / 2 + 0.14 * k;
      }
      hang(V(hp.x, hp.y - 0.02, hp.z), cabTop(-0.045), cab, V(Math.sin(ha) * 0.03, 0, Math.cos(ha) * 0.03), 0.3);
    }
    // a stray lead from the right whip's mount hanging down to the cabinet (I-II), later to the walkway (III-IV)
    r.add(cable(wb(1), T <= 2 ? cabTop(0.045) : V(Math.sin(150 * D) * 0.1, walkY - 0.005, Math.cos(150 * D) * 0.1), T <= 2 ? 0.06 : 0.05, cab * 0.9, SHEATH, V(Math.sin(120 * D) * 0.05, 0, Math.cos(120 * D) * 0.05)));
    if (T >= 2) {
      const a1 = amps[0]; a1.updateMatrixWorld(true);
      const a1b = a1.localToWorld(V(0, 0.004, 0.042)).sub(r.position), a1t = a1.localToWorld(V(-0.02, 0.07, 0.03)).sub(r.position);
      r.add(cable(cabTop(0.04), a1b, 0.05, cab, SHEATH, V(0.03, 0, -0.02)));
      r.add(cable(a1t, panels[0].back(0.0, -0.07), 0.04, cab, SHEATH));
    }
    if (T >= 3) {
      const a2 = amps[1]; a2.updateMatrixWorld(true);
      r.add(cable(cabTop(-0.045), a2.localToWorld(V(0, 0.004, 0.042)).sub(r.position), 0.06, cab, SHEATH, V(-0.03, 0, -0.02)));
      for (const [i, fa] of [[1, 60 * D], [2, 180 * D]] as [number, number][]) {
        const from = V(Math.sin(fa) * 0.095, walkY, Math.cos(fa) * 0.095);
        r.add(cable(from, panels[i].back(0, -0.07), 0.025, cab, SHEATH, V(Math.sin(fa) * 0.03, 0, Math.cos(fa) * 0.03)));
      }
    }
    if (T === 4) {
      // the Yagi's heavy feed: a loose service loop down off the rotator, then tied flat down the front leg
      const yf = along(0, walkY + 0.02, top - 0.06, cab * 1.15, 0.018);
      hang(V(0, pipeTop + 0.008, 0.024), yf.b, cab * 1.15, V(0, 0, 0.05), 0.4);
      const a3 = amps[2]; a3.updateMatrixWorld(true);
      r.add(cable(a3.localToWorld(V(0, 0.004, 0.042)).sub(r.position), amps[0].localToWorld(V(0.02, 0.07, 0.042)).sub(r.position), 0.03, cab, SHEATH, V(0.02, 0, 0)));
      // a cable reel on the lower deck, front left, paying out to the cabinet
      const ra = -12 * D, rp = V(Math.sin(ra) * 0.303, lowDeck, Math.cos(ra) * 0.303);
      const rl = at(new THREE.Group(), rp.x, rp.y, rp.z, r); rl.rotation.y = ra;
      for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.006, 16).rotateZ(Math.PI / 2), GEN.gunmetal), sx * 0.022, 0.046, 0, rl));
      joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 14).rotateZ(Math.PI / 2), GEN.rubber), 0, 0.046, 0, rl));
      for (const sx of [-1, 1]) joint(at(box(0.006, 0.046, 0.02, GEN.trim, 0.002), sx * 0.028, 0, 0, rl));
      r.add(cable(V(rp.x, rp.y + 0.07, rp.z), cabPt(-cw / 2 + 0.01, 0.03, door - 0.01), 0.03, cab, SHEATH, V(0, 0.01, 0.02)));
    }

    /* ------------------------------------------- waves between the whips */
    // III on, when the antennas are activated (user, round 49: I and II carry none). III three, IV taller, denser and
    // two layered voices.
    if (T >= 3) {
      const at3 = (i: number, f: number) => tips[i].base.clone().addScaledVector(tips[i].dir, tips[i].len * f);
      const look = T === 3 ? { w: 0.056, bars: 56, str: 1.05, layers: 1 } : { w: 0.064, bars: 76, str: 1.05, layers: 2 };
      let seed = 0.37;
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
        const s = waveBand(at3(i, 0.62), at3(j, 0.62), { ...look, seed: (seed += 1.618) });
        r.add(s.m); this.waves.push(s.u);
      }
    }

    /* ------------------------------------------- the broadcast: swells on the ground */
    // The range shows by where the swells die (user, round 50: no constant edge needed). Each tier broadcasts a little
    // stronger and quicker.
    {
      this.period = [5.0, 4.5, 4.1, 3.7][T - 1];
      this.ring = {
        uClock: { value: 0 }, uLevel: { value: 0 }, uSeed: { value: 2.3 + T }, uR: { value: this.range }, uR0: { value: 0.2 },
        uPhase: { value: Math.random() }, uFlight: { value: 2.2 }, uSpace: { value: 0.016 }, uStr: { value: [0.026, 0.029, 0.032, 0.035][T - 1] },
        uN: { value: 0 }, uHit: { value: Array.from({ length: MAX_HITS }, () => new THREE.Vector3()) },
      };
      const S = this.range + 0.05, g = new THREE.PlaneGeometry(2 * S, 2 * S); g.rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: this.ring,
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SWELL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const m = at(new THREE.Mesh(g, mat), 0, 0.006, 0, r); m.renderOrder = 2;
    }
  }

  /** Redraws the ping readout (only when the number changes). */
  private drawPing(): void {
    const v = Math.min(999, Math.round(this.ping));
    if (v === this.pingShown) return;
    this.pingShown = v;
    const c = this.pingCtx;
    c.fillStyle = '#071214'; c.fillRect(0, 0, 128, 48);
    c.fillStyle = '#5ff0ef'; c.font = 'bold 34px monospace'; c.textBaseline = 'middle';
    c.fillText(String(v).padStart(3, ' '), 6, 26);
    c.font = 'bold 16px monospace'; c.fillStyle = '#3fbdb5'; c.fillText('ms', 92, 30);
    this.pingTex.needsUpdate = true;
  }

  protected animate(dt: number, t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;
    // how hard it's working: rises quickly with the traffic in range (more packets, louder), settles back slowly
    const want = Math.min(1, targets.length * 0.45);
    this.level += (want - this.level) * Math.min(1, dt * (want > this.level ? 5 : 1.2));
    // tier I is cheap gear: its signal sags on a slow, uneven swell (never a flicker)
    if (this.tier === 1) { const s = Math.sin(t * 0.9) * 0.6 + Math.sin(t * 2.3 + 1.1) * 0.4; this.sput = 0.55 + 0.45 * THREE.MathUtils.smoothstep(s, -0.6, 0.4); }
    this.clock += dt;
    const lv = Math.min(1, this.level + 0.3 * g);
    for (const u of this.waves) { u.uClock.value += dt; u.uLevel.value = lv; }
    const R = this.ring, n = Math.min(MAX_HITS, targets.length);
    // one swell leaves every period seconds; with traffic (and Grind) they leave quicker
    R.uPhase.value += dt / this.period * (1 + 0.8 * lv) * this.sput;
    R.uClock.value = this.clock; R.uLevel.value = lv * this.sput; R.uN.value = n;
    for (let i = 0; i < n; i++) { // where each jammed packet is, fading in as it crosses into the range
      this.root.worldToLocal(_p.copy(targets[i]));
      const dist = Math.hypot(_p.x, _p.z);
      R.uHit.value[i].set(_p.x, _p.z, Math.min(1, Math.max(0, (this.range - dist) / 0.3)));
    }
    for (const f of this.fans) f.rotation.y += dt * (6 + 10 * g);
    this.heat.emissiveIntensity += 1.6 * g;
    // the Yagi turns round smoothly at one steady rate (about 12 s a turn), never toward anything
    if (this.yagi) this.yagi.rotation.y += dt * 0.52;
    // the readout shows the latency it's inflicting on whatever is in the field
    const wantPing = near ? 40 + 30 * this.tier + 700 * g : 12;
    this.ping += (wantPing - this.ping) * Math.min(1, dt * 0.9);
    this.drawPing();
  }
}
