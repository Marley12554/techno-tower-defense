/**
 * Jammer (round 45; it replaces the Throttler and its hourglass): equipment built to jam. It makes everything near it
 * lag, the player's own traffic included. Aqua.
 *
 * Personality (user): none, on purpose. A passive sentry running its program: always on, the same tempo whether
 * malware is near or not, never turning toward anything. The lag shows on the malware, not in the machine.
 *
 * Body (user, round 44): a lattice radio mast (three legs, cross bracing, open, so it can't read as the Inspector's
 * solid column) with a small equipment cabinet at its foot. The structure is true and symmetric; the mess lives in the
 * gear and cabling: boxes clamped to the legs at odd heights with mismatched brackets, thick leads sagging between zip
 * ties, slack coiled on a hook. Every cable connects two real things.
 *
 * Growth (approved table, round 44): every part lives through all four tiers and matures in place; new parts can
 * arrive, nothing is removed or swapped.
 *   mast      I one section, flat zigzag straps / II two sections, X braces, splice plates / III three, foot gussets,
 *             an octagonal grating walkway with a lit rim / IV a tapering top section, armored leg sleeves, a railing
 *   whips     I three bare stubs, one bent / II straightened, loading coils, ferrules / III fiberglass sleeves, lit
 *             tips / IV armored mounts with lit rings (they stay at section three; the top section carries the Yagi)
 *   panels    II one, hose-clamped, crooked / III straightened on proper clamps under a radome, plus one on each other
 *             face (three sectors) / IV armored edges and heat sinks
 *   cabinet   I stamped box, bare screws, taped-on readout / II bumpers, latches, a sun hood, a bezel / III a machined
 *             door with lit seams, louvres / IV an armored door, side fins
 *   brick     I loose on the plinth, taped lead / II strapped to a mounting plate, real connector / III a heat sink /
 *             IV an armored housing, same spot
 *   amps      II one finned amp clamped to a leg / III it gets a fan, a smaller second amp higher on another leg /
 *             IV heat shrouds, a third stacked on
 *   cables    I two leads and a stray / II amp and panel feeds, drip loops, more ties / III the bundle up a cable
 *             ladder, a slack coil on a hook / IV a heavy Yagi feed with a service loop, a cable reel
 *   Yagi      IV only, on a rotator, turning smoothly; a steady beacon above it
 * Grind (IV) shows as load: the amps' heat glow builds, the fans spin faster, the ping readout climbs.
 */
import * as THREE from 'three';
import { GEN, at, box, cyl, joint, ring, strut } from './kit';
import { Tower3D } from './core';

const D = Math.PI / 180;
export const JAMMER_COL = new THREE.Color('#00e4ff'); // aqua, the user's pick (round 44): bluer than the target swatch on purpose, so it reads as aqua on the navy board
const COL = JAMMER_COL;
/** The triangle is this tower's shape (user, round 46: three legs, three faces; the octagon belonged to the
 *  hourglass's stop sign). Corners of a triangle of inradius `inr` with a corner at angle 0 (toward the camera, where
 *  leg 0 stands), each corner cut back by `cut` of the side so it doesn't read as a blade. */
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
/** Coax jacket: near black, so the leads read against the pale mast (round 46: slate cables vanished on dark steel). */
const SHEATH = new THREE.MeshStandardMaterial({ color: '#16191e', metalness: 0.1, roughness: 0.6 });
/** Galvanized steel for the lattice: a pale, matte value so the open frame keeps a clear shape against the dark
 *  plinth and board (round 46: in gunmetal the skeleton blended into the base). Low metalness, or it mirrors the dark
 *  scene and goes dark again. */
const GALV = new THREE.MeshStandardMaterial({ color: '#b3bdc7', metalness: 0.3, roughness: 0.5 });
/** Radome: pale fiberglass over the panels and whips. */
const GLASSFIBER = new THREE.MeshStandardMaterial({ color: '#9aa6b2', metalness: 0.05, roughness: 0.5 });
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const MAX_HITS = 8;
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

export class Jammer extends Tower3D {
  readonly amplifies: boolean;
  private rings: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  private ringY = 0;
  private fans: THREE.Object3D[] = [];
  private heat: THREE.MeshStandardMaterial;
  private yagi: THREE.Object3D | null = null;
  private grind = 0;
  private ping = 14;
  private pingShown = -1;
  private pingTex!: THREE.CanvasTexture;
  private pingCtx!: CanvasRenderingContext2D;
  private fieldU!: { uColor: { value: THREE.Color }; uT: { value: number }; uRange: { value: number }; uN: { value: number }; uHit: { value: THREE.Vector3[] } };

  constructor(readonly tier: 1 | 2 | 3 | 4) {
    super();
    const T = tier, r = this.root;
    this.amplifies = T >= 3;
    // always on, so its lights hold one level (they don't react to hostiles), bright enough to bloom like the
    // Inspector's lit strips; only the amplifiers' heat glow rises, with load
    const inlay = this.addGlow(COL, 1.25, 1.25);
    const lit = this.addGlow(COL, 1.6, 1.6);
    this.heat = this.addGlow(COL, 0.6, 0.9);
    this.base(COL, [0.45, 0.6, 0.7, 0.8][T - 1], [0.32, 0.4, 0.44, 0.46][T - 1]);
    this.range = [1.7, 2.0, 2.3, 2.5][T - 1];

    /* -------------------------------------------------------------- plinth */
    let y0: number, lowDeck: number;
    if (T === 1) {
      at(tri(0.24, 0.045, GEN.gunmetal), 0, 0, 0, r);
      joint(at(tri(0.242, 0.004, inlay), 0, 0.02, 0, r));
      at(tri(0.175, 0.04, GEN.armor), 0, 0.045, 0, r);
      y0 = 0.085; lowDeck = 0.045;
    } else {
      at(tri(0.275, 0.03, GEN.gunmetalDark), 0, 0, 0, r);
      joint(at(tri(0.277, 0.004, inlay), 0, 0.012, 0, r));
      at(tri(0.23, 0.045, GEN.gunmetal), 0, 0.03, 0, r);
      joint(at(tri(0.232, 0.004, inlay), 0, 0.05, 0, r));
      at(tri(0.175, 0.04, GEN.armor), 0, 0.075, 0, r);
      y0 = 0.115; lowDeck = 0.075;
    }

    /* ------------------------------------------------------------- the mast */
    // Three legs, one pointing at the camera (so two faces show, like a pyramid in three-quarter view). The legs run
    // on one straight taper through sections one to three; IV's top section tapers harder to carry the Yagi.
    const S = 0.2, nSec = Math.min(T, 3), rb = 0.165, k3 = (0.165 - 0.085) / 0.6;
    const R = (y: number) => { const h = y - y0; return h <= 0.6 ? rb - k3 * h : 0.085 - (0.045 * (h - 0.6)) / 0.2; };
    const LEGS = [0, 120 * D, 240 * D];
    const leg = (a: number, y: number, out = 0) => V(Math.sin(a) * (R(y) + out), y, Math.cos(a) * (R(y) + out));
    /** Center of the face between legs a - 60 and a + 60 (faces at 60, 180, 300 degrees), pushed out by `out`. */
    const face = (fa: number, y: number, out = 0) => V(Math.sin(fa) * (R(y) * 0.5 + out), y, Math.cos(fa) * (R(y) * 0.5 + out));
    const FACES = [60 * D, 180 * D, 300 * D];
    const BAY = 60 * D; // the cabinet's door faces out through this face's open bottom bay
    const legR = [0.0145, 0.016, 0.0175, 0.019][T - 1];
    const braceR = T === 1 ? 0.0055 : 0.0065;
    const top = y0 + nSec * S;
    const addStrut = (a: THREE.Vector3, b: THREE.Vector3, rad: number, mat: THREE.Material) => { const m = strut(a, b, rad, mat); joint(m); r.add(m); return m; };
    for (const a of LEGS) {
      for (let s = 0; s < nSec; s++) addStrut(leg(a, y0 + s * S), leg(a, y0 + (s + 1) * S), legR, GALV);
      // foot plate and anchor bolts; III on, gussets either side of the leg
      const f = leg(a, y0);
      const fp = joint(at(box(0.05, 0.008, 0.05, GEN.gunmetalDark, 0.002), f.x, y0, f.z, r)); fp.rotation.y = a;
      for (const [bx, bz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const o = V(bx * 0.017, 0, bz * 0.017).applyAxisAngle(V(0, 1, 0), a);
        joint(at(cyl(0.004, 0.012, GEN.trim, 6), f.x + o.x, y0 + 0.004, f.z + o.z, r));
      }
      if (T >= 3) for (const sd of [-1, 1]) {
        const g = joint(at(box(0.004, 0.03, 0.022, GEN.gunmetal, 0.001), f.x, y0 + 0.006, f.z, r));
        g.rotation.y = a; g.position.add(V(Math.cos(a) * sd * 0.0095, 0, -Math.sin(a) * sd * 0.0095));
      }
      // IV: armored sleeves round the leg feet, each with a lit band
      if (T === 4) {
        addStrut(leg(a, y0 + 0.004), leg(a, y0 + 0.085), 0.02, GEN.armor);
        addStrut(leg(a, y0 + 0.06), leg(a, y0 + 0.068), 0.0215, lit);
      }
    }
    for (let s = 0; s < nSec; s++) {
      const yb = y0 + s * S, yt = yb + S;
      for (const fa of FACES) {
        const a1 = fa - 60 * D, a2 = fa + 60 * D;
        if (s > 0 || fa !== BAY) {
          if (T === 1) { // flat zigzag straps, the cheapest bracing there is
            addStrut(leg(a1, yb + 0.02), leg(a2, yb + S / 2), braceR, GALV);
            addStrut(leg(a2, yb + S / 2), leg(a1, yt), braceR, GALV);
          } else { // proper X braces, crossing at the face center
            addStrut(leg(a1, yb + (s === 0 ? 0.015 : 0)), leg(a2, yt), braceR, GALV);
            addStrut(leg(a2, yb + (s === 0 ? 0.015 : 0)), leg(a1, yt), braceR, GALV);
          }
        }
        addStrut(leg(a1, yt), leg(a2, yt), braceR + 0.0005, GALV); // the horizontal at the section's top
        addStrut(leg(a1, yt).add(V(0, -0.009, 0)), leg(a2, yt).add(V(0, -0.011, 0)), 0.0048, lit); // with a lit conduit along it: it counts the sections
        if (s === 0 && fa === BAY) addStrut(leg(a1, y0 + 0.135), leg(a2, y0 + 0.135), braceR + 0.001, GALV); // the bay header
      }
      if (T >= 2 && s < nSec - 1) for (const a of LEGS) { // splice plates where the sections bolt together
        const p = leg(a, yt); const sp = joint(at(box(0.024, 0.034, 0.024, GEN.gunmetal, 0.003), p.x, yt - 0.017, p.z, r)); sp.rotation.y = a;
        const pl = leg(a, yt, 0.0125); const band = joint(at(box(0.016, 0.004, 0.002, lit, 0.0005), pl.x, yt - 0.012, pl.z, r)); band.rotation.y = a; // lit band on the plate
      }
    }
    // the cap plate on the mast top
    {
      const g = new THREE.CylinderGeometry(R(top) + 0.02, R(top) + 0.02, 0.01, 3); g.translate(0, 0.005, 0);
      joint(at(new THREE.Mesh(g, GEN.gunmetal), 0, top - 0.004, 0, r));
      // the crown lamp: a steady light where the interference rings start (the mast's one focus; IV adds the beacon)
      joint(at(cyl(0.016, 0.012, GEN.gunmetalDark, 12), 0, top + 0.006, 0, r));
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit), 0, top + 0.018, 0, r));
    }
    // IV: the tapering top section, the same lattice carried up to the rotator
    let yagiBase = top;
    if (T === 4) {
      const yb = top, yt = top + S;
      for (const a of LEGS) addStrut(leg(a, yb), leg(a, yt), legR * 0.85, GALV);
      for (const fa of FACES) {
        const a1 = fa - 60 * D, a2 = fa + 60 * D;
        addStrut(leg(a1, yb), leg(a2, yt), braceR, GALV); addStrut(leg(a2, yb), leg(a1, yt), braceR, GALV);
        addStrut(leg(a1, yt), leg(a2, yt), braceR, GALV);
      }
      const g = new THREE.CylinderGeometry(R(yt) + 0.016, R(yt) + 0.016, 0.01, 3); g.translate(0, 0.005, 0);
      joint(at(new THREE.Mesh(g, GEN.gunmetal), 0, yt - 0.004, 0, r));
      yagiBase = yt + 0.006;
    }

    /* ------------------------------------------------------------ the whips */
    // One whip on a bracket off each leg at the top of section nSec (they move up as sections are added beneath them;
    // IV's tapering section goes above them). I: bare stubs, one bent. II: straightened, a loading coil and a ferrule.
    // III: a fiberglass sleeve and a lit tip. IV: an armored mount with a lit ring.
    const crownY = top;
    const whipLen = T === 1 ? [0.11, 0.13, 0.12] : T === 2 ? [0.13, 0.15, 0.14] : [0.15, 0.17, 0.16];
    LEGS.forEach((a, i) => {
      const p = leg(a, crownY, 0.022);
      const g = at(new THREE.Group(), p.x, crownY, p.z, r); g.rotation.y = a;
      joint(at(box(0.026, 0.012, 0.05, GEN.gunmetal, 0.003), 0, -0.006, -0.012, g)); // the bracket, clamped over the leg top
      let by = 0.006;
      if (T === 4) { joint(at(cyl(0.016, 0.03, GEN.armor, 14), 0, by, 0, g)); joint(at(ring(0.0165, 0.003, lit, 14), 0, by + 0.022, 0, g)); by += 0.03; }
      joint(at(cyl(0.011, 0.012, GEN.trim, 10), 0, by, 0, g)); // screw-on base
      by += 0.012;
      const shaft = at(new THREE.Group(), 0, by, 0, g);
      shaft.rotation.x = T === 1 && i === 2 ? 0.38 : 0.07; // splayed a little; on I one got knocked
      const len = whipLen[i], wr = T === 1 ? 0.0045 : 0.0055;
      at(cyl(wr, len, GEN.gunmetalDark, 8), 0, 0, 0, shaft);
      if (T >= 2) { joint(at(cyl(wr + 0.0035, 0.028, GEN.gunmetal, 10), 0, 0, 0, shaft)); joint(at(cyl(wr + 0.006, 0.026, GEN.trim, 12), 0, len * 0.42, 0, shaft)); } // ferrule, loading coil
      if (T >= 3) joint(at(cyl(wr + 0.0025, len * 0.36, GLASSFIBER, 10), 0, 0.028, 0, shaft)); // fiberglass sleeve
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(wr + 0.003, 10, 8), T >= 3 ? lit : GEN.trim), 0, len, 0, shaft));
    });

    /* --------------------------------------------------------- the cabinet */
    // At the mast's foot inside the legs, its door looking out through the open bottom bay.
    const cg = at(new THREE.Group(), 0, y0, 0, r); cg.rotation.y = BAY;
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
      const ba = 15 * D, br = 0.29; // round 46: moved once for the triangular base, then the same spot every tier
      const bg = at(new THREE.Group(), Math.sin(ba) * br, lowDeck, Math.cos(ba) * br, r); bg.rotation.y = ba + (T === 1 ? 0.35 : 0) + Math.PI / 2;
      let by = 0;
      if (T >= 2) { joint(at(box(0.1, 0.006, 0.062, GEN.gunmetalDark, 0.002), 0, 0, 0, bg)); by = 0.006; } // mounting plate (joint: the clip check boxes the octagonal plinth as a square; this sits clear of the octagon)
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
      const a1 = ampOnLeg(120 * D, y0 + 0.13, 0.064, 0.075, T === 2 ? 0.06 : 0);
      if (T >= 3) { // a fan bolted on top of the first amp
        at(box(0.05, 0.02, 0.04, GEN.gunmetalDark, 0.004), 0, 0.075, 0.042, a1);
        const rotor = at(new THREE.Group(), 0, 0.0955, 0.042, a1);
        for (let k = 0; k < 4; k++) joint(at(box(0.04, 0.003, 0.008, GEN.trim, 0.001), 0, 0, 0, rotor)).rotation.y = (k * Math.PI) / 4;
        this.fans.push(rotor);
        ampOnLeg(240 * D, y0 + 0.22, 0.05, 0.06, -0.04); // a second, smaller amp, higher on the other back leg
      }
      if (T === 4) ampOnLeg(120 * D, y0 + 0.26, 0.056, 0.06, 0.03); // a third, stacked over the first amp's fan
    }

    /* ------------------------------------------------------------ the panels */
    // Sector panels on standoff arms bolted at the X braces' crossing, one per face from III (three sectors).
    const panelOn = (fa: number, yc: number, crooked: number) => {
      const c = face(fa, yc);
      const g = at(new THREE.Group(), c.x, yc, c.z, r); g.rotation.y = fa;
      joint(at(box(0.03, 0.03, 0.004, GEN.gunmetal, 0.001), 0, -0.015, 0, g)); // gusset at the crossing
      joint(at(box(0.016, 0.016, 0.06, GEN.gunmetal, 0.003), 0, -0.008, 0.026, g)); // standoff arm
      joint(at(cyl(0.007, 0.2, GEN.trim, 10), 0, -0.1, 0.06, g)); // mounting pipe
      const pg = at(new THREE.Group(), 0, 0, 0.082, g); pg.rotation.z = crooked; pg.rotation.x = 0.07;
      const pw = 0.052, ph = 0.15;
      for (const yy of [-0.05, 0.05]) {
        if (T === 2) joint(at(ring(0.009, 0.0022, GEN.trim, 12), 0, yy, -0.022, pg)); // hose clamps round the pipe
        else joint(at(box(0.026, 0.012, 0.03, GEN.gunmetal, 0.003), 0, yy - 0.006, -0.016, pg)); // U-clamps
      }
      if (T === 4) for (let k = 0; k < 5; k++) joint(at(box(pw * 0.8, 0.003, 0.012, GEN.fin, 0.001), 0, -0.06 + k * 0.03, -0.015, pg)); // heat sink behind
      at(box(pw, ph, 0.02, T === 4 ? GEN.gunmetalDark : GEN.gunmetal, 0.005), 0, -ph / 2, -0.008, pg);
      if (T >= 3) joint(at(box(pw - 0.006, ph - 0.01, 0.01, GLASSFIBER, 0.005), 0, -ph / 2 + 0.005, 0.008, pg)); // radome
      // the emitter columns: three thin lit element strips down the face (round 46: a fully lit face bloomed into a blob
      // that hid the mast behind it)
      for (const sx of [-1, 0, 1]) joint(at(box(0.0045, ph * 0.74, 0.003, inlay, 0.001), sx * pw * 0.26, -ph * 0.37 - 0.008, T >= 3 ? 0.0135 : 0.0035, pg));
      if (T === 4) for (const sx of [-1, 1]) joint(at(box(0.008, ph + 0.008, 0.03, GEN.armor, 0.002), sx * (pw / 2 + 0.003), -ph / 2 - 0.004, -0.004, pg)); // armored edges
      g.updateMatrixWorld(true);
      return { g, back: (x: number, yy: number) => g.localToWorld(V(x, yy, 0.06)).sub(r.position) };
    };
    const panels: ReturnType<typeof panelOn>[] = [];
    if (T >= 2) panels.push(panelOn(300 * D, y0 + 0.3, T === 2 ? 0.08 : 0));
    if (T >= 3) { panels.push(panelOn(60 * D, y0 + 0.5, 0)); panels.push(panelOn(180 * D, y0 + 0.5, 0)); }

    /* ------------------------------------------------- walkway and ladder */
    const walkY = y0 + 0.4;
    if (T >= 3) {
      // a triangular grating platform; the legs pass up through its corners
      const oa = 0.125, ia = 0.073;
      joint(at(tri(oa, 0.01, GEN.gunmetal, ia, 0.06), 0, walkY - 0.01, 0, r));
      for (let k = 0; k < 3; k++) for (const t of [-0.5, 0, 0.5]) { // grating ribs across each side
        const fa = (k * 120 + 60) * D, ta = fa + Math.PI / 2, mr = (oa + ia) / 2;
        const rib = joint(at(box(0.004, 0.003, oa - ia - 0.008, GEN.trim, 0.001), Math.sin(fa) * mr + Math.sin(ta) * t * 0.12, walkY, Math.cos(fa) * mr + Math.cos(ta) * t * 0.12, r)); rib.rotation.y = fa;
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
      for (const yy of [y0 + 0.07, y0 + 0.2, y0 + 0.33]) addStrut(leg(0, yy), leg(0, yy).add(V(0, 0, out)), 0.003, GEN.gunmetal); // standoffs
    }

    /* ----------------------------------------------------------------- Yagi */
    if (T === 4) {
      at(cyl(0.028, 0.04, GEN.armor, 16), 0, yagiBase, 0, r); // the rotator (round: it turns)
      joint(at(ring(0.029, 0.003, lit, 16), 0, yagiBase + 0.028, 0, r));
      const head = at(new THREE.Group(), 0, yagiBase + 0.04, 0, r);
      joint(at(cyl(0.008, 0.05, GEN.trim, 10), 0, 0, 0, head)); // the pole
      joint(at(box(0.02, 0.02, 0.34, GEN.gunmetal, 0.004), 0, 0.03, 0.02, head)); // the boom
      for (let e = 0; e < 7; e++) { // the elements, longest at the back (reflector) to shortest at the front
        const ez = -0.13 + e * 0.05, len = 0.2 - e * 0.016;
        joint(at(box(len, 0.007, 0.007, GEN.trim, 0.002), 0, 0.037, ez, head));
        for (const sx of [-1, 1]) joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 6), lit), sx * len / 2, 0.0405, ez, head));
      }
      joint(at(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit), 0, 0.05, 0, head)); // steady beacon
      this.yagi = head;
    }

    /* ------------------------------------------- cable management: none */
    // Leads nobody tidied, each connecting two real things. Where a lead is zip-tied along a leg it runs straight and
    // tight against the steel (round 46: sagging between every tie made it ripple like a wave); the mess is in the
    // free spans, which hang in loose loops between the mast and the gear.
    const cab = [0.009, 0.0095, 0.01, 0.011][T - 1];
    const tie = (p: THREE.Vector3, a: number) => { const t = joint(at(box(0.02, 0.007, 0.02, GEN.rubber, 0.002), p.x, p.y - 0.0035, p.z, r)); t.rotation.y = a; };
    /** A free span: it hangs under its own weight, sagging about a third of its length. */
    const hang = (a: THREE.Vector3, b: THREE.Vector3, rad = cab, push?: THREE.Vector3, sag = 0.32) => r.add(cable(a, b, a.distanceTo(b) * sag, rad, SHEATH, push));
    /** A lead tied flat along leg `la` from y1 to y2 (`side` shifts it round the leg), with a tie every ~0.07. */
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
    const wb = (i: number) => { const p = leg(LEGS[i], crownY, 0.03); p.y = crownY - 0.002; return p; }; // inside a whip bracket
    // the feed up to the whips: a loose loop from the cabinet to the front leg, tied up the leg (III on, the bundle on
    // the cable ladder), and a short loop into the bracket
    if (T <= 2) {
      const run = along(0, y0 + 0.15, crownY - 0.05);
      hang(cabTop(0.02), run.a, cab, V(0, 0, 0.03));
      hang(run.b, wb(0), cab, V(0, 0, 0.02), 0.25);
    } else {
      // the bundle: three leads side by side up the ladder, tied at the rungs
      const out = 0.026, yA = y0 + 0.05, yB = walkY - 0.02;
      [-0.008, 0, 0.008].forEach((dx, j) => {
        const pa = leg(0, yA).add(V(dx, 0, out)), pb = leg(0, yB).add(V(dx, 0, out));
        r.add(cable(pa, pb, 0.002, cab, SHEATH));
        hang(cabTop(-0.03 + j * 0.03), pa, cab, V(0, 0, 0.025 + j * 0.01), 0.4); // each lead loops down out of the cabinet
      });
      for (let yy = yA + 0.07; yy < yB; yy += 0.07) tie(leg(0, yy).add(V(0, 0, out)), 0);
      // above the walkway the feed carries on up the front leg to the whips
      const up = along(0, walkY + 0.02, crownY - 0.05);
      hang(up.b, wb(0), cab, V(0, 0, 0.02), 0.25);
      // a slack coil hung on a hook under the walkway's front-left edge: big enough to read from across the board
      const ha = 330 * D, hp = V(Math.sin(ha) * 0.135, walkY - 0.01, Math.cos(ha) * 0.135);
      joint(at(box(0.008, 0.02, 0.008, GEN.trim, 0.002), hp.x, hp.y - 0.02, hp.z, r));
      for (const k of [0, 1, 2]) {
        const c2 = joint(at(new THREE.Mesh(new THREE.TorusGeometry(0.034 + k * 0.004, cab, 6, 20), SHEATH), hp.x, hp.y - 0.054 - k * 0.004, hp.z, r));
        c2.rotation.y = ha + Math.PI / 2 + 0.14 * k;
      }
      // the coil's lead hangs down to the cabinet
      hang(V(hp.x, hp.y - 0.02, hp.z), cabTop(-0.045), cab, V(Math.sin(ha) * 0.03, 0, Math.cos(ha) * 0.03), 0.3);
    }
    // a stray lead from the right whip's bracket hanging down to the cabinet (I-II), later to the walkway (III-IV)
    r.add(cable(wb(1), T <= 2 ? cabTop(0.045) : V(Math.sin(150 * D) * 0.13, walkY - 0.005, Math.cos(150 * D) * 0.13), T <= 2 ? 0.07 : 0.05, cab * 0.9, SHEATH, V(Math.sin(120 * D) * 0.05, 0, Math.cos(120 * D) * 0.05)));
    if (T >= 2) {
      // the first amp's feed from the cabinet, with a drip loop under the amp; the amp on to the first panel
      const a1 = amps[0]; a1.updateMatrixWorld(true);
      const a1b = a1.localToWorld(V(0, 0.004, 0.042)).sub(r.position), a1t = a1.localToWorld(V(-0.02, 0.07, 0.03)).sub(r.position);
      r.add(cable(cabTop(0.04), a1b, 0.06, cab, SHEATH, V(0.03, 0, -0.02)));
      r.add(cable(a1t, panels[0].back(0.0, -0.09), 0.05, cab, SHEATH));
    }
    if (T >= 3) {
      // the second amp's feed, and the new panels' feeds from the walkway
      const a2 = amps[1]; a2.updateMatrixWorld(true);
      r.add(cable(cabTop(-0.045), a2.localToWorld(V(0, 0.004, 0.042)).sub(r.position), 0.07, cab, SHEATH, V(-0.03, 0, -0.02)));
      for (const [i, fa] of [[1, 60 * D], [2, 180 * D]] as [number, number][]) {
        const from = V(Math.sin(fa) * 0.115, walkY, Math.cos(fa) * 0.115);
        r.add(cable(from, panels[i].back(0, -0.09), 0.03, cab, SHEATH, V(Math.sin(fa) * 0.03, 0, Math.cos(fa) * 0.03)));
      }
    }
    if (T === 4) {
      // the Yagi's heavy feed: a loose service loop down off the rotator, then tied flat down the front leg
      const yf = along(0, walkY + 0.02, y0 + 0.66, cab * 1.15, 0.018); // beside the whip feed, down to the walkway
      hang(V(0, yagiBase + 0.01, 0.026), yf.b, cab * 1.15, V(0, 0, 0.05), 0.45);
      // the third amp's feed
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

    /* ------------------------------------------------- interference rings */
    // one soft ring at a time rolls out from the whips on a slow fixed beat: it's simply running
    this.ringY = crownY + 0.07;
    const rg = new THREE.RingGeometry(0.975, 1, 64); rg.rotateX(-Math.PI / 2); // a thin band: bright, not a wide wash
    {
      // drawn brighter than white so it passes the bloom threshold and glows like the lit parts
      const mat = new THREE.MeshBasicMaterial({ color: COL.clone().multiplyScalar(1.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = at(new THREE.Mesh(rg, mat), 0, this.ringY, 0, r); m.renderOrder = 2;
      this.rings.push({ m, mat, t: 0 });
    }

    /* -------------------------------------------------------- the range edge */
    // The field is the Jammer's whole job, so its edge is always shown (user, round 44: without it "you can't tell the
    // range"). Round 46 (user: a static edge felt "inanimate"): the broadcast itself is invisible, like real radio, so
    // at rest the edge only carries a slow, faint shimmer along its line; what shows is the interference: wherever
    // traffic is inside the field, the ground round it ripples in slow rings and the edge bows out where a packet
    // presses against it. Busy fields look busy, empty ones calm; nothing flashes.
    {
      const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2);
      this.fieldU = {
        uColor: { value: COL.clone() }, uT: { value: 0 }, uRange: { value: this.range }, uN: { value: 0 },
        uHit: { value: Array.from({ length: MAX_HITS }, () => new THREE.Vector3()) },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.fieldU,
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uColor; uniform float uT; uniform float uRange; uniform int uN; uniform vec3 uHit[${MAX_HITS}];
          varying vec2 vP;
          void main(){
            float d = length(vP);
            float ang = atan(vP.y, vP.x);
            float rip = 0.0, bow = 0.0, near = 0.0;
            for (int i = 0; i < ${MAX_HITS}; i++) {
              if (i >= uN) break;
              vec2 h = uHit[i].xy; float s = uHit[i].z;
              float r = length(vP - h) * uRange;                       // world distance to the packet
              float wave = pow(max(0.0, cos(6.2832 * (r / 0.085 - uT * 0.9))), 8.0); // rings drifting outward
              rip += s * wave * (1.0 - smoothstep(0.05, 0.3, r)) * smoothstep(0.02, 0.06, r);
              rip += s * 0.35 * exp(-r * r / 0.0035);                  // a soft disturbance right under it
              float e = length(vP / max(d, 1e-4) - h / max(length(h), 1e-4)) * uRange; // along the edge
              float pull = s * exp(-e * e / 0.06) * smoothstep(0.6, 0.95, length(h));
              bow = max(bow, pull); near = max(near, pull);
            }
            float edge = 0.955 + 0.025 * bow;                         // the edge bows outward where traffic presses
            float w = fwidth(d);
            float shimmer = 0.78 + 0.22 * sin(ang * 9.0 + uT * 0.5) * sin(ang * 4.0 - uT * 0.31);
            float line = smoothstep(edge - w, edge, d) * (1.0 - smoothstep(edge + 0.012 - w, edge + 0.012, d));
            float inner = smoothstep(0.69, edge, d) * (1.0 - smoothstep(edge, edge + 0.012, d));
            float inside = 1.0 - smoothstep(edge - 0.02, edge, d);
            float a = line * 0.32 * shimmer * (1.0 + 1.2 * near) + inner * inner * 0.06 + rip * 0.2 * inside;
            gl_FragColor = vec4(uColor * a, 1.0);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const m = at(new THREE.Mesh(g, mat), 0, 0.006, 0, r); m.scale.setScalar(this.range * 1.04); m.renderOrder = 2;
      this.fieldU.uRange.value = this.range * 1.04;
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

  protected animate(dt: number, _t: number, targets: THREE.Vector3[]): void {
    const near = targets.length > 0;
    this.locks.length = 0;
    if (this.tier === 4) this.grind = near ? Math.min(1, this.grind + dt * 0.18) : Math.max(0, this.grind - dt * 0.5);
    const g = this.grind;
    // it runs at one tempo: the ring rolls out on a fixed beat, fans spin; only load (Grind) changes anything
    for (const rg of this.rings) {
      rg.t = (rg.t + dt) % 4;
      const u = rg.t / 4, rad = 0.1 + u * this.range * 0.35; // a slow beat; it's gone well before the range edge
      rg.m.scale.setScalar(rad);
      rg.mat.opacity = 0.55 * Math.pow(1 - u, 2.2) * (u < 0.06 ? u / 0.06 : 1); // glows near the whips, fades fast as it rolls out
    }
    // the field: a slow clock for the shimmer and ripples, and where each jammed packet is (in the plane's unit space)
    const U = this.fieldU, n = Math.min(MAX_HITS, targets.length), sc = U.uRange.value;
    U.uT.value += dt; U.uN.value = n;
    for (let i = 0; i < n; i++) {
      this.root.worldToLocal(_p.copy(targets[i]));
      const dist = Math.hypot(_p.x, _p.z);
      U.uHit.value[i].set(_p.x / sc, _p.z / sc, Math.min(1, Math.max(0, (this.range - dist) / 0.25))); // fades in as it crosses the edge
    }
    for (const f of this.fans) f.rotation.y += dt * (6 + 10 * g);
    this.heat.emissiveIntensity += 1.6 * g;
    // the Yagi turns round smoothly at one steady rate (about 12 s a turn), never toward anything
    if (this.yagi) this.yagi.rotation.y += dt * 0.52;
    // the readout shows the latency it's inflicting on whatever is in the field
    const want = near ? 40 + 30 * this.tier + 700 * g : 12;
    this.ping += (want - this.ping) * Math.min(1, dt * 0.9);
    this.drawPing();
  }
}
