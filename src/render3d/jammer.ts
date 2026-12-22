/**
 * Jammer: equipment built to jam. It makes everything near it lag, the player's own traffic included. Aqua.
 *
 * Personality (user): none, on purpose. A passive sentry running its program: always on, never turning toward
 * anything. Its activity shows as broadcast swells rolling out over the ground that break into a jagged waveform
 * where they cross the traffic it's jamming, as waveforms between its head's whips from III, and on the jammed
 * traffic itself (torn slices, split color channels, a snap back).
 *
 * Body (round 55, user: the round 45-54 lattice mast read as a 200 ft radio tower at any size, so tiers I and II were
 * unreadable stubs of it): device-scale jamming gear, identifiable at every tier, growing the way the Sandbox goes
 * from artillery to MLRS. A pale triangular rugged case (the tower's shape) with antennas crowding its top:
 *   I   Portable jammer: a small stamped case, bare screws, a fan of rubber-duck antennas (one knocked crooked), a
 *       loose power brick with a taped lead, the readout taped on
 *   II  Field unit: a bigger case on shock mounts with rubber corner bumpers, a ring of coiled whips (lit windings),
 *       two paddle panels at the back corners, a finned amplifier, the readout in a bezel
 *   III Mobile EW station: a stubby two-stage mast off the case carrying a triangular head with three sector panels
 *       (the paddles' next generation) and three long sleeved whips, the waveforms between them; lit seams, a second
 *       amp and a fan unit
 *   IV  Phased-array system, built like a satellite (round 56): a pale hub on a wide rotator drum right on the lid,
 *       three array panels folding out on booms as wings angled out and up (element grids behind dark glass, one beam
 *       sweeping all three in step), whips at the hub's top corners, the pale case with an armor band and cooling stacks
 * Base: the shared power foundation (kit), its conduits running in under the case's faces.
 * Grind (IV) shows as load: the amps' heat glow builds, the fans spin faster, the readout climbs, the waves and the
 * array's sweep run quicker.
 *
 * Photosensitivity: the waves change height, never brightness; bars rise and fall smoothly (beats around 1 Hz).
 */
import * as THREE from 'three';
import { Foundation, GEN, at, box, cyl, joint, strut } from './kit';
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
/** The case: a pale, matte shell so it reads on the dark deck (low metalness, or it mirrors the scene and goes dark). */
const CASE = new THREE.MeshStandardMaterial({ color: '#a9b4bf', metalness: 0.3, roughness: 0.48 });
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
    float pin = pow(max(sin(3.14159 * x), 0.0), 0.6);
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
    float lead = exp(-(f - 0.5) * (f - 0.5) / 0.0049), tail = exp(-(f - 0.5) * (f - 0.5) / 0.0484);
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
  private scans: { m: THREE.Mesh; w: number }[] = [];
  private sweepPh = 0;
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
  private coreMat: THREE.MeshStandardMaterial | null = null;
  private gyro: {
    g: THREE.Group[]; mats: THREE.MeshStandardMaterial[];
    collars: { m: THREE.Mesh; s: number; a: number; b: number; axis: 'x' | 'y' | 'z' }[][];
    a: number[]; v: number[]; e: number[]; tgt: (number | null)[];
  } | null = null;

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

    /* ------------------------------------------------------------- the unit */
    // Round 55 (user: the lattice mast read as a 200 ft radio tower at any size; tier I "a stool", tier II unreadable):
    // device-scale jamming gear, identifiable at every tier, the way the Sandbox goes artillery to MLRS: I a portable
    // jammer / II a field unit / III a mobile EW station / IV a phased-array system. The case is triangular (the
    // tower's shape) and pale (it reads on the dark deck); antennas crowd its top.
    const C = [{ inr: 0.106, h: 0.105 }, { inr: 0.126, h: 0.128 }, { inr: 0.13, h: 0.128 }, { inr: 0.134, h: 0.132 }][T - 1];
    const CUT = 0.18;
    const caseY = yDeck + (T >= 2 ? 0.012 : 0); // II on: shock mounts lift it off the deck
    const caseTop = caseY + C.h, lidTop = caseTop + 0.012;
    const cornerR = (inr: number, cut = CUT) => 2 * inr - 2 * inr * Math.sqrt(3) * cut * Math.cos(Math.PI / 6) - 0.004; // a cut corner's middle
    const FACES = [60 * D, 180 * D, 300 * D], CORNERS = [0, 120 * D, 240 * D];
    /** A group on a face of a triangle of inradius `inr` at height y, facing out (+z). */
    const onFace = (fa: number, inr: number, y: number, parent: THREE.Object3D = r) => { const g = at(new THREE.Group(), Math.sin(fa) * inr, y, Math.cos(fa) * inr, parent); g.rotation.y = fa; return g; };
    const shell = CASE;
    at(tri(C.inr, C.h, shell, 0, CUT), 0, caseY, 0, r);
    at(tri(C.inr - 0.006, 0.012, GEN.gunmetalDark, 0, CUT), 0, caseTop, 0, r); // the lid
    if (T === 1) for (const ca of CORNERS) for (const yy of [caseY + 0.015, caseTop - 0.015]) { // bare screws at the corners
      const g = onFace(ca, cornerR(C.inr) + 0.003, yy); joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8).rotateX(Math.PI / 2), GEN.trim), 0, 0, 0, g));
    }
    if (T >= 2) {
      for (const ca of CORNERS) { // shock mounts under the corners, rubber bumpers up them
        const cr = cornerR(C.inr);
        joint(at(cyl(0.014, 0.012, GEN.rubber, 12), Math.sin(ca) * cr * 0.8, yDeck, Math.cos(ca) * cr * 0.8, r));
        const b = onFace(ca, cr, caseY - 0.002); joint(at(box(0.026, C.h + 0.006, 0.02, GEN.rubber, 0.006), 0, 0, -0.004, b));
      }
      joint(at(triLoop(C.inr + 0.002, 0.003, GEN.trim, CUT), 0, caseTop - 0.002, 0, r)); // the lid seal
    }
    if (T >= 3) joint(at(triLoop(C.inr + 0.0015, 0.0025, lit, CUT), 0, caseY + C.h * 0.36, 0, r)); // light in the machined seam
    if (T === 4) joint(at(tri(C.inr + 0.004, 0.026, GEN.armor, C.inr - 0.012, CUT), 0, caseY + C.h * 0.6, 0, r)); // IV: an armor band round the case
    // vents on the back faces
    for (const fa of [180 * D, 300 * D]) {
      const g = onFace(fa, C.inr + 0.001, caseY);
      for (let k = 0; k < (T >= 3 ? 5 : 4); k++) joint(at(box(C.inr * 0.9, 0.005, 0.003, GEN.gunmetalDark, 0.001), 0, C.h * 0.2 + k * 0.013, 0, g));
    }
    // the ping readout on the front-right face: the latency it's inflicting (I taped on, II a bezel, III lit, IV armored)
    {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
      this.pingCtx = cv.getContext('2d')!;
      this.pingTex = new THREE.CanvasTexture(cv);
      const g = onFace(60 * D, C.inr, caseY), w = 0.062, h = 0.026, py = C.h * 0.62;
      if (T === 1) { joint(at(box(w + 0.006, h + 0.006, 0.004, GEN.gunmetalDark, 0.001), 0, py - (h + 0.006) / 2, 0.001, g)); for (const sx of [-1, 1]) joint(at(box(0.012, 0.03, 0.002, SHEATH, 0.0005), sx * (w / 2 + 0.001), py - 0.015, 0.0035, g)).rotation.z = sx * 0.3; }
      else joint(at(box(w + 0.014, h + 0.014, 0.006, T === 4 ? GEN.gunmetalDark : GEN.armor, 0.002), 0, py - (h + 0.014) / 2, 0.001, g));
      if (T >= 3) joint(at(box(w + 0.006, 0.002, 0.002, lit, 0.0005), 0, py - h / 2 - 0.005, 0.0045, g));
      at(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.pingTex, toneMapped: false })), 0, py, T === 1 ? 0.0032 : 0.0042, g);
      joint(at(box(0.014, 0.005, 0.003, lit, 0.001), w / 2 - 0.004, C.h * 0.25, 0.0015, g)); // status LED
      this.drawPing();
    }
    const casePt = (fa: number, y: number, lat = 0) => V(Math.sin(fa) * (C.inr - 0.004) + Math.cos(fa) * lat, y, Math.cos(fa) * (C.inr - 0.004) - Math.sin(fa) * lat);

    const lamp = (y: number, parent: THREE.Object3D) => { // the steady status lamp
      joint(at(cyl(0.014, 0.01, GEN.gunmetalDark, 12), 0, y, 0, parent));
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit), 0, y + 0.01, 0, parent));
    };

    /* -------------------------------------------------------------- antennas */
    // A whip on a screw mount, leaning out from its spot; returns where it starts, which way it points and how long.
    const tips: { base: THREE.Vector3; dir: THREE.Vector3; len: number }[] = [];
    const whip = (p: THREE.Vector3, out: number, lean: number, len: number, kind: 'duck' | 'coil' | 'sleeve', parent: THREE.Object3D = r) => {
      const g = at(new THREE.Group(), p.x, p.y, p.z, parent); g.rotation.y = out;
      const s = at(new THREE.Group(), 0, 0, 0, g); s.rotation.x = lean;
      joint(at(cyl(0.008, 0.008, GEN.trim, 10), 0, 0, 0, s)); // screw mount
      if (kind === 'duck') { // a rubber-duck antenna: thick, black, tapered
        joint(at(cyl(0.0085, len, GEN.rubber, 10, 0.0055), 0, 0.008, 0, s));
        joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.0058, 8, 6), GEN.rubber), 0, 0.008 + len, 0, s));
      } else {
        joint(at(cyl(0.0055, len, GEN.gunmetal, 8), 0, 0.008, 0, s));
        if (kind === 'coil') { joint(at(cyl(0.0105, 0.022, GEN.trim, 12), 0, 0.008 + len * 0.36, 0, s)); joint(at(cyl(0.011, 0.007, inlay, 12), 0, 0.008 + len * 0.36 + 0.0075, 0, s)); }
        if (kind === 'sleeve') joint(at(cyl(0.0085, len * 0.4, GLASSFIBER, 10), 0, 0.016, 0, s));
        joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), kind === 'sleeve' ? lit : GEN.trim), 0, 0.008 + len, 0, s));
      }
      g.updateMatrixWorld(true);
      const b0 = s.localToWorld(V(0, 0.008, 0)).sub(r.position), b1 = s.localToWorld(V(0, 0.008 + len, 0)).sub(r.position);
      return { base: b0, dir: b1.sub(b0).normalize(), len };
    };
    // round the lid's edge (round 57, continuity: nothing is lost going up): I two rubber ducks per edge (one knocked
    // crooked) / II three coiled whips per edge, lit windings / III-IV the same nine coiled whips, kept round the head
    {
      const per = T === 1 ? 2 : 3, kind = T === 1 ? 'duck' : 'coil', len = [0.1, 0.13, 0.12, 0.12][T - 1];
      const edge = triPts(C.inr - 0.016, CUT);
      let n = 0;
      for (let k = 0; k < 3; k++) {
        const a = edge[k * 2 + 1], b = edge[(k * 2 + 2) % 6], fa = FACES[k];
        for (let j = 0; j < per; j++) {
          const t = (j + 1) / (per + 1), p = V(a.x + (b.x - a.x) * t, lidTop, a.y + (b.y - a.y) * t);
          const crooked = T === 1 && n === 3;
          whip(p, fa + (crooked ? 0.5 : 0), crooked ? 0.55 : 0.2, len, kind as 'duck' | 'coil');
          n++;
        }
      }
    }
    joint(at(cyl(0.012, 0.01, GEN.gunmetal, 12), 0, lidTop, 0, r)); // the status lamp's socket
    if (T <= 2) lamp(lidTop + 0.01, r);

    /* -------------------------------------------- II: paddle panels at the back corners */
    if (T === 2) for (const ca of [120 * D, 240 * D]) {
      const cr = cornerR(C.inr) - 0.012, g = at(new THREE.Group(), Math.sin(ca) * cr, lidTop, Math.cos(ca) * cr, r); g.rotation.y = ca;
      joint(at(cyl(0.006, 0.05, GEN.gunmetal, 8), 0, 0, 0, g)); // post
      joint(at(box(0.016, 0.014, 0.014, GEN.trim, 0.002), 0, 0.044, 0, g)); // hinge
      const pn = at(new THREE.Group(), 0, 0.05, 0.004, g); pn.rotation.x = 0.22;
      joint(at(box(0.055, 0.085, 0.012, GLASSFIBER, 0.005), 0, 0, 0.006, pn));
      for (const sx of [-1, 0, 1]) joint(at(box(0.004, 0.062, 0.003, inlay, 0.001), sx * 0.016, 0.01, 0.0125, pn));
    }

    /* ---------------------------------------------- III: the mast and head / IV: the array */
    let headTop = lidTop;
    if (T === 3) {
      const mH = 0.1, rL = 0.034, rU = 0.025;
      at(cyl(rL + 0.012, 0.014, GEN.armor, 3), 0, lidTop, 0, r); // the mast's foot plate
      at(cyl(rL, mH * 0.5, GEN.gunmetal, 16), 0, lidTop + 0.014, 0, r);
      joint(at(cyl(rL + 0.005, 0.012, GEN.trim, 16), 0, lidTop + 0.014 + mH * 0.5 - 0.006, 0, r)); // clamp collar
      joint(at(cyl(rL + 0.0055, 0.004, lit, 16), 0, lidTop + 0.014 + mH * 0.5 - 0.002, 0, r));
      at(cyl(rU, mH * 0.5, GEN.gunmetal, 16), 0, lidTop + 0.014 + mH * 0.5, 0, r);
      const headY = lidTop + 0.014 + mH;
      at(cyl(rU + 0.014, 0.02, GEN.armor, 16), 0, headY, 0, r); // rotator collar
      const hy = headY + 0.02;
      // the EW head: a triangular deck carrying three sector panels (one per face) and three long whips at its corners
      const hi = 0.088;
      at(tri(hi, 0.018, GEN.armor, 0, CUT), 0, hy, 0, r);
      joint(at(triLoop(hi + 0.001, 0.0025, lit, CUT), 0, hy + 0.009, 0, r));
      for (const fa of FACES) {
        const g = onFace(fa, hi - 0.012, hy + 0.018);
        const pn = at(new THREE.Group(), 0, 0, 0, g); pn.rotation.x = 0.14;
        joint(at(box(0.07, 0.1, 0.014, GLASSFIBER, 0.005), 0, 0, 0.004, pn));
        for (const sx of [-1, 0, 1]) joint(at(box(0.0045, 0.074, 0.003, inlay, 0.001), sx * 0.02, 0.013, 0.0115, pn));
      }
      const ct = hy + 0.018;
      for (const ca of CORNERS) tips.push(whip(V(Math.sin(ca) * (cornerR(hi) - 0.006), ct, Math.cos(ca) * (cornerR(hi) - 0.006)), ca, 0.1, 0.17, 'sleeve'));
      joint(at(cyl(0.01, 0.07, GLASSFIBER, 10, 0.008), 0, ct, 0, r)); // the omni in the middle
      for (const yy of [0.025, 0.05]) joint(at(cyl(0.0105, 0.005, lit, 12), 0, ct + yy, 0, r));
      lamp(ct + 0.07, r); headTop = ct + 0.09;
      // the head's leads: two loose loops from the lid up to the head's underside (gear to gear)
      for (const [fa, lat] of [[180 * D, 0.03], [300 * D, -0.03]] as [number, number][]) {
        const a = V(Math.sin(fa) * 0.06 + Math.cos(fa) * lat, lidTop - 0.004, Math.cos(fa) * 0.06 - Math.sin(fa) * lat);
        const b = V(Math.sin(fa) * 0.05, hy + 0.006, Math.cos(fa) * 0.05);
        r.add(cable(a, b, 0.0, 0.006, SHEATH, V(Math.sin(fa) * 0.05, 0, Math.cos(fa) * 0.05)));
      }
    } else if (T === 4) {
      // the phased array, built like a satellite (user, round 56: the head on a rod read as a dumbbell): a pale hub sits
      // on a wide rotator drum right on the lid, and the three array faces fold out from it on booms as panel wings,
      // angled out and up; each a grid of radiating elements behind dark glass that one beam sweeps across, all three in
      // step (steering the jamming); whips at the hub's top corners, a beacon in the middle
      const dY = lidTop, hubY = dY + 0.03, hi = 0.088, hh = 0.1; // the hub matches III's head deck
      at(cyl(0.096, 0.03, GEN.armor, 32), 0, dY, 0, r); // the rotator drum (round: it turns)
      joint(at(cyl(0.0975, 0.005, lit, 32), 0, dY + 0.018, 0, r));
      at(tri(hi, hh, CASE, 0, CUT), 0, hubY, 0, r);
      joint(at(tri(hi + 0.003, 0.022, GEN.armor, hi - 0.012, CUT), 0, hubY + hh * 0.42, 0, r)); // an armor band round the hub
      const w = 0.16, h = 0.105, rows = 4, cols = 7;
      for (const fa of FACES) {
        const bf = V(Math.sin(fa) * (hi - 0.004), hubY + hh * 0.55, Math.cos(fa) * (hi - 0.004));
        const wc = V(Math.sin(fa) * (hi + 0.13), hubY + hh * 0.95, Math.cos(fa) * (hi + 0.13));
        joint(at(box(0.026, 0.026, 0.018, GEN.armor, 0.003), bf.x, bf.y - 0.013, bf.z, r)).rotation.y = fa; // the hinge
        r.add(joint(strut(bf, wc, 0.009, GEN.gunmetal)));
        const g = at(new THREE.Group(), wc.x, wc.y, wc.z, r); g.rotation.y = fa;
        const pn = at(new THREE.Group(), 0, 0, 0, g); pn.rotation.x = -0.4; // facing out and up
        joint(at(box(w + 0.012, h + 0.012, 0.012, GEN.armor, 0.003), 0, -(h + 0.012) / 2, -0.006, pn));
        joint(at(box(w, h, 0.003, GEN.darkGlass, 0.001), 0, -h / 2, 0.0015, pn));
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) joint(at(box((w / cols) * 0.5, (h / rows) * 0.5, 0.002, inlay, 0.0005), -w / 2 + (j + 0.5) * (w / cols), -h / 2 + (i + 0.25) * (h / rows), 0.0035, pn));
        const sweep = joint(at(box(0.006, h, 0.002, lit, 0.0005), 0, -h / 2, 0.005, pn));
        this.scans.push({ m: sweep, w });
      }
      const capY = hubY + hh;
      at(tri(hi - 0.004, 0.012, GEN.gunmetalDark, 0, CUT), 0, capY, 0, r);
      joint(at(triLoop(hi - 0.003, 0.0025, lit, CUT), 0, capY + 0.006, 0, r));
      const ct = capY + 0.012;
      // III's head carries over onto the hub's top: the three sector panels (now in armored frames), the whips at the
      // corners at III's length, and the omni with its lit rings (a third ring, an armored base) under the beacon
      for (const fa of FACES) {
        const g = onFace(fa, hi - 0.016, ct);
        const pn = at(new THREE.Group(), 0, 0, 0, g); pn.rotation.x = 0.14;
        joint(at(box(0.078, 0.104, 0.018, GEN.armor, 0.004), 0, -0.002, 0.002, pn)); // armored frame
        joint(at(box(0.07, 0.1, 0.014, GLASSFIBER, 0.005), 0, 0, 0.007, pn));
        for (const sx of [-1, 0, 1]) joint(at(box(0.0045, 0.074, 0.003, inlay, 0.001), sx * 0.02, 0.013, 0.0145, pn));
      }
      for (const ca of CORNERS) tips.push(whip(V(Math.sin(ca) * (cornerR(hi - 0.004) - 0.01), ct, Math.cos(ca) * (cornerR(hi - 0.004) - 0.01)), ca, 0.1, 0.17, 'sleeve'));
      // Deadlock's gimbal emitter (user, round 58: IV needed a signature machine like the other apexes): the omni, its
      // lit rings carried over, becomes the post a gyroscope turns on; three nested rings round the jamming core (the
      // lamp and beacon grown up), each on its own axis. Idle they spin freely (the broadcast); under Grind they slow,
      // drift into line and lit locking collars slide across each pivot one ring at a time, until all three stand
      // concentric facing out, clamped: a literal gimbal lock. When the traffic leaves the collars pull back and the
      // rings spin up again.
      joint(at(cyl(0.016, 0.014, GEN.armor, 12), 0, ct, 0, r)); // the post's armored base
      const R1 = 0.112, R2 = 0.084, R3 = 0.056, t1 = 0.0065, t2 = 0.006, t3 = 0.0052;
      const cY = ct + 0.2, bY = cY - R1 - t1 - 0.0125; // the rings sweep a ball clear of the sector panels and whips
      joint(at(cyl(0.01, bY - ct - 0.014, GLASSFIBER, 10, 0.009), 0, ct + 0.014, 0, r));
      for (const k of [0.25, 0.5, 0.75]) joint(at(cyl(0.0105, 0.005, lit, 12), 0, ct + 0.014 + (bY - ct - 0.014) * k, 0, r));
      joint(at(cyl(0.015, 0.0125, GEN.armor, 16), 0, bY, 0, r)); // the bearing the outer ring yaws on
      joint(at(cyl(0.0155, 0.003, lit, 16), 0, bY + 0.005, 0, r));
      joint(at(cyl(0.0035, cY - R1 + 0.002 - (bY + 0.006), GEN.gunmetal, 8), 0, bY + 0.006, 0, r)); // the yaw pin
      const torus = (R: number, tb: number, mat: THREE.Material) => new THREE.Mesh(new THREE.TorusGeometry(R, tb, 8, 56), mat);
      const lockMat = () => this.addGlow(COL, 0.35, 0.35);
      const g1 = at(new THREE.Group(), 0, cY, 0, r);
      const g2 = at(new THREE.Group(), 0, 0, 0, g1);
      const g3 = at(new THREE.Group(), 0, 0, 0, g2);
      // outer ring (XY plane, yaws about Y)
      joint(at(torus(R1, t1, GEN.armor), 0, 0, 0, g1));
      joint(at(torus(R1 - t1 * 0.85, 0.0017, lit), 0, 0, 0, g1));
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), GEN.armor), 0, R1 + t1 * 0.6, 0, g1)); // finial
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.0045, 10, 6), lit), 0, R1 + t1 * 0.6 + 0.007, 0, g1));
      // middle ring (XZ plane, tilts about X on pins in the outer ring)
      const m2 = joint(at(torus(R2, t2, GEN.armor), 0, 0, 0, g2)); m2.rotation.x = Math.PI / 2;
      const l2 = joint(at(torus(R2 - t2 * 0.85, 0.0016, lit), 0, 0, 0, g2)); l2.rotation.x = Math.PI / 2;
      // inner ring (YZ plane, rolls about Z on pins in the middle ring)
      const m3 = joint(at(torus(R3, t3, GEN.armor), 0, 0, 0, g3)); m3.rotation.y = Math.PI / 2;
      const l3 = joint(at(torus(R3 - t3 * 0.85, 0.0015, lit), 0, 0, 0, g3)); l3.rotation.y = Math.PI / 2;
      // the core, held on two lit spokes in the inner ring
      this.coreMat = this.addGlow(COL, 2.2, 2.2);
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), this.coreMat), 0, 0, 0, g3));
      joint(at(cyl(0.0024, 2 * R3, lit, 8), 0, -R3, 0, g3));
      // pins and the locking collars that slide across each pivot gap
      const pivots = (parent: THREE.Object3D, Ro: number, to: number, Ri: number, ti: number, axis: 'x' | 'z') => {
        const out: { m: THREE.Mesh; s: number; a: number; b: number; axis: 'x' | 'z' }[] = [];
        const mat = lockMat();
        for (const s of [-1, 1]) {
          const lo = Ri - ti * 0.5, hi = Ro + to * 0.5;
          const pin = joint(at(cyl(0.003, hi - lo, GEN.gunmetal, 8), 0, 0, 0, parent));
          const ca = joint(at(cyl(0.0068, 0.0045, mat, 12), 0, 0, 0, parent));
          if (axis === 'x') { pin.rotation.z = -s * Math.PI / 2; pin.position.x = s * lo; ca.rotation.z = -s * Math.PI / 2; }
          else { pin.rotation.x = s * Math.PI / 2; pin.position.z = s * lo; ca.rotation.x = s * Math.PI / 2; }
          // retracted against the outer member's inner face, engaged against the inner member
          out.push({ m: ca, s, a: Ro - to - 0.0047, b: Ri + ti + 0.0002, axis });
        }
        return { mat, cs: out };
      };
      const p2 = pivots(g1, R1, t1, R2, t2, 'x'), p3 = pivots(g2, R2, t2, R3, t3, 'z');
      const yawMat = lockMat();
      const yawCollar = joint(at(cyl(0.0095, 0.008, yawMat, 14), 0, bY + 0.006, 0, r));
      this.gyro = {
        g: [g1, g2, g3], mats: [yawMat, p2.mat, p3.mat],
        collars: [[{ m: yawCollar, s: 1, a: bY + 0.0045, b: cY - R1 - t1 - 0.002, axis: 'y' as const }], p2.cs, p3.cs],
        a: [0.3, 1.1, 2.0], v: [0, 0, 0], e: [0, 0, 0], tgt: [null, null, null],
      };
      this.setGyro();
      headTop = cY + R1 + 0.02;
    }
    void headTop;

    /* ------------------------------------------------------- the power brick */
    // On the lower plinth layer by the front corner, cabled into the case.
    {
      const ba = 15 * D, br = 0.29;
      const bg = at(new THREE.Group(), Math.sin(ba) * br, lowDeck, Math.cos(ba) * br, r); bg.rotation.y = ba + (T === 1 ? 0.35 : 0) + Math.PI / 2;
      let by = 0;
      if (T >= 2) { joint(at(box(0.1, 0.006, 0.062, GEN.gunmetalDark, 0.002), 0, 0, 0, bg)); by = 0.006; } // mounting plate
      if (T === 4) { joint(at(box(0.09, 0.05, 0.056, GEN.armor, 0.006), 0, by, 0, bg)); joint(at(box(0.05, 0.004, 0.003, lit, 0.001), 0, by + 0.035, 0.0285, bg)); }
      else {
        joint(at(box(0.075, 0.04, 0.048, GEN.gunmetalDark, 0.007), 0, by, 0, bg));
        joint(at(box(0.01, 0.005, 0.003, lit, 0.001), 0.022, by + 0.025, 0.0245, bg));
        if (T >= 2) for (const sx of [-1, 1]) joint(at(box(0.008, 0.044, 0.052, GEN.trim, 0.002), sx * 0.024, by - 0.001, 0, bg));
        if (T === 3) for (let k = 0; k < 6; k++) joint(at(box(0.004, 0.012, 0.04, GEN.fin, 0.001), -0.03 + k * 0.011, by + 0.04, 0, bg));
      }
      if (T >= 2) joint(at(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10).rotateZ(Math.PI / 2), GEN.trim), -0.048, by + 0.02, 0, bg));
      bg.updateMatrixWorld(true);
      const end = bg.localToWorld(V(T >= 2 ? -0.054 : -0.036, by + 0.02, 0)).sub(r.position);
      r.add(cable(end, casePt(60 * D, caseY + 0.018, -0.03), 0.02, 0.0065, SHEATH, V(0, 0.015, 0)));
      if (T === 1) { const tp = casePt(60 * D, caseY + 0.018, -0.03).add(V(Math.sin(60 * D) * 0.008, 0, Math.cos(60 * D) * 0.008)); joint(at(box(0.016, 0.014, 0.006, SHEATH, 0.002), tp.x, tp.y - 0.007, tp.z, r)).rotation.y = 60 * D; } // tape over the hole
    }

    /* -------------------------------------------------------------- the amps */
    // Finned amplifiers bolted to the back faces (II one, III two and a fan unit, IV a cooling stack), cabled in.
    if (T >= 2) {
      const amp = (fa: number, lat: number, w: number, h: number, y: number) => {
        const g = onFace(fa, C.inr, y); g.position.x += Math.cos(fa) * lat; g.position.z -= Math.sin(fa) * lat;
        joint(at(box(w, h, 0.03, GEN.gunmetalDark, 0.004), 0, 0, 0.015, g));
        for (let k = 0; k < 5; k++) joint(at(box(0.004, h * 0.8, 0.012, GEN.fin, 0.001), -w * 0.36 + (k * w * 0.72) / 4, h * 0.1, 0.034, g));
        joint(at(box(w * 0.6, 0.004, 0.003, this.heat, 0.001), 0, h * 0.88, 0.0305, g)); // heat glow
        return g;
      };
      const a1 = amp(180 * D, 0.025, 0.06, 0.07, caseY + 0.02);
      r.add(cable(a1.localToWorld(V(0.02, 0.06, 0.03)).sub(r.position), casePt(180 * D, caseTop - 0.006, -0.04), 0.015, 0.006, SHEATH, V(Math.sin(180 * D) * 0.03, 0, Math.cos(180 * D) * 0.03)));
      if (T >= 3) {
        const a2 = amp(300 * D, -0.02, 0.05, 0.06, caseY + 0.025);
        r.add(cable(a2.localToWorld(V(-0.015, 0.05, 0.03)).sub(r.position), casePt(300 * D, caseTop - 0.006, 0.035), 0.015, 0.006, SHEATH, V(Math.sin(300 * D) * 0.03, 0, Math.cos(300 * D) * 0.03)));
        // a fan unit on top of the first amp
        const f = at(new THREE.Group(), 0, 0.07, 0.015, a1);
        joint(at(box(0.05, 0.012, 0.03, GEN.gunmetal, 0.003), 0, 0, 0, f));
        const rot = at(new THREE.Group(), 0, 0.013, 0, f);
        for (let k = 0; k < 4; k++) joint(at(box(0.04, 0.003, 0.008, GEN.trim, 0.001), 0, 0, 0, rot)).rotation.y = (k * Math.PI) / 4;
        this.fans.push(rot);
      }
      if (T === 4) for (const fa of [180 * D, 300 * D]) { // a cooling stack: tall fins up the back faces' far ends
        const g = onFace(fa, C.inr, caseY); g.position.x -= Math.cos(fa) * 0.05; g.position.z += Math.sin(fa) * 0.05;
        for (let k = 0; k < 4; k++) joint(at(box(0.004, C.h * 0.85, 0.016, GEN.fin, 0.001), -0.012 + k * 0.008, C.h * 0.06, 0.008, g));
      }
    }

    // the shared power foundation (round 53; see Foundation in kit): its conduits run in under the case's three faces
    {
      const L = T === 1 ? [[0.24, 0, 0.045], [0.175, 0.045, 0.04]] : [[0.275, 0, 0.03], [0.23, 0.03, 0.045], [T >= 3 ? 0.19 : 0.175, 0.075, 0.04]];
      this.powerBase = new Foundation(r, {
        tier: T, color: COL,
        layers: L.map(([inr, y, h]) => ({ outline: (i: number) => triPts(inr - i), y, h })),
        feeds: FACES.map((a) => ({ a, foot: V(Math.sin(a) * (C.inr + 0.016), 0, Math.cos(a) * (C.inr + 0.016)) })),
      });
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

  /** IV: puts the gimbal's rings at their angles and slides each locking collar to its extension. */
  private setGyro(): void {
    const G = this.gyro!;
    G.g[0].rotation.y = G.a[0]; G.g[1].rotation.x = G.a[1]; G.g[2].rotation.z = G.a[2];
    for (let i = 0; i < 3; i++) {
      const e = THREE.MathUtils.smoothstep(G.e[i], 0, 1);
      for (const c of G.collars[i]) {
        const d = c.a + (c.b - c.a) * e;
        if (c.axis === 'y') c.m.position.y = d;
        else if (c.axis === 'x') c.m.position.x = c.s * d;
        else c.m.position.z = c.s * d;
      }
      G.mats[i].emissiveIntensity += 2.4 * e;
    }
  }

  /** IV: the rings spin freely, slowing with Grind; past each ring's threshold it glides into line (outer facing out,
   *  the other two turned into its plane) and its collars slide in; as Grind drains they let go in reverse. */
  private spinGyro(dt: number, g: number): void {
    const G = this.gyro;
    if (!G) return;
    const W = [1.1, -1.7, 2.3], TH = [0.35, 0.6, 0.85], BASE = [0, Math.PI / 2, Math.PI / 2];
    for (let i = 0; i < 3; i++) {
      const held = G.tgt[i] !== null ? g >= TH[i] - 0.22 : g >= TH[i] - 0.12;
      if (held) {
        if (G.tgt[i] === null) { // the next aligned angle ahead of the way it's turning, so it never reverses
          const k = (G.a[i] - BASE[i]) / Math.PI;
          G.tgt[i] = BASE[i] + Math.PI * (G.v[i] >= 0 ? Math.ceil(k + 0.15) : Math.floor(k - 0.15));
        }
        const K = 14, d = G.tgt[i]! - G.a[i];
        G.v[i] += (K * d - 2 * Math.sqrt(K) * G.v[i]) * dt;
        if (g >= TH[i] && Math.abs(d) < 0.03) G.e[i] = Math.min(1, G.e[i] + dt * 3);
      } else {
        G.e[i] = Math.max(0, G.e[i] - dt * 4);
        if (G.e[i] > 0.05) G.v[i] = 0;
        else {
          G.tgt[i] = null;
          G.v[i] += (W[i] * (1 - 0.75 * g) - G.v[i]) * Math.min(1, dt * 0.9);
        }
      }
      G.a[i] += G.v[i] * dt;
      if (G.tgt[i] === null && Math.abs(G.a[i]) > 40) G.a[i] %= 2 * Math.PI;
    }
    this.setGyro();
    if (this.coreMat) this.coreMat.emissiveIntensity += 2.0 * g;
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
    R.uClock.value = this.clock; R.uLevel.value = lv * this.sput; R.uN.value = n; R.uR.value = this.range;
    for (let i = 0; i < n; i++) { // where each jammed packet is, fading in as it crosses into the range
      this.root.worldToLocal(_p.copy(targets[i]));
      const dist = Math.hypot(_p.x, _p.z);
      R.uHit.value[i].set(_p.x, _p.z, Math.min(1, Math.max(0, (this.range - dist) / 0.3)));
    }
    for (const f of this.fans) f.rotation.y += dt * (6 + 10 * g);
    this.heat.emissiveIntensity += 1.6 * g;
    // IV: a beam sweeps back and forth across each array face (steering the jamming), quicker under load
    // one phase for all three faces, advanced by its own speed each frame (round 56: deriving it from the clock times a
    // changing speed made it jump wildly when a hostile came in), so the sweep stays in step and only eases quicker
    this.sweepPh += dt * (1.3 + 1.1 * this.level + 0.8 * g);
    for (const sc of this.scans) sc.m.position.x = Math.sin(this.sweepPh) * sc.w * 0.46;
    this.spinGyro(dt, g);
    // the readout shows the latency it's inflicting on whatever is in the field
    const wantPing = near ? 40 + 30 * this.tier + 700 * g : 12;
    this.ping += (wantPing - this.ping) * Math.min(1, dt * 0.9);
    this.drawPing();
  }
}
